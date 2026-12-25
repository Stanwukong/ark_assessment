# Prudent Monitoring: case study

**Status, 24 December 2026:** the database, access rules, sign-in and all three portals are written. The database rules pass automated tests. The brief's eight-step workflow has been completed in a browser as Prudent staff, using a local stand-in for Supabase. In the same setup, Investor B was refused Investor A's records both in the app and through the API. The app has since run against the hosted Supabase project, where sign-in, evidence files and report publishing worked, and the same access checks passed with real logins. It is live at https://ark.femiajanaku.com, where sign-in, evidence download, session renewal and the access checks also passed. Market prices, one-click demo sign-in and a demo reset are also live. On 25 December, reporting, the alert update, a repayment and the refusal of Investor B all passed there. All eight steps of the brief passed the same day on a local copy of the same code.

## The problem

Investors who finance commodity trades need to know whether the trade is going to plan. Prudent provides that view independently. Three parties have different rights over the same records:

- **Investees** own the records but cannot verify them or withdraw an investor's access.
- **Prudent** collects, verifies and publishes them.
- **Investors** can read them because an investment agreement says so.

Most of the design follows from keeping those rights separate.

## Stack

| Part | Choice | Reason |
|---|---|---|
| Web application | Next.js App Router, TypeScript | Interface and server code in one project |
| Data, login and files | Supabase | Postgres, authentication and storage share one set of access rules |
| Hosting | Vercel | Direct deployment for Next.js |

## Decisions

### 1. Investor access comes from an agreement
An investor reaches a transaction only through an investment agreement that funds it. There is no sharing switch, so an investee has nothing to turn off.

**Trade-off:** access checks cross several tables, so they need careful indexing and testing.

### 2. The database enforces access
Postgres row-level security decides what each user can read. Investors and investees cannot write to any table. A mistake in a page should therefore not expose another party's data.

**Trade-off:** the access rules need their own tests.

### 3. Several investors can fund one transaction
The sample data has one investor per transaction, but shared funding is common in trade finance. Principal and repayments belong to each investor's funding record, and investors see only their own share.

**Trade-off:** one extra table now, in place of a later migration of financial records.

### 4. Ended agreements keep their history
When an agreement ends, the investor can still read records up to that date, but nothing newer. Only Prudent can end an agreement, and only after the principal is fully repaid.

**Trade-off:** access rules must compare dates as well as relationships.

### 5. Returns are tracked separately from principal
Funding can carry a fixed agreed return and due date, and each repayment is marked as principal or return. Investees see their full obligation, while exposure remains principal only.

**Trade-off:** there are no instalment schedules in the MVP.

### 6. Whoever works on a report cannot verify it
The first version let one person draft, verify and publish, because the brief does not ask for two. We changed that on 24 December: Prudent's value rests on independent checking. The database refuses verification by anyone who created the version or changed its findings, milestones or evidence. It works this out from the audit log.

**Trade-off:** testing the workflow takes two staff logins. Anyone on staff can still publish once a report is verified.

### 7. Published reports are never edited
An amendment creates a new version with a reason. The earlier version stays readable and is marked as superseded. Drafts and verified but unpublished reports do not affect any client-facing figure.

### 8. Figures are calculated from source records
Exposure, shortfall, progress and margin are not stored. Repayments are never edited, and mistakes are corrected with a reversal.

### 9. Workflow steps run inside the database
Publishing a report, replacing the old version, updating the alert and writing the audit entry happen in one database transaction, so a failure cannot leave them half done. Even Prudent staff cannot skip a step by editing a table directly.

**Trade-off:** business logic is split between SQL and TypeScript.

### 10. Tests run on a real Postgres engine without a server
The tests apply the actual migrations and demo data to PGlite, an in-memory Postgres. They sign in as each party and check what it can see and change.

**Trade-off:** Supabase's own login and storage services are replaced by small stand-ins, so those were checked separately on the hosted project. An investor could download evidence for a transaction they fund, and another investor was refused, both in the app and directly from storage.

### 11. Evidence goes straight from the browser to storage
Files can be up to 10 MB, more than a server action accepts by default, so they skip the web server. Access rules on the storage bucket check each upload, and files open through links that expire after 60 seconds.

**Trade-off:** the browser calculates each file's fingerprint. It shows whether a file changed after upload, but the server does not check it independently.

### 12. An outage is not treated as a sign-out
Browser testing showed that a brief connection failure sent signed-in users to the login page. They now see a page that lets them try again.

