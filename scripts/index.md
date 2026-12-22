# Scripts Index

Scope: build-time, publishing and repository automation. These scripts are not a visitor-facing application backend.

## Route by task

- Aizanoi News validation/build/publishing helpers → `news/`
- Global search index (reads `content/news/items/` and the Analytics catalog, writes `frontend/js/v3/search-index.generated.js`; `--check` in CI) → `search/build-search-index.mjs`
- AizanoiOS manifest validation and generated module wiring → [`modules/index.md`](modules/index.md)
- Aizanoi Markets universe discovery, multi-provider ingestion and static shards → [`markets/index.md`](markets/index.md)
- Football centre data build → [`football/index.md`](football/index.md)
- Offline Arcade tournaments and bot CLI → [`arcade/README.md`](arcade/README.md) (private tooling; public arena owners are in [`../frontend/arcade/index.md`](../frontend/arcade/index.md))
- Trade Arena private live-tail updater → [`trade-arena/index.md`](trade-arena/index.md)
- Public deployment → `deploy-public.sh`
- Failure alert of the scheduled units → `ops/unit-failure-notify.sh`
- Production-like Nginx and npm audit gates used by CI → `ci/`
- Other maintenance automation → inspect the specific script named by the task; do not load unrelated automation by default.

## Boundary

Scripts may prepare static outputs or validate repository state, but they must not quietly create a public private-agent bridge or make production the source of truth.

When a script generates files, document its source inputs and generated outputs in the nearest index or maintained runbook. Generated outputs that are committed must have a deterministic consistency check in the regression suite.
