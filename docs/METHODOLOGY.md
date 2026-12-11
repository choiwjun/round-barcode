# Methodology

## The question

An analyst preparing for a VALORANT match wants to know three things about the
opponent:

1. **How fast do they hit?** Do they rush a site, play a default, or execute late?
2. **What do they throw first?** Which utility shows up at the same spot round
   after round?
3. **How sure can I be?** Is this a habit, or three rounds that happened to look alike?

Round Barcode answers these from GRID match data. Every claim on the page
carries its sample size and an evidence badge.

## From events to rounds

GRID ships each series as zstd-compressed JSON lines. Each line is an envelope
with an `occurredAt` time and a list of events. `pipeline/extract.py` streams
these files and keeps only the event types it needs:

| Event | What we take from it |
|---|---|
| `series-started-game` | map name, game patch |
| `game-started-round` | round number |
| `round-ended-freezetime` | each team's side, each player's agent, and t0 (barrier drop) |
| `player-used-ability` | who cast what, and where (from the ability supplement when available) |
| `player-damaged-player` | time and side of the first damage in the round |
| `player-killed-player` | time, sides, positions, weapon, killer, victim |
| `player-completed-plantBomb` | plant time and position |
| `player-completed-defuseBomb` | defuse time |
| `team-won-round` | winner and win type |
| `game-!started-round`, `series-!started-game` | rollbacks (see *Technical restores*) |

All times are measured from the barrier drop, so `0:20` means 20 seconds into
the action phase. Buy-phase casts get negative times.

**Technical restores.** Matches sometimes roll back a round, or a whole game,
after a technical pause. GRID marks this with `game-!started-round` and
`series-!started-game`. When a round restarts, the extractor drops the earlier
copy of that round and of any later rounds. Without this, the same round can
show up twice with different outcomes. We saw this in real series (round 11
appearing twice) and checked that the fixed output has one row per round.

## Finding bomb sites without labels

The data has plant positions but no site names. For each map we run k-means on
all plant positions: 3 clusters on Haven and Lotus, 2 everywhere else. Each
cluster becomes a site. We name the sites by position along the map's longer
axis (Left/Middle/Right or Top/Middle/Bottom), and the names are drawn on the map
so the reader can check them.

## Tempo groups

Attack rounds are grouped by plant time:

| Group | Rule |
|---|---|
| Fast hit | plant by 0:35 |
| Default | plant 0:35–1:05 |
| Late exec | plant after 1:05 |
| No plant | round ends without a plant |

When a single map is selected, plant groups are split by site ("Fast hit · Top
site"). On defense the question flips: where do opponents plant against this
team, and how often do they not plant at all?

## Utility habits

For each group and time window (default 0:00–0:20; buy phase on defense), we
look at every (agent, ability) pair. For each one we search for the point that
the most distinct rounds have a cast within 450 game units of. A pair counts
as a habit when:

- it appears in at least **50%** of the group's rounds, and
- in at least **5** rounds.

Counting distinct rounds, not casts, stops a player who spams one ability in a
single round from creating a false habit. The result is a sentence a coach can
read out loud: *"FlyQuest Red Viper uses Toxic Screen from the marked spot
before the barrier drops in 52% of all defense rounds."*

## Evidence strength

| Badge | Rounds behind the claim (for a habit: the rounds where it appears) |
|---|---|
| solid | 20 or more |
| fair | 10–19 |
| thin | fewer than 10 |

Every group card, habit and table row shows its `n`, the number of distinct
matches, and the win rate in those rounds. The evidence table lists the exact
rounds, so an analyst can open the VOD and check.

## Map outlines without Riot art

We do not use official minimaps. The outline is an occupancy grid (192×192)
built from every cast and kill position on that map. Cells hit at least twice
are drawn and smoothed. The shape comes from where players actually stood.

## What we checked

- Synthetic unit tests for grouping, tempo, habit search, Operator profile and
  wording, and the Agent filter (`npm test`, 9 tests). They run without GRID data.
- Synthetic pipeline tests for round boundaries, plants, first kills, casts,
  site clustering and the zero-width map case (`npm run test:py`, 6 tests, with
  warnings as errors).
- Manual checks against known rounds: duplicate-round removal on a restored
  series, site names on Lotus and Haven, and defense wording.
- Full extraction: 153 teams, 42,525 rounds, 13 maps.

## Limits

- Casts without a supplement position fall back to the caster's GRID position,
  which can sit a little off the landing spot.
- Sites are clusters, not official callouts. On a map with few plants the
  clusters can drift.
- A habit says *where and when*, not *why*. The barcode and evidence table are
  there so a human can judge the context.