### 13. Investor and investee portals share one set of screens
Both read the same records, and the database decides which ones each user gets. The screens contain no filtering by company, so there is no filter to forget.

**Trade-off:** a mistake in the database rules would affect both portals, which is why those rules carry most of the tests.

### 14. Public sign-up is turned off
Prudent creates every account, so the hosted project refuses new registrations. The setting is kept in the repository with the migrations.

**Trade-off:** each new client needs an account created by an administrator.

### 15. The live site uses its own domain
The default `vercel.app` address timed out on an Airtel connection in Nigeria, although the application itself was running. Prudent's users are likely to be on Nigerian networks, so the site uses a custom domain, which Vercel serves from addresses that connection can reach.

**Trade-off:** it has been tested on Airtel only, not on other Nigerian networks.

### 16. A price shows where it came from, and unlike products are not compared
Each price shows its source, unit, time and exchange rate, and carries a label if it is manual, simulated or stale. If a source fails, the last price stays and becomes stale with age. The free lithium source quotes refined hydroxide, while Meridian sells ore worth about a tenth as much. It is shown for market direction only and never set against Meridian's plan.

**Trade-off:** sesame and lithium ore have no free source, so they use labelled simulated prices until staff enter a cited one. Simulated and stale prices never raise an alert.

### 17. Price alerts do not change every day
An alert is raised when the market price falls below the projected selling price by the transaction's threshold. It then stays until its severity or threshold changes, or the price recovers. Replacing it on every daily movement would bury the investor in near-identical alerts.

**Trade-off:** the figure in the alert is the one that raised it. The current figure is on the transaction page.

### 18. The demo can be tried in one click and reset
Reviewers can sign in as any party without a password, and staff can restore the original records. The reset clears the audit log, which nothing else can do, so it works only in a database marked as a demo and only through the server's own key.

**Trade-off:** anyone with the link can change the demo data, and a reset affects everyone using it.

## External data

Sources were checked on 24 December 2026.

| Data | Source | Finding |
|---|---|---|
| Soybeans | Yahoo Finance futures, `ZS=F` | Working, but an unofficial endpoint |
| Soybeans, second source | FRED, `PSOYBUSDM` | Working, monthly, latest value for November 2026 |
| Lithium | Yahoo Finance futures, `LTH=F` | Responds, but the last trade was in mid-November 2026 |
| Sesame | No free API found | Manual quote with a cited source, or labelled simulated data |
| USD to NGN | open.er-api.com | Working, updated daily |

Prices refresh daily, and staff can refresh them on demand.

## Assumptions

- Each client user belongs to one organisation, and Prudent creates all accounts.
- Investments are in naira. Market prices keep their original currency and are converted at a dated exchange rate.
- Verified volume is cumulative, so the latest published report sets the current figure.
- An alert is raised when a shortfall is at or above the threshold.
- Investees, like investors, see only published reports.
- Details missing from the sample data are fictional. This includes plan prices, dates, milestones, agreed returns, and volumes for Horizon (72 of 75 tonnes) and Meridian (38 of 40 tonnes). Horizon also has an unpublished recheck of 63 tonnes, so an alert can be triggered live.

## Known limitations

- Futures prices are international benchmarks, not Nigerian local prices.
- Sesame and lithium ore have no automated live price.
- The monthly soybean price did not load from Vercel through FRED's public download. The app now uses FRED's official API, which has not been confirmed on the live site.
- The monthly soybean series comes from the IMF, and Yahoo's endpoint is unofficial, so both need permission before commercial use.
- Alerts appear in the application only, not by email.
- Staff cannot create logins in the portal yet, so a newly added investor or investee has no account.
- Funding cannot be edited once recorded, and the portal cannot add an investor to an existing transaction.
- Shortfall compares verified volume with the full expected volume, as in the brief. A report published early in a transaction can therefore raise an alert even if procurement is on schedule.
- After an agreement ends, later reports, alerts and milestones are hidden from the investor. Changes to the transaction's own details, such as its status, remain visible.

## Before production

- License a commercial price feed
- Add email alerts and repayment schedules

## Use of AI

- **Claude Code:** analysed the brief, proposed the data model and access rules, tested candidate price sources, wrote the migrations, tests, sign-in code and portals, checked the workflow in a browser, and drafted this document. The candidate chose the stack and decided questions 3 to 6 above.

## Working hours

To be recorded by the candidate.
