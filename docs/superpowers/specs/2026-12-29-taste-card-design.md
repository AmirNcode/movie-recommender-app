# Taste card and four fixes: design

Status: draft for Amir's approval. Nothing is built.
Mockup: https://claude.ai/artifact/YBMeybYmZCfq35yiiQ6dWu (private to Amir, sample data)

**[Amir]** marks what Amir decided. **[call]** marks a proposal Amir can overrule.

## Why

- Choosing on a movie page leaves people stranded there.
- Movie Night asks signed-in people for a nickname every time.
- Five near-identical picks give no real choice.
- People want to see their taste, show it to friends, and pull those friends into the app.

## Goals

1. After a choice on a movie page, the next movie is one step away.
2. A signed-in person types their nickname once.
3. The five daily picks span genres, also when Gemini fails.
4. A taste card that is worth collecting and sharing, and that a stranger can earn without an account.

## Not in this work

- Letterboxd and Netflix import: on hold **[Amir]**.
- Saving friends' cards into an album, comparing two cards, trading. Possible later.
- Any change to billing or to the hidden Cinema DNA feature.

## It has failed if

- A shared card reveals an email, a disliked movie, or anything the person did not see first.
- A friend opens the link, rates five movies, and gets no card.
- Picks become random in the name of variety.

## 1. Choosing on a movie page

Not for me, a saved rating, or Want to watch saves the choice and returns to where the person came from **[Amir]**:
Swipe on its next movie, For you on its next pick, or the same Library list. A direct visit goes to Swipe.
"Seen it" opens the rating sheet and only returns after a rating. Tapping the choice already made returns without saving again.
From Swipe, Undo still reverses the choice.

## 2. Nickname

Prefilled when hosting or joining, from the person's most recent room, and still editable **[Amir]**.
`night_members` already stores it, so no database change is needed. Never prefilled from the profile name, which may be a real name **[call]**.
Guests without an account are unchanged.

## 3. Varied picks

**What happened:** production logged `DAILY_PICKS_RANK_FAILED` at 20:08 UTC on 2026-12-29. The fallback took the five closest movies with no variety rule. The log does not say why Gemini failed.

**Rule [call]:** two picks may not have the same first genre, may not share more than one genre, and may not be from the same title series.
TMDB has no single franchise for the Marvel films and we store none, so "one per franchise" cannot be checked directly. In the local catalogue, 29 of 36 pairs of Marvel films have different first genres, so that test alone is too weak. No pair passes the full rule.

The rule applies to Gemini's answer, the fallback and the popular fill. It loosens step by step rather than return fewer than five.
A genre the person has only rejected (three or more times, never liked) is avoided until the last step. A pick outside their usual genres says so.
The log records the kind of failure, never the message, which could quote someone's viewing history. The fix for that failure itself is unknown until the log shows it.

## 4. Slogan

"For the love of cinema" **[Amir]** under the logo on landing, login, signup and password pages, and on every taste card. The landing headline stays.

## 5. Taste card

### What is on it

Card name, finish, archetype, a projector fan of up to five favorite genres, three loved posters, movies seen, favorite decade, favorite director, Filmmoo and the slogan.

- **Archetype:** a trait plus a genre character, such as "Devoted Star Voyager". Computed by rules, so it is free, instant and does not depend on Gemini **[call]**. 6 traits × 18 genres = 108 combinations.
- **Finish:** Matinee from 5 movies rated, Premiere from 25, Festival from 75, Gold reel from 150 **[call]**. This is the reason to come back.
- **Data:** movies seen and rated, plus Not for me **[Amir]**. Want to watch does not count.
- Below 5 rated movies: a locked card that says how many are left.

### Where

A preview at the top of Library opens `/library/taste`: the card, Share, Save image, progress to the next finish, and a chart of likes and passes by genre. The chart is private. Free for everyone **[Amir]**.

### Sharing

1. Share card opens a sheet with the card as others will see it and an optional card name, prefilled with the Movie Night nickname and editable. Empty means no name **[call]**.
2. "Create link" stores a snapshot and gives `/t/<id>`, then Share and Copy link. If the card changed since the preview, it shows the new one first.
3. One link per person **[call]**. Sharing again updates the card behind it. Stop sharing deletes it, and old links stop working. Pictures already sent in a chat can stay there.
4. Save image is separate and makes nothing public.

Public: card name, archetype, finish, genre fan, counts, decade, director, three loved titles with posters. Never: email, account id, dislikes, passes.

### What a friend sees

The link previews as a picture of the card. The page shows the card and "Get my taste card", which opens the existing trial with no account.
After 5 rated movies they see their own card at once, then "Create account to keep it". Signing up in the same browser opens that card. The trial grows from 12 to 24 movies for people who have not rated 5 yet. Someone who has seen fewer than 5 of the 24 gets a card by signing up and swiping on.

## Approaches considered for the card

| Approach | Trade-off |
|---|---|
| **Rules, snapshot in its own table (chosen)** | Free, instant, private by default. Archetypes are from a fixed list. |
| Reuse Cinema DNA | Built, but needs a Gemini call per card, is Pro-only, and Gemini failed in production today. |
| Live public profile | Always current, but publishes every later rating without the person looking. |

## Left to the builder

Exact spacing, motion, and wording that is not quoted here.
