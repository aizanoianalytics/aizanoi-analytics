# Aizanoi Arcade

Scope: public static arena pages, local bot workers and shared browser controls. No visitor backend; multiplayer means local seats, not network play.

## Arena owners

- [AI Snake Royale](snake-royale/index.md) — simultaneous snake arena and shared shell renderer.
- [Aizanoi Factory](factory/index.md) — Ultra HD 3D glass-gilding factory and courtyard architectural free-roam space.
- [C-VIP Terminal](cvip-terminal/index.md) — owner-authorized 3D general aviation terminal digital twin with a per-visit page lock; standalone static route and AizanoiOS module.
- [Kasaba Arena](kasaba-arena/index.md) — owner-supplied Rust/WebAssembly town simulation framed as a standalone cabinet and AizanoiOS app.
- [Chess](chess/index.md) — legal moves, board and worker matches.
- [Maze Chase](maze-chase/index.md) — maze, ghosts and human controls.
- [Capture the Flag](capture-flag/index.md) — team arena and accessibility.
- [Hold'em](holdem/index.md) — poker table, betting and worker lifecycle.
- [Football](football/index.md) — team pitch and keyboard/touch controls.
- [Anatolian Pact](anatolian-pact/index.md) — strategy orders and authored map data.
- [AI Trade Arena](trade-arena/index.md) — independent historical paper-trading app and supplied market snapshot.
- [Mağaza Stüdyosu](magaza-studyosu/index.md) — owner-supplied client-only retail-store studio in Turkish and English (`en/`): ES modules, a module-worker lab and a WebGL shop floor, no server side.
- [Leylek Yolu](leylek-yolu/index.md) — stork-migration soaring game: own WebGL 2 renderer, simulation and synthesised score.
- [Bursa City](bursa-city/index.md) — open-world story game in Nilüfer, Bursa: three.js, real street geometry, packed release copy of an own project.
- [Shared browser modules](shared/index.md) — input and in-memory custom-bot loading; worker isolation is not a hostile-code sandbox.

Each arena owns its BOT_API.md contract, roster, engine, runner and page. The public landing is `index.html`; AizanoiOS catalog/lifecycle ownership stays with `../js/v3/registry.js` and the corresponding shell app modules.

## Validation and private tooling

- [Test ownership](../../tests/index.md) — routine arcade browser matrix, regression and publication gates.
- [Private arena CLI](../../scripts/arcade/README.md) — offline tournament tooling; never published as a backend.

`arcade-page.css` styles only the landing page's pictures. `pictures/*.webp` are captures from the running arenas (640×400, under 60 KB); the classic cabinets reuse the launcher covers in `../js/v3/apps/games/assets/covers/`. Retake a picture when its product changes visibly.
