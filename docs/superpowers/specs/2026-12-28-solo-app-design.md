# Filmmoo solo app: design

Status: draft, waiting for Amir's approval. Nothing here has been built.

Mockup: https://claude.ai/artifact/741Lgx4ccbFeYjsRmQziej (private to Amir)

Items marked **[call]** were not discussed. They are proposals Amir can overrule.

## 1. Why

Filmmoo is for anyone who likes movies. On their own, people swipe, get recommendations, and keep track of what they want to watch, what they have seen and what they liked. With friends, they swipe together and get one movie that suits the group.

Most of the features exist, but the app hides them: icon-only navigation, four swipe directions with no "want to watch", one recommendation at a time, text-only lists, and a login wall in front of everything.

This is part 1 of 2: the solo app. Part 2 (group sessions) gets its own design and reuses this deck, navigation and look.

### Goals

1. A new visitor can swipe within seconds, before signing up.
2. The deck needs no instructions beyond its three labelled buttons.
3. Five good picks are waiting each day, each with a reason.
4. The library answers "what did I want to watch?" and "have I seen this?" at a glance.
5. Everything is comfortable one-handed on a phone.

### Not in this part

- Group sessions for up to eight people, and joining with just a name.
- A native iOS or Android app, offline use, or push notifications.
- Turning on billing, or changing Pro prices.
- Custom email domain, CAPTCHA and the other launch settings already on the open list.

### It has failed if

- It looks better but swiping feels slower than today.
- People lose saved movies, ratings or history.
- Red ends up everywhere and stops meaning anything.

## 2. Approaches considered

| Approach | Trade-off |
|---|---|
| Restyle the current screens | Quickest, but keeps one 676-line page with no real URLs and the slow request pattern in section 7. |
| **New screens over the existing back end (chosen)** | More front-end work. Keeps accounts, movie data, the recommendation engine and ratings. |
| Native app | Loses link-based joining, needs store review, and means a second front end. |

Amir chose the web app and approved the mockup. He also chose the three swipes, five picks a day, unlimited group sessions and no upgrade prompts until billing is on.

## 3. Screens and addresses

| Address | Screen | Who |
|---|---|---|
| `/` | Landing page with a playable deck. Signed-in people go to `/swipe`. | Everyone |
| `/swipe` | Deck | Signed in |
| `/for-you` | Today's five | Signed in |
| `/group` | Movie Night as it works today, in the new look | Signed in |
| `/library` | Want to watch, Seen, Loved | Signed in |
| `/movie/[id]` | Movie details | Signed in |
| `/profile` | Account, email settings, credits, log out | Signed in |
| `/onboarding` | Familiar-movies deck for new accounts | Signed in |

- `/night` redirects to `/group`. Login, signup, password reset, `/r/[id]`, `/privacy` and `/terms` keep their addresses and get the new look.
- Phones show four labelled tabs at the bottom: Swipe, For you, Group, Library.
- Profile opens from a button at the top right of Library. **[call]**
- Library's selected list is in the address (`/library?list=seen`), so Back and reload keep it.
- The browser Back button always returns to the previous screen, at the same scroll position and the same card.

## 4. How each screen behaves

### Swipe

| Action | Gesture | Button | Result |
|---|---|---|---|
| Want to watch | Right | Red, right | Saved to the list, short confirmation |
| Not for me | Left | Left | Not shown again |
| Seen it | Up | Middle | Sheet asks: Disliked, Liked, Loved. Cancel returns the card. |

- A drag past 90 px, or a fast flick, commits. Anything less springs back. Dragging down does nothing.
- While dragging, the card shows the action's name. Dragging right floods it red.
- Tapping the card opens details. Coming back shows the same card.
- **Undo** reverses the last swipe on the server too. Today it only rewinds the screen. It covers every swipe since the deck was opened, newest first.
- **Filter** opens a sheet with genres. Decade and minimum rating stay hidden until billing is on, because they are Pro features. **[call]**
- Out of cards: say so, and offer to clear filters if any are set, otherwise to try again.
- A failed save never blocks swiping. It retries, and after repeated failure a notice says how many swipes are unsaved, with a Retry button.

