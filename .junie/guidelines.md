# Round Barcode – project guidelines for Junie

## What this project is
A scouting tool for VALORANT analysts built on GRID match data for the
Cloud9 × JetBrains "Sky's The Limit" hackathon. It shows how fast an opponent
hits, which utility they repeat, and how strong the evidence is.

## Layout
- `pipeline/extract.py` – streams GRID `.jsonl.zst` series into `build/rounds/<series>.json`.
- `pipeline/aggregate.py` – builds `web/data/index.json` and `web/data/team/<id>.json`.
- `web/model.js` – pure functions (grouping, habits, wording). Keep it free of DOM code.
- `web/app.js` – rendering only.
- `tests/model.test.mjs` – synthetic model tests, run with `npm test`.
- `tests/test_extract.py`, `tests/test_aggregate.py` – synthetic pipeline tests, run with `npm run test:py`.

## Hard rules (GRID data license)
- Never add data files to git: `.zst`, `.jsonl`, `.csv`, `.parquet`, databases,
  `build/`, `web/data/`, or anything copied from the GRID data repo.
- Tests must use synthetic data only.
- Before any commit, run `git diff --cached --name-only` and check the list.
- Do not use Riot artwork, minimaps or logos.

## Style
- Plain JavaScript modules, no build step, no frameworks.
- Python 3.12 standard library plus `zstandard` and `numpy`.
- Every number shown to a user carries its sample size.
- Run `npm test` after every change to `web/model.js`.
