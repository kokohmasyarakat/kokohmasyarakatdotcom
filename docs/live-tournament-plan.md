# Live tournament system: findings, plan and questions

Step 1 of [live-tournament-spec.en.md](live-tournament-spec.en.md). No application code, schema or data
was changed in this step. The plan was approved on 29 December 2026.

Read on 23 December 2026 at commit `419346c`. `origin/main` is one merge commit newer (`e6c53d8`) with
exactly the same files. The live database was not touched. The December and November tournament pages
were read as a normal visitor.

## 1. Summary

- The feature fits the site without changing any existing table, result, formula or URL. Live events get
  their own new tables, and a finished event writes the same result rows an admin types today.
- The league formula is what we thought, and it lives in one file.
- The two published tournaments already answer several questions: byes were counted as wins, top cut
  matches were not counted in W/L, and a player who dropped was still counted as a participant.
- The 12 questions in section 6 are settled. Questions 3 and 7 have their own answers; for the other 10
  the recommendation was accepted on 29 December 2026.

## 2. What exists today

### Stack and login

| Topic | Today | Where |
|---|---|---|
| App | Next.js 16 App Router on Cloudflare Workers through OpenNext | `custom-worker.ts`, `wrangler.jsonc` |
| Database | Cloudflare D1 (SQLite) with Drizzle, 6 migrations | `src/db/schema.ts`, `drizzle/migrations/` |
| Other storage | KV for the leaderboard cache, R2 for images, a Queue for email | `wrangler.jsonc` |
| Login | Better Auth: email and password, or Google | `src/lib/auth.ts`, `src/lib/session.ts` |
| Languages | English and Indonesian, chosen by cookie | `messages/en.json`, `messages/id.json` |
| Deploy | Merging to `main` runs the tests, migrates the live database and deploys | `.github/workflows/ci.yml` |

### Roles

- There are two roles, `player` and `admin`. **There is no TO role.**
- Admin also requires one of two email addresses fixed in code (`src/lib/master-admin.ts`). Promoting
  anyone else does nothing. This was a deliberate choice: the list cannot be widened from the admin
  screens.
- Every admin page and action checks this on the server (`requireAdmin` in `src/lib/session.ts`), and so
  does the layout around all of `/admin`. A TO page therefore cannot live under `/admin` unless the TO
  is a master admin.
- Adding a third role to the `users` table would mean rebuilding that table, because SQLite cannot edit
  its role check. A separate small table of TOs avoids that.

### Data

| Data | Table | Notes |
|---|---|---|
| Tournament | `tournaments` | Status runs draft, published, registration open, registration closed, in progress, completed (or cancelled). `format` is free text such as "Swiss, 5 Rounds, Top 8". `bonus_points` is set per tournament. |
| Entry | `registrations` | One per player per tournament. Has status, payment and `checked_in_at`. Its `seed` column is a player's seeding number, not the random seed for pairings. |
| Result | `results` | One per player per tournament: `placement`, `place`, `wins`, `losses`, `no_show_losses` (WO), `points_awarded`. A `draws` column exists, but the results screen never fills it and the formula ignores it. |
| League | `series` | Best X results or all, plus tiebreakers. The leaderboard is calculated from published results and cached in KV, never stored in D1. |
| History | `audit_log` | Who changed what, with before and after. Has a screen at `/admin/audit`. |

There is no data on rounds, tables, matches or opponents.

### How results are entered

`/admin/tournaments/[id]/results` has a grid, with Excel, CSV or paste import. The admin picks a
placement and enters W, L and WO for each player, saves a draft, then publishes. Publishing calculates
the points, completes the tournament and emails the players (`src/app/admin/results/actions.ts`,
`src/lib/domain/results-input.ts`).

### The league formula, confirmed

All of it is in `src/lib/leaderboard.ts` (`pointsFor`, line 65):

```
final score = (5 x W + 2 x L + 1 x WO + placement bonus) x participants
```

- **Participants** is the number of players in the results, not the number registered. Adding or
  removing one player changes everybody's score.
- **Bonus** defaults: Champion 150, Runner-up 80, Top 4 40, Top 8 15, Top 16 0. Each tournament can set
  its own.
