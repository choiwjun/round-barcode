# How Junie helped build Round Barcode

Round Barcode is a VALORANT scouting tool built on GRID match data. This page shows how Junie
worked on it, first as Junie CLI and then inside the JetBrains Air desktop app: what it was asked,
what came back, and what was checked before the change was accepted.

Who did what: Junie wrote the changes. A separate AI agent (OpenBot) wrote the briefs, reviewed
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

## 4. A feature in JetBrains Air: "Copy note"

**Asked (in Air, Junie agent, Claude Sonnet 5.5):** a button that copies the selected habit as plain
text for a scouting doc. A pure `habitNote()` in `web/model.js`, synthetic tests, the button in the
evidence panel, "Copied"/"Copy failed" for 1.5 s, and "follow `.junie/guidelines.md`, make no commits".

**Junie:** the function, two tests, the button and its wiring. It noticed the card sentence was built
inline in `renderHabits`, so it moved the group/scope logic into a `habitScope()` helper and used it in
both places. The note can never disagree with the card.

**Checked:** Air's *Task Changes* view gave a per-file diff before staging. Junie's report said
plainly that it had not clicked the button. The reviewer clicked it in a browser with real data: the
label changed to "Copied" and back after 1.5 s, and the note's first line matched the habit card.
Tests: 11 JS and 6 Python pass. Commit `49cfece`.

## What worked

- **Short, testable briefs.** Each task named its files, its tests and "do not commit". Each one took
  Junie about two minutes.
- **Guidelines as guardrails.** The data rules lived in `.junie/guidelines.md`, not in every prompt.
  None of the four runs (two CLI sessions, one Air task) touched data files.
- **A separate check keeps the last word.** Junie's own summary said "tests pass despite warnings".
  Accepting that would have hidden a NaN bug. The reviewer re-ran the tests strictly instead.
