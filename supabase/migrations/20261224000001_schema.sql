-- Tables and declarative integrity. Behaviour is in 0002, access in 0003, derived figures in 0004.

create schema if not exists private;

create type public.user_role as enum ('prudent', 'investor', 'investee');
create type public.org_kind as enum ('investor', 'investee');
create type public.agreement_status as enum ('draft', 'active', 'ended');
create type public.transaction_status as enum ('planned', 'active', 'completed', 'defaulted');
create type public.repayment_kind as enum ('principal', 'return');
create type public.version_state as enum ('draft', 'verified', 'published', 'superseded');
create type public.milestone_status as enum ('pending', 'in_progress', 'achieved', 'missed');
create type public.evidence_kind as enum ('document', 'photo', 'inspection_report');
create type public.alert_rule as enum
  ('procurement_shortfall', 'adverse_price', 'overdue_obligation', 'missed_milestone', 'manual');
create type public.alert_severity as enum ('low', 'medium', 'high', 'critical');
create type public.alert_status as enum ('open', 'acknowledged', 'resolved');
create type public.recommendation_status as enum ('open', 'in_progress', 'done', 'dismissed');
create type public.feed_kind as enum ('live', 'manual', 'simulated');

-- Business dates are Nigerian dates, whatever the server's time zone.
create function private.today() returns date
language sql stable set search_path = '' as
$$ select (now() at time zone 'Africa/Lagos')::date $$;

-- Parties ------------------------------------------------------------------

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  kind public.org_kind not null,
  name text not null unique check (length(trim(name)) > 0),
  sector text,
  contact_name text,
  contact_email text,
  contact_phone text,
  address text,
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, kind)
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null,
  organisation_id uuid,
  full_name text not null,
  created_at timestamptz not null default now(),
  -- Ties the role to the right kind of organisation through the foreign key below.
  organisation_kind public.org_kind generated always as (
    case role
      when 'investor'::public.user_role then 'investor'::public.org_kind
      when 'investee'::public.user_role then 'investee'::public.org_kind
    end
  ) stored,
  check ((role = 'prudent') = (organisation_id is null)),
  foreign key (organisation_id, organisation_kind) references public.organisations (id, kind)
);
create index on public.profiles (organisation_id);

create table public.investment_agreements (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  investor_id uuid not null,
  investee_id uuid not null,
  status public.agreement_status not null default 'draft',
  effective_from date not null,
  contract_end_on date,
  ended_at timestamptz,
  ended_by uuid references auth.users (id),
  end_reason text,
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  investor_kind public.org_kind generated always as ('investor'::public.org_kind) stored,
  investee_kind public.org_kind generated always as ('investee'::public.org_kind) stored,
  unique (id, investee_id),
  foreign key (investor_id, investor_kind) references public.organisations (id, kind),
  foreign key (investee_id, investee_kind) references public.organisations (id, kind),
  check (contract_end_on is null or contract_end_on >= effective_from),
  check ((status = 'ended') = (ended_at is not null)),
  check (status <> 'ended' or length(trim(end_reason)) > 0)
);
create index on public.investment_agreements (investor_id);
create index on public.investment_agreements (investee_id);

-- Transactions and money ---------------------------------------------------

create table public.commodities (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  unit text not null default 'tonne'
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  investee_id uuid not null,
  commodity_id uuid not null references public.commodities (id),
  title text not null check (length(trim(title)) > 0),
  activity text not null,
  expected_volume numeric(18, 3) not null check (expected_volume > 0),
  -- Naira per commodity unit.
  procurement_price numeric(18, 2) check (procurement_price > 0),
  projected_selling_price numeric(18, 2) check (projected_selling_price > 0),
  starts_on date not null,
  ends_on date not null,
  status public.transaction_status not null default 'active',
  shortfall_threshold_pct numeric(5, 2) not null default 10
    check (shortfall_threshold_pct > 0 and shortfall_threshold_pct <= 100),
  price_drop_threshold_pct numeric(5, 2) not null default 10
    check (price_drop_threshold_pct > 0 and price_drop_threshold_pct <= 100),
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  investee_kind public.org_kind generated always as ('investee'::public.org_kind) stored,
  unique (id, investee_id),
  foreign key (investee_id, investee_kind) references public.organisations (id, kind),
  check (ends_on >= starts_on)
);
create index on public.transactions (investee_id);
create index on public.transactions (commodity_id);

-- The only route by which an investor reaches a transaction.
create table public.transaction_funding (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null,
  agreement_id uuid not null,
  investee_id uuid not null, -- filled by trigger; proves both sides name the same investee
  principal numeric(18, 2) not null check (principal > 0),
  agreed_return numeric(18, 2) not null default 0 check (agreed_return >= 0),
  deployed_on date not null,
  due_on date not null,
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (transaction_id, investee_id) references public.transactions (id, investee_id),
  foreign key (agreement_id, investee_id) references public.investment_agreements (id, investee_id),
  check (due_on >= deployed_on)
);
create index on public.transaction_funding (transaction_id);
create index on public.transaction_funding (agreement_id);

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions (id),
  title text not null check (length(trim(title)) > 0),
  description text,
  due_on date not null,
  target_volume numeric(18, 3) check (target_volume > 0),
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, transaction_id)
);
create index on public.milestones (transaction_id);

