-- Demonstration data as a function, so the demo can be reset from the portal.
-- Both functions refuse to run unless this database is marked as a demo.

create table private.demo_environment (only_row boolean primary key default true check (only_row));

-- Acts as one of the demo staff, so that two different people prepare and verify.
create function private.demo_act_as(p_email text) returns void
language sql security definer set search_path = '' as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true)
$$;

-- It uses the same functions as the app, so the 20% alert is generated, not inserted.
create function private.load_demo_data() returns void
language plpgsql security definer set search_path = '' as $$
declare
  staff uuid := (select id from auth.users where email = 'staff@prudent.example');
  reviewer uuid := (select id from auth.users where email = 'reviewer@prudent.example');
  investor_a uuid; investor_b uuid; alpha uuid; horizon uuid; meridian uuid;
  sesame uuid; soybeans uuid; lithium uuid;
  agr_a_alpha uuid; agr_a_horizon uuid; agr_b_meridian uuid;
  tx uuid; ver uuid;
begin
  if not exists (select 1 from private.demo_environment) then
    raise exception 'This is not a demo environment';
  end if;
  if staff is null or reviewer is null then
    raise exception 'Create the demo users first (npm run seed:users)';
  end if;
  insert into public.profiles (id, role, full_name) values
    (staff, 'prudent', 'Prudent Analyst'), (reviewer, 'prudent', 'Prudent Reviewer');
  perform private.demo_act_as('staff@prudent.example');

  insert into public.organisations (kind, name, sector) values ('investor', 'Investor A', 'Asset management') returning id into investor_a;
  insert into public.organisations (kind, name, sector) values ('investor', 'Investor B', 'Private credit') returning id into investor_b;
  insert into public.organisations (kind, name, sector) values ('investee', 'Alpha Commodities', 'Agriculture') returning id into alpha;
  insert into public.organisations (kind, name, sector) values ('investee', 'Horizon Trading', 'Commodities trading') returning id into horizon;
  insert into public.organisations (kind, name, sector) values ('investee', 'Meridian Minerals', 'Mining') returning id into meridian;

  insert into public.profiles (id, role, organisation_id, full_name)
  select u.id, x.role::public.user_role, x.org, x.full_name
  from (values
    ('investor.a@prudent.example', 'investor', investor_a, 'Investor A User'),
    ('investor.b@prudent.example', 'investor', investor_b, 'Investor B User'),
    ('alpha@prudent.example', 'investee', alpha, 'Alpha User'),
    ('horizon@prudent.example', 'investee', horizon, 'Horizon User'),
    ('meridian@prudent.example', 'investee', meridian, 'Meridian User')
  ) as x(email, role, org, full_name)
  join auth.users u on u.email = x.email;

  insert into public.commodities (name) values ('Sesame')
    on conflict (name) do update set unit = excluded.unit returning id into sesame;
  insert into public.commodities (name) values ('Soybeans')
    on conflict (name) do update set unit = excluded.unit returning id into soybeans;
  insert into public.commodities (name) values ('Lithium')
    on conflict (name) do update set unit = excluded.unit returning id into lithium;

  -- Prices are kept when the demo is reset, so only missing feeds are added.
  insert into public.price_feeds
    (commodity_id, kind, provider, symbol, label, source_url, currency, raw_unit, unit_factor,
     max_age_hours, priority, is_comparable, note)
  values
    (soybeans, 'live', 'Yahoo Finance', 'ZS=F', 'CBOT soybean futures',
     'https://finance.yahoo.com/quote/ZS%3DF/', 'USD', 'US cents per bushel', 0.36743710, 96, 1, true,
     'An international benchmark, not a Nigerian local price.'),
    (soybeans, 'live', 'FRED', 'PSOYBUSDM', 'IMF global soybean price, monthly average',
     'https://fred.stlouisfed.org/series/PSOYBUSDM', 'USD', 'US dollars per tonne', 1, 1800, 3, true,
     'Published monthly, about a month behind.'),
    (lithium, 'live', 'Yahoo Finance', 'LTH=F', 'COMEX lithium hydroxide futures',
     'https://finance.yahoo.com/quote/LTH%3DF/', 'USD', 'US dollars per kilogram', 1000, 96, 1, false,
     'Refined lithium hydroxide, worth far more than ore. Shown for market direction only.'),
    (lithium, 'simulated', 'Simulation', 'LITHIUM-ORE', 'Simulated lithium-bearing ore price',
     null, 'NGN', 'naira per tonne', 1, 48, 9, true, 'No free price source exists for this ore.'),
    (sesame, 'simulated', 'Simulation', 'SESAME', 'Simulated sesame seed price',
     null, 'NGN', 'naira per tonne', 1, 48, 9, true, 'No free price source exists for sesame.')
  on conflict (commodity_id, provider, symbol) do nothing;

  insert into public.investment_agreements (reference, investor_id, investee_id, effective_from, contract_end_on)
  values ('AGR-001', investor_a, alpha, '2026-09-01', '2027-08-31') returning id into agr_a_alpha;
  insert into public.investment_agreements (reference, investor_id, investee_id, effective_from, contract_end_on)
  values ('AGR-002', investor_a, horizon, '2026-10-01', '2027-09-30') returning id into agr_a_horizon;
  insert into public.investment_agreements (reference, investor_id, investee_id, effective_from, contract_end_on)
  values ('AGR-003', investor_b, meridian, '2026-09-15', '2027-09-14') returning id into agr_b_meridian;
  perform public.activate_agreement(agr_a_alpha);
  perform public.activate_agreement(agr_a_horizon);
  perform public.activate_agreement(agr_b_meridian);

  -- Alpha: 80 of 100 tonnes, NGN 20m of 100m repaid
  tx := public.create_transaction(
    jsonb_build_object('reference', 'TXN-001', 'investee_id', alpha, 'commodity_id', sesame,
      'title', 'Sesame procurement and export', 'activity', 'Procure, clean and export sesame seed',
      'expected_volume', 100, 'procurement_price', 950000, 'projected_selling_price', 1250000,
      'starts_on', '2026-09-07', 'ends_on', '2027-03-31', 'shortfall_threshold_pct', 10),
    jsonb_build_array(jsonb_build_object('agreement_id', agr_a_alpha, 'principal', 100000000,
      'agreed_return', 12000000, 'deployed_on', '2026-09-07', 'due_on', '2027-03-31')),
    '[{"title":"Suppliers contracted","due_on":"2026-09-30"},
      {"title":"Procurement complete","due_on":"2026-11-30","target_volume":100},
      {"title":"Goods exported","due_on":"2027-01-31"},
      {"title":"Buyer payment received","due_on":"2027-03-15"}]');
  perform public.record_repayment((select id from public.transaction_funding where transaction_id = tx),
    'principal', 20000000, '2026-11-20', 'RCPT-001');
  ver := public.create_report(tx, 'November procurement inspection', '2026-11-01', '2026-11-30', '2026-12-02', 80,
    'Warehouse count confirms 80 tonnes received. Two suppliers have not completed delivery.');
  insert into public.report_milestone_results (version_id, milestone_id, transaction_id, status)
  select ver, id, tx, (case title when 'Suppliers contracted' then 'achieved' else 'in_progress' end)::public.milestone_status
  from public.milestones where transaction_id = tx and title in ('Suppliers contracted', 'Procurement complete');
  insert into public.evidence (version_id, kind, file_name, storage_path, mime_type, size_bytes, sha256)
  values (ver, 'inspection_report', 'alpha-warehouse-count.pdf', 'demo/alpha-warehouse-count.pdf', 'application/pdf', 1162,
    '5aab3e9a068bf3a68adb2a52bbed41da1e6f8678ebd1ab971aaf9cd48b283e6d');
  perform private.demo_act_as('reviewer@prudent.example');
  perform public.verify_report(ver);
  perform public.publish_report(ver);
  perform private.demo_act_as('staff@prudent.example');
  insert into public.recommendations (transaction_id, alert_id, title, action, responsible_party, due_on)
  select tx, id, 'Secure the remaining 20 tonnes',
    'Agree delivery dates with the two outstanding suppliers, or contract replacements.', 'investee', '2027-01-15'
  from public.risk_alerts where transaction_id = tx;

  -- Horizon: within threshold, nothing repaid
  tx := public.create_transaction(
    jsonb_build_object('reference', 'TXN-002', 'investee_id', horizon, 'commodity_id', soybeans,
      'title', 'Soybean aggregation', 'activity', 'Buy soybeans from growers and sell to processors',
      'expected_volume', 75, 'procurement_price', 620000, 'projected_selling_price', 720000,
      'starts_on', '2026-10-05', 'ends_on', '2027-04-30'),
    jsonb_build_array(jsonb_build_object('agreement_id', agr_a_horizon, 'principal', 50000000,
      'agreed_return', 5000000, 'deployed_on', '2026-10-05', 'due_on', '2027-04-30')),
    '[{"title":"Growers contracted","due_on":"2026-10-31"},
      {"title":"Aggregation complete","due_on":"2026-12-15","target_volume":75},
      {"title":"Sale to processors","due_on":"2027-03-31"}]');
  ver := public.create_report(tx, 'December stock count', '2026-12-01', '2026-12-15', '2026-12-16', 72,
    'Stock count confirms 72 tonnes in two warehouses. Quality is within specification.');
  insert into public.report_milestone_results (version_id, milestone_id, transaction_id, status)
  select ver, id, tx, 'achieved' from public.milestones where transaction_id = tx and title = 'Growers contracted';
  perform private.demo_act_as('reviewer@prudent.example');
  perform public.verify_report(ver);
  perform public.publish_report(ver);
  perform private.demo_act_as('staff@prudent.example');

  -- A second Horizon report, verified but not published. Publishing it live raises a 16% alert.
  ver := public.create_report(tx, 'Warehouse quality recheck', '2026-12-16', '2026-12-22', '2026-12-22', 63,
    'Moisture tests rejected 9 of the 72 tonnes counted on 16 December. 63 tonnes remain acceptable.');
  insert into public.report_milestone_results (version_id, milestone_id, transaction_id, status, note)
  select ver, id, tx, 'in_progress', 'Replacement stock needed' from public.milestones
  where transaction_id = tx and title = 'Aggregation complete';
  perform private.demo_act_as('reviewer@prudent.example');
  perform public.verify_report(ver);
  perform private.demo_act_as('staff@prudent.example');

  -- Meridian: within threshold, NGN 10m of 60m repaid
  tx := public.create_transaction(
    jsonb_build_object('reference', 'TXN-003', 'investee_id', meridian, 'commodity_id', lithium,
      'title', 'Lithium ore supply', 'activity', 'Mine, sort and deliver lithium-bearing ore',
      'expected_volume', 40, 'procurement_price', 1400000, 'projected_selling_price', 1750000,
      'starts_on', '2026-09-21', 'ends_on', '2027-05-31'),
    jsonb_build_array(jsonb_build_object('agreement_id', agr_b_meridian, 'principal', 60000000,
      'agreed_return', 7500000, 'deployed_on', '2026-09-21', 'due_on', '2027-05-31')),
    '[{"title":"Site inspection passed","due_on":"2026-10-15"},
      {"title":"Extraction complete","due_on":"2026-12-10","target_volume":40},
      {"title":"Ore delivered","due_on":"2027-02-28"}]');
  perform public.record_repayment((select id from public.transaction_funding where transaction_id = tx),
    'principal', 10000000, '2026-12-01', 'RCPT-002');
  ver := public.create_report(tx, 'December extraction review', '2026-11-15', '2026-12-10', '2026-12-11', 38,
    'Weighbridge records support 38 tonnes extracted and sorted.');
  insert into public.report_milestone_results (version_id, milestone_id, transaction_id, status)
  select ver, id, tx, 'achieved' from public.milestones where transaction_id = tx and title = 'Site inspection passed';
  insert into public.evidence (version_id, kind, file_name, storage_path, mime_type, size_bytes, sha256)
  values (ver, 'inspection_report', 'meridian-weighbridge-summary.pdf', 'demo/meridian-weighbridge-summary.pdf', 'application/pdf', 1115,
    '867cefb0392a3aca1a2a45874b1f09889b79c209b9ba2e30e34426f4226a0f07');
  perform private.demo_act_as('reviewer@prudent.example');
  perform public.verify_report(ver);
  perform public.publish_report(ver);
  perform private.demo_act_as('staff@prudent.example');
