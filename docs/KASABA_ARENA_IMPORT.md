# Kasaba Arena import

Owner-supplied archive: `Kasaba-Arena-Import.zip`, SHA256 `421cd20ca07289720faed9387799b6b245a28d8bc0a8f0d8042973c4bb4a6be1`.

The archive carries its own `SHA256SUMS` manifest. Every supplied byte was verified with `sha256sum -c SHA256SUMS` in a scratch directory **before** any transformation, and the import then normalized CRLF line endings to LF on copy. The machine-readable [byte inventory](kasaba-arena-import.json) records the supplied (`sourceSha256`) and current (`sha256`) hash of each file plus the exact transformation.

## What ships where

- Route: [`frontend/arcade/kasaba-arena/`](../frontend/arcade/kasaba-arena/index.md) — the five supplied runtime files (`index.html`, `player.css`, `player.js`, `mq.js`, `kb-view.wasm`) keep their names and case, plus the supplied `NOTICE.txt` and a repository-convention `index.md` router. The HTML is not inlined into a template.
- Catalog: the Arcade landing at `/arcade/` gains a **Kasaba Arena** card linking directly to `/arcade/kasaba-arena/` on the same origin, and the arcade experience count moves from sixteen to seventeen.
- In-shell entry: [`frontend/js/v3/apps/kasaba-arena/`](../frontend/js/v3/apps/kasaba-arena/index.md) frames the standalone document in a same-origin `iframe` and grants only `fullscreen` delegation. It shares no game code, script or storage with the standalone page; the standalone route is unchanged by it and a refresh resets the session.
- Icon: `frontend/assets/app-icons/aizanoi-kasaba-arena.svg`.
- Discovery: `/arcade/kasaba-arena/` is in the sitemap generator's static route table (`scripts/news/build-news.mjs`), so the generated `frontend/sitemap.xml` carries it and the next news rebuild keeps it.

## Deliberate transformations

1. `mq.js` and `NOTICE.txt` had CRLF line endings; both were normalized to LF on copy (the repository whitespace gate rejects CR-at-EOL). `kb-view.wasm` is byte-identical to the supplied binary. No first-party source was edited, minified vendor symbols were not touched, and no game behavior was changed.
2. The supplied `README.md` (integration instructions) and `qa/smoke.py` (supplier Playwright script) are not imported: no Python or supplier instructions enter the public web root. `tests/browser/kasaba-arena.test.mjs` covers the same acceptance path inside the repository suite.

## Route-scoped web policy

Nginx serves this route through its own snippet (`infra/nginx/snippets/aizanoi-kasaba-arena-security-headers.conf.example`, installed as `/etc/nginx/snippets/aizanoi-kasaba-arena-security-headers.conf`):

- `script-src 'self' 'wasm-unsafe-eval'` — required to compile `kb-view.wasm`; `unsafe-eval` and `unsafe-inline` are still denied.
- `connect-src 'self'`, `style-src 'self'`, `img-src 'self' data:`.
- All other headers repeat the site-wide set, because a location-level `add_header` stops inheritance.

The site-wide CSP is untouched, so no other route gains WebAssembly compilation. Requesting `/arcade/kasaba-arena` without the trailing slash redirects to `/arcade/kasaba-arena/`, so the relative asset URLs in `index.html` always resolve under the route. `.wasm` uses the existing `application/wasm` MIME mapping; a missing asset returns `404` rather than an HTML body with status 200. `application/wasm` was added to `gzip_types` so the 4.4 MB binary is compressed in transit.

## License check before publication

The supplied `NOTICE.txt` reproduces license texts for 50 third-party Rust dependencies and lists six packages that ship no license file: `quad-rand 0.2.3`, `wasmi 0.40.0`, `wasmi_collections 0.40.0`, `wasmi_core 0.40.0`, `wasmi_ir 0.40.0`, `wasmparser 0.221.3`. Its own supplements already carry MIT texts for the wasmi family and wasmparser.

Independent check on 2026-12-15 against the crates.io API and the published `.crate` tarballs confirms that none of the six packages contains a `LICENSE*`, `COPYING*` or `NOTICE*` file, and that the Cargo manifests declare `quad-rand 0.2.3` = MIT, the wasmi family `0.40.0` = MIT/Apache-2.0, and `wasmparser 0.221.3` = Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT. `github.com/not-fl3/quad-rand` publishes no license file at all, so **no license text exists upstream for quad-rand**; only the manifest declaration and repository URL are recorded. No text was invented to fill that gap. Owner confirmation that the MIT manifest declaration is sufficient for `quad-rand` is requested before production publication.

## Provenance limits

This is an owner-supplied compiled game: `kb-view.wasm` is a first-party build of the owner's Rust project and the repository holds no source, build graph or symbol map for it. The vendored `mq.js` is the miniquad/quad-net WebGL runtime (matching the `miniquad 0.4.11` notice) and is carried unmodified without a source map, so no attempt is made to separate vendor from first-party code inside it. The game is Turkish-language by construction; the arcade card and catalog copy describe it in English without translating the product itself. No server-side component, account, telemetry, shared world or persistence is introduced, and this document does not claim a production deployment.

## Verification

- `tests/kasaba-arena.test.mjs` — supplied-byte hashes from the inventory, five runtime files present with exact names, no inline script or `style=` attribute in the shell HTML, route-scoped CSP snippet content, example/fixture nginx scope, cart card and sitemap presence.
- `tests/aizanoi-os-kasaba-arena-module.test.mjs` — manifest shape, registry row, desktop list, framed-route contract and zero-capability assertions.
- `tests/browser/kasaba-arena.test.mjs` — production-like Nginx (CI fixture) loads the route: `200` for `.wasm` with `application/wasm`, real WebGL/WebAssembly boot to `#status` hidden, shortcut buttons, fullscreen enter/exit, missing asset `404`, trailing-slash redirect and zero `securitypolicyviolation` events.
- `tests/browser/aizanoi-os-kasaba-arena.test.mjs` — desktop/tablet/phone shell entry boots the frame and releases it on close.
