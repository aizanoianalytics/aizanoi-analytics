# Kasaba Arena v2 — shared 16× town

Owner-supplied archive: `Kasaba-Arena-v2-20261217-claude-LZMA.zip` (16,072,829 bytes, SHA256 `8f2af88fca3853e577d9b9ba57dd8f0eed239702ac71da47b48582c4891f46cd`). Its own `SHA256SUMS` (142 entries) was verified with `sha256sum -c SHA256SUMS` **before** any transformation; every supplied byte matched. Machine-readable inventory: [kasaba-arena-import.json](kasaba-arena-import.json).

This supersedes the v1 static import described in [KASABA_ARENA_IMPORT.md](KASABA_ARENA_IMPORT.md). The route `/arcade/kasaba-arena/`, the route-scoped CSP and the arcade catalog card are unchanged; **the product changed from a per-visitor local simulation to one shared world**.

## What the package changes

- **One shared town on the server.** A single `kb-run` process owns `/srv/kasaba/world` and advances it at a fixed 16× realtime. The browser runs the same deterministic simulation locally and adopts the server checkpoints every ~3 s, so visitors see the same town and a refresh no longer resets it.
- **Admin surface.** `index.html` gains a `Yönetim` dialog (password login, weather presets + °C/days, household/immigrant creation with genome). `player.js` calls same-origin `./api/state`, `./api/admin/login`, `./api/admin/commands`.
- **Loopback API.** `service.py` (Python stdlib only) listens on `127.0.0.1:8642`: `GET state` (gzip checkpoint, `application/octet-stream`, `no-store`, ETag/304), `POST admin/login` (scrypt verify, HttpOnly SameSite=Strict cookie), `POST admin/commands` (session + `X-Kasaba-Admin` CSRF + `Origin` allow-list, atomic envelope into the commands dir), `GET admin/commands/<uuid>` (queue/result status). Login is rate-limited and session-bound; writes without a session return 401.
- **Rust source** for the simulation, runner, view and experiments now ships in the package and is committed under [`services/kasaba/`](../services/kasaba/README.md), together with the API, systemd unit examples and the supplier's install/verification notes.
- **Static runtime files** stay five under the same names (`index.html`, `player.css`, `player.js`, `mq.js`, `kb-view.wasm`); `kb-view.wasm` grows 4.4 MB → 48.3 MB. `mq.js` and `player.js` arrived with CRLF and were normalized to LF on copy; `kb-view.wasm` is byte-identical to the supplier binary. No other file was edited on import.
- **Local changes since the import (2026-12-22).** `player.js`: the 30 s connection limit starts once the wasm file has arrived and runs only while the tab is visible, and a hidden tab stops polling the server. `index.html`: description and canonical link. Carry both over when the next supplier package replaces these files; the inventory's `sourceSha256` still names the supplied bytes.

Line endings: the supplier's text files under `services/kasaba/` arrived with CRLF and were normalized to LF on copy (121 of 134 files); one trailing space on a doc comment line in `crates/kb-run/src/admin_bridge.rs` was stripped so the repository whitespace gate passes. No code or data changed. Machine-readable record: [kasaba-arena-import.json](kasaba-arena-import.json) `servicesLineEndings`.

Not committed: `bin/kb-run` (60,542,752-byte `x86_64-unknown-linux-musl` ELF, SHA256 `ed3b32a4e8c1fc859cce7ed6fa62135da0572f3c9b09551d42b357edc82da1c6`). It is a build artifact and lives only at `/srv/kasaba/bin/kb-run`; rebuild from `services/kasaba/crates` with `cargo build --locked --release -p kb-run`. Atlas inputs (`assets/atlas.json`, `assets/atlas.png`) are embedded by `crates/kb-view/build.rs` and are not runtime files.

## Server layout (this host, installed 2026-12-17)

| Path | Content |
| --- | --- |
| `/srv/kasaba/bin/kb-run` | tuned world runner (mode 755) |
| `/srv/kasaba/world/` | live world: `auto.ckpt.gz` (rewritten atomically every ~15 s) and `chronicle-1.jsonl` |
| `/srv/kasaba/commands/{pending,results,done,rejected}` | admin command envelopes and results — outside the web root |
| `/srv/kasaba/ops/kasaba/service.py` | loopback API |
| `/etc/kasaba/admin.pass` | scrypt password digest, `root:kasaba 0640` (chosen by the owner over a non-echoing local prompt) |
| `/etc/kasaba/admin.token` | per-envelope shared runner token, `root:kasaba 0640`, generated with `openssl rand -base64 32` |
| `/etc/systemd/system/kasaba-world.service`, `kasaba-api.service` | system user `kasaba`, `NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome=yes`, `PrivateTmp=yes`, explicit `ReadWritePaths` |

Nothing from `/srv/kasaba` or `/etc/kasaba` is published: the web root is the release directory only.

## Nginx

The only new server-side rule is a scoped proxy in `infra/nginx/aizanoianalytics.com.conf.example` and in the live vhost:

```nginx
location ^~ /arcade/kasaba-arena/api/ {
    proxy_pass http://127.0.0.1:8642;   # no trailing URI: the full path passes through
    proxy_set_header Host $host;
    client_max_body_size 16k;
}
```

`proxy_pass` carries no URI so the `/arcade/kasaba-arena/api/...` path reaches the service unchanged and the `Origin` header is forwarded untouched. The route-scoped CSP snippet from v1 is unchanged (`script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self'`, `style-src 'self'`, `img-src 'self' data:`) — the `fetch()` calls are same-origin, so **no CSP widening and no WebSocket permission were needed**. The site-wide CSP is untouched, and `nginx -t` is required before any reload.

## Verification (run on this host)

