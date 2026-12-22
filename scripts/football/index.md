# Football Centre Data Build

Scope: turns the raw CSV files in `analytics/football/data/raw/` into the static JSON read by `/analytics/football/`.

- `build-football.mjs` — reads, corrects and splits the data. Deterministic, offline, no dependencies, about ten seconds.
- [`lab/index.md`](lab/index.md) — match model, simulator and time-machine data. Run after `build-football.mjs`.
- [`arena/index.md`](arena/index.md) — weekly prediction arena.
- `config.mjs` — every reviewed rule: leagues, date swaps, season boundaries, club aliases, shown names, format notes and value limits.

```bash
node scripts/football/build-football.mjs          # rewrite frontend/analytics/football/data
node scripts/football/build-football.mjs --check  # fail when the committed files are stale
```

## Output

| File | Holds |
|---|---|
| `index.json`, `clubs.json` | leagues, seasons, coverage, corrections; club search list |
| `m/<division>/<season>.json` | every match of one season (column order: `COL` in `core.js`) |
| `c/<club>.json` | one club's Elo history, seasons and matches |
| `elo/<year>.json`, `elo/history.json` | half-monthly ratings; yearly leaders, countries and peaks |
| `trends.json`, `odds.json`, `r/<division>.json` | season averages, odds calibration and records |

Never edit the output by hand. The defects behind the rules are described in [`DATA_NOTES.md`](../../analytics/football/DATA_NOTES.md).

## Tests

- `tests/analytics-football-raw.test.mjs`, `tests/analytics-football-data.test.mjs`
