# Live tournament system: the owner's request

English version of the site owner's Indonesian request for https://kokohmasyarakat.com. It keeps every
rule and number and adds nothing. Findings, gaps and questions are in
[live-tournament-plan.md](live-tournament-plan.md).

## Goal

Add a tournament system to the site: Swiss pairing per round, standings with tiebreakers, and a top cut,
like standard TCG tournament software.

Today, results are only entered after the event. The owner wants to run events live:

- The TO (tournament organiser) creates the pairings for each round and enters the results.
- Players see their table and the standings on their phones.

## Hard limits

- Existing tournament results, the league points formula, the leaderboard and current page URLs must not
  change or break.
- At the end of a tournament, the new system only produces result data in the same format that is
  entered by hand today.

## Step 1: study first, no code

Report on:

- the stack, the database, login, and the admin/TO roles;
- the data structure for tournaments, player registration, results (placement, W/L/WO, bonus) and the
  league leaderboard;
- the league points formula in use (final score, and bonus Champion 150, Runner-up 80, Top 4 40,
  Top 8 15) and where it is computed.

Then give a staged plan and a list of questions before changing anything.

## Step 2: rules

Build a pure engine module with no database and no UI (for example `lib/tournament/`). It takes players
and matches, and returns standings, pairings or a bracket. Standings are always recomputed from match
data and never stored separately.

### Match score

| Result | Swiss match points |
|---|---|
| Win | 3 |
| Draw | 1 (superseded on 23 December 2026: there are no draws) |
| Loss | 0 |
| Bye | 3 (counts as a win) |
| Double loss | 0 for both players |

- Matches are best of 1 (Bo1) or best of 3 (Bo3), chosen per tournament.
- A bye is recorded as 2-0 in Bo3 and 1-0 in Bo1.
- Ask the owner how a WO is recorded, and whether a bye counts as a WO.

### Tiebreakers

In this order:

1. Match points
2. OMW%
3. GW%
4. OGW%

Definitions:

- MW% = match points / (3 x rounds played), minimum 33%.
- GW% = game points / (3 x games played), minimum 33%.
- OMW% = the average MW% of all opponents.
- OGW% = the average GW% of all opponents.
- A bye is not an opponent.

The tiebreaker order must be easy to change.

### Swiss pairing

- Round 1 is random from a seed, so it can be repeated and audited.
- Later rounds: sort by standings, pair from top to bottom, and avoid rematches with backtracking. A
  rematch is allowed only when there is truly no other option.
- With an odd number of players, the bye goes to the lowest-ranked player who has not had one.
- Dropped players are no longer paired but stay in the standings.
- Late players enter with 0 points (losses) for the rounds they missed.
- Suggested number of rounds, which the TO can change:

| Players | Rounds |
|---|---|
| 4-8 | 3 |
| 9-16 | 4 |
| 17-32 | 5 |
| 33-64 | 6 |
| 65-128 | 7 |

### Top cut

- Top 2, Top 4, Top 8 or none, taken from the top of the Swiss standings and skipping dropped players.
- Top 8 bracket: 1v8, 4v5, 2v7, 3v6.
- Top 4 bracket: 1v4, 2v3.
- Winners of consecutive tables meet in the next round.
- No draws in the top cut.
- A third-place match is optional.
- Final order: Champion, Runner-up, Top 4, Top 8, then everyone else by Swiss standing. This feeds the
  existing league bonus formula.

## Step 3: features

### TO/admin pages (authorised roles only)

- Start a tournament from the registered players, with check-in, walk-in players and late players.
- Create a round. Pairings can be adjusted (swap players) before they are published.
- Enter and correct results, with a log of who changed what.
- Drop and undrop players.
- Regenerate the pairings of a round that has no results yet.
- Round timer.
- Close Swiss, create the top cut, then lock the final result into the tournament's result data.
- Creating a round must be safe against double clicks or two admins at once (transaction or lock), so a
  round is never created twice.

### Public page per tournament

Comfortable on a phone at the event:

- the current round's pairings, with table numbers and a name search;
- full standings with tiebreakers;
- the top cut bracket;
- each player's match history;
- automatic updates (realtime or periodic refresh);
- Indonesian or English, following the site.

### Optional, ask the owner first

Players report their own result and the opponent confirms it.

## Step 4: tests

Unit tests for the engine:

- odd and even player counts;
- no rematches;
- the same player never gets two byes;
- dropped players and late players;
- tiebreakers, including the 33% floor;
- double loss;
- Top 8 and Top 4 brackets;
- the same seed gives the same pairings.

A full simulation: 30 players, 5 Swiss rounds, Top 8, through to the final results and league points,
compared with the format of the tournament "Liga Marvel Koko(h) - Card Capture Desember" already on the
site.

## Way of working

Work in stages, and explain what changed at each stage before continuing:

1. Engine and tests
2. Database
3. TO pages
4. Public pages
5. Integration with results and league points
