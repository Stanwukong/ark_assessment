# Prudent Monitoring

Independent transaction monitoring for investors and investees. See [CASESTUDY.md](CASESTUDY.md) for the design decisions.

**Live site:** https://ark.femiajanaku.com

**Status:** all three portals are built and deployed. Market prices are next: see [PLAN.md](PLAN.md).

## Run locally

Requires Node 24 and a Supabase project. Docker is not needed.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in.
3. Run `npx supabase login` and `npx supabase link`. Preview the migrations with `npx supabase db push --remote --dry-run`, then run it again without `--dry-run`. Turn off public sign-ups with `npx supabase config push`.
4. Create the demo logins: `npm run seed:users`
5. Add the demo data, once only: `npx supabase db query --remote -f supabase/seed.sql`
6. `npm run dev`

Demo accounts, all using your `SEED_PASSWORD`: `staff`, `reviewer`, `investor.a`, `investor.b`, `alpha`, `horizon` and `meridian`, each `@prudent.example`. A report must be verified by someone who did not work on it, so use `staff` to prepare one and `reviewer` to verify it.

## Checks

| Command | What it does |
|---|---|
| `npm test` | Applies the real migrations and seed to an in-memory Postgres, then tests access, workflow and money rules. Needs no Supabase project. |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm run build` | Production build |
