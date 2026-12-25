# Prudent Monitoring: technical document

**Live application:** https://ark.femiajanaku.com

Prudent monitors financed commodity trades. Investees own the records, Prudent collects and verifies them, and investors can read them because an investment agreement says so. All businesses and records in the demo are fictional.

**To try it:** the login page has a button for each demo user. Sign in as the Prudent analyst and publish "Warehouse quality recheck". This raises a 16% shortfall alert that Investor A and Horizon can see and Investor B cannot. "Reset demo data" on the Prudent overview restores the original records.

## Technology and architecture

| Part | Choice |
|---|---|
| Web application | Next.js (App Router) and TypeScript, on Vercel |
| Database, login and files | Supabase: Postgres, Auth and Storage |
| Tests | Vitest, with the real migrations running on an in-memory Postgres |

- **Access is enforced in the database.** Row-level security decides what each user can read, so a mistake in a page should not expose another company's records. Investors and investees cannot write to any table.
- **Workflow steps are database transactions.** Publishing a report, replacing the old version, updating the alert and writing the audit entry succeed or fail together.
- **Figures are calculated from source records.** Exposure, shortfall and margin are never stored or typed in.
- **The investor and investee portals share the same read-only screens.** They contain no filtering by company, because the database has already applied it.

## External data

| Data | Source | Use |
|---|---|---|
| Soybeans | Yahoo Finance, CBOT futures | Main price, compared with the transaction's plan |
| Soybeans | FRED, monthly IMF average | Second source |
| Lithium | Yahoo Finance, lithium hydroxide futures | Market direction only, because Meridian sells ore and not refined hydroxide |
| Sesame, lithium ore | Simulated, or entered by staff with a source | No free source was found |
| USD to NGN | ExchangeRate-API | Converts prices to naira |

A daily job stores prices, and staff can also refresh them on demand. Each price shows its currency, unit, source and time. If a source fails, the last price stays and is marked stale with age. Simulated prices are labelled and never raise an alert.

## Key decisions and trade-offs

| Decision | Why | Cost |
|---|---|---|
| Investor access comes only from an agreement that funds the transaction | An investee has no sharing switch to turn off | Access checks cross several tables |
| Whoever worked on a report cannot verify it | Prudent's value rests on independent checking | Needs two staff members |
| Published reports are never edited; an amendment is a new version with a reason | Investors can trace every change | More versions to display |
| Repayments are corrected by a reversal, never edited | The money history stays complete | Two rows for one mistake |
| After an agreement ends, the investor keeps earlier records and sees nothing newer | Respects both the contract and the investee's ownership | Rules must compare dates |
| Several investors can fund one transaction, each seeing only their own share | Common in trade finance, and costly to add later | One more table |
| The site uses its own domain | The default Vercel address timed out on Airtel in Nigeria | Tested on Airtel only |

[CASESTUDY.md](CASESTUDY.md) records every decision and assumption.

## Testing

- **40 automated tests** cover access for each role, the report workflow, repayments, price conversion and alert thresholds.
- **Browser checks on the live site** covered all three portals at phone width, evidence upload, publishing, a repayment and session renewal. They also tried to reach other companies' records through pages, the API and file storage.
- **All eight steps of the brief's workflow** passed in a browser on a local copy of the same code. Creating a transaction and adding a recommendation have not been checked separately on the live site.

## Use of AI

Claude Code was used throughout. It analysed the brief, proposed the data model and access rules, wrote the code, migrations and tests, ran the browser checks, and drafted this document.

The candidate chose the stack and decided the main business rules: shared funding, access after an agreement ends, returns tracked separately from principal, and two-person verification. The candidate also approved each change to the hosted database.

Testing caught real mistakes, including a price alert raised and cleared within one refresh, and signed-in users sent to the login page during a brief connection failure. Both were fixed.

## Working hours

**[Candidate to complete]**

## Known limitations

- Alerts appear in the application only, not by email.
- Staff cannot create logins in the portal, so a new client has no account until an administrator adds one.
- The portal cannot add an investor to an existing transaction or edit funding once recorded.
- A report published early can raise a shortfall alert even when procurement is on schedule, because volume is compared with the full expected amount.
- Futures prices are international benchmarks, not Nigerian local prices.
- Estimated margin leaves out transport, storage and other costs.
- The monthly FRED price has not yet loaded on the live site.
- The demo is open to anyone with the link, and a reset affects everyone using it.

## Before production

1. Turn off demo mode and use a separate database from the demo.
2. License a commercial price feed. Yahoo's endpoint is unofficial, and the IMF series needs the owner's permission.
3. Add account management, multi-factor sign-in for staff, and separate roles for preparing and approving reports.
4. Add email alerts and repayment schedules.
5. Scan uploaded files for malware, and check their fingerprints on the server.
6. Add error monitoring, tested backups, and automated checks on every code change.
