# services/kasaba — shared-world server components

Supplied source for the Kasaba Arena v2 server side, committed unmodified (only line endings normalized; exceptions below) from `Kasaba-Arena-v2-20261217-claude-LZMA.zip`. See [docs/KASABA_ARENA_V2.md](../../docs/KASABA_ARENA_V2.md) for the import record and the live host layout.

- `crates/`: Rust workspace — `kb-core` (deterministic simulation: people, economy, laws, ecology, chronicle, admin commands), `kb-run` (world runner, checkpoint writer, admin command bridge), `kb-view` (macroquad/miniquad renderer built to `kb-view.wasm`), `kb-exp` (experiment harness), `kb-bot`/`kb-bot-sdk` (bot arena).
- `ops/kasaba/service.py`: stdlib-only loopback HTTP API for `state`, `admin/login`, `admin/commands`; `ops/kasaba/test_service.py` its unit tests; `ops/kasaba/systemd/*.service` example units; `ops/kasaba/DEPLOY.md` supplier deployment notes.
- `KURULUM.md`, `VERIFICATION.md`: supplier install note and verification summary (written on the supplier's machine; this host's measurements are in the docs page above).

Build the runner (no binary is committed):

```sh
cargo build --locked --release -p kb-run   # install to /srv/kasaba/bin/kb-run
```

Run the world and API (see the systemd units for the hardened form):

```sh
/srv/kasaba/bin/kb-run --seed 7843282 --dir /srv/kasaba/world --realtime 16 \
  --serve-dir /srv/kasaba/commands --admin-token-file /etc/kasaba/admin.token
python3 -B /srv/kasaba/ops/kasaba/service.py --port 8642 \
  --checkpoint /srv/kasaba/world/auto.ckpt.gz --serve-dir /srv/kasaba/commands \
  --password-file /etc/kasaba/admin.pass --token-file /etc/kasaba/admin.token \
  --origin https://aizanoianalytics.com --cookie-secure
```

Never place world, command or secret files under the public web root, and never open one world directory from two writers.

## Changed here after the import (2026-12-22)

A new supplier package must carry these over, or they are lost:

- `ops/kasaba/service.py`: login attempts are counted before the password hash, unread request bodies never reach the next request, damaged checkpoint or result files answer cleanly, commands stay below the runner's 16 KiB envelope limit. `test_service.py` covers each.
- `ops/kasaba/systemd/`: no network for the world runner, loopback only for the API, no devices or capabilities, 1 GB memory ceiling.

Install on the server: copy `ops/kasaba/service.py` to `/srv/kasaba/ops/kasaba/` and the units to `/etc/systemd/system/`, then `systemctl daemon-reload && systemctl restart kasaba-api kasaba-world` and check `GET /arcade/kasaba-arena/api/state`.
