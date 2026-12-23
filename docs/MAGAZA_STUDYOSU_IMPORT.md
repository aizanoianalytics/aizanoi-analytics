# Mağaza Stüdyosu — import record (2026-12-20)

Owner-supplied archive: `magaza-studyosu-2026-12-20.zip` (118,596 bytes, SHA256 `7c6879207231b49aced29fbbe2ce39519432d6156615b9342aa22b19632148f4`). Its own `SHA256SUMS` (19 entries) was verified with `sha256sum -c SHA256SUMS` before any transformation: 19/19 OK.

## What was imported

- Route `/arcade/magaza-studyosu/`, static files copied from the archive into `frontend/arcade/magaza-studyosu/` (19 files; the supplier manifest itself is not published).
- Files that arrived with CRLF (`index.html`, `ui/app.js`, `ui/cizim.js`, `engine/bordro.js`) were normalized to LF on copy; no content changed.
- Supplier notes `README-IMPORT.md` and `VERIFICATION.md` are kept verbatim next to the runtime files in Git; the deployment leaves them out of the public site.

## Server and policy

- The route is statically served from the release tree; `/etc/nginx/snippets/aizanoi-magaza-studyosu-security-headers.conf` (repo copy: `infra/nginx/snippets/aizanoi-magaza-studyosu-security-headers.conf.example`) scopes `script-src 'self'` and `style-src 'self'` for this route only; version 2 sets styles through the CSSOM and needs no inline styles.
- `location = /arcade/magaza-studyosu` answers 301 to the directory form; `try_files $uri $uri/ =404` never serves the shell for a missing module.
- No backend, no database, no account: saves live in `localStorage` and nothing leaves the browser.

## Verification (host)

- `sha256sum -c SHA256SUMS` → 19/19 OK.
- HTTP: `/arcade/magaza-studyosu/` 200 `text/html`; `engine/sim.js` and `data/kalibrasyon.js` 200 `application/javascript`; `olmayan.js` 404; CSP header as above.
- Chromium: 0 console errors, 0 page errors, 0 CSP violations; no horizontal overflow at 1280×800 and 390×844.
- `nginx -t` clean before reload.

## Version 2 (2026-12-23)

The owner asked for the first version to be removed and the second package installed exactly as supplied, so the runtime is again unedited and the local changes made to version 1 on 2026-12-22 are gone with it. They were ported to version 2 on the branch `yedek/magaza-v2-tasima` (closing-day books, bounded inputs, save text without markup, keyboard and screen-reader access) but not merged.

Known in version 2, to be fixed in the owner's source package rather than here:

- "17.00'ye sar" (wind to 17:00) runs into the next day when the shop clock is already past 17:00.
- The help dialog does not take focus, keep Tab inside, or give focus back when it closes.
- The faintest text colour is below 4.5:1 in both themes.
- The 3D shop floor stays frozen, without falling back to the 2D plan, if the browser takes its WebGL context away.