### For you

- The chosen pick fills the screen, with its title, year, director and reason. The three buttons match Swipe. The five posters sit below them.
- After a choice, the next undecided pick comes up. Choosing the same action again on a decided pick reverses it.
- Tapping the large poster or title opens details.
- The set is made the first time For you is opened each day and stays the same all day, on every device. "Today" is the person's local date.
- Movies are not repeated in the five within 30 days. **[call]**
- **Not enough to go on:** below five swipes, or with nothing wanted, liked or loved, it says how many more are needed and links to Swipe.
- **While making the set:** poster-shaped placeholders and one plain line of text. No full-screen takeover.
- **If the AI is unavailable or rate-limited:** use the five closest matches from the existing similarity search with a simple reason. The user sees no error.
- **All five decided:** "New picks tomorrow", with links to Swipe and Library.

### Library

- Three lists with counts: Want to watch, Seen, Loved. Loved is part of Seen.
- Three posters per row on phones. Seen movies carry a badge for disliked, liked or loved. Newest first.
- Each movie appears once. Today's history lists a movie again each time it is re-rated.
- Search covers titles in the selected list, on the server, so it works for long lists.
- Tapping a movie opens a sheet: rate or re-rate, open details, remove.
- Rating a wanted movie moves it to Seen. A seen movie can go back on the list from its details, for a rewatch. It keeps its rating and shows in both lists until it is rated again.
- Removing from Want to watch keeps the movie out of the deck. Removing from Seen forgets the rating, so it can appear again. **[call]**
- Empty lists say what belongs there and link to Swipe.

### Movie details

Poster, title, year, director, genre, synopsis, the saved reason if there is one, trailer, where to watch, share, and the same three actions showing the current choice. Where to watch keeps its JustWatch credit. Trailer and streaming data load after the page and never delay it. Sharing keeps today's rule: only movies with a recommendation reason can be shared.

### Landing, trial and signup

- `/` shows the name, one line on what the app does, and a real deck of 12 well-known movies from the existing onboarding list.
- After five swipes, a sheet offers to create an account and keep the swipes. It can be dismissed, and returns at the end of the 12.
- Trial swipes stay in the visitor's browser for up to seven days. Nothing is stored on the server before signup.
- The first signed-in visit in that browser imports them and clears the browser copy. The server accepts only movies from the onboarding list, only valid actions, and never overwrites an existing rating. The privacy page explains the browser copy.
- With five or more imported swipes, onboarding is skipped. Otherwise `/onboarding` shows the same deck, with Skip. This replaces the grid where each tap cycles through ratings.
- If the email link is opened in another browser, the trial swipes are not there and onboarding runs instead.
- The Google button stays hidden until Google sign-in works. **[call]**

### Group (until part 2)

Movie Night keeps its two-person flow, restyled, with a two-way deck: left no, right yes. Its once-a-week limit is lifted while billing is off.

### Profile

Name, email, password, weekly email, log out, delete account, and credits (TMDB, JustWatch, privacy, terms). Upgrade and new Cinema DNA reports are hidden while billing is off. Anyone who already has a report still sees it. **[call]**

## 5. Look

**Dark like a cinema when the lights go down, with red as the carpet.** Posters bring the rest of the colour.

| Token | Value | Use |
|---|---|---|
| Ground | `#0f0a0a` | Page |
| Bar | `#171011` | Tab bar, inputs |
| Surface | `#221718` | Buttons, sheets |
| Raised | `#392829` | Buttons on sheets |
| Ink | `#f7ede3` | Text, selected list |
| Muted | `#bdaca3` | Secondary text |
| Red | `#c1121f` | See rule below |

- **Red means one of three things:** want to watch (or the main button on a screen without a deck), loved, or "you are here" on the tab bar. The current tab keeps its carpet shape.
- Errors are not red. They use an icon and plain words on an ink-coloured panel. Delete account uses an outline, clear words and the existing typed confirmation.
- **Type:** Sofia Sans Extra Condensed for titles, Sofia Sans for everything else, loaded through `next/font`. They replace Inter, Playfair Display and JetBrains Mono.
- Card corners 24 px, buttons 16 px, small posters 12 to 14 px.
- Motion only explains what happened: card leaving, sheet opening, tab change. All of it is off with reduced motion.
- Colours, type and corners are defined once in `app/globals.css`. Components use those names, never raw values.

