-- A report must be verified by someone who did not work on it. "Worked on" means creating
-- the version or changing its findings, milestone results or evidence, all of which the
-- audit log already records. Moving a report between states does not count.

create function private.worked_on_version(p_version_id uuid, p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.report_versions
    where id = p_version_id and created_by = p_user_id
  ) or exists (
    select 1 from public.audit_log
    where actor_id = p_user_id and (
      (table_name = 'report_versions' and record_id = p_version_id::text and action = 'update'
        and (before -> 'observed_on', before -> 'actual_volume', before -> 'findings')
          is distinct from (after -> 'observed_on', after -> 'actual_volume', after -> 'findings'))
      or (table_name = 'report_milestone_results' and record_id = p_version_id::text)
      or (table_name = 'evidence' and coalesce(after, before) ->> 'version_id' = p_version_id::text)
    )
  )
$$;

-- Lets the portal show the verify button only to someone who can use it.
create function public.can_verify_report(p_version_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_prudent() and exists (
    select 1 from public.report_versions where id = p_version_id and state = 'draft'
  ) and not private.worked_on_version(p_version_id, (select auth.uid()))
$$;

-- Holds even for the service role.
alter table public.report_versions
  add constraint verifier_is_not_author check (verified_by <> created_by);

create or replace function public.verify_report(p_version_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  version public.report_versions;
begin
  perform private.require_prudent();
  select * into version from public.report_versions where id = p_version_id for update;
  if version.state is distinct from 'draft' then
    raise exception 'Only a draft can be verified';
  end if;
  if private.worked_on_version(p_version_id, auth.uid()) then
    raise exception 'You worked on this report, so a colleague must verify it';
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

-- New functions are executable by everyone unless this is revoked.
revoke all on function private.worked_on_version(uuid, uuid), public.can_verify_report(uuid)
  from public, anon, authenticated;
grant execute on function public.can_verify_report(uuid) to authenticated;
