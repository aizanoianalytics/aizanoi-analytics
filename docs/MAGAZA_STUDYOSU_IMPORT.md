# Mağaza Stüdyosu — import record (2026-12-20)

Owner-supplied archive: `magaza-studyosu-2026-12-20.zip` (118,596 bytes, SHA256 `7c6879207231b49aced29fbbe2ce39519432d6156615b9342aa22b19632148f4`). Its own `SHA256SUMS` (19 entries) was verified with `sha256sum -c SHA256SUMS` before any transformation: 19/19 OK.

## What was imported

- Route `/arcade/magaza-studyosu/`, static files copied from the archive into `frontend/arcade/magaza-studyosu/` (19 files; the supplier manifest itself is not published).
- Files that arrived with CRLF (`index.html`, `ui/app.js`, `ui/cizim.js`, `engine/bordro.js`) were normalized to LF on copy; no content changed.
- Supplier notes `README-IMPORT.md` and `VERIFICATION.md` are kept verbatim next to the runtime files in Git; the deployment leaves them out of the public site.

## Server and policy

- The route is statically served from the release tree; `/etc/nginx/snippets/aizanoi-magaza-studyosu-security-headers.conf` (repo copy: `infra/nginx/snippets/aizanoi-magaza-studyosu-security-headers.conf.example`) scopes `script-src 'self'` with `style-src 'self' 'unsafe-inline'` for this route only.
- `location = /arcade/magaza-studyosu` answers 301 to the directory form; `try_files $uri $uri/ =404` never serves the shell for a missing module.
- No backend, no database, no account: saves live in `localStorage` and nothing leaves the browser.

## Verification (host)

- `sha256sum -c SHA256SUMS` → 19/19 OK.
- HTTP: `/arcade/magaza-studyosu/` 200 `text/html`; `engine/sim.js` and `data/kalibrasyon.js` 200 `application/javascript`; `olmayan.js` 404; CSP header as above.
- Chromium: 0 console errors, 0 page errors, 0 CSP violations; no horizontal overflow at 1280×800 and 390×844.
- `nginx -t` clean before reload.

## Local changes after the import

The runtime is no longer byte-identical to the archive. Changed on 2026-12-22 (a default world still advances to the same save, checked over 500 days):

- Closing a store returns goods in transit and customers' baskets to the depot, books that day's sales, and reports the store for its closing month only.
- One helper (`calismaSaatleri`) bounds the opening hours for the clock, the day length and the rota. Typed amounts are bounded before they enter the model or cost money (`sayiAl` in `engine/rng.js`).
- Text in a loaded save cannot carry markup. The page opens when browser storage is blocked, and fast forward always lifts its curtain.
- Keyboard and screen-reader access: named controls, focus kept across live refreshes, chart summaries, a proper help dialog, reduced motion, 44 px touch targets.
- Behaviour checks: `tests/magaza-studyosu-sim.test.mjs` runs the engine and the interface.
- Texts say what a player needs to know instead of naming the model behind them; shortened role codes have a key. Nobody in the starting staff joined before turning 18, so a new default world differs slightly from earlier ones (old saves load as before).
