# Football Data

Scope: the raw club-football dataset kept in this repository, its provenance and its known defects.

## Files

- `data/raw/Matches.csv` — 238,858 league matches in 38 divisions, 42 columns. Third-party ratings were removed; see `DATA_NOTES.md`.
- `data/raw/LICENSE-club-football-match-data.txt` — the compiler's MIT licence. Keep it beside the CSV files.
- `data/raw/europe.csv` — 2,567 European cup matches from openfootball (CC0), used only to link the country ratings.
- [`ELO.md`](ELO.md) — how our ratings work, how well they predict and the format of the published files.
- `data/updates/<division>/<season>.csv` — season files stored by the updater. They win over `Matches.csv` match by match. The folder appears with the first update.
- [`UPDATING.md`](UPDATING.md) — how to fetch new results and fill gaps.
- `data/source.json` — source commit, checksums, row counts and citation.
- [`DATA_NOTES.md`](DATA_NOTES.md) — column dictionary, coverage by league and the defects a consumer must handle.

## Consumers

- Build script and reviewed corrections → [`../../scripts/football/index.md`](../../scripts/football/index.md)
- Public pages at `/analytics/football/` → [`../../frontend/analytics/football/index.md`](../../frontend/analytics/football/index.md)

## Boundary

The CSV files live outside `frontend/`, so `scripts/deploy-public.sh` never publishes them. Do not edit them by hand: corrections belong in the code that reads them.

## Updating

To replace the base file, copy `Matches.csv` from a newer source commit, cut the columns named in `data/source.json`, update that file and run `node scripts/football/build-football.mjs` in the same change. `tests/analytics-football-raw.test.mjs` fails until the checksums, sizes and row counts agree.
