# Round Barcode

**See how fast an opponent hits, and what they throw first.**

Before a match, a VALORANT coach scrubs hours of VOD to answer two questions: *how quickly does this team commit to a site*, and *what utility do they use to get there*. Round Barcode answers both from GRID match data in seconds.

- **Round barcodes.** Every round becomes a 0:00–1:40 strip: utility casts (colored by agent role), kills, deaths and the plant. Twenty rounds side by side show a team's rhythm at a glance.
- **Tempo groups.** Attack rounds are grouped by when the spike goes down: *Fast hit* (by 0:35), *Default* (0:35–1:05), *Late exec* (after 1:05) or *No plant*. The groups don't depend on the map, so even a small sample gives readable numbers. Pick a map and each group splits by bomb site.
- **Utility map.** Click a group to see where the team's utility came from in the opening 20 seconds, in the buy phase, or later.
- **Habits.** The app finds the spots that repeat: the same agent, the same ability, from the same place, in at least half of the rounds. Each card says how many rounds back it up, such as *"Viper uses Toxic Screen from the marked spot in the buy phase in 97% of Split attack rounds (75 of 77 rounds, 7 matches)"*.
- **Evidence rounds.** Every habit lists its rounds by date, opponent, map and round number, so the coach can jump to them in the VOD. **Copy note** puts the habit, its sample sizes and its rounds on the clipboard as plain text for a scouting doc (full app).
- **Operator profile.** Who gets kills with the Operator, in how many rounds, and where from (marks on the map).
- **Defense view.** The same screen for the defense side: where opponents planted against this team, and the setups this team places during the buy phase.

Every number on screen shows its sample size. Groups with fewer than 10 rounds are marked **thin**.

## Live demo

**https://choiwjun.github.io/round-barcode-demo/** (Cloud9 GC, four of its 2026 opponents, and Cloud9)

The GRID data license allows aggregate results but not the data itself, so the public demo shows **aggregates only**:
tempo groups with their counts, a time profile per group (utility casts per round in 4-second slices instead of one
barcode per round), utility maps binned into a 48 x 48 grid, habit cards, and up to 8 evidence round labels per habit (date, opponent, map, round number, result). No kills, casts or positions of single rounds are published. It is built by
`npm run build:demo` (`tools/build_demo.mjs`) with the same `web/model.js` functions as the full app. The full app, with
one barcode per round and the opponent, event, patch and agent filters, runs locally (see below).

## How it works

```
GRID series feeds (.jsonl.zst)          ability supplement (cast positions)
          │                                         │
          └──────► pipeline/extract.py ◄────────────┘
                       │  one compact file per series: rounds, casts, kills, plant
                       ▼
                 pipeline/aggregate.py
                       │  map outlines from player positions, bomb sites by k-means on plant spots,
                       │  one bundle per team (rounds seen from that team)
                       ▼
                 web/ (static page, no build step)
                       model.js  grouping, habit finder, Operator profile (pure functions, tested)
                       app.js    filters, barcodes, map
```

- **Time zero is the barrier drop.** Times are seconds after the buy phase ends. Buy-phase casts have negative times, so defensive setups appear too.
- **Map outlines** are drawn from the positions where players stood, not from game art.
- **Bomb sites** come from clustering every plant on the map (3 sites on Haven and Lotus, 2 elsewhere). They are named by where they appear on the drawn map (*Top site*, *Left site*), because the data does not label sites.
- **Rolled-back rounds and maps** (technical restores) are removed: the replay replaces the rolled-back round.
- **The habit finder** takes, for each agent and ability, the casts inside the time window. It finds the point with the most *different rounds* within 450 units, and reports that share of the group.

## Run it

You need Python 3.12+ with `zstandard` and `numpy`, Node 22+ for the tests, and the [GRID data starter](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter) cloned **next to** this folder, not inside it.

```bash
git clone https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git ../grid-data
pip install zstandard numpy
export STL_DATA_DIR=../grid-data          # default: ../grid-data

python pipeline/extract.py --jobs 2       # all VALORANT series, about 20 minutes
# or one event: python pipeline/extract.py --filter "Game Changers NA - Split 2 2026"
python pipeline/aggregate.py              # writes web/data/
npm run serve                             # http://localhost:8731/?team=3429
npm test                                  # web model tests
npm run test:py                           # pipeline tests
npm run build:demo                        # aggregates-only demo in build/demo-site/
```

`?team=<GRID team id>&map=lotus&side=def&agent=sova` opens a team, a map, a side and an agent filter directly. Cloud9 GC is team `3429`.

## How it was built

JetBrains Junie wrote most changes after the first version: three runs in Junie CLI (pipeline tests, a bug fix, the Agent filter) and one task in the JetBrains Air desktop app (Copy note). Each diff was reviewed and re-tested before commit. Details: [docs/TOOLING.md](docs/TOOLING.md) and [AI_SHOWCASE.md](AI_SHOWCASE.md).

## Data license

The GRID data is licensed for this hackathon only. This repository contains **no data**: `build/` and `web/data/` are git-ignored, and so are `*.zst`, `*.jsonl` and other data formats. Check before you push:

```bash
git ls-files | grep -Ei '\.(zst|jsonl|parquet|sqlite|duckdb)$|grid-data|web/data|build/'   # must print nothing
```

## Not endorsed by Riot Games

Round Barcode was created under Riot Games' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project. No Riot artwork is used: map shapes are drawn from match data.

## License

Code: MIT (see [LICENSE](LICENSE)). The GRID data is not covered.