- Package: `sha256sum -c SHA256SUMS` → 142/142 OK; `bin/kb-run --help` runs (the package notes said it had never been executed).
- API unit tests from the package: `python3 -B -m unittest discover -s ops/kasaba -p 'test_*.py'` → 19/19 OK.
- Staging world (`--seed 7843282 --realtime 16`, throwaway dir): `kb-run` RSS ≈ 5.8 MB at ~2.5 % CPU, `service.py` ≈ 46 MB at ~0.3 % CPU; `auto.ckpt.gz` 146–204 KB and rising, `chronicle-1.jsonl` ≈ 15 B/s (≈ 1.3 MB/day, ≈ 0.5 GB/year); command round-trip `202 queued` → `{"status":"applied","tick":19926}` in ~22 s; unauthenticated write → 401.
- Live host after install: `GET https://aizanoianalytics.com/arcade/kasaba-arena/api/state` → 200, `application/octet-stream`, `Cache-Control: no-store`, ETag; wrong password → 401; correct password → 200 + `Set-Cookie`; unauthenticated `POST admin/commands` → 401; both systemd units `active`; `nginx -t` clean.
- Repository: `node --test tests/*.test.mjs` and `tests/audit/*.test.mjs` pass, eslint and `git diff --check` clean, production-like Nginx fixture (`scripts/ci/with-production-nginx.sh`) validates the new proxied location.

## Operational notes

- The v2 world is seed `7843282` at 16× realtime, as instructed by the supplier; do not switch seeds or hand-edit world files. A second writer must never open the same world directory.
- Rollback: restore the previous static route files and drop the `location ^~ /arcade/kasaba-arena/api/` block, `nginx -t`, reload; stop `kasaba-api`/`kasaba-world`. Do not delete `/srv/kasaba/world` — keep the record for later inspection.
- The admin password must be chosen over a non-echoing prompt (`python3 /srv/kasaba/ops/kasaba/service.py hash-password /etc/kasaba/admin.pass`, which reads stdin and writes a 0600/0640 digest) and never in a shell argument, commit, log or chat.
- Disk watch: `world/` grows without a limit. A game year lasts 15 minutes at 16×, so the runner writes 96 `year_NNNN.ckpt.gz` files a day (about 15–20 MB a day at the first measured size, more as the checkpoint grows). Nothing reads them back; keeping two weeks is enough for a rollback: `find /srv/kasaba/world -name 'year_*.ckpt.gz' -mtime +14 -delete`.
- Size watch: the runner keeps every chronicle line of the town inside `auto.ckpt.gz`, and every open game page downloads that file each time it changes (about every 15 s). It started at 146–204 KB and only grows; the API refuses it above 64 MB. Look at its size monthly (`ls -l /srv/kasaba/world/auto.ckpt.gz`). Trimming the list needs a change in `Timeline` for both the runner and `kb-view.wasm`.
- The supplier's own notes (`services/kasaba/KURULUM.md`, `VERIFICATION.md`) describe limits measured on the author's machine (Windows); this host's figures are the ones above.


## 2026-12-20 refresh — package `kasaba-arena-v2-2026-12-20.zip`

Owner-supplied archive `kasaba-arena-v2-2026-12-20.zip` (3,079,591 bytes, SHA256 `6f446575bc77853c4be4162ebbf97817c32d79036bff13532123435e507fe309`); its own `SHA256SUMS` (144 entries) was verified with `sha256sum -c SHA256SUMS` before any transformation (144/144 OK). Inventory: [kasaba-arena-import.json](kasaba-arena-import.json).

- **Web runtime delta:** `kb-view.wasm` shrinks **48,394,426 → 5,919,422 bytes** (`strip` + thin LTO + `opt-level = "s"`), new SHA256 `b85558ad821f248174ebc25c87fb50a58a52ec93faddf7516104424b5d70a0c7`; `index.html` gains the Kip lens / ranking affordances (new SHA256 `8a66820fdb3ba311961dd8506db9ddbaaab3cdc810b7c4b53cccf021d43e7c1c`). `player.css`, `player.js` and `mq.js` are byte-identical to the 2026-12-17 copies after the same LF normalization.
- **Rust source refreshed** under `services/kasaba/` (`crates/`, `Cargo.toml`, `Cargo.lock`, `KURULUM.md`, `VERIFICATION.md`, `ops/kasaba/`, `assets/`) from the same package, LF-normalized on copy.
- **No runner binary in the package** (the Windows author had no musl cross-linker): built on this host with `cargo build --locked --release -p kb-run` (rustup stable, thin LTO + strip) → **6,660,600 bytes** ELF x86_64, SHA256 `31c5df579ecbf8d7143d07a67d1bba961203d57c20bb032864352246c2cf8ca9`, installed at `/srv/kasaba/bin/kb-run`.
- **World format** `SIM_FORMAT_VERSION = 5`; the shared world restarted from a clean `/srv/kasaba/world` at seed 7843282, 16× realtime.
- **Server-side checklist passed on staging before cutover:** `kb-view.wasm` 200 `application/wasm` 5,919,422 bytes, missing asset 404, slash-less URL 301, route CSP `script-src 'self' 'wasm-unsafe-eval'`, `GET /api/state` 200 `application/octet-stream` `no-store` + ETag, two separate browser contexts on the same world tick, `K` Kip lens ("Harita kipi: Servet"), `Tab` → "KASABA İSTATİSTİKLERİ" → Sıralamalar (Kişiler/Haneler/Soylar; Kese/Servet/Moral/Yaş/Sağlık/İtibar/Çocuk/Zekâ/Beceri), wrong password 401, wrong/missing Origin 403, unauthenticated admin command 401, 0 page errors, 0 CSP violations, `nginx -t` clean.