- **Top 16** is a real band in the code (places 9 to 16, at most 8 players), but is worth 0 by default.
  Both published tournaments show places 9 and below as "Participant", not "Top 16". The band still has
  an effect at 0 points: a "best single finish" tiebreaker ranks a Top 16 above a Participant.
- **WO** means a loss by not showing up. It is counted instead of a normal loss, not on top of it.
- `points_awarded` is stored when results are published, so old scores do not move by themselves.

**Two scoring systems, kept apart.** Swiss match points (win 3, loss 0; there are no draws) only decide pairings and
standings during the event. League points (5 per win, 2 per loss, 1 per WO) are calculated at the end by
the existing file. The new engine will never contain the league numbers.

### What the published tournaments show

Players are left unnamed here. These are deductions from the totals; the owner should confirm them.

| | December (30 players, 5 rounds, Top 8) | November (29 players, 5 rounds, no top cut) |
|---|---|---|
| Total W | 75 | 75 |
| Total L | 73 | 70 |
| WO | none | none |
| Champion | 5 W, 0 L = 5,250 | 5 W, 0 L = 5,075 |

- **Byes count as W.** November had 29 players: 14 matches and one bye per round. That gives exactly 75
  wins and 70 losses over 5 rounds, which is what the page shows.
- **Top cut matches do not count.** December had a Top 8, yet nobody has more than 5 matches. All the
  totals fit the 5 Swiss rounds alone.
- **A dropped player still counts.** One December player has 1 W and 2 L. That fits a drop after round 3
  with a bye in rounds 4 and 5 for someone else. The two missed rounds were left out, not entered as L
  or WO, and the player was still one of the 30 participants.
- **Without a top cut, the bonus follows the Swiss standings.** November had no cut but still awarded
  Champion through Top 8. With a top cut, only players in the cut get a bonus (question 7).

### Code to reuse

| Need | Already there |
|---|---|
| Entrants, check-in, walk-ins | `src/app/admin/entries/actions.ts` (a walk-in gets a placeholder account, so league points work) |
| History of changes | `auditEntry` in `src/lib/audit.ts`. Logging live changes against the tournament makes them show in the existing audit filter |
| Checking and saving results | `checkResults`, `saveResults` and `publishResults` |
| Placement and points | `placeOfPlacement` and `pointsFor` |
| Testing against a real local D1 with many requests at once | `tests/integration/d1.ts`, `registration-race.test.ts` |
| Countdown for the timer | `Countdown` in `src/components/arena/motion.tsx` |

## 3. What the manual result format cannot express

| Swiss event | In today's results | Question |
|---|---|---|
| Double loss | Possible as L or WO for both; not defined | 4 |
| Bye | Only as an ordinary W | 2 |
| Rounds a late player missed | L, WO or nothing | 5 |
| Top cut wins and losses | Not separated from Swiss | 6 |
| Exact order below Top 8 | Lost: every "Participant" is stored as place 9 | None. The live page keeps the full order |
| Match details and tiebreakers | Lost | None. The live page keeps them |

## 4. How the difficult parts will work

### Never creating a round twice

D1 has no interactive transactions, but a `batch` is all or nothing **if a statement fails**. The site's
usual pattern, "update only where the status is still X", does not fail when it matches nothing, so the
rest of the batch would still be written.

The plan uses two protections in the same batch:

1. Each live event has a `version` number. Every change states the version it was based on. If that is
   out of date, a database check fails and the whole batch is undone.
2. A unique rule on tournament, stage and round number.

I tested this on a throwaway local D1: 20 round creations at once gave exactly one round with its matches,
and the other 19 left nothing behind. A second test confirmed that the usual pattern would have written
rows. The version also stops a round being built from standings that changed a second earlier.

Two TOs entering results for different tables at the same moment will not see an error, because the
server reloads and retries. If both edit the same match, the second is told that it changed.

### Live updates on phones

Pages are rendered on every request and sent with `no-store`, so refreshing whole pages would be
wasteful. Instead:

