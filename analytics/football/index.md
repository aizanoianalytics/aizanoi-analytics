# Football Data

Scope: the raw club-football dataset kept in this repository, its provenance and its known defects.

## Files

- `data/raw/Matches.csv` — 238,858 league matches in 38 divisions, 48 columns, byte-identical to the source.
- `data/raw/EloRatings.csv` — 273,972 club Elo snapshots (1st and 15th of each month), byte-identical to the source.
- `data/raw/LICENSE-club-football-match-data.txt` — the compiler's MIT licence. Keep it beside the CSV files.
- `data/source.json` — source commit, checksums, row counts and citation.
- [`DATA_NOTES.md`](DATA_NOTES.md) — column dictionary, coverage by league and the defects a consumer must handle.

## Consumers

- Build script and reviewed corrections → [`../../scripts/football/index.md`](../../scripts/football/index.md)
- Public pages at `/analytics/football/` → [`../../frontend/analytics/football/index.md`](../../frontend/analytics/football/index.md)

## Boundary

The CSV files live outside `frontend/`, so `scripts/deploy-public.sh` never publishes them. Do not edit them by hand: corrections belong in the code that reads them.

## Updating

Copy both CSV files from a newer source commit, then update `data/source.json` and run `node scripts/football/build-football.mjs` in the same change. `tests/analytics-football-raw.test.mjs` fails until the checksums, sizes and row counts agree.
