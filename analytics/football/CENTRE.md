# Football centre — data and method files

What the football centre adds beside the raw dataset. The dataset itself is described in [`index.md`](index.md).

## Files

- [`ELO.md`](ELO.md) — how our ratings work, how well they predict and the format of the published files.
- [`UPDATING.md`](UPDATING.md) — how to fetch new results and fill gaps.
- `data/raw/europe.csv` — 2,567 European cup matches from openfootball (CC0), used only to link the country ratings.
- `data/updates/<division>/<season>.csv` — season files stored by the updater. They win over `Matches.csv` match by match. The folder appears with the first update.

## Consumers

- Build script and reviewed corrections → [`../../scripts/football/index.md`](../../scripts/football/index.md)
- Public pages at `/analytics/football/` → [`../../frontend/analytics/football/index.md`](../../frontend/analytics/football/index.md)

## Replacing the base file

Follow "Updating" in [`index.md`](index.md), then run `node scripts/football/build-football.mjs` in the same change.