- The page opens as a normal server-rendered page.
- Every 10 seconds it asks a small address whether the version changed. If not, the answer is empty.
- It stops while the phone is locked or the tab is hidden, and refreshes on return.

150 phones make about 15 small requests a second. WebSockets would need Durable Objects, which the site
does not use, to save a few seconds. I do not recommend them for this.

The limit per IP address must stay generous, because a whole venue can share one address.

### New tables

Only new tables, so no existing row is rewritten:

| Table | Holds |
|---|---|
| `live_events` | One per live tournament: Bo1 or Bo3, rounds, top cut, third-place match, random seed, stage, version |
| `live_players` | Who is playing and whether they dropped (rounds a late player missed are "missed" matches) |
| `live_rounds` | Swiss or top cut, round number, draft or published, timer end |
| `live_matches` | Table number, players, game score, and type: normal, bye, WO, double loss or missed round |
| `live_staff` | Which account may run which tournament (question 1) |

- Standings are never stored. They are calculated from `live_matches` each time.
- Live changes must not touch `tournaments.updated_at`. The leaderboard cache depends on it, so every
  match result would otherwise force the league table to be rebuilt.
- Deleting a tournament and exporting a player's personal data must include the new tables
  (`deleteTournament`, `src/lib/data-export.ts`).

### From live event to league points

1. The TO locks the event.
2. The server turns the matches into one row per player: placement, W, L, WO.
3. The rows go through the same check and save as the manual grid, as a **draft**.
4. A master admin reviews them on the existing results page and presses Publish.

`pointsFor` stays the only place that calculates league points. Before publishing, an event can be
unlocked and corrected. After publishing, corrections use the existing results grid. A tournament that
already has results cannot be started as a live event.

### Addresses

`/tournaments/[slug]` stays as it is and gains a link when a live event exists. New pages:

- `/tournaments/[slug]/live` for the public
- `/organizer/[tournamentId]` for the TO

## 5. Stages

Each stage is its own branch and pull request, with an explanation before the next begins. Merging
deploys to production, so stages 2 to 4 stay invisible to players until a live event is created. No real
event should be run on it before stage 5 and a rehearsal are done.

### Stage 1: engine and tests

- **Changes:** new folder `src/lib/tournament/` with standings, pairings, bracket and conversion to
  result rows. No database, no pages. The tiebreaker order is one list in one place.
- **Tests:** everything in the spec's Step 4 list, plus 128 players over 9 rounds within a time limit,
  small groups where a rematch is unavoidable, a draw being refused, a Top 4 event giving Swiss places 5
  to 8 no bonus, an event with no cut giving Swiss places 1 to 8 their bonus, and all tiebreakers checked against a hand-worked example.
- **Risk:** low. Nothing uses it yet. The danger is a misunderstood rule, so questions 2 to 9 and 12 were settled first.

### Stage 2: database

- **Changes:** one migration that only adds tables, and the functions that create rounds, save results
  and drop players.
- **Tests:** against a real local D1: 20 simultaneous round creations, a result changed while a round is
  being created, two TOs on the same match, and a check that existing tables are identical before and
  after the migration.
- **Risk:** low to medium. The migration runs on the live database on merge, but only adds tables.

### Stage 3: TO pages

- **Changes:** start an event from checked-in players; add walk-ins and late players; create, adjust,
  publish and regenerate rounds; enter and correct results; drop and undrop; timer; close Swiss; create
  the top cut; and TO access if approved.
- **Tests:** Playwright on a phone-sized screen for a full small event, a double click on "Create round",
  and a normal player being refused on every TO page and action.
- **Risk:** medium. This is the largest stage and opens a new permission. A TO must not see players'
  emails or phone numbers, which the existing entries page shows.

**As built:** `/organizer/[id]`, for master admins and the TOs named on the tournament's admin page. A TO
also finds it under "My tournaments". Choices made on the way:

- A TO sees display names only: no real names, emails or phone numbers.
- An admin closes registration; only then can the TO start the event. The event is open to changes only
  while the tournament is in progress, so cancelling or completing it also closes the TO page.
