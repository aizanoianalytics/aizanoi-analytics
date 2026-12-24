# Infrastructure examples

These are sanitized reference configurations for deployment. **Production Nginx/TLS files and credentials are maintained on the server and are not copied from this directory automatically.** A Git merge therefore does not, by itself, update the live Hetzner configuration.

- `nginx/aizanoianalytics.com.conf.example` — static frontend, canonical redirects, real 404/500/503 behavior, Aizanoi routes, compression/cache guidance and fail-closed historical API paths;
  CI runs this exact file (`scripts/ci/with-production-nginx.sh`), and `tests/nginx-reference.test.mjs` checks what each kind of URL receives;
- `nginx/snippets/aizanoi-static-security-headers.conf.example` — shared strict header/CSP baseline for the shell, landings and assets;
- `nginx/snippets/aizanoi-web-editor-preview-headers.conf.example` — isolated CSP for the sandboxed Web Editor preview runner; this is the only AizanoiOS route allowed to evaluate visitor-authored browser code;
- `nginx/snippets/aizanoi-self-contained-dashboard-security-headers.conf.example` — complete route-scoped header set for self-contained HR dashboard exports;
- `nginx/snippets/aizanoi-world-security-headers.conf.example` — complete route-scoped header set for the Aizanoi world routes (`/worlds/shared/`, `/worlds/aizanoi-225/`). It is a strict `script-src 'self'; style-src 'self'` policy: Aizanoi loads all CSS through same-origin stylesheet links and injects no inline `<style>` blocks or `style="..."` attributes, so no `unsafe-inline` relaxation is required or permitted here.
- `nginx/snippets/aizanoi-dungeon-markets-security-headers.conf.example` — strict header set pinned to `/analytics/markets/` (the file name is kept for the live include);
- `nginx/snippets/aizanoi-kasaba-arena-security-headers.conf.example` — the only policy that allows WebAssembly compilation, for `/arcade/kasaba-arena/`;
- `nginx/snippets/aizanoi-magaza-studyosu-security-headers.conf.example` — its own strict header set (`script-src 'self'; style-src 'self'`) for `/arcade/magaza-studyosu/`;
- `systemd/` — units and timers for the Markets, Trade Arena and Football data jobs. Each Markets and Trade Arena job reports its failure through `aizanoi-unit-failed@.service` (`scripts/ops/unit-failure-notify.sh`, one line per unit per day); the Football job sends its own line. The Kasaba Arena units live with their service in `../services/kasaba/ops/kasaba/systemd/`.

The public Aizanoi web runtime remains static-first and does not require a generic Node/Express backend or an `aizanoi-backend.service` unit. The single server-side product exception is the Kasaba Arena shared-world API: a loopback service behind the scoped `/arcade/kasaba-arena/api/` proxy ([`../docs/KASABA_ARENA_V2.md`](../docs/KASABA_ARENA_V2.md)). Hermes Agent remains a separate private server service and is never exposed to the visitor runtime.

## Nginx baseline decisions

The reference Nginx configuration intentionally documents the operational assumptions that must match production:

- unknown URLs return a real HTTP 404 instead of a soft-SPA 200;
- `404.html`, `500.html` and `503.html` are the custom visitor-facing error documents;
- the Aizanoi world route is explicitly served;
- `/api/chat` returns `410 Gone` for stale historical clients;
- every other `/api/*` path returns 404; there is no generic application reverse proxy, only the scoped Kasaba Arena API;
- the shell, product landings and shared assets use the strict shared CSP: neither `script-src` nor `style-src` permits `unsafe-inline`;
- `/web-editor-preview/` is the sole route with the Web Editor preview policy; it permits authored script/style execution only because the parent embeds it with an opaque-origin iframe sandbox that omits same-origin, forms, popups, downloads and top navigation;
- the New HR Collection uses self-contained HTML exports, so only that exact route loads the HR-specific header snippet that permits embedded scripts and styles;
- the Aizanoi world routes use a dedicated route-scoped header snippet that is **strict** (`script-src 'self'; style-src 'self'`, no `unsafe-inline`), because the shared engine and the Aizanoi scene load all CSS through same-origin stylesheet links and inject no inline script or style; the snippet exists to give the world routes their own complete header set (location-level `add_header` stops inheritance), not to permit inline code;
- legacy `/videos` → `/tv/`, `/games` → `/arcade/` and `/projects` → `/forge/` redirects preserve old bookmarks without keeping duplicate discovery URLs;
- `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, COOP and CORP are emitted at the edge on every route. If the live virtual host already adds `Strict-Transport-Security` itself, keep only the one from the snippets;
- everything whose file name carries no version (HTML, modules, styles, data, `/worlds/shared/`, `/worlds/aizanoi-225/`) revalidates with its ETag; only `/assets/` (icons, wallpapers, fonts) is reused for 7 days;
- gzip is enabled in the example, including RSS/sitemap XML, WebAssembly and the `.glb` world kits (which get the `model/gltf-binary` type for that). Brotli is an optional production addition only when the installed Nginx build exposes the Brotli module.

## Production update checklist

When the example changes in Git, apply the corresponding production change deliberately:

1. compare the server's active Nginx virtual host with the example;
2. preserve the real domain, TLS certificate paths and server-specific settings;
3. preserve the static-first boundary: no generic Aizanoi application reverse proxy, account backend, shell or Hermes bridge; the only approved reverse proxy is `/arcade/kasaba-arena/api/`;
4. install/update every route-scoped header snippet referenced by the virtual host, including the Web Editor preview snippet;
5. install changed `systemd/` units as `/etc/systemd/system/<name>` without the `.example` suffix, then `systemctl daemon-reload` and `systemctl start <job>.service` once to see the job pass under its sandbox;
6. run `nginx -t` before reload;
7. reload rather than restart when possible;
8. verify `/`, `/web-editor-preview/`, the New HR Collection and one interactive dashboard, `/historic-world/`, Aizanoi, `/api/chat`, another missing `/api/...` path and the custom error documents;
9. verify compression and cache headers from the public edge rather than assuming the example is active;
10. keep credentials, production snapshots and off-site backups outside this repository.

## Provider / server settings that Git cannot prove

The repository can document these items but a commit cannot claim they are enabled. Verify them separately when doing an infrastructure review:

- public gzip/Brotli and cache-header behavior from the live domain;
- provider firewall and backup/snapshot policy;
- encrypted off-site backup coverage and restore testing;
- repository settings such as branch protection, Dependabot and private vulnerability reporting when those settings are intentionally used.

These examples are reviewable deployment inputs, not an automatic deployment mechanism. Production remains unchanged until the server-side deployment process applies and verifies a release.
