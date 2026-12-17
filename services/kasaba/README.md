# services/kasaba — shared-world server components

Supplied source for the Kasaba Arena v2 server side, committed unmodified (only line endings normalized) from `Kasaba-Arena-v2-20261217-claude-LZMA.zip`. See [docs/KASABA_ARENA_V2.md](../../docs/KASABA_ARENA_V2.md) for the import record and the live host layout.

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
