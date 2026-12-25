# Prudent Monitoring

MVP for the Ark Capital product engineering assessment. Prudent monitors financed commodity transactions independently: investees own the records, Prudent collects and verifies them, and investors have contractual read access.

Priorities, in order: working end-to-end workflow, data integrity and security, commercial usefulness, UX. Prefer simple and finished over elaborate.

## Stack

- Next.js (App Router, TypeScript strict), deployed on Vercel at https://ark.femiajanaku.com from `main`. Share this address, not the `vercel.app` one, which times out on Airtel Nigeria.
- Supabase: Postgres, Auth, Storage, RLS
- Docker is not installed on the dev machine, so there is no local Supabase stack. Tests use PGlite; running the app needs a hosted project.
- This Next.js version differs from older ones (for example `src/proxy.ts` replaces middleware). Read `AGENTS.md` and the guides in `node_modules/next/dist/docs/` before using an API.
- `cacheComponents` is off on purpose: every page is per-user.

## Commands

- `npm run dev`, `npm run build`, `npm run lint`, `npm run typecheck`
- `npm test`: all tests. One file: `npx vitest run tests/db/access.test.ts`
- `npm run seed:users`, then `supabase/seed.sql`: demo data on a hosted project. Both have been run on `ark_db`. Do not run the seed there again; use "Reset demo data" on the Prudent overview.
- Hosted changes: `npx supabase migration new <name>`, then `npx supabase db push --remote --dry-run`. Say what will change and get the user's OK before pushing. Settings go in `supabase/config.jsonc` and are applied with `npx supabase config push`.

## Layout

- `supabase/migrations/`: 1 schema, 2 views, 3 workflow functions and guards, 4 RLS and grants, 5 evidence storage, 6 re-check of alerts when the plan changes, 7 two-person verification, 8 market prices and the price alert, 9 demo data and reset. Never edit a migration that is applied to the hosted project. Add a new one instead.
- `src/lib/auth.ts`: `requireRole(role)`. Call it in every portal page and server action.
- `src/lib/supabase/server.ts`: client that acts as the signed-in user. `client.ts` is only for evidence uploads.
- `src/lib/supabase/admin.ts`: bypasses RLS. Only for the price job and the demo reset.
- `src/lib/market.ts` parses each source and is tested; `prices.ts` fetches and stores. `/api/prices/refresh` runs daily through `vercel.json` and needs `CRON_SECRET`.
- `src/lib/demo.ts`: demo mode is on when `SEED_PASSWORD` is set on the server. The reset also needs a row in `private.demo_environment`.
- `src/lib/action.ts`: `staffAction(schema, form, run)` wraps every Prudent write with the role check, validation, error text and refresh
- `src/lib/query.ts`: `read(query)` for every load, so a failed query never looks like an empty list
- `src/components/`: shared UI. Use `ActionForm` for forms, because it keeps typed values when the server rejects them.
- `src/lib/records.ts`: loaders shared by every portal. They take no role, because RLS decides what comes back.
- `src/app/prudent/`: Prudent portal, with its writes in `actions.ts`
- `src/app/investor/`, `src/app/investee/`: thin routes over the read-only views in `src/components/client/`. Neither has any server action except sign-out.
- `src/app/evidence/[id]`: opens evidence for any role through a 60-second signed link
- `src/components/market-price.tsx`: every price display, with its source, time and labels
- `tests/db/harness.ts`: seeded database, with `as(user, sql)` to query as a demo user

A new table needs RLS enabled, a read policy, explicit grants, an audit trigger, and an entry in the access test. A new function needs `revoke all ... from public, anon, authenticated` before any grant.

## Stay on the plan

`PLAN.md` sets the order of work. Start from its first unfinished step, tick items only once their check passes, and do not build anything it does not list without asking.

## Keep the docs current

After each significant change (schema, access rule, dependency, integration, scope cut), update in the same piece of work:

- `CASESTUDY.md`: the decision, the reason, the trade-off, and any new limitation
- `TECHNICAL.md`: the short document for reviewers. Keep it to what the brief asks for.
- `CLAUDE.md`: any rule, command or structure that changed

Never invent working hours, test results or AI contributions in `CASESTUDY.md`. The user supplies the hours.

## Rules that must hold

1. **RLS is the security boundary.** Every table in an exposed schema has RLS enabled. UI and route checks are additional.
2. **Investors and investees never write.** Only `prudent` users and trusted server jobs change data.
3. **Investor access comes only from an agreement**: investor -> `investment_agreements` -> `transaction_funding` -> `transactions` -> child records. Do not add a sharing flag or any other access path.
4. **Drafts are invisible to clients and excluded from metrics.** `draft` and `verified` are both unpublished.
5. **Published versions are immutable.** An amendment is a new version with a reason. Publishing it marks the old one `superseded`.
6. **Money records are append-only.** Correct a repayment with a reversal row.
7. **Derived figures are calculated, never stored or hardcoded**: exposure, outstanding principal, shortfall, progress, margin. An alert may store the measured value that triggered it, as evidence.
8. **Every displayed price shows** value, currency, unit, source and observed time. Label stale, manual and simulated prices. Never pass simulated data off as live.
9. **The service role key stays on the server**, for scheduled jobs, seeding and account administration only. User requests use the user's session so RLS applies.
10. **Fictional business and personal data only.**

## Roles

`prudent`, `investor`, `investee`. Each client user belongs to one organisation. Prudent has a single staff role, but whoever created or changed a report version cannot verify it (`private.worked_on_version`). Anyone on staff may publish a verified report.

