# AizanoiOS Apps Index

Scope: lazy public application modules used by the canonical AizanoiOS registry.

## Current app entries

- [`aizanoi/index.md`](aizanoi/index.md) — Aizanoi flagship interactive world
- [`analytics/index.md`](analytics/index.md) — Analytics launcher surface
- [`browser/index.md`](browser/index.md) — sandboxed HTTPS browser surface
- [`bursa-city/index.md`](bursa-city/index.md) — Bursa City framed open-world story game
- [`calculator/index.md`](calculator/index.md) — Calculator
- [`camera/index.md`](camera/index.md) — local Camera with explicit media capability
- [`cvip-terminal/index.md`](cvip-terminal/index.md) — protected C-VIP Terminal 3D digital twin
- [`factory/index.md`](factory/index.md) — free-roam 3D glass-gilding factory and courtyard space
- [`football-centre/index.md`](football-centre/index.md) — Football centre framed analytics surface
- [`forge/index.md`](forge/index.md) — Aizanoi Forge
- [`games/index.md`](games/index.md) — Aizanoi Arcade launcher and games
- [`journal/index.md`](journal/index.md) — Aizanoi Journal
- [`kasaba-arena/index.md`](kasaba-arena/index.md) — Kasaba Arena framed WebAssembly town simulation
- [`leylek-yolu/index.md`](leylek-yolu/index.md) — Leylek Yolu framed stork-migration flight game
- [`magaza-studyosu/index.md`](magaza-studyosu/index.md) — Mağaza Stüdyosu framed retail store studio
- [`labs/index.md`](labs/index.md) — Aizanoi Labs
- [`markets/index.md`](markets/index.md) — Aizanoi Markets market-intelligence surface
- [`news/index.md`](news/index.md) — Aizanoi News
- [`notepad/index.md`](notepad/index.md) — Notepad
- [`recycle-bin/index.md`](recycle-bin/index.md) — Recycle Bin
- [`trade-arena/index.md`](trade-arena/index.md) — independent AI Trade Arena historical simulation
- [`snake-royale/index.md`](snake-royale/index.md) — AI Snake Royale in-shell arena
- [`videos/index.md`](videos/index.md) — Aizanoi TV
- [`web-editor/index.md`](web-editor/index.md) — single-file browser-local Web Editor with isolated preview runner
- [`winamp/index.md`](winamp/index.md) — local audio player
- [`workspace/index.md`](workspace/index.md) — Workspace UI over the shared filesystem core

## Before changing an app

1. Start at that app's local `index.md`.
2. Inspect `../registry.js` only if catalog metadata, launch registration or routing changes.
3. Inspect `../capabilities.js` when the app needs a shared service; do not import concrete shared implementations into app-private code.
4. Do not import private internals from another app.
5. Follow [`../../../../MODULE_CONTRACT.md`](../../../../MODULE_CONTRACT.md) for ownership, dependencies, lifecycle and replacement rules.

## Canonical module shape

Every current public app participates in manifest discovery and owns its private implementation locally:

```text
apps/<id>/
├── index.md
├── manifest.json
├── src/
│   ├── index.js
│   ├── app.js
│   └── capabilities.js  # only when the module validates injected requirements
└── assets/              # optional, only when replaceable with the module
```

Do not create empty folders merely for visual symmetry. The shared Workspace filesystem remains canonical under `../workspace/`, while app consumers reach shared behavior only through declared capabilities.

## Boundary rule

App-private files and module-owned assets are private by default. Consumers must use the module public entry or a declared capability rather than reaching into another app's implementation. Build-time discovery and CI enforce manifest validity, dependency safety, generated registry consistency, module shape and unplug behavior.