-- Append-only. A reversal is a negative row pointing at the original.
create table public.repayments (
  id uuid primary key default gen_random_uuid(),
  funding_id uuid not null references public.transaction_funding (id),
  kind public.repayment_kind not null,
  amount numeric(18, 2) not null,
  paid_on date not null,
  reference text,
  note text,
  reverses_id uuid unique references public.repayments (id),
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  check ((reverses_id is null and amount > 0) or (reverses_id is not null and amount < 0))
);
create index on public.repayments (funding_id);

-- Monitoring ---------------------------------------------------------------

create table public.monitoring_reports (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions (id),
  title text not null check (length(trim(title)) > 0),
  period_start date not null,
  period_end date not null,
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, transaction_id),
  check (period_end >= period_start)
);
create index on public.monitoring_reports (transaction_id);

create table public.report_versions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null,
  transaction_id uuid not null,
  version_no int not null default 1 check (version_no > 0),
  state public.version_state not null default 'draft',
  observed_on date not null,
  actual_volume numeric(18, 3) check (actual_volume >= 0), -- cumulative
  findings text not null default '',
  amendment_reason text,
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  verified_by uuid references auth.users (id),
  verified_at timestamptz,
  published_by uuid references auth.users (id),
  published_at timestamptz,
  superseded_at timestamptz,
  unique (report_id, version_no),
  unique (id, transaction_id),
  foreign key (report_id, transaction_id) references public.monitoring_reports (id, transaction_id),
  check (version_no = 1 or length(trim(coalesce(amendment_reason, ''))) > 0),
  check ((state = 'draft') = (verified_at is null)),
  check ((state in ('published', 'superseded')) = (published_at is not null)),
  check ((state = 'superseded') = (superseded_at is not null))
);
create index on public.report_versions (transaction_id);
create unique index one_open_version_per_report on public.report_versions (report_id)
  where state in ('draft', 'verified');
create unique index one_published_version_per_report on public.report_versions (report_id)
  where state = 'published';

create table public.report_milestone_results (
  version_id uuid not null,
  milestone_id uuid not null,
  transaction_id uuid not null,
  status public.milestone_status not null,
  note text,
  primary key (version_id, milestone_id),
  foreign key (version_id, transaction_id) references public.report_versions (id, transaction_id),
  foreign key (milestone_id, transaction_id) references public.milestones (id, transaction_id)
);
create index on public.report_milestone_results (milestone_id);

create table public.evidence (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.report_versions (id),
  kind public.evidence_kind not null,
  file_name text not null,
  storage_path text not null, -- not unique: an amendment keeps the original file
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  uploaded_by uuid references auth.users (id) default auth.uid(),
  uploaded_at timestamptz not null default now()
);
create index on public.evidence (version_id);
create index on public.evidence (storage_path);

-- Risk ---------------------------------------------------------------------

create table public.risk_alerts (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions (id),
  rule public.alert_rule not null,
  subject_key text not null default '', -- separates alerts of one rule, e.g. by milestone
  severity public.alert_severity not null,
  title text not null,
  message text not null,
  measured_value numeric,
  threshold_value numeric,
  source_version_id uuid references public.report_versions (id),
  status public.alert_status not null default 'open',
  created_by uuid references auth.users (id), -- null when raised by the system
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution_note text,
  unique (id, transaction_id),
  check ((status = 'resolved') = (resolved_at is not null))
);
create index on public.risk_alerts (transaction_id);
create unique index one_live_alert_per_subject
  on public.risk_alerts (transaction_id, rule, subject_key)
  where status <> 'resolved' and rule <> 'manual';

create table public.recommendations (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions (id),
  alert_id uuid,
  title text not null check (length(trim(title)) > 0),
  action text not null,
  responsible_party public.user_role not null,
  due_on date,
  status public.recommendation_status not null default 'open',
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (alert_id, transaction_id) references public.risk_alerts (id, transaction_id)
);
create index on public.recommendations (transaction_id);
create index on public.recommendations (alert_id);

-- Market data --------------------------------------------------------------

create table public.price_feeds (
  id uuid primary key default gen_random_uuid(),
  commodity_id uuid not null references public.commodities (id),
  kind public.feed_kind not null,
  provider text not null,
  symbol text not null,
  label text not null,
  source_url text,
  currency char(3) not null,
  raw_unit text not null,
  -- raw price x factor = price in `currency` per commodity unit
  unit_factor numeric(20, 8) not null default 1 check (unit_factor > 0),
  max_age_hours int not null check (max_age_hours > 0),
  priority int not null default 1, -- lowest is preferred
  is_active boolean not null default true,
  last_attempt_at timestamptz,
  last_error text,
  unique (commodity_id, provider, symbol)
);

create table public.price_observations (
  id bigint generated always as identity primary key,
  feed_id uuid not null references public.price_feeds (id),
  raw_price numeric(20, 6) not null check (raw_price > 0),
  price numeric(20, 6) not null check (price > 0),
  currency char(3) not null,
  unit text not null,
  source_url text,
  observed_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  entered_by uuid references auth.users (id),
  unique (feed_id, observed_at)
);

create table public.fx_rates (
  id bigint generated always as identity primary key,
  base char(3) not null,
  quote char(3) not null,
  rate numeric(20, 8) not null check (rate > 0),
  source text not null,
  observed_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  unique (base, quote, source, observed_at)
);

-- Audit --------------------------------------------------------------------

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid, -- null for system jobs; no foreign key, so history outlives the account
  action text not null,
  table_name text not null,
  record_id text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_log (table_name, record_id);
create index on public.audit_log (created_at desc);
