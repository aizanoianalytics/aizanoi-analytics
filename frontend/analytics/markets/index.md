# Aizanoi Markets Frontend

Scope: the static visitor product at `/analytics/markets/` and its shared AizanoiOS dashboard runtime.

## Owners

- `index.html` — metadata, product shell, methodology and non-advisory disclosure.
- `markets.css` — responsive standalone and AizanoiOS presentation.
- `markets.css` names every colour once in its first block; `markets-ux.css` holds interaction and density refinements plus the dark palette (`html[data-theme]` wins, else the device setting on standalone pages; embedded Markets follows the attribute only). Both are loaded by both pages.
- `app.js` — standalone mount entry.
- `dashboard.js` — shared market overview (rankings, instrument table, preview) and Aizanoi Picks.
- `core.js` — pure formatting, filtering, session-calendar, data-notice and technical-indicator helpers.
- `instrument/` — generic per-instrument chart workspace with frequency, timeframe, overlays and oscillators; the chart is drawn at its real width, with price and date axes.

## Data boundary

The browser reads versioned static files below `/analytics/markets/data/`: manifest, health, lazy market summary chunks, per-symbol summary items and close-price history shards. Production Nginx aliases that URL to `/var/lib/aizanoi-markets/public/`; runtime snapshots are not committed and the browser never contacts upstream providers directly.

The private writer is `scripts/markets/update_markets.py`. This directory owns no credentials, server process or upstream ingestion logic.

## Tests

- `tests/aizanoi-markets.test.mjs`
- `tests/markets-product-core.test.mjs`
- `tests/markets-product-ui.test.mjs`
- `tests/markets-workspace.test.mjs` (runs the modules: dates, focus, filters, notices)
- `tests/browser/aizanoi-markets.test.mjs`

## AizanoiOS app

`js/v3/apps/markets/` is the AizanoiOS desktop module. Its public entry imports the shared public `dashboard.js` owner rather than duplicating product logic. The Analytics app remains independent and no module-private implementation is imported.