- Best of 1 or 3 is fixed at the start, so the form has no default. Rounds and top cut can change during Swiss.
- A TO can add any account by display name, or a walk-in without an email. They count as checked in.
- The page shows other people's changes after a reload or an own change; it does not refresh by itself.
- Until stage 5 the final results are entered by hand on the existing results page.

### Stage 4: public pages

- **Changes:** the live page with pairings, name search, standings, bracket, match history and automatic
  refresh, in both languages.
- **Tests:** Playwright on a phone in both languages; draft pairings never visible; the page updates after
  a result; deleted accounts shown as "Former player".
- **Risk:** low to medium. The main concern is venue load, checked with 200 simulated phones.

**As built:** `/tournaments/[slug]/live`, linked from the tournament page once the event has started.
Pairings, standings, bracket, search by display name, and a card with one player's matches.

- Drafts of a round never leave the server. The page data holds display names, no account ids, real names or emails.
- An open page asks `/api/live/[slug]` every 10 to 12 seconds whether the event's version changed, and loads
  data only then. It rests while the phone is locked and stops once the tournament is completed.
- Changing the tournament's status does not change the version, so a page that was already open shows the new
  status after a reload.
- The page is not in the sitemap and is marked noindex; the tournament page stays the one for search engines.

### Stage 5: results and league points

- **Changes:** lock and unlock; write draft results through the existing save path. That path is split
  so both screens share it, without changing what it does.
- **Tests:**
  - Before the split, tests that fix today's behaviour for saving, publishing and recalculating.
  - The full simulation: 30 players, 5 rounds, Top 8, with one drop after round 3 to match December's
    shape. It must give 30 rows, 75 W, 73 L, one Champion, one Runner-up, two Top 4, four Top 8 and 22
    Participants. A 5-0 Champion must score 5,250.
  - The scores of both published tournaments recalculated from their published W/L and compared.
- **Risk:** the highest, because it touches the code that writes league results. The draft step means a
  person sees the numbers before they count.

**As built:** "Lock and send results" on the TO page once every round is played. It is `lockLiveEvent` in
`src/lib/live-events.ts`, and shares its save code with the results screen through `src/lib/save-results.ts`.

- Locking replaces any draft typed in by hand; the old draft stays in the audit log. Unlocking removes the draft.
- A lock, an unlock and a publish at the same moment cannot leave published results without points: each
  checks the other's work in the same write.
- An admin can still type and publish results by hand if a live event has to be abandoned. The results page
  warns when the event is not locked yet.
- The published scores of both existing tournaments (30 and 29 players) were recalculated from their public
  pages with this code: all 59 are identical.

**Rehearsal.** Before the first real event, run a mock event with 8 or more people on their own phones.
This needs a test site. The preview settings in `wrangler.jsonc` still have a placeholder address, so
login there probably does not work yet and must be set up first.

## 6. Questions for the owner

All settled. "Accepted" means the recommendation was approved as written on 29 December 2026.

1. **Who may run a live event?** Today only the two master admin accounts can.
   *Accepted:* master admins can name a TO per tournament. The TO can run only that event, cannot
   publish league results, and cannot see emails or phone numbers. If the two master accounts will always
   run events themselves, this can be left out.
2. **How is a WO recorded, and is a bye a WO?**
   *Accepted:* the absent player gets WO (0 Swiss points, 1 league point). The opponent gets a full
   win, 2-0 or 1-0 (3 Swiss points, 5 league points). A bye is a normal W, not a WO, as in November.
3. **What is a draw worth in the league?**
   *Answered:* there are no draws. Every match ends with a winner, or a double loss. The system does not
   offer or accept a draw.
4. **What is a double loss worth in the league?**
   *Accepted:* L for both (2 points each) if they played, or WO for both (1 point each) if neither
   showed up.
5. **What do a late player's missed rounds count as?**
   *Accepted:* in Swiss, each is a loss (0-2 or 0-1) that counts as a round played, so it lowers their
   MW% and GW%. In the league, each is a WO (1 point). The same applies to someone who drops and
   returns. Rounds after a final drop are not recorded, as in December.
