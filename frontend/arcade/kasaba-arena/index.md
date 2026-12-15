# Kasaba Arena

Standalone route `/arcade/kasaba-arena/`. Owner-supplied static Rust/WebAssembly town simulation (`kb-view.wasm`, built with macroquad/miniquad). Each visitor runs their own simulation in the browser: no backend, no shared world, no persistence — a refresh resets the session.

- `index.html`: Turkish-language shell (brand bar with the `Space`, `M`, `C`, `H`, `S`, `P`, `Escape` shortcut buttons, `Tam ekran` button, `#glcanvas` stage and `#status` boot notice). No inline script or style attributes.
- `player.js`: Boot guard — WebGL capability probe, 30 s timeout, `kasaba-load-error`/`error`/`unhandledrejection` reporting into `#status`, shortcut buttons re-dispatch keyboard events onto the canvas, and the fullscreen toggle.
- `player.css`: Authored dark cabinet styling for the bar, shortcut keys, stage and status pill.
- `mq.js`: Vendored miniquad/quad-net WebGL runtime (`load()` → `fetch()` → `WebAssembly.compileStreaming`), unmodified; do not edit minified vendor symbols without a supplier rebuild.
- `kb-view.wasm`: Compiled first-party game binary (4.4 MB), served as application/wasm by the route-scoped Nginx location.
- `NOTICE.txt`: Supplied third-party Rust dependency notices plus the wasmi/wasmparser/quad-rand MIT supplements. quad-rand 0.2.3 declares `MIT` in its Cargo manifest and ships no license file upstream; see [import provenance](../../../docs/KASABA_ARENA_IMPORT.md).

Route-scoped policy (this route only, `infra/nginx/snippets/aizanoi-kasaba-arena-security-headers.conf.example`): `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self'`, `style-src 'self'`, `img-src 'self' data:`. The site-wide CSP stays strict; no `unsafe-eval` or `unsafe-inline` is added anywhere.

Full-screen play is the standalone route; the in-shell AizanoiOS entry is [kasaba-arena](../../js/v3/apps/kasaba-arena/index.md) (framed standalone document, no shared game code).

- Provenance and byte inventory: [docs/KASABA_ARENA_IMPORT.md](../../../docs/KASABA_ARENA_IMPORT.md), [docs/kasaba-arena-import.json](../../../docs/kasaba-arena-import.json).
- Tests: `tests/kasaba-arena.test.mjs`, `tests/browser/kasaba-arena.test.mjs`.
