# How Junie helped build Round Barcode

Round Barcode is a VALORANT scouting tool built on GRID match data. This page shows how Junie CLI
worked on it: what it was asked, what came back, and what was checked before the change was accepted.

Who did what: Junie CLI wrote the changes. A separate AI agent (OpenBot) wrote the briefs, reviewed
each diff, re-ran the checks and made the commits. No person reviewed the diffs line by line.

## Setup: rules first

GRID's data license does not allow the data in a public repo. Before Junie touched the code, the reviewer wrote
`.junie/guidelines.md` with the hard rules: no `.zst`/`.jsonl`/`.csv`, no `build/` or `web/data/` in
git, synthetic test data only, and no Riot art. Each brief ended with "run the tests, both must pass,
do not commit", so every change stopped at a diff that could be reviewed.

## 1. Tests for the data pipeline

**Asked:** unit tests for `pipeline/extract.py` and `pipeline/aggregate.py`, with synthetic events
only, and the smallest refactor needed to separate logic from file I/O.

**Junie:** split the round builder out as `process_series(row, lines, supp)`, so tests can feed it a
list of strings instead of a compressed GRID file. It wrote tests for round boundaries, plants, first
kills, utility casts and site clustering.

**Checked:** a refactor of a data pipeline is only safe if the data does not change. The reviewer re-extracted the
28 Cloud9 series and rebuilt the files for all 153 teams. They matched the earlier output.

## 2. A strict re-run that found a real bug

Junie's test run printed a `RuntimeWarning` and Junie called it fine. The reviewer re-ran the tests with
warnings as errors. They failed: when every point on a map has the same coordinate, the map frame
is 0 units wide and the grid cells become NaN.

The reviewer sent that back as a note in the same Junie session (a second run). Junie fixed `build_maps`, added a test
for exactly that case, and turned on `-W error` for the Python tests, so the next warning fails the
build.

## 3. A feature: the Agent filter

**Asked:** a filter for rounds where the scouted team played a given agent, with round counts in the
options, a shareable `?agent=` link, and a reset when the team changes. The logic had to stay in the
DOM-free `web/model.js`.

**Junie:** a one-line change in `applyFilters`, the select and its URL wiring in `app.js`, and a
synthetic test.

**Checked:** in the browser, `?team=3429&agent=sova` opens Cloud9 GC with "Sova (42)" selected. The
view narrows to 24 attack rounds, and switching team resets the filter.

## What worked

- **Short, testable briefs.** Each task named its files, its tests and "do not commit". Each one took
  Junie about two minutes.
- **Guidelines as guardrails.** The data rules lived in `.junie/guidelines.md`, not in every prompt.
  None of the three runs (two sessions) touched data files.
- **A separate check keeps the last word.** Junie's own summary said "tests pass despite warnings".
  Accepting that would have hidden a NaN bug. The reviewer re-ran the tests strictly instead.
