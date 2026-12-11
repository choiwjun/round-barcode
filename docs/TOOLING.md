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

## JetBrains Air (desktop app)

JetBrains Air 262.1102.13 ran on the same Linux server, signed in with a JetBrains account (All
Products Pack). The repo was opened as an Air project and trusted. One task ran in Air with the
**Junie** agent, model **Claude Sonnet 5.5 (High)**, permission mode **Full Access**. Air read
`.junie/guidelines.md` from the repo, as Junie CLI did.

| Task | What Junie did in Air | How the result was checked | Commit |
|---|---|---|---|
| "Copy note" button | Added `habitNote(sentence, h)` to `web/model.js` (pure, no DOM): the habit sentence, rate, sample sizes, win rate, evidence badge and one line per evidence round. Added two synthetic tests. Added a `copy-note` button to the evidence panel; `renderEvidence` copies the note and shows "Copied" or "Copy failed" for 1.5 s. Pulled the card's group/scope logic into a `habitScope()` helper so the note and the card use the same sentence. | Air's *Task Changes* view showed the 4 changed files (+67 −6) before anything was staged. The reviewer re-ran `npm test` (11 pass) and `npm run test:py` (6 pass). Junie's own report said it had not clicked the button, so the reviewer did: with FlyQuest Red on Haven (defense), the button showed "Copied", went back to "Copy note" after 1.5 s, and the copied text started with the same sentence as the habit card. No data files changed. | `49cfece` |

Air was used for the task, the diff review and the agent's report. The commit itself was made outside
Air, by the reviewer, after the checks above. Air showed a banner that the app is moving into
JetBrains IDEs from 2026.3.

## Other tools

- **The first version of the app** (the pipeline, the model, the UI and `docs/METHODOLOGY.md`) was
  written with a general AI coding agent, outside a JetBrains IDE. Commits `7720876` and `dc3c664`.
- **Node's built-in test runner and Python `unittest`** run all tests. There is no build step.

## Not used

- A JetBrains IDE (WebStorm or PyCharm) was not used on this repo.