## 6. Phone first

- Must work with no sideways scrolling from 320 px wide. On the deck, the card, three buttons and tabs all fit without scrolling at 360 × 640.
- Respect the notch and home bar. Use dynamic viewport height so browser bars never cover buttons.
- Swiping must not trigger page scroll, pull-to-refresh or text selection.
- Touch targets are at least 44 px, inputs at least 16 px so iPhones do not zoom, and text at least 13 px.
- Every gesture has a button. Screen readers get labels and hear confirmations. Text contrast meets WCAG AA.
- Light vibration on commit where the phone supports it. iPhone browsers do not.
- It can be added to the home screen, with its own icon and full-screen start at `/swipe`. No offline mode.
- **Desktop (1024 px and up):** tabs become a left rail with Profile. The deck stays a centred card, with arrow keys for the three actions and U for undo. For you puts the poster beside the text. Library fits as many posters per row as the width allows.

## 7. Speed

**Cause found.** Next.js sends server actions one at a time for each visitor. The app uses them for reads as well, so a slow trailer lookup holds up a save behind it. That explains the slow watchlist saves on the open list.

- **Reads** (deck, picks, library, trailer, where to watch) move to server components or GET routes, which run in parallel. Per-user responses are never cached publicly.
- **Writes** go through one outbox in the browser. It updates the screen first, sends in small batches, retries, and survives a reload. Each write carries its own id, so a retry cannot count twice. Logging out sends what is waiting, then clears it.
- Preload the next three posters.

Targets on a mid-range phone over 4G:

| Moment | Target |
|---|---|
| Next card after a swipe | Under 100 ms, never waiting on the network |
| First card visible on `/swipe` | Under 2.5 s |
| For you, set already made | Under 2.5 s |
| For you, making the set | Usually under 10 s, with visible progress |

The random 7 to 9 second server calls are not explained yet. Measure them first, before rebuilding screens. If the cause is hosting, tell Amir before changing any setting.

## 8. Data changes

Items 1 to 5 and 7 only add to the database, and item 6 changes one function in a way the current app can use. So the current live app keeps working while they are applied.

1. **Swipe values.** Add `want_to_watch` and `not_interested` to `swipe_action`, in a migration of their own because Postgres cannot use new enum values in the transaction that adds them.
   - `watched` stays and is shown as "Liked". The recommendation engine already treats it as watched and liked.
   - Old `unwatched` rows stay untouched. Those movies remain out of the deck, and get no weight in matching, as today.
2. **`swipe_events.client_op_id`** (uuid, optional), unique per user, to make retries safe.
3. **`record_card_action`** does one swipe in one transaction: event, current state, watchlist, and deck queue. Want to watch adds the watchlist row, and keeps an existing rating if there is one. Any rating removes the watchlist row.
4. **`undo_card_action`** takes the write's id and reverses it: removes that event, restores the previous state or clears it, removes a watchlist row that action added, and puts the card back at the front of the deck.
5. **`daily_pick_sets`** (user, date, status) and **`daily_picks`** (user, date, position 1 to 5, movie, reason). The primary key on user and date means two open tabs cannot make two sets. A set stuck for over a minute can be taken over. Decisions are read from swipe state, not stored twice.
6. **`fill_movie_night_cards`** must stop leaving out movies marked want to watch. It skips every movie either person has swiped, so without this change the movies people most want to see would never reach a Movie Night deck.
7. **`get_library`** returns one list, searched and paged 60 at a time, one row per movie, plus counts.

Row-level security: people read only their own rows. Picks are written only by the server. New functions follow the project's rules: empty search path, and permission only for the role that needs it.

The watchlist table stays the only source for what someone wants to watch. The library, the taste signal and the picks all read it, so movies saved before this change count too.

