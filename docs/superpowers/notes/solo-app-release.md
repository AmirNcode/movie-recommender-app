# Filmmoo solo app release checklist

Local branch only. Each numbered step requires Amir’s separate approval. Keep billing and Google sign-in off. Review the legal templates and replace contact placeholders before a public launch.

1. Try Swipe, daily picks, list editing, sharing, Group, login, offline retry and logout on an iPhone in Safari and from the home screen, and on Android. Use HTTPS for phone tests. Check VoiceOver reading order, dialog focus and enlarged text. Confirm the app icons and compare with the approved mockup.
2. Read only, check that all 24 IDs in `lib/onboarding-titles.ts` have non-null embeddings on live. If any are missing, offer a separately approved run of `scripts/backfill-embeddings.mjs` after confirming it covers those IDs. With approval, verify one real Gemini response and the host timeout budget. Check the reason matches the user's tastes.
3. Record live baseline counts and denominators read-only. Count new accounts that swiped at least five distinct movies within 24 hours of signup. For accounts old enough to observe a full week, count those back on days 2–7. Identify the return signal and use the same cohort rules after release.
4. After backup verification, apply the five migrations in order. These are `20261229100000_swipe_action_values`, `20261229100100_card_actions`, `20261229100200_library_and_night_deck`, `20261229100300_daily_picks` and `20261229100400_trial_import`. The fifth serializes trial imports with signed-in swipes. Leave local bootstrap roles and seeds out. Verify the current site still swipes and lists before changing the application.
5. Obtain approval for push, PR, merge and deployment. Merge triggers Netlify. Check live sign-in, a swipe and undo, For you, Library and Group. Check startup after idle separately using the [timing note](slow-server-calls.md). No keep-awake job or region change has been made.
6. If rollback is needed, obtain approval and restore the previous Netlify deploy. Leave the additive database changes and the old `record_swipe_event` function in place. Check sign-in, swipes and lists again.

## Local measurements

The Playwright performance test runs the production build in Chromium at 390 × 844, with 4× CPU slowdown, 150 ms latency, 1.6 Mbps down, 750 kbps up and cache disabled. It times navigation through visible title, and button click through the first animation frame showing a new title. Synthetic titles have no poster download. Local closest matches skip Gemini. These measurements cannot establish hosted startup or real AI latency.

| Moment | Target | Browser frame sample |
| --- | --- | --- |
| Next card | under 100 ms | 16, 8, 6, 9, 6 ms |
| First card | under 2,500 ms | 2,505 ms, missed |
| Existing picks | under 2,500 ms | 2,229 ms |
| Making picks | usually under 10,000 ms | 2,392 ms, local fallback only |

A second browser sample recorded 2,639 ms to the first card, 23/11/7/7/7 ms for subsequent cards, 2,232 ms for existing picks and 2,685 ms for a new local set. After the review fixes, a third run took 2,520 ms for Swipe, 6–13 ms for subsequent cards, 2,234 ms for existing picks and 2,408 ms for a new local set. All three first-card measurements missed the target.

The initial runner-polled sample gave 2,530 ms for Swipe, 2,555 ms for existing picks and 2,556 ms to make a set. The table uses browser frame timestamps to avoid test-runner polling delay. Repeat on real phones before drawing conclusions about the targets.

## Remaining verification

Local screenshots were inspected with synthetic movie titles. The external mockup was unavailable. VoiceOver, physical devices, production data, live payments and real Gemini responses have not been tested. Check the existing Sentry import deprecation and Vite config warning in a separate maintenance pass.
