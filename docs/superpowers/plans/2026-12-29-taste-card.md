# Taste Card and Four Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Return people to where they were after a choice, remember nicknames, vary the daily picks, add the slogan, and ship a shareable taste card.

**Architecture:** Logic lives in pure, unit-tested modules. The private card is computed per request from a new read-only database function. A shared card is a snapshot in a server-only table, read by id. One inline-styled card component renders on screen and in `ImageResponse`.

**Tech stack:** as in the repo. No new packages. Two Sofia Sans font files (OFL) are added for images.

**Spec:** `docs/superpowers/specs/2026-12-29-taste-card-design.md`

## Status

Built on 2026-12-29 and going out as one release. Where the code differs from the tasks below, the code is right:

- The movie page always saves a choice, also the same one again. Comparing with what the server had was wrong when another tab or a waiting undo had changed it.
- Stop sharing keeps the `taste_cards` row without its card, under a new id, so that an older tab cannot publish again. The plan deletes the row.
- `/api/taste/card` is a POST that names the account the page was opened for.
- The deck ignores taps for 300 ms after a choice on any screen (`lib/tap-lock.ts`), not whenever it mounts.
- AI picks that are too alike give way to closer matches, and popular movies come in before two picks share a main genre.

Still to check on the live site: Share and Save image on a phone, fonts and pictures on Netlify, and whether Netlify's image service (`/.netlify/images?url=/t/<id>/image`) keeps a picture after Stop sharing. It does not read `images.localPatterns`. The privacy page does not mention public card links yet.

## Global constraints

- Each of these needs Amir's yes: commit, push, PR, merge, deploy, live database write, E2E run, font download, settings change.
- `.env` in the main checkout is LIVE. Never read or copy it. Run only `dev:local`, `build:local`, `start:local`, `test:db` against local Supabase. Do not reset or reseed the shared local database.
- Never edit an existing migration. `BILLING_ENABLED` stays off. Leave `.claude/` out of commits.
- Read the matching guide in `node_modules/next/dist/docs/app/` before changing a route or image route.
- Colors, red usage, 44 px targets, 320 px width, reduced motion and AA contrast follow the solo app plan.
- Every task ends with `npx tsc --noEmit && npm run lint && npm test && npm run build:local`.

## Releases

- **Release 1:** tasks 1 to 4. Needs migration `20261230100000` live first.
- **Release 2:** tasks 5 to 10. Needs migration `20261230100100` live first.

Both migrations only add or replace functions, tables and policies, so the running app keeps working in between.

---

### Task 1: Return after a choice on a movie page

**Files:** `lib/routes.ts`, `lib/routes.test.ts`, `app/(app)/movie/[id]/page.tsx`, `components/movie/details.tsx`, `components/swipe-screen.tsx`, `components/for-you/for-you.tsx`, `components/library/library.tsx`, `components/library/entry-sheet.tsx`, `e2e/details.spec.ts`

**Interface:**
```ts
export type MovieOrigin = 'swipe' | 'for-you' | 'library';
export function moviePath(id: number, origin: MovieOrigin, list?: LibraryList): string; // /movie/5?from=library&list=seen
export function parseOrigin(from: unknown, list: unknown): { origin: MovieOrigin; path: string }; // unknown → swipe, /swipe
```

- [ ] Test `parseOrigin`: each origin, each list, a bad list → `/library`, arrays, missing values, and `from=https://evil.test` → `/swipe`.
- [ ] Use `moviePath` in all four links (Swipe card, current pick, "Inspired by", library entry sheet).
- [ ] The page awaits `searchParams` and passes the parsed origin to `Details`.
- [ ] The current choice, newest knowledge first: a save still waiting in the outbox for this movie (new `pendingAction(tmdbId)` on the outbox), then the decision on today's pick, then what the server sent. The page can be older than a choice still being saved, so the server value alone is not enough.
- [ ] In `Details.choose(action)`:
  1. Same as the current choice: save nothing. For a movie in today's picks, also move on with `select(nextUndecided(view.picks, pick.position))`, because `picks.choose` with the same action would undo it.
  2. Origin `for-you` and the movie is in today's picks: `picks.choose(pick, action)`.
  3. Otherwise `act(movie, action, origin === 'swipe' ? 'swipe' : undefined)`. The `'swipe'` source keeps Undo working.
  4. Toast after a save, then `router.replace(path)`.