## Data model

| Table | Purpose |
|---|---|
| `organisations` | Investor or investee |
| `profiles` | Auth user, role, organisation (null for Prudent) |
| `investment_agreements` | Investor, investee, status `draft`/`active`/`ended`, effective and end dates, who ended it and why |
| `commodities` | Name and standard unit |
| `transactions` | Owning investee, commodity, activity, expected volume, prices, dates, status, alert thresholds |
| `transaction_funding` | Transaction, agreement, principal, deployment date, optional fixed return amount and due date |
| `milestones` | Transaction, title, due date, target |
| `repayments` | Funding, type `principal`/`return`, amount, date, reversal reference |
| `monitoring_reports` | Transaction, period |
| `report_versions` | Version number, state `draft`/`verified`/`published`/`superseded`, verified volume, findings, amendment reason, actor and time for each step |
| `report_milestone_results` | Version, milestone, result |
| `evidence` | Version, type, private Storage path, checksum |
| `risk_alerts` | Transaction, rule, severity, measured value, threshold, source version, status |
| `recommendations` | Transaction, optional alert, action, responsible party, due date, status |
| `price_feeds` | Commodity, provider, symbol, unit conversion, kind `live`/`manual`/`simulated`, maximum age, whether it is comparable with the plan |
| `price_observations` | Feed, price, currency, unit, observed and fetched times |
| `fx_rates` | Pair, rate, source, time |
| `audit_log` | Actor, action, record, before, after, time |

Integrity rules:

- A composite foreign key ensures that a funding row's agreement and transaction have the same investee.
- A transaction can have several funding rows. Investors see only their own funding and repayments.
- Reject principal repayments above the outstanding principal.
- An agreement can end only when all principal under it is repaid, and only Prudent can end it.
- Report state changes, repayments and ending an agreement go through database functions, so the change, its alerts and its audit entry commit together.
- Views that clients can read use `security_invoker = true`.

## Access

| Table | Prudent | Investor (read only) | Investee (read only) |
|---|---|---|---|
| `organisations` | Read, create, update | Self and funded investees | Self and its investors |
| `profiles` | Read; created with the service role | Self | Self |
| `investment_agreements` | Read, create draft; functions activate and end | Own | On its business |
| `transactions`, `milestones` | Read, create, update | Funded | Own |
| `transaction_funding` | Read, create | Own share | Own transactions |
| `repayments` | Read; functions record and reverse | Own share | Own transactions |
| `monitoring_reports` | Read, create | Funded, once published | Own, once published |
| `report_versions` | Read, edit drafts; functions change state | Funded, published or superseded | Own, published or superseded |
| `report_milestone_results`, `evidence` | Read; write while draft | Same as version | Same as version |
| `risk_alerts` | Read, raise manual alerts; function sets status; system creates the rest | Funded | Own |
| `recommendations` | Read, create, update | Funded | Own |
| `commodities`, `price_feeds` | Read, create, update | All | All |
| `price_observations`, `fx_rates` | Read, add manual quotes; server job writes | All | All |
| `audit_log` | Read; triggers write | None | None |

Anonymous users have no access. Storage policies follow `evidence`.

**After an agreement ends**, the investor keeps read-only access to records published or created up to the end time, and sees nothing newer. Draft agreements grant no access. Pick an investor's current report by the highest version they can see, not by `state = 'published'`, because a version may be superseded after their access ended.

## Calculations

- Outstanding principal = principal funded - principal repayments, net of reversals
- Exposure = sum of outstanding principal. Returns never affect it.
- Outstanding obligation = outstanding principal + unpaid agreed return
- Verified volume is cumulative. The published report with the latest observation date sets it.
- An alert row is never rewritten. If the measurement changes, resolve it and raise a new one. A price alert is replaced only when its severity or threshold changes.
- Price drop % = (projected selling - market) / projected selling. Alert at or above the transaction's price threshold. Simulated, stale and non-comparable prices never change an alert.
- Margin % = (market - procurement) / market, before other costs
- Shortfall % = (expected - verified) / expected, never below zero. Alert when it is at or above the transaction's threshold (default 10%).

Seed data must produce these through the calculations: Investor A exposure NGN 130m, Investor B NGN 50m, Alpha outstanding NGN 80m with a 20% shortfall alert.

## Market data

- Soybeans: Yahoo Finance `ZS=F` (US cents per bushel, unofficial endpoint), with FRED `PSOYBUSDM` (USD per tonne, monthly) as second source through its API, which needs `FRED_API_KEY` and the notice in `market-price.tsx`
- Lithium: Yahoo `LTH=F` is refined hydroxide and usually stale. It is shown for direction only and never compared with Meridian's ore, which uses a labelled simulation.
- Sesame: no free API found, so a labelled simulation. A manual quote with a cited source takes over when staff add one.
- FX: `open.er-api.com` for USD/NGN

Fetch on the server, store observations, and serve pages from the database. A failed fetch keeps the last price and marks it stale.

## Tests that matter

- Calculations and alert thresholds, including exactly at the threshold
- RLS for each role: Investor A cannot see Investor B, investees cannot see each other, clients cannot write
- Draft -> verify -> publish -> alert, then amendment
- Repayment, reversal and overpayment rejection
- Access before and after an agreement ends

## Out of scope

Email and push alerts, PDF export, advanced analytics, wide commodity coverage, instalment schedules, a full browser test suite.
