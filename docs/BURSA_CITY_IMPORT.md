# Bursa City import

Owner-supplied static release of the open-world story game Bursa City, published at
`https://aizanoianalytics.com/arcade/bursa-city/` and on the AizanoiOS desktop as the app
`bursa-city`.

## Source package

- Archive: `aizanoi-bursa-city-2026-12-30.zip`, SHA-256 `d02c288f3f28904d1d8b92858f4e8cfa0be06ebc05547bcb394135b315d636c2` (61,828,196 bytes).
- Contents: `bursa-city/` (the game), `SHA256SUMS`, `katalog.patch`, `LISANSLAR.md`, `README-IMPORT.md`.
- `sha256sum -c SHA256SUMS` from the extracted root: 460 of 460 entries OK, none failed.
- Imported tree: 457 files, 92,069,521 bytes under `frontend/arcade/bursa-city/`.
- Base: the catalog patch was prepared against `a4867ad1`; `origin/main` was that SHA and
  `git apply --check katalog.patch` applied cleanly.

## What was copied, and what was not

- Copied byte-for-byte, no line-ending normalization and no regeneration: the whole
  `bursa-city/` folder. The supplier manifest is the integrity proof and it was verified
  before the copy; `.gitattributes` pins `frontend/arcade/bursa-city/** -text` so the
  checked-out bytes keep their hashes.
- Not published: `SHA256SUMS`, `katalog.patch`, `LISANSLAR.md`, `README-IMPORT.md`. The
  licence list the game itself shows lives in `data/credits.json` and must stay with the
  route; `LISANSLAR.md` is the same list for the package reader.

## Site wiring

- `frontend/arcade/index.html` — catalog card first in the adventure grid, with `Play`
  (the route) and `Open app` (`/?app=bursa-city`); the experience count and the share
  metadata say twenty-one. `frontend/arcade/index.md` lists the route.
- `frontend/arcade/pictures/bursa-city.webp` — the card capture from `katalog.patch`.
- `frontend/sitemap.xml` and `scripts/news/build-news.mjs` — the route in the static list,
  so the next news build keeps the entry.
- `frontend/service-worker.js` — `/arcade/bursa-city/` is excluded from the cache; the game
  is about 90 MB and would push the shell out of a phone's storage quota.
- `tests/audit/security-publish-boundary.test.mjs` — the ten shipped JSON data files and the
  desktop module manifest are on the public allowlist.
- `tests/bursa-city.test.mjs` — route contract: document, share image, credits, one
  same-origin module boot, no inline script/style, no remote origin, cache exclusion,
  sitemap/generator entries, catalog and desktop links.
- `.gitattributes`, `CHANGELOG.md`, `frontend/arcade/arcade-page.css`, `frontend/forge/`,
  `frontend/js/v3/apps/forge/src/app.js` and the pinned count tests came from
  `katalog.patch` (twenty → twenty-one).

## AizanoiOS desktop app (added here, not in the package)

The package only shipped the route and the catalog card. The desktop shortcut the owner
expects is added in this repo:

- `frontend/js/v3/apps/bursa-city/` — `manifest.json`, `src/index.js`, `src/app.css`,
  `index.md`. The module frames the route in a same-origin `iframe`, delegates only
  `autoplay; fullscreen; gamepad`, owns no storage or network, and releases the frame
  (`about:blank`) plus the shared stylesheet link on close.
- `frontend/js/v3/registry.js` — row `bursa-city`; `frontend/js/v3/brand-platform.js` —
  `'bursa-city'` in the `DESKTOP` list; `frontend/js/v3/main.js` — window size
  `1180×760`; `frontend/assets/app-icons/aizanoi-bursa-city.svg` — 64×64 icon.
- `frontend/js/v3/module-registry.generated.js` regenerated (26 modules);
  `tests/fixtures/desktop-shortcuts.mjs` and the pinned registry/desktop tests updated.
- `tests/aizanoi-os-bursa-city-module.test.mjs` — module contract.

## Nginx

The shared `location ^~ /arcade/` rule already serves the route with the site security
headers, but its `default_type text/plain` would make Nginx gzip the packed
`data/world/*.bin` tables (12 MB of already-packed binary) because `text/plain` is in
`gzip_types`. The route therefore has its own nested location in both the reference config
(`infra/nginx/aizanoianalytics.com.conf.example`, which the CI fixture renders) and the
live vhost:

```nginx
location ^~ /arcade/bursa-city/ {
    try_files $uri $uri/ =404;
    expires -1;
    location ~ \.bin$ { gzip off; default_type application/octet-stream; }
}
```

No `add_header` in that block, so the server-level security headers still apply; the shared
arcade policy stays `script-src 'self'` — the game uses no WebAssembly, no `eval`, no inline
script or style and requests nothing off-origin.

## Limits

- Verified in the repository and against the live origin with `curl` probes: status codes,
  MIME types, the absent `Content-Encoding` on `.bin`, and the route's own CSP headers.
- Not verified here: real gameplay in a browser on this host (the game needs WebGL 2 and
  about 92 MB of assets), real phones and tablets, Firefox and Safari. The supplier's own
  report covers Chromium on Windows 11.

## After the import

By the owner's decision of 30 December 2026 the game is developed in this repository. The
folder is no longer replaced as a whole and its files may be edited; the supplier manifest
above describes the import commit, not the present state. New third-party work is listed in
`docs/BURSA_CITY_SOURCES.md` and, when it ships, in `data/credits.json`.