- [ ] `select` in `PicksProvider` accepts `null`, for when all five are decided.
- [ ] Ignore a second tap on the movie page once a choice is made (a ref). `Deck` also starts locked for `LOCK_MS` when it mounts, as For you already does, so the second half of a double tap cannot judge the next movie.
- [ ] `DeckProvider` exposes `fresh(movies)`, which applies the same exclusions as `addMovies`. `SwipeScreen` uses it for the first paint, so a movie just decided never flashes up.
- [ ] E2E: from Swipe choose each action → next card, not the same one; Undo brings it back. From For you → next undecided pick. From Library Seen, change a rating → Seen list with the new rating. Direct URL → Swipe. Cancel on the rating sheet stays on the page. A double tap leaves exactly one saved choice. With saving blocked: Want to watch, reopen, go back to the earlier rating → the rating is what ends up saved. Repeat the same choice on a decided pick → next undecided pick, choice kept.

### Task 2: Remember the nickname

**Files:** create `lib/last-nickname.ts`, `tests/db/last-nickname.dbtest.ts`; change `app/(app)/group/page.tsx`, `app/join/[code]/page.tsx`, `components/night/setup.tsx`, `components/night/room.tsx`, `e2e/movie-night.spec.ts`

**Interface:** `lastNickname(admin, userId): Promise<string>` reads the newest `night_members` row by `joined_at` for `account = userId`. Returns `''` when there is none or the read fails.

- [ ] DB test: newest of two rooms wins; another account's nickname is never returned; none → `''`.
- [ ] `Nickname` takes `defaultValue = ''`. `NightSetup` and `NightRoom` pass it through.
- [ ] `/join/[code]` looks the person up with `auth.getUser()` and passes `''` for guests. The id comes from the session, never from input.
- [ ] A `name_taken` error leaves the field editable with what was typed.
- [ ] E2E: host once, end the night, open Group → prefilled. Edit it, host again → the new one is remembered.

### Task 3: Varied picks

**Files:** create `lib/recommendations/variety.ts`, `variety.test.ts`, `supabase/migrations/20261230100000_wider_match_candidates.sql`; change `choose-picks.ts`, `choose-picks.test.ts`, `make-picks.ts`, `tests/db/make-picks.dbtest.ts`

**Interface:**
```ts
type Varied = { tmdbId: number; title: string; genre: string | null };
export type Strictness = 0 | 1 | 2 | 3;
export function fits(movie: Varied, chosen: Varied[], strictness: Strictness, avoid?: ReadonlySet<string>): boolean;
export function fillVaried<T extends Varied>(chosen: T[], ordered: T[], count: number, avoid?: ReadonlySet<string>): T[];
export function shortlist<T extends Varied>(ordered: T[], count: number, perLead: number): T[];
export function rejectedGenres(profile: TasteProfile): Set<string>;
```

| Strictness | Rule against every pick already chosen |
|---|---|
| 0 | different first genre, at most 1 shared genre, not the same series, no avoided genre |
| 1 | different first genre, at most 2 shared genres, not the same series, no avoided genre |
| 2 | not the same series, no avoided genre, at most 2 picks with one first genre |
| 3 | not already chosen |

Same series: take the part before a colon first, then lower-case and remove punctuation. Two titles match when those parts are equal, or one is the other plus more words, and the shared part has at least 4 letters. An avoided genre counts wherever it is listed, not only first. A missing genre counts as its own first genre.

