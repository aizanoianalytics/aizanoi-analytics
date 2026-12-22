# Football centre AizanoiOS app

In-shell launcher surface for the Football centre. Public entry: `src/index.js`; zero host capabilities, no storage, no telemetry. The module frames the standalone analytics route [`/analytics/football/`](../../../../analytics/football/index.md) in a same-origin `iframe` and grants no delegation; it imports no centre script, stylesheet or data, and the standalone page keeps its own routing, data files and headlines. The frame is released on close (`about:blank` + node removal) and the shared stylesheet link is removed with the last open window.

The centre itself is unchanged by this app: the desktop shortcut is a second door to the same `/analytics/football/` document that the Analytics catalog already links to, and the analytics catalog entry (`football-centre` in `frontend/analytics/catalog.js`) stays the owner of the set's metadata.

Tests: `tests/aizanoi-os-football-centre-module.test.mjs`.
