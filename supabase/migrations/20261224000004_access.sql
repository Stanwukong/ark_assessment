-- Row-level security and grants. The helpers are security definer so that policies can
-- look across tables without recursing into each other's policies.

create function private.current_org() returns uuid
language sql stable security definer set search_path = '' as
$$ select organisation_id from public.profiles where id = (select auth.uid()) $$;

-- How far an investor's access to a transaction reaches: infinity while an agreement is
-- active, its end time once ended, null if there is no access.
create function private.investor_access_until(p_transaction_id uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select max(case a.status when 'active' then 'infinity'::timestamptz else a.ended_at end)
  from public.transaction_funding f
  join public.investment_agreements a on a.id = f.agreement_id
  where f.transaction_id = p_transaction_id
    and a.investor_id = private.current_org()
    and a.status in ('active', 'ended')
    and a.effective_from <= private.today()
$$;

-- p_at is when the record was published or created. Leave it null for the transaction itself.
create function private.can_read_transaction(p_transaction_id uuid, p_at timestamptz default null)
returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(case private.current_role()
    when 'prudent' then true
    when 'investee' then exists (
      select 1 from public.transactions
      where id = p_transaction_id and investee_id = private.current_org())
    when 'investor' then
      coalesce(p_at, '-infinity') <= private.investor_access_until(p_transaction_id)
  end, false)
$$;

create function private.can_read_agreement(p_agreement_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_prudent() or exists (
    select 1 from public.investment_agreements
    where id = p_agreement_id and status <> 'draft'
      and private.current_org() in (investor_id, investee_id))
$$;

create function private.can_read_organisation(p_organisation_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_prudent()
    or p_organisation_id = private.current_org()
    or exists (
      select 1 from public.investment_agreements
      where status <> 'draft'
        and ((investor_id = private.current_org() and investee_id = p_organisation_id)
          or (investee_id = private.current_org() and investor_id = p_organisation_id)))
$$;

create function private.can_read_report(p_report_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_prudent() or exists (
    select 1 from public.report_versions
    where report_id = p_report_id and state in ('published', 'superseded')
      and private.can_read_transaction(transaction_id, published_at))
$$;

create function private.can_read_funding(p_funding_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.transaction_funding
    where id = p_funding_id and private.can_read_agreement(agreement_id))
$$;

-- Start from nothing. Supabase's default privileges are broader than this app needs.
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on schema private from public, anon;

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant usage on schema private to authenticated, service_role;

grant execute on function
  private.today(), private.shortfall_pct(numeric, numeric), private.current_role(),
  private.current_org(), private.is_prudent(), private.can_read_transaction(uuid, timestamptz),
  private.can_read_agreement(uuid), private.can_read_organisation(uuid),
  private.can_read_report(uuid), private.can_read_funding(uuid)
to authenticated, service_role;

-- Each function checks for Prudent itself, or runs under the caller's RLS.
grant execute on all functions in schema public to authenticated;

grant select on all tables in schema public to authenticated;
grant insert, update on public.organisations, public.commodities, public.price_feeds,
  public.transactions, public.milestones, public.recommendations to authenticated;
grant insert on public.investment_agreements, public.transaction_funding, public.evidence,
  public.price_observations, public.risk_alerts to authenticated;
grant update (reference, contract_end_on) on public.investment_agreements to authenticated;
grant update (observed_on, actual_volume, findings) on public.report_versions to authenticated;
grant insert, update, delete on public.report_milestone_results to authenticated;
grant delete on public.evidence to authenticated;

-- Read -----------------------------------------------------------------------

create policy read on public.organisations for select to authenticated
  using (private.can_read_organisation(id));
create policy read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_prudent()));
create policy read on public.investment_agreements for select to authenticated
  using ((select private.is_prudent())
    or (status <> 'draft' and (select private.current_org()) in (investor_id, investee_id)));
create policy read on public.transactions for select to authenticated
  using ((select private.is_prudent()) or private.can_read_transaction(id));
create policy read on public.milestones for select to authenticated
  using (private.can_read_transaction(transaction_id, created_at));
create policy read on public.transaction_funding for select to authenticated
  using (private.can_read_agreement(agreement_id));
create policy read on public.repayments for select to authenticated
  using (private.can_read_funding(funding_id));
create policy read on public.monitoring_reports for select to authenticated
  using ((select private.is_prudent()) or private.can_read_report(id));
create policy read on public.report_versions for select to authenticated
  using ((select private.is_prudent())
    or (state in ('published', 'superseded')
      and private.can_read_transaction(transaction_id, published_at)));
-- The subquery runs under report_versions' own policy, so the two cannot drift apart.
create policy read on public.report_milestone_results for select to authenticated
  using (exists (select 1 from public.report_versions v where v.id = version_id));
create policy read on public.evidence for select to authenticated
  using (exists (select 1 from public.report_versions v where v.id = version_id));
create policy read on public.risk_alerts for select to authenticated
  using (private.can_read_transaction(transaction_id, created_at));
create policy read on public.recommendations for select to authenticated
  using (private.can_read_transaction(transaction_id, created_at));
create policy read on public.commodities for select to authenticated
  using ((select private.current_role()) is not null);
create policy read on public.price_feeds for select to authenticated
  using ((select private.current_role()) is not null);
create policy read on public.price_observations for select to authenticated
  using ((select private.current_role()) is not null);
create policy read on public.fx_rates for select to authenticated
  using ((select private.current_role()) is not null);
create policy read on public.audit_log for select to authenticated
  using ((select private.is_prudent()));

-- Write: Prudent only ----------------------------------------------------------

create policy prudent_insert on public.organisations for insert to authenticated
  with check ((select private.is_prudent()) and created_by = (select auth.uid()));
create policy prudent_update on public.organisations for update to authenticated
  using ((select private.is_prudent())) with check ((select private.is_prudent()));

-- Activating and ending go through functions, so new agreements must be drafts.
create policy prudent_insert on public.investment_agreements for insert to authenticated
  with check ((select private.is_prudent()) and created_by = (select auth.uid()) and status = 'draft');
create policy prudent_update on public.investment_agreements for update to authenticated
  using ((select private.is_prudent())) with check ((select private.is_prudent()));

create policy prudent_insert on public.commodities for insert to authenticated
  with check ((select private.is_prudent()));
create policy prudent_update on public.commodities for update to authenticated
  using ((select private.is_prudent())) with check ((select private.is_prudent()));

create policy prudent_insert on public.transactions for insert to authenticated
  with check ((select private.is_prudent()) and created_by = (select auth.uid()));
create policy prudent_update on public.transactions for update to authenticated
  using ((select private.is_prudent())) with check ((select private.is_prudent()));

create policy prudent_insert on public.transaction_funding for insert to authenticated
  with check ((select private.is_prudent()) and created_by = (select auth.uid()));

create policy prudent_insert on public.milestones for insert to authenticated
  with check ((select private.is_prudent()) and created_by = (select auth.uid()));
create policy prudent_update on public.milestones for update to authenticated
  using ((select private.is_prudent())) with check ((select private.is_prudent()));

create policy prudent_update on public.report_versions for update to authenticated
  using ((select private.is_prudent()) and state = 'draft')
  with check ((select private.is_prudent()) and state = 'draft');

create policy prudent_insert on public.report_milestone_results for insert to authenticated
  with check ((select private.is_prudent()));
create policy prudent_update on public.report_milestone_results for update to authenticated
  using ((select private.is_prudent())) with check ((select private.is_prudent()));
create policy prudent_delete on public.report_milestone_results for delete to authenticated
  using ((select private.is_prudent()));

create policy prudent_insert on public.evidence for insert to authenticated
  with check ((select private.is_prudent()) and uploaded_by = (select auth.uid()));
create policy prudent_delete on public.evidence for delete to authenticated
  using ((select private.is_prudent()));

-- Staff can raise manual alerts. The other rules belong to the system.
create policy prudent_insert on public.risk_alerts for insert to authenticated
  with check ((select private.is_prudent()) and rule = 'manual' and status = 'open'
    and created_by = (select auth.uid()));

create policy prudent_insert on public.recommendations for insert to authenticated
  with check ((select private.is_prudent()) and created_by = (select auth.uid()));
create policy prudent_update on public.recommendations for update to authenticated
  using ((select private.is_prudent())) with check ((select private.is_prudent()));

create policy prudent_insert on public.price_feeds for insert to authenticated
  with check ((select private.is_prudent()));
create policy prudent_update on public.price_feeds for update to authenticated
  using ((select private.is_prudent())) with check ((select private.is_prudent()));

-- A hand-entered price can only go to a feed marked manual, never to a live one.
create policy prudent_insert on public.price_observations for insert to authenticated
  with check ((select private.is_prudent()) and entered_by = (select auth.uid())
    and exists (select 1 from public.price_feeds f where f.id = feed_id and f.kind = 'manual'));