- [ ] Unit tests: the five from the screenshot (Eternals, Ant-Man, Ant-Man and the Wasp, Black Widow, Avengers: Age of Ultron, all Action, Adventure, Science Fiction in differing order) plus a varied pool give at most one of them. All-Drama input still gives five. Order is kept inside each level. "Up" and "Up in the Air" are not a series; "Avengers: Endgame" and "Avengers: Infinity War" are. A "Thriller, Horror" movie is avoided when Horror is.
- [ ] Migration: replace `match_candidates` with the same signature and grants, `least(p_count, 400)`, and `order by (distance) + 0`. The `+ 0` keeps the sort exact: an HNSW index scan returns at most `hnsw.ef_search` rows, 40 by default. The pool is a few hundred rows.
- [ ] `closestMovies` asks for 400, drops recent picks, and returns all of them. `pickMovies` sends `shortlist(all, 30, 4)` to Gemini.
- [ ] `choosePicks` accepts Gemini's items in order only if they fit at strictness 0, then fills with one `fillVaried` call over all candidates, closest first. Every candidate is tried at one level before the rule loosens, so relevance decides inside a level. Existing guarantees stay: only offered ids, no repeats, always a reason, at most five.
- [ ] `popularMovies` returns movies, not ids. It joins queued ids to `movies_cache` for title and genre, reads the whole pool in pages (the target is 800, today it stops at 400), and collects up to 100 eligible movies before `fillVaried` picks from them. Both callers pass the picks chosen so far, with title and genre.
- [ ] A filled pick that shares no genre with anything the person liked must not say "A close match". Use "Something different from your usual picks."
- [ ] Prompt: state the rule in instruction 2 in the same words.
- [ ] `rankInTime` logs a fixed category (`timeout`, `http`, `bad_answer`, `other`), the error name, and the HTTP status when there is one. Never the message: it can quote the prompt, which holds what the person watched, and warnings also go to Sentry.
- [ ] DB tests: a Marvel-like taste vector with the AI failing gives five picks with five first genres. An AI answer of five similar movies is repaired. With 150 extra embedded movies added by the test, more than 100 candidates come back (the seed has only 100 in the pool). An Action fan's first pick still shares a genre with something they liked. The popular path gives five different first genres when the pool's top is all one genre. Update old expectations only where the new rule changes them, and say which.

Today's stored set does not change. The rule shows from the next set.

### Task 4: Slogan

**Files:** create `lib/brand.ts` (`SLOGAN = 'For the love of cinema'`); change `app/page.tsx`, `app/(auth)/login/page.tsx`, `app/(auth)/signup/page.tsx`, `components/auth-card.tsx`, `app/layout.tsx`, `app/manifest.ts`

- [ ] Show it under the wordmark, 13 px or larger, muted. Use it in the site description and the manifest description.
- [ ] Check landing at 320 × 540: the card and its three buttons still fit.

### Task 5: Taste rules

**Files:** create `lib/taste-card.ts`, `lib/taste-card.test.ts`

**Interface:**
```ts
export type TasteEntry = { title: string; year: number | null; director: string | null; genre: string | null;
  posterUrl: string | null; action: Rating | 'not_interested' };
export type Finish = 'Matinee' | 'Premiere' | 'Festival' | 'Gold reel';
export type TasteCard = { v: 1; name: string | null; trait: string; character: string; finish: Finish;
  genres: { name: string; share: number }[]; seen: number; decade: number | null; director: string | null;
  loved: { title: string; posterUrl: string | null }[] };
export type TasteStats = { seen: number; next: { finish: Finish; at: number } | null;
  byGenre: { name: string; liked: number; passed: number }[] };
export const SEEN_NEEDED = 5;
export function buildTaste(entries: TasteEntry[], seen?: number): { card: TasteCard | null; stats: TasteStats }; // null below 5 rated
// seen: lifetime ratings, when entries is only the newest part
export function isTasteCard(value: unknown): value is TasteCard;
```

