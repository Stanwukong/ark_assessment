# Plan

**Goal:** a reviewer can sign in, run the whole workflow and fail to break the access rules in about ten minutes.

**Deadline:** 27 December 2026, 8 PM. Target submission: evening of 26 December.

**How to use this:** work on the first unfinished step. If something is not listed here, add it under "Not doing" or swap it for a listed item. Do not simply add it. Tick items only when their check passes.

## Steps

### 1. Foundation: done
- [x] Schema, workflow functions, access rules, audit log
- [x] Demo data matching the brief: ₦130m, ₦50m and Alpha's 20% shortfall alert
- [x] Database tests
- [x] Reports verified by someone who did not work on them

### 2. Portals: done locally
- [x] Prudent portal
- [x] Investor portal
- [x] Investee portal
- [x] Investor B cannot reach Investor A's records in the app or through the API (local stand-in)

### 3. Deploy: done
- [x] Fill in `SUPABASE_SECRET_KEY` and `SEED_PASSWORD`
- [x] Apply migrations and demo data to the hosted project
- [x] Run the app locally against the hosted project: sign-in, evidence upload and download, and access between companies
- [x] Deploy to Vercel, at https://ark.femiajanaku.com
- [x] On the live site: sign-in, evidence download, access between companies, session refresh
- [x] On the live site: evidence upload and the full eight-step workflow

**Done when:** the eight-step workflow passes on the live URL.

### 4. Market prices: live
- [x] Soybeans: one live source with FRED as the monthly benchmark
- [x] USD to NGN from open.er-api.com, with its required attribution link
- [x] Sesame and lithium: manual or simulated entries, labelled, with source and date
- [x] State which lithium product Meridian sells: lithium-bearing ore, kept apart from the refined hydroxide price
- [x] Fresh, stale and unavailable states, with a maximum age for each source
- [x] Prices on each related transaction, against procurement and selling price, with estimated margin
- [x] Adverse price alert using the threshold on the transaction
- [x] Daily refresh and a small history chart
- [ ] Every source, and the scheduled daily refresh, confirmed on the live site
- [x] Tests for unit conversion and failed fetches

**Done when:** every price shows its value, currency, unit, source, date and label, and a failed fetch still shows the last price marked stale.

### 5. Reviewer experience: done
- [x] One-click demo sign-in for each role
- [x] "Reset demo data" button, in the demo environment only
- [x] A verified Horizon report ready to publish, which raises a 16% alert live

### 6. Review
- [ ] Check every requirement in the brief against the live site. Left: creating a transaction and adding a recommendation there. Both pass on a local copy.
- [ ] Give the reviewers access to the private repository
- [x] Try to cross tenant boundaries through pages, API and file links
- [x] Confirm the service key never reaches the browser

### 7. Submit
- [ ] Technical document: drafted in `TECHNICAL.md`, waiting for hours. Including actual hours, use of AI, assumptions and limitations
- [ ] Case study finished
- [ ] Video under five minutes: problem, eight-step workflow, Investor B blocked, trade-offs
- [ ] Submission form
- [ ] Confirm the app and database stay awake during the review period

## If time runs short

Cut in this order: history chart, adverse price alert, reset button. Never cut deployment, one working price feed, the access checks or the video.

## Open decisions

| Question | Current state | Recommendation |
|---|---|---|
| Who writes the case study? | Updated as we build | Candidate edits the final version |

## Not doing

Chat assistant, email or push alerts, PDF export, extra commodities, advanced analytics, instalment schedules, a full browser test suite, and account creation in the portal.
