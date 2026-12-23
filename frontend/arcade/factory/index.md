# Aizanoi Factory

Standalone route `/arcade/factory/`. Ultra HD 3D glass-gilding factory (`Aizanoi Glass Gilding Factory`) with two playable modes: **Free Tour** architectural exploration and **Battle Mode** with PAC-9 combat, cyborg troopers, parachute insertion and garage extraction.

- `index.html`: CSP-compatible English UI shell with Mode Selection overlay (`Free Tour` / `Battle Mode`), HUD controls, Combat HUD (objectives counter at 0 of 3, live objective distance bar, wave, hostiles, kills, health, PAC-9 ammo/reserve, hitmarker, damage flash, victory/defeat debrief), quality switch, touch dock, live 2D architectural/tactical minimap canvas, `[1]`–`[9]` quick-jump bookmarks, and `[H]` help modal.
- `factory.css`: Externalized HUD, mode selection modal, combat HUD, objective bar, crosshair, hitmarker, prompt pill, toast, minimap, bookmark bar, touch dock, and boot overlay styles (no inline style attributes).
- `engine.js`: Vendored Three.js r180 and procedural PBR/post-processing + combat runtime adapted from Aizanoi Wars (`window.AZ_ENGINE`, including `createCombat`, `createWeapon`, and `createEnemies`), bundled without source maps; do not edit minified vendor symbols without a full rebuild.
- `vehicles.js`: Courtyard 3D vehicles — black 2005 Honda CR-V, black Porsche 928S, and red Dodge truck with smooth steel cargo bed and ball-tipped front bumper guide poles.
- `factory_interior.js`: Cement ramp from the doorway, 87 pallet climb course up to 5.40 m and the office roof at 3.46 m, stacked trays with tall spacer glasses, Office 2 computer, horizontal gilding lathes, kiln, furnished offices, kitchen, and vintage WCs (all signage and interactions in English).
- `factory.js`: Perimeter stone walls with three 4.2 m gates, expanded wild grass, lighting atmospheres (`[T]`), Walk/Drone camera (`[V]`), flashlight (`[F]`), quality ladder (`[Q]`), 2D blueprint minimap with live enemy & objective radar, Mode Switcher (`[G]`), tactical resupply crates, 3D parachute insertion from above the Gazebo to the opposite South-East lawn, high-detail articulated half-human/half-robot **Cyborg Troopers**, higher-density Gull & Hound squads (up to 16 active hostiles), 3 Security Terminals (`A`, `B`, `C`), and Porsche 928S Garage Extraction mission.
- Input rules: `E`, the touch `USE` button and the gamepad button all reach interactions through `G.input.pressed('interact')`; every dialog goes through `openDialog` / `backToScene` in `factory.js`, which hold the scene, move the focus and pause a fight when the mouse is released. `tests/factory-runtime.test.mjs` boots the real engine in Node and plays both modes.
- `THIRD_PARTY_NOTICES.txt`: Upstream Three.js r180 MIT license notice.

The standalone Aizanoi Wars product is retired; its combat-engine provenance remains documented above. Factory owns its engine and license locally and has no runtime dependency on the retired route.

Self-contained static client experience: no backend calls, external fonts, or inline scripts/styles required.
