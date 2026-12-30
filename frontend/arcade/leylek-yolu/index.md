# Leylek Yolu (The Stork Road)

Standalone route `/arcade/leylek-yolu/`. A soaring game: the visitor leads a flock of white storks along the eastern migration road, from the stork village on Lake Uluabat over Uludağ, Aizanoi, the Phrygian valley, the Salt Lake, the Taurus and the gulf to the Nile, and back in spring over the savanna, Sinai, Cappadocia and Kütahya to the same nest. Turkish and English. Static, local, no network calls after load, no third-party code.

## The idea

Storks hardly flap; they climb in rising air and glide to the next. So the game is about reading a sky: flat-bottomed clouds, circling birds, slopes facing the wind, dark ground that heats and salt or water that does not. Height is the only currency and the sun is the only clock.

- **Flight** (`sim/flight.js`): energy model with a sink polar, bank, speed-for-height exchange and limited flapping. Breath returns slowly in still air, so flapping rescues and warm air carries. Balance is checked in the unit tests with a simulated first-timer.
- **Flock**: company is both score and life. Landings, fast dives, storms and eagles thin it; an empty flock ends the flight. Circling storks join a bird that turns with them; the bill clatter gathers it, lights up lift and scares eagles.
- **Easy flying** (`sim/assist.js`, on by default, a setting): inside warm air an open hand keeps circling, light steering is drawn onto lift ahead, and wings beat when the ground comes close. It only helps a hand that was there a moment ago; a test holds that nobody at the controls earns no company. A firm turn away or beak down releases it.
- **Spring**: locust swarms feed the flock, dust columns lift but tire it, showers cool the air and leave a rainbow, balloons carry a small plume above their crown.
- **Modes**: the thirteen-leg journey (eight in autumn, five in spring; three feathers and three hidden tiles a leg, one of three perks between legs), a daily endless sky seeded by the local date, and free flight. The best flight of a leg or of the day is kept as one point a second and flies along in gold (`sim/ghost.js`).
- **Still camera** (`photo.js`): from the rest page; makes a postcard on the device and hands it to the visitor's own share sheet or download. Nothing is uploaded.
- **What nobody mentions** (`eggs.js`): nine hidden things, kept in a notebook on the title page once one is found.

The world is stylised after sixteenth-century Ottoman topographic miniatures and Kütahya tiles; it is a game, not a map or a historical claim. In particular, storks nesting on the Temple of Zeus are invention, and so is everything in the notebook.

## Owners

- `sim/` — pure simulation, no DOM or clock: `terrain.js` (one analytic function for height, colour and pattern), `world.js` (thermals, ribbons, storms, eagles, tiles), `flight.js`, `legs.js` (level data), `perks.js`, `pilot.js` (autopilot behind the title screen and in tests), `assist.js` (easy flying), `ghost.js` (the remembered flight), `noise.js`.
- `render/` — own WebGL 2 renderer: `ground.js` scrolls two 512² texture windows baked from the terrain function, `scene.js` draws nested grids, instanced birds and plants, painted clouds and an ink pass, `meshes.js` models everything in code, `flockview.js` places followers on the leader's delayed path, `shaders.js`, `gl.js`.
- `audio.js` — synthesised score (phrases in makam tunings, Karplus-Strong strings, ney, frame drum) and effects.
- `main.js` lifecycle, `eggs.js`, `photo.js`, `input.js`, `hud.js`, `screens.js`, `mapart.js`, `ornament.js`, `i18n.js`, `save.js`, `game.css`.
- `fonts/` — Fondamento, SIL Open Font License 1.1 (`OFL-fondamento.txt`); body text uses the shared Source Sans 3 files.

## Boundaries

- Storage: one `localStorage` key, `leylek-yolu:v1`, validated by `save.js`; the game works without storage.
- The site-wide CSP is enough: no inline script or style, no `eval`, no WebAssembly, no remote origin.
- Rendering and sound stop when the document is hidden, the frame is off screen or zero-sized, and an unattended menu goes still after 75 seconds. Picture quality steps down by itself on slow devices, and comes back if a step down did not help.
- `?debug` exposes the app object as `window.leylek` for tests; `?auto` lets the autopilot fly.

In-shell entry: [`leylek-yolu`](../../js/v3/apps/leylek-yolu/index.md). Tests: `tests/leylek-yolu.test.mjs`, `tests/browser/leylek-yolu.test.mjs`.

`share.jpg` is the link preview, a capture of the running game.
