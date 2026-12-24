# Prudent Monitoring

Independent transaction monitoring for investors and investees. See [CASESTUDY.md](CASESTUDY.md) for the design decisions.

**Status:** the Prudent portal, database, access rules and sign-in are built. The investor and investee portals, market prices and deployment are not.

## Run locally

Requires Node 24 and a Supabase project. Docker is not needed.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in.
3. Apply the migrations: `npx supabase link`, then `npx supabase db push`.
4. Create the demo logins: `npm run seed:users`
5. Add the demo data: run `supabase/seed.sql` once in the Supabase SQL editor.
6. `npm run dev`

Demo accounts, all using your `SEED_PASSWORD`: `staff`, `investor.a`, `investor.b`, `alpha`, `horizon` and `meridian`, each `@prudent.example`.

## Checks

| Command | What it does |
|---|---|
| `npm test` | Applies the real migrations and seed to an in-memory Postgres, then tests access, workflow and money rules. Needs no Supabase project. |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm run build` | Production build |