- Entries arrive newest first. Verdicts come from `verdict()` in `lib/ratings.ts`. Averages map old verdicts without a score to 1, 2, 3 and 5, as the rating slider does.
- Genre strength: loved +2, liked +1, meh 0, disliked −1, not interested −0.5, added to each of the movie's genres. "TV Movie" and "Unknown Genre" are ignored. The fan shows the top five positive genres, scaled so the first is 1 and none is below 0.2. With no positive genre, use the genres seen most. With no known genre at all, the fan is empty and the character is Movie Explorer.
- `liked` counts loved and liked. `passed` counts disliked and not interested. Meh counts in neither.
- Decade: most loved and liked movies, newest decade on a tie. Director: at least 2 loved or liked, else null. Year 0 and "Unknown Director" are ignored.
- Loved: the three highest scores, newest first on a tie, only loved or liked. Fewer is fine.
- Trait, first match wins: Hard-to-Please (10+ rated, average ≤ 2.5), Big-Hearted (10+ rated, average ≥ 4.3), Old-School (5+ liked, 40%+ from before 1990), Picky (10+ rated, passes at least 3× ratings), Wandering (6+ positive genres, the first under 25% of total strength), Devoted.
- Characters: Action Stunt Double, Adventure Map Reader, Animation Ink Dreamer, Comedy Punchline Chaser, Crime Getaway Driver, Documentary Truth Seeker, Drama Tearjerker, Family Popcorn Captain, Fantasy Spell Keeper, History Time Traveler, Horror Final Survivor, Music Showstopper, Mystery Clue Hunter, Romance Hopeless Romantic, Science Fiction Star Voyager, Thriller Edge Sitter, War Front Liner, Western Lone Rider.

- [ ] Tests: each trait and its order, each finish boundary (4, 5, 24, 25, 74, 75, 149, 150), everything disliked, five movies with no genre or only TV Movie, ties, old verdicts, and `isTasteCard` rejecting wrong shapes, over-long text and non-TMDB poster URLs.

### Task 6: Database

**Files:** create `supabase/migrations/20261230100100_taste_cards.sql`, `lib/taste.ts`, `tests/db/taste.dbtest.ts`; update `types/supabase.ts`

- `get_taste_entries() returns jsonb`: `{ seen, entries }`. `stable`, `security invoker`, `set search_path = ''`, uses `auth.uid()`, raises when signed out. `seen` counts every rating. `entries` holds the newest 3,000 ratings and, counted apart, the newest 3,000 `not_interested`, so passes can never push out ratings or take away an earned finish. Movie details from `movies_cache`, else the newest `swipe_events` copy. One JSON value avoids the 1,000-row response cap. Execute granted to `authenticated` only.
- ```sql
  create table public.taste_cards (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null unique references auth.users on delete cascade,
    card jsonb not null check (octet_length(card::text) <= 8000),
    revision uuid not null default gen_random_uuid(),
    updated_at timestamptz not null default now()
  );
  alter table public.taste_cards enable row level security;
  revoke all on public.taste_cards from public, anon, authenticated;
  grant select, insert, update, delete on public.taste_cards to service_role;
  ```

- [ ] DB tests: only the caller's rows; Want to watch excluded; 1,200 rows all return; 5 ratings followed by 3,100 passes still count 5; anon cannot execute; anon and authenticated cannot read or write `taste_cards`; deleting the user deletes the card.

### Task 7: Card component and taste page

**Files:** create `components/taste/taste-card.tsx`, `lib/projector-fan.ts` with test, `app/(app)/library/taste/page.tsx`, `components/taste/taste-page.tsx`, `components/taste/library-preview.tsx`; change `app/(app)/library/page.tsx`

- `TasteCardView({ card, scale, fonts })` uses inline styles, flexbox and absolute positions only, because `ImageResponse` supports no grid. Genre labels are positioned elements, not SVG text. All sizes multiply by `scale`. Order in the fan: 4th, 2nd, 1st, 3rd, 5th, so short beams sit at the edges.
- Finish border colors: Matinee red, Premiere silver, Festival teal, Gold reel gold. The finish name is always written, never color alone.
- The page shows the card, Share card, Save image, progress to the next finish, and the genre chart: two bars per genre, passed left and liked right, with numbers. It is an HTML list, so a screen reader hears "Drama, 11 liked, 7 passed".
- The Library preview streams in its own `Suspense` boundary. If it fails, the library still works and the preview hides.

- [ ] Unit test the fan with 1 to 5 genres: labels stay inside a 344 px wide box, measured with the longest name, "Science Fiction".
- [ ] E2E at 320, 390 and 1280 px: locked state at 4 ratings, card at 5, no sideways scroll.

### Task 8: Sharing