Existing swipe history, watchlists and accounts are not rewritten or deleted.

## 9. Making the five picks

1. Build taste from swipes as today, with two additions: want to watch counts +0.3 and not for me counts −0.3. Loved stays 1.0, liked 0.4, disliked −0.7. **[call]**
2. Get up to 100 matches, drop recent picks, keep the best 30.
3. One Gemini request picks five **different-feeling** movies by id, with a reason of at most 160 characters that refers only to movies the person liked, loved or wants to watch.
4. Reject ids not in the list and duplicates. Fill any gaps from the closest matches with a simple reason.
5. Save the set, then log it in `recommendations_log` as today, with engine `daily` and token counts on the first row only.

- The set is made by an explicit request after the screen opens, never while rendering the page. Otherwise link preloading would spend AI requests.
- The browser sends its local date. The server accepts it only within one day of UTC and later than the last set, so changing a clock cannot produce extra sets.
- The old single "Recommend" button and its three-a-day limit are removed.

## 10. Structure

- Signed-in screens share one layout with the tabs, in a route group. Each screen is a server component that loads its first data, with small client parts for interaction.
- One `Deck` component serves Swipe, the trial, onboarding and Group. It takes movies and a set of allowed actions, and knows nothing about saving.
- Also shared: `ActionBar`, `RatingSheet`, `Sheet`, `PosterGrid`, `TabBar`, and the outbox.
- Server rules stay in `actions/` and `lib/`. `actions/movies.ts` is split so recommendation code lives in `lib/`.
- Remove `app/page.tsx`'s old screen, `app-header`, `swipe-controls`, `history-panel`, `watchlist-panel` and the old recommendation path once replaced.
- No new runtime packages are expected. Ask Amir before adding any.
- Read the bundled Next.js guides in `node_modules/next/dist/docs/` before writing routes, as `AGENTS.md` requires.

## 11. Building and testing safely

The local `.env` points at the live database, so building against it would create real swipes.

- **Use a local Supabase** (Docker is installed and running) with the repo's migrations and about 100 seeded movies. Keep its settings in a separate env file, and make the end-to-end tests refuse to run unless the database address is local. **[call]**
- Unit tests: gesture to action, outbox retry and undo, local date rules, choosing five valid picks, trial import checks.
- Database tests on the local copy: each function, retry with the same id, undo after each action, two tabs making picks, and one user trying to read another's rows.
- End-to-end on phone size: visitor swipes, signs up, swipes are kept; three actions and undo; five picks with a stubbed AI; library search and re-rating; details and Back; Movie Night with two people.
- By hand: a real iPhone in Safari and from the home screen, an Android phone in Chrome, and desktop. Also VoiceOver, reduced motion and large text.

### Order of work

1. Measure the slow calls. Set up the local database.
2. Migrations and server functions, with tests.
3. Look, layout, tabs, `Deck` and outbox. Then Swipe.
4. For you.
5. Library, details, Profile.
6. Landing, trial, onboarding, account pages.
7. Group restyle, home-screen install, desktop, removal of old code.

All of it goes on one feature branch and is released once, because merging to `main` deploys to production. Each step ends with type check, lint, unit tests and build passing.

### Release

1. Amir tries the finished branch locally.
2. With Amir's go-ahead, apply the migrations to the live database. The current site keeps working.
3. With Amir's go-ahead, merge. Check sign in, swipe, picks and library on the live site.
4. To go back, restore the previous Netlify deploy. The database additions can stay. The old app ignores the new swipe values and still shows the watchlist.

## 12. How we'll know it worked

Read from the database: the share of new accounts with five or more swipes on day one, the share of For you visitors who act on at least one pick, and the share who come back within seven days. Take today's numbers first, for comparison.

Visitor numbers are not being collected now. The Vercel Analytics and Speed Insights scripts return "not found" on Netlify. Remove both packages. Choosing a replacement is a separate decision for Amir.

## 13. Left to the builder

Animation timing, icon choices within the existing Lucide set, exact wording of small messages, batch sizes, file names, and how details open (page or overlay), as long as the behaviour above holds.
