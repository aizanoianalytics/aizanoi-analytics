# Football Centre Data Build

Scope: turns the raw CSV files in `analytics/football/data/raw/` into the static JSON read by `/analytics/football/`.

- `build-football.mjs` — rates the clubs and splits the data. Deterministic, offline, no dependencies, about ten seconds.
- `matches.mjs` — reads the raw file, lays the updater's season files over it and applies the corrections.
- `update-football.mjs` — fetches new and missing season files, checks them and rebuilds. See [`UPDATING.md`](../../analytics/football/UPDATING.md).
- `scheduled-update.sh` — the scheduled run end to end (branch, fetch, tests, PR, exact-SHA deploy); `service-stop-notify.sh` is its unit's `ExecStopPost` (one line when systemd stops the run). Systemd units live in `infra/systemd/aizanoi-football-update.*.example`. Same notes.
- `elo.mjs` — our rating method; `study-elo.mjs` — chooses its settings and measures how well it predicts. See [`ELO.md`](../../analytics/football/ELO.md).
- `import-europe.mjs`, `europe-names.mjs` — turn openfootball's European cup files into `europe.csv`. [`CENTRE.md`](../../analytics/football/CENTRE.md) lists the source files beside it.
- [`lab/index.md`](lab/index.md) — match model, simulator and time-machine data. Run after `build-football.mjs`.
- [`arena/index.md`](arena/index.md) — weekly prediction arena.
- `config.mjs` — every reviewed rule: leagues, date swaps, season boundaries, club aliases, shown names, format and season notes and value limits.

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
| `elo/*.json` | ratings by year, now, per country and all-time; shapes in `ELO.md` |
| `trends.json`, `odds.json`, `r/<division>.json` | season averages, odds calibration and records |

Never edit the output by hand. The defects behind the rules are described in [`DATA_NOTES.md`](../../analytics/football/DATA_NOTES.md).

## Tests

- `tests/analytics-football-raw.test.mjs`, `tests/analytics-football-data.test.mjs`, `tests/analytics-football-elo.test.mjs`, `tests/analytics-football-update.test.mjs`