**Files:** create `actions/taste-card.ts`, `components/taste/share-sheet.tsx`, `lib/shared-taste.ts`, `lib/card-name.ts` with test; change `lib/rate-limit.ts`, `types/actions.ts` for the `changed` code

```ts
type Shared = { url: string; revision: string };
/** For the sheet: the card as others would see it, and the link if there is one. */
previewTasteCard(input: { userId: string }): Promise<ActionResult<{ card: TasteCard; fingerprint: string; shared: Shared | null }>>;
saveTasteCard(input: { userId: string; name: string; fingerprint: string; revision: string | null }): Promise<ActionResult<Shared>>;
removeTasteCard(input: { userId: string }): Promise<ActionResult<null>>;
getSharedTaste(id: string): Promise<{ id: string; card: TasteCard; revision: string } | null>; // cached per request, admin client
```

- **Right account:** `userId` is who the sheet was opened for. Every action refuses when the session belongs to someone else, as `/api/actions` does. It never decides whose card is written.
- **Right card:** the sheet first saves waiting choices, then asks for the preview. The server builds the card itself; the browser never sends one. `fingerprint` is a SHA-256 of the card without its name. If the rebuilt card differs, nothing is saved, the code is `changed`, and the sheet shows the new card to check again.
- **Right moment:** with a `revision`, update only where `user_id` and `revision` match. With `null`, insert and do nothing on conflict. No row written → `changed`. So a slow save cannot bring back a card that another tab stopped sharing. Every save sets a new `revision` and `updated_at`, and the id stays.
- URL: `/t/<id>?v=<revision>`, so chat apps fetch a new preview after an update.
- Card name: trimmed, single spaces, at most 24 characters, empty → null. Anything with an `@` is refused, and a nickname with an `@` is not prefilled.
- `getSharedTaste` checks the UUID shape first, validates with `isTasteCard`, and never returns `user_id`.
- Limits: 10 per minute for each of the three.
- The sheet has two steps, so that `navigator.share` runs directly in a tap and keeps the browser's permission: Create link, then Share and Copy link. Without `navigator.share`, Share is hidden. An `AbortError` is not an error.
- Stop sharing appears when a link exists, asks once, and says that pictures already sent in a chat may stay there.

- [ ] DB and unit tests: name rules, stable id and new revision on update, removal, wrong account refused for all three actions, a rating saved between preview and save → `changed` and nothing public, save with an old revision after removal → no row, a forged card in the input is ignored.
- [ ] E2E: share, open the link signed out, see the card and no email. Stop sharing → not found.

### Task 9: Public page and images

**Files:** create `app/t/layout.tsx`, `app/t/[id]/page.tsx`, `app/t/[id]/image/route.tsx`, `app/api/taste/card/route.tsx`, `lib/taste-image.tsx`, `lib/drawable.ts` with test, `assets/SofiaSans-Bold.ttf`, `assets/SofiaSansExtraCondensed-ExtraBold.ttf`, `assets/OFL.txt`

- `tasteImage(card, shape)` draws both shapes: `wide` 1200 × 630 for link previews, `card` 1080 × 1512.
- `/t/[id]/image` serves `wide` for a shared card, 404 when it is gone. A plain route, not the `opengraph-image` file convention, which is cached by default.
- `/api/taste/card` serves `card` as a download for the signed-in person, from their own ratings, with no name unless a link exists. **Save image never creates or changes a link.** Limit: 10 per minute.
- Both set `Cache-Control: private, no-store`. `ImageResponse` otherwise answers with a one-year public cache, and a removed card would live on.
- Page: `noindex`, the card, "Get my taste card". Signed out → `/`. Signed in → `/library/taste`, because `/` sends signed-in people to Swipe. A missing id → not found, with a link to `/`. Metadata names the image for Open Graph and Twitter, each with `?v=<revision>`.
- **No text leaves the server.** For a character the fonts lack, `ImageResponse` sends that text to Google Fonts, and emoji to a CDN. `drawable(text)` checks against a fixed list of character ranges, the same ones the font files are subset to. No font parser and no new package. A card name that fails is left out of the picture and still shows on the page. A failing director or title is left out too.
- Posters are fetched at image time from TMDB in size `w185`, with a 3 second limit each. A failed poster becomes a plain tile with the title. An image never fails because of a poster.
- The image bundle limit is 500 KB including fonts. Subset the two fonts to Latin and Latin Extended if needed.

