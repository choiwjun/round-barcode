# Tooling explanation

This page says which tool did which part of Round Barcode. It lists only work that happened.

## Junie CLI (JetBrains)

Junie CLI ran headless on a Linux server, with `.junie/guidelines.md` as its project rules. The
guidelines set the hard rules for this repo: no GRID data in git, synthetic test data only, no Riot
art, and `npm test` after every change to `web/model.js`.

Every Junie task was a plain-English brief with a definition of done ("run the tests, both must
pass, do not commit"). A separate AI agent (OpenBot) reviewed each diff and re-ran the checks before committing. That strict re-run, not Junie, found the edge case in run 1.

| Run | Task | What Junie did | How the result was checked | Commit |
|---|---|---|---|---|
| 1 | Pipeline tests | Split the round logic in `pipeline/extract.py` from file reading (`process_series`), and wrote `tests/test_extract.py` and `tests/test_aggregate.py` with synthetic events. Added `npm run test:py`. | Ran the tests with warnings as errors. Re-extracted the 28 Cloud9 series and rebuilt all 153 team files: the data matched the output from before the change. | `11c098f` |
| 2 (same session as 1) | Review fix | The reviewer's strict re-run found a real edge case: a map whose points all share one coordinate gets a frame 0 units wide and NaN grid cells. Junie guarded the span in `build_maps`, added a test for that case, and turned on `-W error` for the Python tests. | Same as above, in the same Junie session. | `11c098f` |
| 3 (new session) | Agent filter | Added the Agent filter: `applyFilters` gets `f.agent`, the select lists agents with round counts, `?agent=` opens the same view, and the filter resets on team change. Added a synthetic test. | `npm test` (9 pass). In the browser, `?team=3429&agent=sova` opens with "Sova (42)" selected. Switching team resets the filter. | `786e690` |

Each run took about two minutes. Junie's own usage report for all three runs (two sessions) totals less
than $0.55.

## Other tools

- **The first version of the app** (the pipeline, the model, the UI and `docs/METHODOLOGY.md`) was
  written with a general AI coding agent, outside a JetBrains IDE. Commits `7720876` and `dc3c664`.
- **Node's built-in test runner and Python `unittest`** run all tests. There is no build step.

## Not used yet

- A JetBrains IDE (WebStorm or PyCharm) and JetBrains Air have not been used on this repo so far.
