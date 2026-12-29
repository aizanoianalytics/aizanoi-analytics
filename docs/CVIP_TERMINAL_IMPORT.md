# C-VIP Terminal import

## Provenance and release scope

- Upstream: [`edasudekartall/terminal_projesi`](https://github.com/edasudekartall/terminal_projesi), branch `claude/v17-musteri-rolu`, pinned at `7ca6b9423213d2d2705fa07ce7a4da54223e117b`.
- v17 adds a player/customer role with an escorted terminal flow, role-specific camera and UI, shared simulation integration, and the v17 aircraft/crew/passenger/housekeeping updates. A first-party dog asset is generated from `tools/blender/kopek.py`; no new third-party dependency is introduced.
- Publication permission: the repository owner authorized the public import in the recorded conversation.
- The upstream repository has no license metadata (`license: null`). This import does not claim an upstream license. The separate `THIRD_PARTY_NOTICES.txt` includes 62 available production dependency license texts; it records five packages whose installed package trees contained no license text: `@mediapipe/tasks-vision`, `@react-three/fiber`, `draco3d`, `maath`, and `stats-gl`. Their declared SPDX identifiers are listed there; no missing text was reconstructed.
- The v17 source `web/` application was built with Vite 8.4.5 (647 modules). Its standalone output is served at `/arcade/cvip-terminal/`; the Wasm module is 487,691 bytes and the main JavaScript bundle is 2,140,133 bytes. The build succeeds with the upstream large-chunk warning.
- Verification: `npm ci` reported 0 vulnerabilities; all 15 web tests and the locked Rust test suite passed; `node tools/gltest/calistir.mjs yuru-yol` completed successfully. The Nginx-backed customer-role browser test passed 1/1 and produced the reviewed 640×400 Arcade thumbnail. Lint emitted four non-fatal warnings in generated WASM bindings, `EditBar.tsx`, and the empty upstream lock-config stub.
- `cvip-terminal-import.json` is the machine-readable byte/SHA-256 inventory. It covers every shipped route file except this Markdown index, including third-party notices. Runtime files match the v17 `web/dist` output except `lock-config.js`, which is the site-owned empty-digest fail-closed placeholder; production serves the verifier only from the protected Nginx alias outside the release tree.

## Password gate

The route uses two separate layers: Nginx Basic Auth for the perimeter, plus an in-memory SHA-256 page lock that starts locked on every page load. The lock is UX, not a substitute for server authorization; the verifier digest is available to an authenticated browser.

The password is not stored in source control or the release tree, and its SHA-256 digest is not stored there either. `scripts/security/install-cvip-terminal-auth.sh` reads `CVIP_TERMINAL_PAGE_PASSWORD` from a protected environment and installs the APR1 Basic Auth file and a separate digest-only JavaScript config outside the release tree, under `/etc/nginx/`. The route serves that file only at `/arcade/cvip-terminal/lock-config.js` behind the same Basic Auth and route-scoped CSP. The checked-in `web/public/lock-config.js` is an empty fail-closed development/release placeholder; the production Nginx exact-match alias takes precedence.

The CI Nginx fixture creates disposable authentication and digest files under `/tmp` and removes both on exit. It uses a clearly non-production fallback only when no CI secret is provided. Live Nginx configuration and auth files have not been changed by this import worktree.

## Integration points

- Public Arcade card and `/arcade/` sitemap entry.
- AizanoiOS module `frontend/js/v3/apps/cvip-terminal/`, icon, registry row, desktop shortcut and generated module registry.
- Route-scoped CSP permits only the imported app's required WebAssembly compilation and inline styles; it does not relax site-wide policy. The route and lock-config response are marked noindex.
- No backend, shell, WebSocket, or visitor command channel is added.
