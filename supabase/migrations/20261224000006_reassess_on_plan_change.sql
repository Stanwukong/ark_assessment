-- The shortfall depends on the plan as well as the reports, so changing either the
-- expected volume or the threshold must re-check the alert.
create function private.reassess_after_plan_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.evaluate_shortfall(new.id);
  return null;
end $$;
revoke all on function private.reassess_after_plan_change() from public, anon, authenticated;

create trigger reassess_after_plan_change
  after update of expected_volume, shortfall_threshold_pct on public.transactions
  for each row execute function private.reassess_after_plan_change();
