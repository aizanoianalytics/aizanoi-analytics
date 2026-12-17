# Kasaba Arena

Standalone route `/arcade/kasaba-arena/`. Owner-supplied Rust/WebAssembly town simulation (`kb-view.wasm`, built with macroquad/miniquad) that now watches **one shared town running on the server at 16×** ([v2 import record](../../../docs/KASABA_ARENA_V2.md)). Visitors no longer get a private simulation: the browser runs the same deterministic simulation locally and adopts the server checkpoint every few seconds, so everyone sees the same town and a refresh no longer resets it.

- `index.html`: Turkish-language shell with the shortcut row (`Space` is disabled — the shared world does not pause), `Tam ekran`, `Yönetim` dialog (password login; weather presets + °C/days; household/immigrant creation with genome). No inline script or style.
- `player.js`: boots the wasm module, polls api/state (same origin) (gzip checkpoint, ETag-aware, bounded size, staleness by simulation tick), shows connection state in `#status`, and drives the admin dialog through api/admin/login and api/admin/commands (session cookie + `X-Kasaba-Admin` CSRF header).
- `player.css`: authored dark cabinet styling for the bar, admin dialog and status pill.
- `mq.js`: vendored miniquad/quad-net WebGL runtime, unmodified (LF-normalized).
- `kb-view.wasm`: compiled first-party game binary (48.3 MB), served as application/wasm.
- `NOTICE.txt`: supplied third-party Rust dependency notices (unchanged from v1; quad-rand 0.2.3 declares `MIT` and ships no license file upstream — see [v1 provenance](../../../docs/KASABA_ARENA_IMPORT.md)).

Server side ([`services/kasaba`](../../../services/kasaba/README.md)): one `kb-run` process owns `/srv/kasaba/world`; `ops/kasaba/service.py` exposes the loopback API that Nginx proxies at `location ^~ /arcade/kasaba-arena/api/`. World, command and secret files stay outside the web root.

Route-scoped policy (this route only, `infra/nginx/snippets/aizanoi-kasaba-arena-security-headers.conf.example`): `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self'`, `style-src 'self'`, `img-src 'self' data:`. The same-origin `fetch()` calls need no widening; the site-wide CSP is untouched.

Full-screen play is the standalone route; the in-shell AizanoiOS entry is [kasaba-arena](../../js/v3/apps/kasaba-arena/index.md) (framed standalone document, no shared game code).

- Provenance and byte inventory: [docs/KASABA_ARENA_V2.md](../../../docs/KASABA_ARENA_V2.md), [docs/kasaba-arena-import.json](../../../docs/kasaba-arena-import.json).
- Tests: `tests/kasaba-arena.test.mjs`, `tests/browser/kasaba-arena.test.mjs`.
