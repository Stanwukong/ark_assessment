-- Prices for display and for the adverse price alert.

alter table public.price_feeds
  -- False for a benchmark of a different product, which must not be set against the plan.
  add column is_comparable boolean not null default true,
  add column note text;

-- The newest observation from each feed, converted to naira at the newest rate.
create view public.latest_prices with (security_invoker = true) as
select
  f.id as feed_id, f.commodity_id, f.kind, f.provider, f.symbol, f.label, f.note,
  coalesce(o.source_url, f.source_url) as source_url,
  f.is_comparable, f.priority, f.raw_unit, f.max_age_hours, f.last_attempt_at, f.last_error,
  o.raw_price, o.price, o.currency, o.unit, o.observed_at, o.fetched_at,
  o.observed_at < now() - make_interval(hours => f.max_age_hours) as is_stale,
  fx.rate as fx_rate, fx.source as fx_source, fx.observed_at as fx_observed_at,
  coalesce(fx.observed_at < now() - interval '48 hours', false) as fx_is_stale,
  round(case when o.currency = 'NGN' then o.price else o.price * fx.rate end, 2) as price_ngn
from public.price_feeds f
left join lateral (
  select * from public.price_observations where feed_id = f.id order by observed_at desc limit 1
) o on true
left join lateral (
  select * from public.fx_rates
  where base = o.currency and quote = 'NGN' order by observed_at desc limit 1
) fx on true
where f.is_active;

-- The best comparable price for each transaction: fresh before stale, real before simulated.
create view public.transaction_prices with (security_invoker = true) as
select
  t.id as transaction_id,
  p.*,
  round((p.price_ngn - t.procurement_price) / p.price_ngn * 100, 2) as margin_pct,
  round((t.projected_selling_price - t.procurement_price) / t.projected_selling_price * 100, 2)
    as planned_margin_pct,
  greatest(round((t.projected_selling_price - p.price_ngn) / t.projected_selling_price * 100, 2), 0)
    as drop_pct
from public.transactions t
join lateral (
  select * from public.latest_prices l
  where l.commodity_id = t.commodity_id and l.is_comparable and l.price_ngn is not null
  order by (l.is_stale or l.fx_is_stale), l.kind = 'simulated', l.priority limit 1
) p on true;

revoke all on public.latest_prices, public.transaction_prices from public, anon, authenticated;
grant select on public.latest_prices, public.transaction_prices to authenticated, service_role;

-- Unlike a report, a price moves daily. The alert therefore stays as raised until its severity
-- or threshold changes, or the price recovers. Simulated and stale prices never change an alert.
create function private.evaluate_price(p_transaction_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  plan public.transactions;
  market public.transaction_prices;
  live public.risk_alerts;
  breached boolean;
  level public.alert_severity;
begin
  select * into plan from public.transactions where id = p_transaction_id for no key update;
  if plan.status not in ('planned', 'active') then
    return;
  end if;
  select * into market from public.transaction_prices where transaction_id = p_transaction_id;
  if market.feed_id is null or market.kind = 'simulated' or market.is_stale or market.fx_is_stale then
    return;
  end if;

  breached := coalesce(market.drop_pct >= plan.price_drop_threshold_pct, false);
  level := case
    when market.drop_pct >= plan.price_drop_threshold_pct * 3 then 'critical'
    when market.drop_pct >= plan.price_drop_threshold_pct * 2 then 'high'
    else 'medium'
  end;
  select * into live from public.risk_alerts
  where transaction_id = p_transaction_id and rule = 'adverse_price' and status <> 'resolved';

  if live.id is not null then
    if breached and live.severity = level and live.threshold_value = plan.price_drop_threshold_pct then
      return;
    end if;
    update public.risk_alerts
    set status = 'resolved', resolved_at = now(),
      resolution_note = case when breached
        then 'Replaced after the price or the threshold changed'
        else 'The market price is back within the threshold' end
    where id = live.id;
  end if;

  if breached then
    insert into public.risk_alerts
      (transaction_id, rule, severity, title, message, measured_value, threshold_value)
    values (
      p_transaction_id, 'adverse_price', level,
      format('Market price is %s%% below the projected selling price', trim_scale(market.drop_pct)),
      format('%s was %s per %s on %s, against a projected %s. The alert threshold is %s%%.',
        market.label, private.naira(market.price_ngn), market.unit,
        to_char(market.observed_at at time zone 'Africa/Lagos', 'FMDD Mon YYYY'),
        private.naira(plan.projected_selling_price), trim_scale(plan.price_drop_threshold_pct)),
      market.drop_pct, plan.price_drop_threshold_pct
    );
  end if;
end $$;

create function private.reassess_prices() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.evaluate_price(id) from (select id from public.transactions order by id) t;
  return null;
end $$;

create function private.reassess_price_after_plan_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.evaluate_price(new.id);
  return null;
end $$;

revoke all on function private.evaluate_price(uuid), private.reassess_prices(),
  private.reassess_price_after_plan_change() from public, anon, authenticated;

create trigger reassess_prices after insert on public.price_observations
  for each statement execute function private.reassess_prices();
create trigger reassess_prices after insert on public.fx_rates
  for each statement execute function private.reassess_prices();
create trigger reassess_price_on_plan
  after insert or update of projected_selling_price, price_drop_threshold_pct, status on public.transactions
  for each row execute function private.reassess_price_after_plan_change();
