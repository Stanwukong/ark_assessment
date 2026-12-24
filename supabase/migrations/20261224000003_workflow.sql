-- State changes and guards. Functions callable by users check the role themselves,
-- because security definer functions bypass RLS.

create function private.current_role() returns public.user_role
language sql stable security definer set search_path = '' as
$$ select role from public.profiles where id = (select auth.uid()) $$;

create function private.is_prudent() returns boolean
language sql stable security definer set search_path = '' as
$$ select coalesce(private.current_role() = 'prudent', false) $$;

create function private.require_prudent() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_prudent() then
    raise exception 'Only Prudent staff can do this' using errcode = '42501';
  end if;
end $$;

create function private.naira(amount numeric) returns text
language sql immutable set search_path = '' as
$$ select 'NGN ' || to_char(amount, 'FM999,999,999,999,999,990.00') $$;

-- Guards (apply to every role, including the service role) ------------------

create function private.block_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only', tg_table_name;
end $$;

create trigger repayments_append_only before update or delete on public.repayments
  for each row execute function private.block_change();
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function private.block_change();

create function private.prepare_funding() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  agreement public.investment_agreements;
begin
  select investee_id into new.investee_id from public.transactions where id = new.transaction_id;
  -- The share lock stops the agreement ending while this funding is being added.
  select * into agreement from public.investment_agreements where id = new.agreement_id for share;
  if agreement.status is distinct from 'active' then
    raise exception 'Capital can only be deployed under an active agreement';
  end if;
  if agreement.investee_id is distinct from new.investee_id then
    raise exception 'The agreement and the transaction belong to different investees';
  end if;
  return new;
end $$;

create trigger prepare_funding before insert on public.transaction_funding
  for each row execute function private.prepare_funding();

create function private.guard_report_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.state <> 'draft' then
      raise exception 'Only a draft can be deleted';
    end if;
    return old;
  end if;

  if (new.id, new.report_id, new.transaction_id, new.version_no, new.created_by, new.created_at)
    is distinct from
     (old.id, old.report_id, old.transaction_id, old.version_no, old.created_by, old.created_at) then
    raise exception 'A report version''s identity cannot change';
  end if;

  if old.state <> 'draft' and
     (new.observed_on, new.actual_volume, new.findings, new.amendment_reason)
    is distinct from
     (old.observed_on, old.actual_volume, old.findings, old.amendment_reason) then
    raise exception 'A % report cannot be edited', old.state;
  end if;

  if new.state <> old.state and (old.state, new.state) not in (
    ('draft', 'verified'), ('verified', 'draft'),
    ('verified', 'published'), ('published', 'superseded')
  ) then
    raise exception 'A report cannot go from % to %', old.state, new.state;
  end if;

  if old.state in ('published', 'superseded') and
     (new.verified_by, new.verified_at, new.published_by, new.published_at)
    is distinct from
     (old.verified_by, old.verified_at, old.published_by, old.published_at) then
    raise exception 'Verification and publication details cannot change';
  end if;
  return new;
end $$;

create trigger guard_report_version before update or delete on public.report_versions
  for each row execute function private.guard_report_version();

-- Findings, results and evidence freeze together once a version leaves draft.
create function private.require_draft_version() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  version_state public.version_state;
begin
  if tg_op <> 'INSERT' then
    select state into version_state from public.report_versions where id = old.version_id for share;
    if version_state <> 'draft' then
      raise exception 'A % report cannot be edited', version_state;
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  select state into version_state from public.report_versions where id = new.version_id for share;
  if version_state <> 'draft' then
    raise exception 'A % report cannot be edited', version_state;
  end if;
  return new;
end $$;

create trigger results_need_draft before insert or update or delete on public.report_milestone_results
  for each row execute function private.require_draft_version();
create trigger evidence_needs_draft before insert or update or delete on public.evidence
  for each row execute function private.require_draft_version();

-- Audit ----------------------------------------------------------------------

