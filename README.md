# Filmmoo

Try twelve movies before signup. Trial choices stay in this browser for up to seven days and import into the first account that signs in. Set `NEXT_PUBLIC_GOOGLE_SIGN_IN=true` only when Google sign-in works. It defaults to off.

## Features

- Swipe left for Not for me, right for Want to watch or up to rate a movie. Arrow keys and U work on the deck. Pending choices retry from browser storage.
- Your taste card appears in Library after five ratings, and visitors see theirs before signup. Save it as a picture or share a public link, which Stop sharing ends at once. A shared card is a snapshot in `taste_cards`, readable by the server only.
- For you offers five picks each day, of different genres, after five choices and some positive feedback. Local runs use closest matches without Gemini.
- Library includes searchable Want to watch, Seen and Loved lists. Removing a wanted movie dismisses it. Removing a seen movie forgets the rating.
- Movie pages show trailers and streaming availability. Share links include the saved recommendation reason.
- Group matches two people by code. Profile manages account details, email preferences and existing reports. Keep billing off.
- Install on a home screen to open Swipe. A connection is required to load the app.

See [release checks and rollback](docs/superpowers/notes/solo-app-release.md).

## Tech stack

- **Framework:** Next.js 16 (App Router) + React 19 + TypeScript (strict)
- **Styling:** Tailwind CSS 4 · **Animations:** Motion · **Icons:** Lucide
- **Data/Auth:** Supabase (Postgres + RLS, pgvector, pg_cron, Realtime, Auth with optional Google OAuth)
- **AI:** `@google/genai` — `gemini-2.5-flash` (recommendations, Cinema DNA), `gemini-embedding-001` (768-dim movie embeddings)
- **Billing:** Stripe subscriptions (webhook-driven entitlements)
- **Email:** Resend · **Observability:** Sentry
- **Deploy:** Netlify (`netlify.toml`, crons in `netlify/functions`)

## Local development

Use a separate worktree without a hosted environment file. Install locked dependencies with `npm ci`. Use local scripts for development and verification.

### Local database

Use this for development and tests, so nothing reaches a hosted project. Needs Docker and the Supabase CLI.

1. `npm run db:start` — start Supabase locally (the first run downloads its images).
2. On a disposable local database only, `npm run db:reset` — apply every migration, then `supabase/seed.sql` (124 made-up movies).
3. `node scripts/make-local-env.mjs --keys-from <file with TMDB_API_KEY>` — write `.env.localdb`.
4. `npm run dev:local`

The `:local` scripts and both test suites below refuse to run unless the database address is on this computer. They also turn off billing, email and error reporting. `npm run db:seed:real` adds 100 real movies with posters; run `npm run db:reset` before the database tests to remove them.

### Scripts

- `npm run dev:local` / `npm run build:local` / `npm run start:local`
- `npm run lint` — ESLint · `npm test` — Vitest unit tests
- `npm run test:db` — tests against the local database
- `npm run build:local && npm run test:e2e:local` — E2E at phone size against the local database. Do not run it together with `test:db`: its setup changes the seed movies those tests read
- `npm run db:types` — regenerate `types/supabase.ts` from the local database
- `node --env-file=.env scripts/backfill-embeddings.mjs` — embed pool movies missing vectors (the nightly cron keeps new rows embedded)

### Cron routes (bearer-gated by `CRON_SECRET`)

- `GET /api/cron/refresh-pool` — nightly: refresh the shared candidate pool from TMDB, hydrate + embed new movies, backfill trailers, expire stale Movie Nights
- `GET /api/cron/weekly-digest` — Mondays: send digest emails to opted-in users

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming availability data by JustWatch.