6. **Do top cut matches count towards W and L in the league?**
   *Accepted:* no, Swiss rounds only. The top cut only decides the placement bonus. December appears
   to have been done this way.
7. **Who gets the bonus when there is a Top 4, a Top 2 or no top cut?**
   *Answered for Top 4:* only players in the top cut get a bonus. Swiss places 5 to 8 are "Participant"
   with bonus 0, and keep their W, L and WO points. The same rule gives a Top 2 only Champion and
   Runner-up.
   *Answered for no cut (29 December 2026):* unchanged from today. Swiss places 1 to 8 get Champion
   through Top 8, as in November.
8. **What about Top 16?** It is not on your list, but the code has it at 0 points.
   *Accepted:* places 9 to 16 stay "Participant", as now. They become "Top 16" only when a tournament
   gives Top 16 a bonus above 0 and its top cut includes them, or it has no top cut.
9. **Who counts as a participant?** This multiplies everybody's score.
   *Accepted:* everyone who was paired at least once, including players who dropped later or lost
   round 1 by WO. People who registered but never checked in do not count.
10. **What are the round times?**
    *Accepted:* 30 minutes for Bo1 and 50 for Bo3, adjustable per tournament. When time runs out the
    timer only alerts; the TO enters a winner or a double loss, because there are no draws.
11. **Should players report their own results?**
    *Accepted:* not in the first version. TO entry is simpler and safer. It can be added later without
    changing the rest.
12. **What if players are still tied after all four tiebreakers?** Your rules do not say. In Bo1 this is
    more likely, because GW% nearly always equals MW%.
    *Accepted:* a random order fixed by the tournament's seed, so it is fair, repeatable and does not
    change on refresh.

## 7. Gaps in the rules, and what I will do unless told otherwise

- **Everyone still playing has had a bye:** it goes to the lowest-ranked player among those with the
  fewest byes.
- **The bye would force a rematch:** it moves up to the next lowest player instead, because the rules
  allow a rematch only when nothing else works.
- **Regenerating gives the same pairings:** the same seed and standings always do. In round 1,
  regenerating uses a new, logged attempt number. In later rounds the pairings change only if players or
  results changed; the TO can swap players by hand.
- **Correcting an old result:** standings update, but rounds already published are not re-paired. If the
  top cut exists, a Swiss result can only be changed after the cut is removed, and only while no top cut
  match has a result.
- **A player drops before the bracket is published:** the next player in the standings moves up.
- **A player drops during the top cut:** the opponent advances by walkover, and the player keeps the
  placement they reached. Nobody replaces them.
- **Double loss in the top cut:** not allowed. The TO must choose who advances.
- **Third-place match:** decides only the order shown on the live page. Both players keep the Top 4 bonus.
- **33% minimum:** used as exactly 0.33.
- **Round suggestions:** fewer than 4 players cannot start. Above 128, the suggestion is 8. The top cut
  cannot be larger than the number of players still in.
- **At most 10 Swiss rounds.** Pairing is instant up to there. Far beyond it (over 20 rounds) the search
  for a pairing without rematches becomes slow. The TO page will enforce this limit.
- **Games in a double loss or missed round:** both count as lost 0-2 (0-1 in Bo1) for GW%.
- **A player whose only opponents were byes** has OMW% and OGW% of 33%.
- **A dropped player in an event with no top cut** keeps their Swiss place, so also any bonus for it.
- **WO is blank when there is none,** matching the published tables, which show "-".

## 8. Not checked

- Stage 4: speed was only measured on the local development server, not on Cloudflare.
- Stage 3: the browser test (`tests/e2e/organizer.spec.ts`) runs in CI; it could not start Chrome in the
  sandbox. The same event was run by hand on a phone-sized screen on a local copy.
- Stage 2: the migration ran on local databases only, not yet on the preview or live database.
- The locking test used a local copy of D1, not Cloudflare's servers.
- Whether the preview site works was judged from its settings only.

Noticed, outside this task: in `changeTournamentStatus` (`src/app/admin/tournaments/actions.ts`, line 86),
if two admins change a status at once, the one who loses still gets an audit log entry for a change that
did not happen. It affects the log only.