- [ ] Unit test: images with a Japanese name, an emoji, an accent and no posters all render with network access blocked.
- [ ] E2E: the page answers 200 as HTML with both image tags carrying the revision. Both image routes answer 200 as PNG with the exact pixel sizes. After Stop sharing, the same page and image URLs answer 404. Save image without a link leaves `taste_cards` empty. `/api/taste/card` signed out → 401. Look at both images.

### Task 10: A card for trial visitors

**Files:** create `lib/trial-taste.ts` with test; change `app/page.tsx`, `components/trial/trial-deck.tsx`, `components/trial/trial-import.tsx`, `lib/trial.ts`, `lib/trial.test.ts`, `e2e/trial.spec.ts`

- `trialTaste(movies, swipes)` maps trial swipes to `TasteEntry` (newest first, Want to watch left out) and calls `buildTaste`. It runs in the browser. Nothing is sent to the server.
- **Reaching five:** 12 movies are not enough for someone who marks 8 as Want to watch. `ONBOARDING_TITLES` already has 24. The first 12 come first, and the other 12 follow while there is no card. `validTrial` accepts up to 24, which also covers the import.
- When the existing sheet opens and a card exists: title "Your first taste card", the card, "Create account to keep it", Keep swiping. Without a card, the current text stays and adds "Rate N more movies you have seen to get your taste card."
- Open the sheet once more when the 5th rating arrives after the first prompt.
- After all 24 without 5 ratings: "Create an account and keep swiping to get your card."
- **Keeping it:** `TrialImport` sends people to `/library/taste` when the imported swipes hold at least 5 ratings, instead of to Swipe. This works for email and Google signup in the same browser. Confirming the email in another browser loses trial swipes, as it does today.

- [ ] E2E: 5 ratings → card, then signup → `/library/taste` opens by itself with the same archetype. 8 × Want to watch, then 5 ratings from the second set → card. 24 × Not for me → the fallback text. An import of 24 swipes saves all 24.

### Task 11: Verify and hand over

- [ ] E2E setup gives the seeded pool a fixed local poster address. The seed has none and Movie Night only deals movies with a poster, so its tests cannot start on a fresh database.
- [ ] Full unit, DB and E2E suites on a disposable local database.
- [ ] Phone Safari and Android: share sheet and saved image.
- [ ] With his yes, open both image URLs on a Netlify deploy preview before release 2. Font bundling and the 500 KB limit only show there.
- [ ] Ask Amir separately for: each live migration, push, PR, merge, deploy preview, sending a test link in a chat app, and reading production logs.
- [ ] After release 1, with that yes, read the new Gemini failure category the next day and report the cause.

### Separate proposal: close the listing of shared recommendations

Not part of either release. `shared_recommendations` has a `for select using (true)` policy, so anyone with the public key can list every shared recommendation with its `user_id`. The public page reads with the admin client and does not need it. Own migration: a policy for `authenticated` where `user_id = (select auth.uid())`, which the `returning id` in both `actions/movies.ts` and `actions/cinema-dna.ts` needs. Test both, and that anon lists nothing.

## Review by GPT 6.3 Astra (high effort, 2026-12-29)

30 findings, each checked against the code. 27 are fixed in this plan. Three are not:

- **Undo after another tab changed the same movie** shows the old card although the newer rating stays. True today and not touched by this work. Not included.
- **A nickname prefilled for one account, submitted after another signs in on the same browser.** The name is visible and editable before joining, and the next room corrects it. Not included.
- **A similarity limit for varied picks.** Filling closest first inside each level already takes the nearest movie of each genre. A test and an honest reason text cover the rest.

## Review focus

1. Tapping the same choice on a pick from the movie page must not undo it.
2. A friend who marks most trial movies "Want to watch".
3. Variety when the person likes one genre, or the catalogue runs short.
4. What a shared card and its image reveal.
5. Whether one inline-styled component can serve both the page and `ImageResponse`.