create function private.write_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_row jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  new_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  current_row_data jsonb := coalesce(new_row, old_row);
begin
  if tg_op = 'UPDATE' and old_row = new_row then
    return null;
  end if;
  insert into public.audit_log (actor_id, action, table_name, record_id, before, after)
  values (
    auth.uid(), lower(tg_op), tg_table_name,
    coalesce(current_row_data ->> 'id', current_row_data ->> 'version_id'),
    old_row, new_row
  );
  return null;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'organisations', 'profiles', 'investment_agreements', 'transactions', 'transaction_funding',
    'milestones', 'repayments', 'monitoring_reports', 'report_versions',
    'report_milestone_results', 'evidence', 'risk_alerts', 'recommendations'
  ] loop
    execute format(
      'create trigger audit after insert or update or delete on public.%I
         for each row execute function private.write_audit()', t);
  end loop;
end $$;

-- Agreements -----------------------------------------------------------------

create function public.activate_agreement(p_agreement_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_prudent();
  update public.investment_agreements set status = 'active'
  where id = p_agreement_id and status = 'draft';
  if not found then
    raise exception 'Only a draft agreement can be activated';
  end if;
end $$;

create function public.end_agreement(p_agreement_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  current_status public.agreement_status;
  outstanding numeric;
begin
  perform private.require_prudent();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Give a reason for ending the agreement';
  end if;
  select status into current_status
  from public.investment_agreements where id = p_agreement_id for update;
  if current_status is distinct from 'active' then
    raise exception 'Only an active agreement can be ended';
  end if;
  select coalesce(sum(outstanding_principal), 0) into outstanding
  from public.funding_positions where agreement_id = p_agreement_id;
  if outstanding > 0 then
    raise exception 'The agreement still has % in principal outstanding', private.naira(outstanding);
  end if;
  update public.investment_agreements
  set status = 'ended', ended_at = now(), ended_by = auth.uid(), end_reason = trim(p_reason)
  where id = p_agreement_id;
end $$;

-- Transactions ---------------------------------------------------------------

-- Security invoker: RLS applies. One call, so a transaction is never saved without
-- its funding and milestones.
create function public.create_transaction(
  p_transaction jsonb, p_funding jsonb, p_milestones jsonb default '[]'
) returns uuid
language plpgsql set search_path = '' as $$
declare
  new_id uuid := gen_random_uuid();
begin
  if jsonb_array_length(coalesce(p_funding, '[]')) = 0 then
    raise exception 'Assign at least one investor';
  end if;

  insert into public.transactions (
    id, reference, investee_id, commodity_id, title, activity, expected_volume,
    procurement_price, projected_selling_price, starts_on, ends_on,
    shortfall_threshold_pct, price_drop_threshold_pct
  )
  select new_id, x.reference, x.investee_id, x.commodity_id, x.title, x.activity, x.expected_volume,
    x.procurement_price, x.projected_selling_price, x.starts_on, x.ends_on,
    coalesce(x.shortfall_threshold_pct, 10), coalesce(x.price_drop_threshold_pct, 10)
  from jsonb_to_record(p_transaction) as x(
    reference text, investee_id uuid, commodity_id uuid, title text, activity text,
    expected_volume numeric, procurement_price numeric, projected_selling_price numeric,
    starts_on date, ends_on date, shortfall_threshold_pct numeric, price_drop_threshold_pct numeric
  );

  insert into public.transaction_funding
    (transaction_id, agreement_id, principal, agreed_return, deployed_on, due_on)
  select new_id, x.agreement_id, x.principal, coalesce(x.agreed_return, 0), x.deployed_on, x.due_on
  from jsonb_to_recordset(p_funding) as x(
    agreement_id uuid, principal numeric, agreed_return numeric, deployed_on date, due_on date
  );

  insert into public.milestones (transaction_id, title, description, due_on, target_volume)
  select new_id, x.title, x.description, x.due_on, x.target_volume
  from jsonb_to_recordset(coalesce(p_milestones, '[]')) as x(
    title text, description text, due_on date, target_volume numeric
  );

  return new_id;
end $$;

-- Repayments -----------------------------------------------------------------

create function public.record_repayment(
  p_funding_id uuid, p_kind public.repayment_kind, p_amount numeric, p_paid_on date,
  p_reference text default null, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  funding public.transaction_funding;
  agreement_state public.agreement_status;
  remaining numeric;
  new_id uuid;
begin
  perform private.require_prudent();
  -- Lock order everywhere: agreement, then funding.
  select a.status into agreement_state
  from public.investment_agreements a
  where a.id = (select agreement_id from public.transaction_funding where id = p_funding_id)
  for share;
  -- Serialises repayments, so two at once cannot overpay.
  select * into funding from public.transaction_funding where id = p_funding_id for update;
  if funding.id is null then
    raise exception 'Funding record not found';
  end if;
  if agreement_state <> 'active' then
    raise exception 'The investment agreement is not active';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Enter an amount above zero, with at most two decimal places';
  end if;
  if p_paid_on is null or p_paid_on < funding.deployed_on or p_paid_on > private.today() then
    raise exception 'The payment date must be between deployment and today';
  end if;

  select case p_kind when 'principal' then outstanding_principal else outstanding_return end
  into remaining from public.funding_positions where funding_id = p_funding_id;
  if p_kind is null or p_amount > remaining then
    raise exception 'The payment is more than the outstanding % of %', p_kind, private.naira(remaining);
  end if;

  insert into public.repayments (funding_id, kind, amount, paid_on, reference, note)
  values (p_funding_id, p_kind, p_amount, p_paid_on, p_reference, p_note)
  returning id into new_id;
  return new_id;
end $$;

create function public.reverse_repayment(p_repayment_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  original public.repayments;
  agreement_state public.agreement_status;
  new_id uuid;
begin
  perform private.require_prudent();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Give a reason for the reversal';
  end if;
  select * into original from public.repayments where id = p_repayment_id;
  if original.id is null or original.reverses_id is not null then
    raise exception 'Choose an original repayment to reverse';
  end if;
  select a.status into agreement_state
  from public.investment_agreements a
  where a.id = (select agreement_id from public.transaction_funding where id = original.funding_id)
  for share;
  perform 1 from public.transaction_funding where id = original.funding_id for update;
  if agreement_state <> 'active' then
    raise exception 'The investment agreement is not active';
  end if;
  if exists (select 1 from public.repayments where reverses_id = original.id) then
    raise exception 'This repayment has already been reversed';
  end if;
  insert into public.repayments (funding_id, kind, amount, paid_on, note, reverses_id)
  values (original.funding_id, original.kind, -original.amount, private.today(), trim(p_reason), original.id)
  returning id into new_id;
  return new_id;
end $$;

-- Reports --------------------------------------------------------------------

create function public.create_report(
  p_transaction_id uuid, p_title text, p_period_start date, p_period_end date,
  p_observed_on date, p_actual_volume numeric default null, p_findings text default ''
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_report_id uuid;
  new_version_id uuid;
begin
  perform private.require_prudent();
  insert into public.monitoring_reports (transaction_id, title, period_start, period_end)
  values (p_transaction_id, p_title, p_period_start, p_period_end)
  returning id into new_report_id;
  insert into public.report_versions
    (report_id, transaction_id, observed_on, actual_volume, findings)
  values (new_report_id, p_transaction_id, p_observed_on, p_actual_volume, coalesce(p_findings, ''))
  returning id into new_version_id;
  return new_version_id;
end $$;

create function public.verify_report(p_version_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  version public.report_versions;
begin
  perform private.require_prudent();
  select * into version from public.report_versions where id = p_version_id for update;
  if version.state is distinct from 'draft' then
    raise exception 'Only a draft can be verified';
  end if;
  if length(trim(version.findings)) = 0 then
    raise exception 'Record the findings before verifying';
  end if;
  if version.observed_on > private.today() then
    raise exception 'The observation date is in the future';
  end if;
  update public.report_versions
  set state = 'verified', verified_by = auth.uid(), verified_at = now()
  where id = p_version_id;
end $$;

create function public.return_report_to_draft(p_version_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_prudent();
  update public.report_versions
  set state = 'draft', verified_by = null, verified_at = null
  where id = p_version_id and state = 'verified';
  if not found then
    raise exception 'Only a verified, unpublished report can return to draft';
  end if;
end $$;

-- Compares published performance with the plan. An alert row is never rewritten: when the
-- measurement changes, the old alert is resolved and a new one raised.
create function private.evaluate_shortfall(p_transaction_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  perf record;
  live public.risk_alerts;
  breached boolean;
begin
  select p.*, t.title as transaction_title, c.unit into perf
  from public.transaction_performance p
  join public.transactions t on t.id = p.transaction_id
  join public.commodities c on c.id = t.commodity_id
  where p.transaction_id = p_transaction_id;

  select * into live from public.risk_alerts
  where transaction_id = p_transaction_id and rule = 'procurement_shortfall' and status <> 'resolved';

  breached := coalesce(perf.shortfall_pct >= perf.shortfall_threshold_pct, false);

  if live.id is not null then
    if breached and live.measured_value = perf.shortfall_pct
       and live.threshold_value = perf.shortfall_threshold_pct then
      return;
    end if;
    update public.risk_alerts
    set status = 'resolved', resolved_at = now(),
      resolution_note = case when breached
        then 'Replaced after a newer published report changed the shortfall'
        else 'The latest published report is within the threshold' end
    where id = live.id;
  end if;

  if breached then
    insert into public.risk_alerts (
      transaction_id, rule, severity, title, message,
      measured_value, threshold_value, source_version_id
    ) values (
      p_transaction_id, 'procurement_shortfall',
      (case
        when perf.shortfall_pct >= perf.shortfall_threshold_pct * 3 then 'critical'
        when perf.shortfall_pct >= perf.shortfall_threshold_pct * 2 then 'high'
        else 'medium'
      end)::public.alert_severity,
      format('Procurement is %s%% below plan', trim_scale(perf.shortfall_pct)),
      format('Verified volume is %s of %s %ss expected, a %s%% shortfall against a %s%% threshold.',
        trim_scale(perf.actual_volume), trim_scale(perf.expected_volume), perf.unit,
        trim_scale(perf.shortfall_pct), trim_scale(perf.shortfall_threshold_pct)),
      perf.shortfall_pct, perf.shortfall_threshold_pct, perf.source_version_id
    );
  end if;
end $$;

create function public.publish_report(p_version_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  version public.report_versions;
begin
  perform private.require_prudent();
  -- Serialises publishing per transaction, so alerts are judged on settled figures.
  perform 1 from public.transactions
  where id = (select transaction_id from public.report_versions where id = p_version_id)
  for no key update;
  select * into version from public.report_versions where id = p_version_id for update;
  if version.state is distinct from 'verified' then
    raise exception 'Verify the report before publishing it';
  end if;
  update public.report_versions set state = 'superseded', superseded_at = now()
  where report_id = version.report_id and state = 'published';
  update public.report_versions
  set state = 'published', published_by = auth.uid(), published_at = now()
  where id = p_version_id;
  perform private.evaluate_shortfall(version.transaction_id);
end $$;

-- Starts a new draft from the published version, carrying over results and evidence.
create function public.amend_report(p_report_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  published public.report_versions;
  new_id uuid;
begin
  perform private.require_prudent();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Give a reason for the amendment';
  end if;
  select * into published from public.report_versions
  where report_id = p_report_id and state = 'published' for update;
  if published.id is null then
    raise exception 'Only a published report can be amended';
  end if;
  if exists (select 1 from public.report_versions
             where report_id = p_report_id and state in ('draft', 'verified')) then
    raise exception 'This report already has an amendment in progress';
  end if;
  insert into public.report_versions
    (report_id, transaction_id, version_no, observed_on, actual_volume, findings, amendment_reason)
  values (p_report_id, published.transaction_id, published.version_no + 1, published.observed_on,
    published.actual_volume, published.findings, trim(p_reason))
  returning id into new_id;
  insert into public.report_milestone_results (version_id, milestone_id, transaction_id, status, note)
  select new_id, milestone_id, transaction_id, status, note
  from public.report_milestone_results where version_id = published.id;
  insert into public.evidence
    (version_id, kind, file_name, storage_path, mime_type, size_bytes, sha256, uploaded_by, uploaded_at)
  select new_id, kind, file_name, storage_path, mime_type, size_bytes, sha256, uploaded_by, uploaded_at
  from public.evidence where version_id = published.id;
  return new_id;
end $$;

-- Alerts ---------------------------------------------------------------------

create function public.set_alert_status(
  p_alert_id uuid, p_status public.alert_status, p_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_prudent();
  if p_status = 'resolved' and length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'Say how the alert was resolved';
  end if;
  update public.risk_alerts
  set status = p_status,
    resolved_at = case when p_status = 'resolved' then now() end,
    resolution_note = case when p_status = 'resolved' then trim(p_note) end
  where id = p_alert_id and status <> 'resolved';
  if not found then
    raise exception 'Alert not found, or already resolved';
  end if;
end $$;
