-- Derived figures. security_invoker makes each caller's RLS apply, so an investor's
-- totals contain only that investor's share.

create function private.shortfall_pct(expected numeric, actual numeric) returns numeric
language sql immutable set search_path = '' as
$$ select greatest(round((expected - actual) / expected * 100, 2), 0) $$;

create view public.funding_positions with (security_invoker = true) as
select
  f.id as funding_id,
  f.transaction_id,
  f.agreement_id,
  a.investor_id,
  f.investee_id,
  f.principal,
  coalesce(r.principal_repaid, 0) as principal_repaid,
  f.principal - coalesce(r.principal_repaid, 0) as outstanding_principal,
  f.agreed_return,
  coalesce(r.return_paid, 0) as return_paid,
  f.agreed_return - coalesce(r.return_paid, 0) as outstanding_return,
  f.principal + f.agreed_return
    - coalesce(r.principal_repaid, 0) - coalesce(r.return_paid, 0) as outstanding_obligation,
  f.deployed_on,
  f.due_on
from public.transaction_funding f
join public.investment_agreements a on a.id = f.agreement_id
left join (
  select funding_id,
    sum(amount) filter (where kind = 'principal') as principal_repaid,
    sum(amount) filter (where kind = 'return') as return_paid
  from public.repayments
  group by funding_id
) r on r.funding_id = f.id;

create view public.investor_exposure with (security_invoker = true) as
select
  investor_id,
  count(distinct transaction_id) as transaction_count,
  sum(principal) as capital_deployed,
  sum(principal_repaid) as principal_repaid,
  sum(outstanding_principal) as outstanding_exposure
from public.funding_positions
group by investor_id;

-- The version of each report that counts for this reader: the highest published one they
-- can see. A superseded version counts only if its replacement is hidden from them.
create view public.current_report_versions with (security_invoker = true) as
select distinct on (report_id) *
from public.report_versions
where state in ('published', 'superseded')
order by report_id, version_no desc;

create view public.milestone_progress with (security_invoker = true) as
select
  m.id as milestone_id,
  m.transaction_id,
  m.title,
  m.description,
  m.due_on,
  m.target_volume,
  coalesce(latest.status, 'pending') as status,
  latest.note,
  latest.observed_on,
  coalesce(latest.status, 'pending') <> 'achieved' and m.due_on < private.today() as is_overdue
from public.milestones m
left join lateral (
  select r.status, r.note, v.observed_on
  from public.report_milestone_results r
  join public.current_report_versions v on v.id = r.version_id
  where r.milestone_id = m.id
  order by v.observed_on desc, v.published_at desc
  limit 1
) latest on true;

create view public.transaction_performance with (security_invoker = true) as
select
  t.id as transaction_id,
  t.investee_id,
  t.expected_volume,
  vol.version_id as source_version_id,
  vol.actual_volume,
  vol.observed_on,
  private.shortfall_pct(t.expected_volume, vol.actual_volume) as shortfall_pct,
  t.shortfall_threshold_pct,
  coalesce(ms.total, 0) as milestones_total,
  coalesce(ms.achieved, 0) as milestones_achieved,
  coalesce(money.capital_deployed, 0) as capital_deployed,
  coalesce(money.principal_repaid, 0) as principal_repaid,
  coalesce(money.outstanding_principal, 0) as outstanding_principal,
  coalesce(money.outstanding_obligation, 0) as outstanding_obligation
from public.transactions t
left join lateral (
  select v.id as version_id, v.actual_volume, v.observed_on
  from public.current_report_versions v
  where v.transaction_id = t.id and v.actual_volume is not null
  order by v.observed_on desc, v.published_at desc
  limit 1
) vol on true
left join (
  select transaction_id, count(*) as total, count(*) filter (where status = 'achieved') as achieved
  from public.milestone_progress group by transaction_id
) ms on ms.transaction_id = t.id
left join (
  select transaction_id,
    sum(principal) as capital_deployed,
    sum(principal_repaid) as principal_repaid,
    sum(outstanding_principal) as outstanding_principal,
    sum(outstanding_obligation) as outstanding_obligation
  from public.funding_positions group by transaction_id
) money on money.transaction_id = t.id;