end $$;

-- Removes every business record, including the audit log, then loads the demo again.
-- Truncating is what gets past the append-only guards, hence the demo check.
create function public.reset_demo_data() returns void
language plpgsql security definer set search_path = '' as $$
declare
  claims text := current_setting('request.jwt.claims', true);
begin
  if not exists (select 1 from private.demo_environment) then
    raise exception 'This is not a demo environment';
  end if;
  truncate public.audit_log, public.recommendations, public.risk_alerts, public.evidence,
    public.report_milestone_results, public.report_versions, public.monitoring_reports,
    public.repayments, public.milestones, public.transaction_funding, public.transactions,
    public.investment_agreements, public.profiles, public.organisations;
  -- Market prices stay, apart from anything entered by hand.
  delete from public.price_observations o using public.price_feeds f
  where f.id = o.feed_id and f.kind = 'manual';
  delete from public.price_feeds where kind = 'manual';
  delete from public.commodities c
  where c.name not in ('Sesame', 'Soybeans', 'Lithium')
    and not exists (select 1 from public.price_feeds f where f.commodity_id = c.id);
  perform private.load_demo_data();
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);
end $$;

revoke all on function private.demo_act_as(text), private.load_demo_data(), public.reset_demo_data()
  from public, anon, authenticated;
grant execute on function public.reset_demo_data() to service_role;
