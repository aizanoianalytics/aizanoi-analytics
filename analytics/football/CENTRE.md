# Football centre — data and method files

What the football centre adds beside the raw dataset. The dataset itself is described in [`index.md`](index.md).

## Files

- [`ELO.md`](ELO.md) — how our ratings work, how well they predict and the format of the published files.
- [`UPDATING.md`](UPDATING.md) — how to fetch new results and fill gaps.
- `data/raw/europe.csv` — 2,567 European cup matches from openfootball (CC0), used only to link the country ratings.
- `data/updates/<division>/<season>.csv` — season files stored by the updater. They win over `Matches.csv` match by match. `state.json` remembers when each file last changed at the source.

## State of the data

The first run was on 22 December 2026 and brought 137 season files. With them the centre holds 260,705 matches, 21,847 more than the raw file, up to 21 December 2026. The gaps listed in [`DATA_NOTES.md`](DATA_NOTES.md) describe the raw file alone; these are what is left:

| Season | Why |
|---|---|
| MEX 2024–25: 101 of 334 matches | The first run refused the older Mexican seasons over two spellings that `ALIASES` now knows. `node scripts/football/update-football.mjs --only MEX` fills it. |
| G1 2024–25: 233 of 240, G1 2025–26: 236 of 240 | The source's own files are incomplete. |
| RUS 2026–27: 16 of 240 | The source has sent nothing since 2 August 2026. Russian clubs are left out of the current ratings. |
| E1 2024–25, F1 2024–25, F2 2022–23 and 2023–24 | One or two matches short; treated as complete. |
| JAP spring 2026 | The short tournament before the move to an autumn start is not in the source. |

T1 2009–10 is complete with 272 matches between 17 clubs: Ankaraspor were expelled. `SEASON_NOTES` in `config.mjs` puts the reason under its table.

## Consumers

- Build script and reviewed corrections → [`../../scripts/football/index.md`](../../scripts/football/index.md)
- Public pages at `/analytics/football/` → [`../../frontend/analytics/football/index.md`](../../frontend/analytics/football/index.md)

## Replacing the base file

Follow "Updating" in [`index.md`](index.md), then run `node scripts/football/build-football.mjs` in the same change.
