# Bursa City: sources looked at

What was read for the work on the game since 30 December 2026, what came of it and why the rest stayed out. Code and
assets were checked separately. The source repositories were read, never run, and no copy of them is in this
repository. "No licence" means ideas at most. What actually ships is credited in the game
(`frontend/arcade/bursa-city/data/credits.json`); licence texts of ported code are in
`frontend/arcade/bursa-city/js/vendor/ported.LICENSE`. "Noted, not taken so far" marks something usable that had no
place yet.

Never used: BursaRunner, re3/reVC, content ripped from GTA, Mixamo, ActorCore, LAFAN1, AMASS and Bandai Namco motion
data. Some of the games below ship Mixamo clips; none of those were opened for use.

## First to read

| Source | What it is | Code licence | Models, textures, sounds | Taken, or why not |
|---|---|---|---|---|
| [istanbul-two-sides](https://github.com/emnakyz/istanbul-two-sides) | Turkish city game | MIT (Muhammet Emin Akyüz) | per file, none taken | adapted: upper floors that step out between recessed balconies (`src/world/buildings.ts`), written anew for our wall quads taken: 27 clips (walks, runs, idles, talks, phone, sit, turns, jump, fall, land, wave); the tracks for getting in and out of cars, vans and the bus (`js/char/boarding.js`); foot planting, steps on the spot, slopes and stairs, written anew (`js/char/feet.js`) taken (adapted): board at the open door, seconds until the doors open instead of clock times, 0.8 s from door to seat, wish to get off; the stretched stop (`hold`) not used, because our timetable runs by the clock |
| [istanbul-3d](https://github.com/yakupekncii/istanbul-3d) | Istanbul in three.js/webgpu | MIT | none taken | adapted: window and shop reveal found in the wall shader (`cephe-mat.js`, own GLSL), where which road sign stands (`isaretler.js`); the signs themselves are drawn by us TAKEN earlier: steering, grip, pedals, camera return |
| [neon-mayhem](https://github.com/pranshuparmar/neon-mayhem) | Vice-City-like browser game | Apache-2.0 | not opened | idea, own code: some come to the window after a nudge (`js/peds.js`), here a driver who gets out idea, own code: arc that shows where a hit came from, edge that beats for ten seconds at most, reaction time before a leap |
| [leonida](https://github.com/bridge-mind/leonida) | GTA-like, TS | MIT | not opened | looked at again: its civilians react to danger only, no encounters taken in adapted form: one kept press, spread aimed and from the hip, aim help when the gun is raised (`src/systems/weapons/`) taken (idea in own class): a press made too early is kept, here 3 s before the doors open |
| [svrljig-auto-theft](https://github.com/comanjoni/svrljig-auto-theft) | Serbian town | MIT | per file | idea: lamp posts that give way |
| [bogotown](https://github.com/juliannunezbarrero/bogotown) | Bogotá with TransMilenio | MIT | own credits files | not used: `estacionTM.js` is station geometry and signs only, there is no boarding flow in it; idea: waiting zone painted in front of each door idea: medians derived from the space between the two carriageways of one street (`source/calle45/separador.py`), used in recipe 4 |
| [mesh2motion-app](https://github.com/Mesh2Motion/mesh2motion-app) | Human clips | MIT | CC0 1.0 | taken: guard, punches, kicks, dodges, bat swings, shotgun set, texting walk, relaxed and backward walk, strafes, turns, hurt idle, gestures |

## Driving, camera, traffic

| Source | What it is | Code licence | Models, textures, sounds | Taken, or why not |
|---|---|---|---|---|
| [Sketchbook](https://github.com/swift502/Sketchbook) | Character states | MIT | MIT | idea only: start and stop states; foot planting covers them idea: the steering limit widens with the slide |
| [TNTGame](https://github.com/yomboprime/TNTGame) | ammo.js demo | MIT | not opened | not used: needs ammo WebAssembly; controller classes are empty shells |
| [racing-game](https://github.com/pmndrs/racing-game) | cannon raycast racer | MIT | not opened | idea: camera slides sideways and rolls with steering; roll is unpleasant in long play |
| [cannon-es](https://github.com/pmndrs/cannon-es) | JS physics engine | MIT | – | not used: no WebAssembly, but a raycast vehicle would throw away the working arcade model (code not studied beyond licence and use in others) |
| [Godot-Advanced-Vehicle](https://github.com/Dechode/Godot-Advanced-Vehicle) | tyre simulation | MIT | Kenney, own file | not used: Pacejka/brush tyres go the wrong way for keyboard fun (file list and camera read) |
| [ArcadeVehiclesPhysics](https://github.com/unitycoder/ArcadeVehiclesPhysics) | Unity arcade car | no licence file found | – | idea only: steering snaps through zero when the opposite key is pressed (`VehicleDriver.cs`) |
| [highway-traffic-simulator](https://github.com/markleary/highway-traffic-simulator) | IDM traffic | MIT | – | idea: every driver keeps a distance and pulls away in his own way, from a hash of the number |
| [Pedestrian-AI-System-Godot](https://github.com/a6xdev/Pedestrian-AI-System-Godot) | ped state machine | MIT | not opened | not used: two states, wander and action; ours has more |
| [carla](https://github.com/carla-simulator/carla) | driving simulator | MIT | CC BY (by its README, not re-read) | not used: C++ traffic manager on Unreal; only its file list and part of Constants.h looked at |
| [abstreet](https://github.com/a-b-street/abstreet) | traffic simulation, Rust | Apache-2.0 | OSM data | not used: discrete-event city model, nothing for feel (structure only looked at) |

## Metro

| Source | What it is | Code licence | Models, textures, sounds | Taken, or why not |
|---|---|---|---|---|
| [trainsimulator](https://github.com/baranonen/trainsimulator) | 2D metro driver, Phaser | MIT | not opened | not used: doors only toggle at zero speed, no passengers |
| [vapur](https://github.com/UmutKaradurmus/vapur) | ferry line puzzle | MIT | not opened | idea: dwell grows with the number aboard (48 + 4 per head ticks, `src/core/run.ts` 363) |
| [Korfez-Tycoon](https://github.com/aijeculate/Korfez-Tycoon) | İzmir/İstanbul transport tycoon | MIT | not opened | not used: map management game (README and file list) |
| [transport-simulator](https://github.com/ownerofglory/transport-simulator) | Stuttgart bus/rail driver | MIT | not opened | idea: people step in for 1.3 s, out for 1.1 s, then really sit on named seats (`TransitPassengerSystem.ts`) |
| [gz-metro-simulator](https://github.com/ZZHTool/gz-metro-simulator) | Guangzhou metro announcements | Apache-2.0 | recordings, source unclear | not used: a sound board with a route map |

## Animation

| Source | What it is | Code licence | Models, textures, sounds | Taken, or why not |
|---|---|---|---|---|
| [mesh2motion-assets](https://github.com/Mesh2Motion/mesh2motion-assets) | Blender sources of the same clips, plus a mocap plugin | plugin GPL-3.0 / LGPL-3.0 (not touched) | CC0; the folder `3d-models/CC-SA` is not CC0 | not used: needs Blender; the GLBs in the app repo are enough |
| [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) | Source of those clips and of our bodies | MIT | MIT | taken by way of the line above; its FBX files were not read |
| [retargeting-threejs](https://github.com/upf-gti/retargeting-threejs) | Retarget by world-space offset from one shared pose | Apache-2.0 | - | idea: same formula, but our two rests differ (T against A), so own code with an alignment per bone |
| [ik-threejs](https://github.com/upf-gti/ik-threejs) | CCD/FABRIK chains with joint limits | MIT | sample models: licence not checked | not used: `hands.js` already has a two-bone solver, exact and cheaper |
| [orangeduck Motion-Matching](https://github.com/orangeduck/Motion-Matching) | `spring.h`, inertialized transitions | MIT | data LAFAN1: never touched | taken: the formula of the decaying offset (`js/char/body.js` `carry`) |
| [JLPM22 MotionMatching](https://github.com/JLPM22/MotionMatching) | Unity motion matching | MIT | mocap samples: separate licence not verified | idea only: inertialization and foot contact locking; the search needs far more mocap than we can ship |

## City, roads, buildings

| Source | What it is | Code licence | Models, textures, sounds | Taken, or why not |
|---|---|---|---|---|
| [OSM2World](https://github.com/tordanik/OSM2World) | OSM to 3D (Java) | MIT | - | idea: floors from tags, `building:levels` first, else (height - roof:height) / storey (`LevelAndHeightData.java`) for our matching script |
| [OSM2World-default-style](https://github.com/tordanik/OSM2World-default-style) | Its textures | CC0 | CC0 (COPYING.txt) | not used: only German and Polish signs, arrows are simpler to draw as mesh |
| [osm2streets](https://github.com/a-b-street/osm2streets) | OSM to lanes (Rust) | Apache-2.0 | none | not used: needs lane tags and Rust; its arrow (1.75 m every 20 m) is a map symbol, not real paint |
| [streets-gl](https://github.com/StrandedKitty/streets-gl) | OpenStreetMap renderer, own engine | MIT | OSM data | idea: skipped, its cascades redraw everything per cascade; we keep two maps and thin out what goes into each |
| [OSMBuildings](https://github.com/OSMBuildings/OSMBuildings) | OSM box buildings | BSD-2-Clause | - | not used: plain extrusions, less than we have (licence and file list only) |
| [ez-tree](https://github.com/dgreenheck/ez-tree) | Tree generator | MIT | bark CC0 (ambientCG); leaves not stated in that file | not used: ash, aspen, oak, pine; we already grow 7 local species with far pictures |
| [citygen](https://github.com/hxtnv/citygen), [bogotown](https://github.com/juliannunezbarrero/bogotown) | Procedural city / Bogota game | MIT | not looked at | idea only: medians derived from the space between two carriageways, open before junctions and crossings |
| [MiniCity](https://github.com/fabioarnold/MiniCity) | Toy city | MIT | kenney.nl per README | not used: toy tiles |
| [osm2threejs](https://github.com/YusufEminoglu/osm2threejs) | Python OSM exporter | MIT | - | not used: furniture every N metres without checking obstacles; ours is better |
| [tum-facade](https://github.com/OloOcki/tum-facade) | Labelled facade point clouds, Munich | CC0 (repo) | dataset licence not checked | not used: training data for recognition, not models |

## Open-world games

| Source | What it is | Code licence | Models, textures, sounds | Taken, or why not |
|---|---|---|---|---|
| [courier-city](https://github.com/shubhransh-gupta/courier-city) | courier game, Indian cities | MIT | not opened | not used: only built, minified bundles in the repo, no readable source |
| [liuzhou-online](https://github.com/tiancaixiexiong1997/liuzhou-online) | Liuzhou open world | MIT | not opened | noted, not taken so far: smooth yielding to people, `limit × ((d − 6.5)/8)²`, whole zebra kept free (`src/game/TrafficYield.js`) |
| [open-theft-auto](https://github.com/mehulkapadia5/open-theft-auto) | GTA-like in Godot | MIT | per folder, not opened | not used: weapon table (damage, rate, spread) close to ours, no recoil or hit marker found |
| [ocean-drive](https://github.com/StarKnightt/ocean-drive) | Miami beach drive | MIT | contains a Mixamo loader: do not touch its people | idea: arm shortens at once and lengthens at 1.5/s; ours already does the same not used, even though the repo is labelled MIT idea: tyre-polished tracks, gutter grime along kerbs (`street.js:196-204`); hotels are the wrong style |
| [grand-theft-austerity](https://github.com/alexdevmotion/grand-theft-austerity-open-world) | Bucharest housing blocks | MIT | not for shipping | idea only: a string course at every storey, faded out with distance TAKEN (adapted, half strength): boom lag, corner swing, reverse with patience (`src/gameplay/cameraSystem.ts`) in `js/core/camera.js` |
| [worldfolk](https://github.com/samuelaidoo45/worldfolk) | life in Accra in the browser | Apache-2.0 | mixed | idea only: vendors and transport of the real place give a street its face; its ambient actors are fixed poses |
| [OpenLiberty](https://github.com/openfw-game/OpenLiberty) | GTA III loader for Godot | MIT | needs files of the original game | not used: it plays the original's own files; rule: no GTA content |

## Bursa and Turkey

| Source | What it is | Code licence | Models, textures, sounds | Taken, or why not |
|---|---|---|---|---|
| [umutseve4/uludag-campus-tour-webgl](https://github.com/umutseve4/uludag-campus-tour-webgl) | Gorukle campus walk, one HTML file | MIT | none, all in code | idea: rows of pines 7.5 m apart, 6.4-8 m from the kerb, with a grove behind; its cone trees are far below ours |
| [umutseve4/uludag-campus-tour](https://github.com/umutseve4/uludag-campus-tour) | First version of the same | MIT | none | not used: superseded by the one above |
| [umutseve4/UludagFormula](https://github.com/umutseve4/UludagFormula) | Formula car, Unreal + Blender scripts | MIT | own | not used: Unreal physics, formula car, no city |
| [ahmeterenayten24-code/bursa-ogrenme-merkezi-vr](https://github.com/ahmeterenayten24-code/bursa-ogrenme-merkezi-vr) | WebXR walk through a student building | MIT | own renders | not used: one architecture project, not an existing Bursa street |
| [ahmeterenayten24-code/proje2-vr](https://github.com/ahmeterenayten24-code/proje2-vr) | WebXR of a Bursa block: shop and cafe below, flats, duplex roof | none | none | idea only: baked light for a stairwell and shop; no licence, so no model |
| [hasandemirbag23/buro-06](https://github.com/hasandemirbag23/buro-06) | Ankara police story, Godot | MIT | Kenney, Quaternius and OpenGameArt CC0; main cast generated, licence "their own" | not used: the CC0 parts are better taken from Kenney/Quaternius directly; `generated/` has no clear terms |
| [ahmetguner74/bursa-mimari-atlasi-3d](https://github.com/ahmetguner74/bursa-mimari-atlasi-3d) | Ulu Cami, Kent Hotel, bank buildings of central Bursa in three.js | none for the project (LICENSE files are of vendored three.js) | photos CC BY / CC BY-SA per file | idea only; buildings are in Osmangazi, outside our map |
| [ahmetguner74/bursa-hayvanat-bahcesi-3d](https://github.com/ahmetguner74/bursa-hayvanat-bahcesi-3d) | Bursa zoo atlas | none | per-area source lists | idea only: every object has a source file saying what is measured and what is guessed |
| [Assaritas/bursa-3d](https://github.com/Assaritas/bursa-3d) | Offline relief map of Bursa province | none | OSM ODbL, Wikipedia CC BY-SA, satellite tiles restricted (README) | not used: province scale |
| [EmirhanB016/VR-Bursa](https://github.com/EmirhanB016/VR-Bursa) | Unity VR of 360-degree photos (Cumalikizik, Heykel) | none | none stated | not used: photo spheres only |
| [mertcantosun585-art/Bursa-Open-World-Construction](https://github.com/mertcantosun585-art/Bursa-Open-World-Construction) | 4 kB page with boxes | none | none | not used: nothing in it yet |
| [ahme1mehme1-create/Emek-lif](https://github.com/ahme1mehme1-create/Emek-lif) | "Bursa: Emek Life", one page that loads OSM blocks | none | OSM | not used: grey boxes |
| [mozbey438-lang/oyun](https://github.com/mozbey438-lang/oyun) | One Blender house scene, Unreal planned | none | none | not used: no licence and no code |
| [yensar1642-alt/BursaRaySIMULATOR](https://github.com/yensar1642-alt/BursaRaySIMULATOR) | BursaRay driving game, compiled Unity in an iOS shell | none | none | not used: only a compiled build, no readable source |
| [GTA-ISTANBUL](https://github.com/NyancatGo/GTA-ISTANBUL) | Istanbul browser game with a fist fight system | none found in the root | none | ideas only, own code: ceiling for hit stop, parry window with a rest against hammering, dodge out of the recovery |
| [itzahmd3-code/istanbul-gta](https://github.com/itzahmd3-code/istanbul-gta) | One 11 MB bundled HTML | none (only three.js notice) | none | not used: bundled, no licence |
| [vyunusemre334-cell/istanbul-city](https://github.com/vyunusemre334-cell/istanbul-city) | Android C++ / GLES demo | GitHub shows "other", no licence text found | none | not used: small native demo |
| [Cnmrrs/istanbul-ulasim-simulatoru](https://github.com/Cnmrrs/istanbul-ulasim-simulatoru) | Drives all Istanbul lines, three.js | none | own recordings, OSM, CC BY weather | IDEA ONLY: door cycle 1.4 s open / 1.7 s close, stay 5-8 s growing with the crowd, passengers leave first; announcements put together from short clips |
| [Meryem-Erdogdu/Istanbul-Metrobus-Simulator](https://github.com/Meryem-Erdogdu/Istanbul-Metrobus-Simulator) | Python console simulation | none | none | not used: network course work, nothing visual |
| [cat-of-istanbul-game](https://github.com/sudecivgin/cat-of-istanbul-game) | OSM districts as a cat | none | Quaternius CC0 | not used: its street life is flower boxes and awnings |
| [serber45/istanbul-taksi-oyunu](https://github.com/serber45/istanbul-taksi-oyunu) | README only | none | none | not used: no code |
| [ismayil61/istanbul-e5-threejs](https://github.com/ismayil61/istanbul-e5-threejs) | README only | none | none | not used: no code |

## Ideas only, no code read into the game

| Source | What it is | Code licence | Models, textures, sounds | Taken, or why not |
|---|---|---|---|---|
| [veloren/veloren](https://github.com/veloren/veloren) | Voxel RPG, Rust | GPL-3.0 | see its credits file | IDEA ONLY: a blow is wind-up, swing, recovery; a separate stagger meter with steps (interrupted, stunned, dazed, knocked down) and 1 s of immunity after each |
| [supertuxkart/stk-code](https://github.com/supertuxkart/stk-code) | Kart racer, C++ | GPL-3.0-or-later | mixed | IDEA ONLY: turn radius tabled against speed; steering input takes longer near full lock than near the middle |
| [VDrift/vdrift](https://github.com/VDrift/vdrift) | Drift simulator, C++ | GPL-3.0 | separate | IDEA ONLY: chase camera blends position but always looks straight at the car |
| [argos-research/speed-dreams](https://github.com/argos-research/speed-dreams) | Racing simulator, C++ | GPL-2.0 | mixed | not used: listing and licence read only; full tyre model is the opposite of what we want |
| [rwengine/openrw](https://github.com/rwengine/openrw) | GTA III engine re-creation | GPL-3.0 | needs the original game | IDEA ONLY: traffic near the player appears only outside the view; engine force eases off in hard turns at speed |
| [OpenTTD/OpenTTD](https://github.com/OpenTTD/OpenTTD) | Transport tycoon | GPL-2.0 | separate | IDEA ONLY: gradual loading, a few passengers per tick instead of all at once |
| [eddyzow/bartsim](https://github.com/eddyzow/bartsim) | BART simulator, three.js | AGPL-3.0 | some sounds not openly licensed | not used: listing and licence read only |
| [vvoovv/blosm](https://github.com/vvoovv/blosm) | Blender OSM add-on | repo now holds only a README | none | not used: no code there; the add-on is on Gumroad |
| [eclipse-sumo/sumo](https://github.com/eclipse-sumo/sumo) | Traffic simulator | EPL-2.0 | n/a | IDEA ONLY: pavements split into stripes; a walker scores each stripe and picks the freest |
| [ulamagames/baku-metro](https://github.com/ulamagames/baku-metro) | Walkable Baku metro, three.js | "All rights reserved, non-commercial" | per CREDITS.md | IDEA ONLY: no board button at all; walking through an open door puts you aboard, see recipe 5 |
| [epehlivan/pehlivan-market](https://github.com/epehlivan/pehlivan-market) | Market game in Osmangazi, Bursa | none | OSM ODbL | IDEA ONLY: red-white kerbs, facade cells of 2 windows x 2 storeys mixing net curtain, blind and shutter |

## Found by our own search, used or tried closely

| Source | What it is | Code licence | Models, textures, sounds | Taken, or why not |
|---|---|---|---|---|
| [pedal-istanbul](https://github.com/hwbates/pedal-istanbul) | Cycling through Balat | MIT (code outside `vendor/toronto`) | none taken; its cars, birds and `vendor/toronto` are off limits | adapted: sagging cables and the pixel-wide drawing of thin ones (`src/cables.mjs`, `src/wires.ts`), only for Çalı and Yaylacık |
| [yeditepe-istanbul](https://github.com/Cqxet/yeditepe-istanbul) | Istanbul driving game | none | mixed | idea only: order of junction paint (zebra, stop line, arrow) |
| [Open-World-Istanbul](https://github.com/fouad1233/Open-World-Istanbul) | Istanbul open world, TS | no licence file in the root | not opened | looked at only: three-step combo that floors on the kick; ours has it |
| [GameSystems](https://github.com/kblood/GameSystems) | engine-free game library in JS, melee and recoil among it | MIT | gunshots CC0, own synthesis | taken: recoil spring (`extensions/weapon-pose/recoil.js`), shortened, in `js/game/feel.js`; idea: opponents that see a blow coming after 0.06-0.2 s and sometimes guard (`extensions/melee/brain.js`); its gunshots not used: synthetic like ours |
| [ravok](https://github.com/mshaheerz/ravok) | browser shooter | Apache-2.0 | sounds CC0, animations Mixamo | taken: its cuts of four near and two far pistol shots from the Free Firearm Sound Library (CC0, page read by the research helper); its reload parts and body hits not taken: source pages could not be opened |
| [coastline](https://github.com/neelsatyavolu/coastline) | driving game | MIT | not opened | not used: its `encounters.ts` counts near misses in traffic, not street life TAKEN (adapted): phases of a race against the car alongside (`src/challenges/race.ts`) in `js/game/stuntrules.js`; the starred windscreen (`src/car/damage/crack.ts`) rewritten as shader in `js/veh/models.js`. Its bodywork shader needs world-space zones; our dents already do that |
| [engine-audio](https://github.com/markeasting/engine-audio) | layered recordings | MIT | recordings without a source | not used: origin of the sounds unknown |
| [oxomkbk/GTA-Web-Version](https://github.com/oxomkbk/GTA-Web-Version) | three.js open world | MIT | mixed | not used: its InstanceCuller repacks matrices by distance, gfx/field.js already does that per 60 m tile |
| [Starter-Kit-Racing](https://github.com/KenneyNL/Starter-Kit-Racing) | Godot kart kit | MIT | CC0 | not used: a rolling ball with a model on top, no weight; body lean from it is what our springs do already |
| [carphysics2d](https://github.com/spacejack/carphysics2d) | 2D car model | see its file | – | not used: weight transfer and slip angles, already in our traffic model |
| [godot4-vehicle-framework](https://github.com/HaileNegash/godot4-vehicle-framework) | Godot arcade car | MIT | – | not used: needs a rigid-body engine; grip falling with speed is in our model |
| [javascript-racer](https://github.com/jakesgordon/javascript-racer) | pseudo-3D Outrun | MIT | its own notes | not used: no turning car at all |
| [pursuit-3d](https://github.com/MeTheHan/pursuit-3d) | browser racer with police chase | MIT | not opened | TAKEN (adapted): the drift level that rises with the handbrake, lives on under gas and falls softly (`src/physics/vehicle.js`) in `js/veh/arcade.js`; its tyre curve is not needed; its police only drives in lanes |
| [saltline](https://github.com/mrigankad/saltline) | one-file island racer | MIT | not opened | not used: drift bends the path along a track, needs a track |
| [coast-run](https://github.com/StarKnightt/coast-run) | WebGPU coast drive with very careful post-processing | MIT (Prasenjit) | own | idea: light warm and shade cool pulled apart by brightness in the last pass (`src/post/post.js` finish); its marched sun beams need a depth texture and history, too dear for our mid-range target |
| [Neon-Coast](https://github.com/byilias29-max/Neon-Coast) | open world with car theft and spray cans | none found | none found | read for the idea only: a theft nobody sees is quiet; already so here |
| [night-street](https://github.com/StarKnightt/night-street) | One street at golden hour, three.js | MIT (Prasenjit) | none | idea: ambient beds never of equal length (`src/audio/design.ts`), which our two-layer beds already do; near-road band so that phones hear the street |
| [emerald-bayou](https://github.com/Vheissu/emerald-bayou) | airboat game in three.js with a dozen random encounters | MIT | not opened | taken, shortened: the weighted draw that keeps the last kinds out (`src/rivercalls.js`), in `js/game/encounters/schedule.js`; idea: hour and weather change the weights |
| [Kinema](https://github.com/2600th/Kinema) | character controller | MIT | - | idea: hit stop of 0.05-0.1 s (`src/juice/Hitstop.ts`); ours counts parts of frames |
| [godot_open_target_shooter](https://github.com/teeeece/godot_open_target_shooter) | shooting range, Godot | MIT | licence file per folder | taken: pistol magazine out and in (Freesound 616758, CC0, page read) |
| [kart-royale](https://github.com/ryancampbell/kart-royale) | kart racer | MIT | none, all generated | idea: a ceiling on how fast the chase camera may turn, so that a crash does not whirl the picture (`src/game/Camera.ts`); own numbers. Kart hops and boosts do not fit a city |
| [generic-browser-racing-game](https://github.com/level46/generic-browser-racing-game) | sim-like car and motorcycle racer | MIT | not opened | idea: how far each kind of car may hang its tail out; the tail is caught only after the handbrake (`src/physics.js`). Two-axle tyre model not used: too twitchy on keys |
| [turbo-kartel](https://github.com/micoli/turbo-kartel) | kart racer | MIT | not opened | idea confirmed: in a bump the lighter one gives way, nobody is spun (`src/shared/drive/bump.ts`) |
| [neon-shores](https://github.com/risman18/neon-shores) | crime game in three.js | MIT | not opened | not used: police steer straight at the player and re-enter within sight; ours use the streets |
| [volt-4wd](https://github.com/Xzhisan/volt-4wd), [apex-formula](https://github.com/bridge-mind/apex-formula), [web-racing](https://github.com/MankyDanky/web-racing), [redline](https://github.com/victorgalvez56/redline), [Project-Ride](https://github.com/yousif-mohamed1/Project-Ride), [ROAD-FURY](https://github.com/Vedant479715/ROAD-FURY) | racers | MIT by GitHub | not opened | file lists only or not read further: closed tracks, formula cars or highway lanes, nothing for a town |
| [Sakuga-Engine](https://github.com/NoisyChain/Sakuga-Engine) | 2D fighting game engine, Godot C# | MIT | not opened | idea: stun that gets shorter in long combos (`SakugaActor.cs`); our `STEADY` does this already; separate stops for both sides need one frame counter per fighter, not worth it here |
| [openomf](https://github.com/omf2097/openomf) | One Must Fall 2097 remake, C | MIT | needs the original's files | idea: opponents whose care depends on difficulty (`ai_controller.c`), kept low on purpose |
| [openkumite](https://github.com/openkumite/openkumite) | 3D fighting engine, Rust | MIT | not opened | not used: no rule for hit stop, buffer or parry found in its Rust sources |
| [YokosukaJS](https://github.com/allenu/YokosukaJS) | beat 'em up engine in JS | MIT | not opened | not used: opponents attack by chance each frame, no turns, simpler than ours |
| [game-off-2017](https://github.com/kenamick/game-off-2017) | retro beat 'em up, Phaser | MIT | per file | not used: harm at the end of the animation, no kept press |
| [ringfall](https://github.com/agh/ringfall) | browser arena shooter, TS | MIT | not opened | idea: a moving spread of three times the standing one, hit marker 0.11 s and 0.3 s for a kill, at most three red flashes a second |
| [FaceOff](https://github.com/BigBrainDevBros/FaceOff) | browser tactical shooter | MIT | not opened | idea: aim help that fades to the edge of its cone; ours turns once and lets go |
| [Rewinders](https://github.com/FilledDown/Rewinders) | fist fight arena, C++ | MIT | not opened | not used: rules live in a server file, nothing new seen in the client |
| [lugaru](https://gitlab.com/osslugaru/lugaru) | rabbit fighting game, C++ | GPL-2.0 or later | CONTENT-LICENSE.txt, not free for all | ideas only, file list and a word search |
| [mk.js](https://github.com/mgechev/mk.js) | canvas fighting game | no licence file | Mortal Kombat pictures | not used |
| [UE5_MeleeCombat_System](https://github.com/vishwah13/UE5_MeleeCombat_System), [unity-pattern-combo](https://github.com/homemech/unity-pattern-combo), [godot-mugen](https://github.com/jefersondaniel/godot-mugen), [sf3js-old](https://github.com/samurai-js/sf3js-old), [crescent](https://github.com/Chukobyte/crescent), [TPS-MP](https://github.com/jasonswearingen/TPS-MP) | combo, fighting and shooter samples | MIT / BSD-3 | not opened | file lists only: special-move input or 2D frames, no use for a street fight on one button |
| [OpenBOR](https://github.com/DCurrent/openbor), [Darklings](https://github.com/kidagine/Darklings-FightingGame), [chriscourses/fighting-game](https://github.com/chriscourses/fighting-game), [tps-demo](https://github.com/godotengine/tps-demo), [instagib-arena](https://github.com/8tp/instagib-arena) | known names | BSD-3 / none / none / mixed / AGPL | - | search entry only: too large, no licence, or not allowed for us |
| [Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) | recorded gunshots | - | CC0 | taken, see ravok |
| [M9 Reload](https://freesound.org/people/oneshotofficial/sounds/616758) | pistol reload | - | CC0 (page read) | taken, see godot_open_target_shooter |
| [EncounterKit](https://github.com/YaltGameKits/EncounterKit), [SE2-Combat-Director](https://github.com/SuperDK7/SE2-Combat-Director) | encounter directors for fights | MIT | - | not used: budgets of enemies, not of happenings (description read, code not) |
| [storylets](https://github.com/storylet-studio/storylets) | storylet engine with editor | MIT | - | not used: our conditions fit in one function |
| [Random Events in GTA V](https://gta.wiki/wiki/Random_Events_in_GTA_V) | article | - | - | idea: give it back or keep it, a kind rests for days before it returns |
| [How GTA Online random events work](https://gtaforums.com/topic/992563-how-gta-online-random-events-work/) | measured timers | - | - | idea: own rest for each kind, starts near the player, time of day per kind |
| [Rockstar's open-world philosophy](https://www.gamepro.de/artikel/da-darf-kein-zufaelliger-scheiss-passieren-red-dead-redemption-und-rockstars-open-world-philosophie,3329441,seite2.html) | article | - | - | idea: chance needs a system, never against what the player is busy with, no checklist |
| [NPCs of Red Dead Redemption 2](https://www.pcgamer.com/au/red-dead-redemption-2-npcs-lead-interesting-lives) | article | - | - | idea: people go on with their lives after the scene, and remember what one did |
| [Immersive Ambient Events](https://www.lcpdfr.com/downloads/gta5mods/scripts/44840-immersive-ambient-events/) | GTA V mod | none stated | - | page read only: broken-down car, drivers beside themselves, races |
| [Bride's convoy stopped in Bursa](https://www.gzt.com/gundem/bursada-belediye-otobusu-soforunden-gelin-arabasinin-onunu-kesti-4245512) | news | - | - | idea: whoever stops the bridal car gets an envelope from the groom |
| [How GTA VI became a living world](https://gamesbeat.com/rockstars-rob-nelson-explains-how-gta-vi-became-a-living-world/) | interview | - | - | idea: breakdowns and roadside quarrels one may interrupt, join or drive past; people answer by temper |
| [Dynamic dialogue at GDC 2012](https://emshort.blog/2012/03/16/gdc-2012-talk-on-dynamic-dialogue/) | summary of Elan Ruskin's talk | - | - | idea: the most particular line that fits wins (hurt before helped before a plain greeting), `js/game/encounters/notice.js` |
| [astra-highway](https://github.com/Kelvinn212/astra-highway) | highway racer | MIT (Kelvinn212) | not opened | TAKEN (adapted): when a pass is a near miss, growing multiplier that runs out (`src/drive.ts`) in `js/game/stuntrules.js` |
| [combine-racers](https://github.com/rparrett/combine-racers) | 2.5D trick racer in Bevy | MIT or Apache-2.0 | own notes, not opened | idea: turns are added up in the air and most of a turn is enough on landing (`track_trick`); own code |
| [coral-key-heat](https://github.com/Desember17-cpu/coral-key-heat) | courier game with stunt ramps | MIT | none | not used: ramps are trigger circles that throw the car up by a fixed amount; ours are real slopes |
| [nilx-drive](https://github.com/nilawarvaibhav16-ai/nilx-drive) | stunt sandbox for Android, three.js | MIT | not opened | not used: moves real vertices on impact, too dear for a city full of cars; ours bend in the shader |
| [roadster-flip](https://github.com/thefhiter/roadster-flip) | one flip, landing rules in 2D | MIT | generated | idea: a landing is judged by angle, not by luck; own threshold |
| [Flying-Car-Game](https://github.com/phanindra798/Flying-Car-Game) | BOOSTLINE, stunt racer | MIT | generated | file list only: flight with thrusters, not for a town |
| [ArcadeCarPhysics](https://github.com/SergeyMakeev/ArcadeCarPhysics) | Unity arcade car | MIT | not opened | idea: torque that turns the car back to its wheels in flight (`ArcadeCar.cs` 640-664); own rule in `vehicle.js` |
| [Stunt-Track-Racer-VR](https://github.com/Tachy/Stunt-Track-Racer-VR) | Stunt Car Racer in Godot | MIT | own notes | file list only: closed high track; its engine and tyre synths are for one V8 |
| [nordschleife-racer](https://github.com/yassinsolim/nordschleife-racer) | browser racer with an audio profile per car | MIT | sounds not opened | idea: every car a voice of its own (idle, limiter, exhaust) (`Audio/carAudioProfiles.ts`); our synth got five more voices with own numbers |
| [esp32s3-open-city](https://github.com/davidmonterocrespo24/esp32s3-open-city) | GTA-like for a handheld | MIT | CC0 sprites | read-me only: same order as ours (door, driver out, drive), nothing new |
| [corvette-3d-racer](https://github.com/bariley914-pixel/corvette-3d-racer), [neon-velocity](https://github.com/bhanu2006-24/neon-velocity), [bevy_garage](https://github.com/alexichepura/bevy_garage), [ArcadeVehiclePhysics](https://github.com/benmcinnes/ArcadeVehiclePhysics), [racing-car](https://github.com/william-franco/racing-car) | cars on test grounds and tracks | MIT / Apache-2.0 | not opened | file lists only: rigid-body engines or closed tracks |
| [stuntrally3](https://github.com/stuntrally/stuntrally3), [stuntcarremake](https://github.com/ptitSeb/stuntcarremake) | rally with stunts, Stunt Car Racer port | GPL / unclear | – | not read: licence |
| [vicecity-3dtour](https://github.com/martinschneider01/vicecity-3dtour) | viewer for the original map | – | GTA data | never used: original content |
| [threejs-conference](https://github.com/ektogamat/threejs-conference) | Rainy cyberpunk alley in TSL | MIT (Anderson Mancini, Sunag) | not taken | idea: rings of drops as a normal, one drop per cell (`src/tsl/rainRipples.js` reads 9 cells); ours reads 2 and moves the drop each time |
| [opencities](https://github.com/william-wei-zhu/opencities) | Real cities in the browser, three.js | MIT (William Zhu) | signs have their own licence | idea: horizon colour lifted towards the sun and kept orange for a low one (`engine/sky.ts` airAt); its baked sky pictures not used, our clouds move with the weather |
| [neon-rain](https://github.com/aryansharoragt-crypto/neon-rain) | Rainy neon driving | none found in the root | none | not used: no licence |
| [neon-rain-city](https://github.com/agouti-ar/neon-rain-city) | Low-poly diorama | none | none | not used: no licence, four files |
| [Shadow-of-Chicago](https://github.com/numansuri/Shadow-of-Chicago) | City game | none found in the root | unknown | not used: no licence |
| [Overture Maps buildings](https://docs.overturemaps.org/attribution/) | Building footprints, release 2026-12-16 | - | ODbL 1.0 (OpenStreetMap, Microsoft) | taken: storeys of 46 houses (js/data/levels.js); 12,058 footprints match ours, only 159 of them carry storeys, most equal to ours already |
| [80.lv: believable open-world cities](https://80.lv/articles/hidden-design-decisions-behind-believable-open-world-cities) | Article on Mafia 3's city | article | - | idea: heights as far goals and places to look back from (rooftops, tower, bench); gives no numbers |
| [Kenney City Kit Suburban](https://www.kenney.nl/assets/city-kit-suburban) | Toy houses, fences, trees | - | CC0 1.0 (stated on its page) | not used: American toy look beside our textured blocks |
| [Lowpoly street props, Godot store](https://store.godotengine.org/asset/polybuild/lowpoly-street-props/) | Barricade, traffic light, cones, water pump | MIT stated on the page | same | not used: four things we have or do not need |
| [scena3d](https://cdn.jsdelivr.net/npm/scena3d@0.109.0/README.md) | Seeded props for three.js | MIT (README) | - | not used, README only: no street things; one instanced mesh per kind costs more calls than our merged tiles |
| [Client City / Walkable City](https://discourse.threejs.org/t/client-city-a-walkable-3d-portfolio-city-built-with-three-js/95487) | Walkable three.js town | MIT per the post | CC0 textures per the post | not used, post only: signposts and banners, nothing finer than ours |
| [threejs procedural buildings notes](https://raw.githubusercontent.com/linegel/threejs-complete-set-of-skill/main/threejs-procedural-buildings-and-cities/SKILL.md) | Notes on facades | not seen | - | not used: page did not open |
| [renderhub Turkish street props](https://www.renderhub.com/hayysa45/turkish-street-props-16-food-carts-kiosk-and-tea-set) | Turkish carts, tea set | - | shop item, licence not open | not used: search result only; the one Turkish set found is for sale |
| [mrdoob/three.js](https://github.com/mrdoob/three.js) | the renderer itself | MIT | - | idea: BufferAttribute.onUpload to free the page's copy after upload; WebGLTextures fields to find a render target's multisample buffers |
| [TalkingHead](https://github.com/met4citizen/TalkingHead) | Talking 3D heads with lip sync in three.js | MIT (Mika Suominen) | avatars have their own | taken: times of a blink (shut, held, opened, every 1 to 8 s, at times twice) in `js/char/face.js`; its visemes need morph targets, which our bodies lack |
| [Automotive Paint](https://godotshaders.com/shader/automotive-paint/) | Godot shader by ChefC after a tutorial of Ben Cloward | CC0 1.0 (stated on the page) | not covered | idea: rough base coat, flakes, sharp clear coat with a Fresnel edge; ours mirrors sky, a line of houses and the lamps (`COAT` in `js/veh/models.js`) |
| [Practical Real-Time Hair Rendering and Shading](https://history.siggraph.org/wp-content/uploads/2022/12/2004-Talks-Scheuermann_Practical-Real-Time-Hair-Rendering-and-Shading.pdf) | Talk by Scheuermann, 2004, on Kajiya and Kay's strands | paper | - | idea: two highlights shifted along the strand, one clear, one in the colour of the hair (`LIGHT` in `js/char/rig.js`) |
| [Modeling and Animating Eye Blinks](https://la.disneyresearch.com/publication/modeling-and-animating-eye-blinks/) | Paper by Trutoiu and others | paper | - | looked at the summary only; says that shutting is quicker than opening, as ours is |
| [THREE-CustomShaderMaterial](https://github.com/HonorableLeon/THREE-CustomShaderMaterial) | Extends three materials | not checked | - | not used: our `patch()` does the same |
| [demo-2025-car-paint](https://relatedrepos.com/gh/Faraz-Portfolio/demo-2025-car-paint) | Car paint demo in three.js | could not be read from here | - | not used: licence could not be confirmed |
| [lente-godot-photo-mode](https://github.com/mbiggeri/lente-godot-photo-mode) | photo mode plugin for Godot 4 | MIT | not opened | listing read only (the repository could not be opened from here): a photo mode belongs to the player, not to the developer; ours is own code (`js/ui/photomode.js`) |
| [godot-photo-mode-demo](https://github.com/Calinou/godot-photo-mode-demo) | photo mode add-on, unfinished | MIT | not opened | listing read only, not used |
| [CameraTools](https://github.com/portra400nc/CameraTools), [minecraft-photomode](https://github.com/itsthejimjamYT/minecraft-photomode), [PhotoModeExtended](https://github.com/elmaleek03/PhotoModeExtended) | photo mods for other games | GPL-3.0 / MIT / none | - | not used: mods bound to their game |
| [CrazyTaxi](https://github.com/AgentiLoop/CrazyTaxi) | fan-made Crazy Taxi in three.js | none found | original content | not used: no licence, somebody else's game |
| [crazy-taxi-matching](https://github.com/SirGiggles2/crazy-taxi-matching) and other decompilations | rebuilt original code | other / none | - | never used: original content |

## Found by our own search, looked at

| Source | What it is | Code licence | Models, textures, sounds | Taken, or why not |
|---|---|---|---|---|
| [annihilate](https://github.com/gonnavis/annihilate) | three.js sword fighter | MIT | character models look like Mixamo's: never | idea: a press during a blow books the next one ("prepareNext", "prepareFist"); done by R1 not used |
| [drivey](https://github.com/Rezmason/drivey) | 2007 driving demo in JS | GPL-3.0 | – | not used: GPL, ideas only, and only its README read |
| [metro-station-simulator](https://github.com/studio-public-demos/metro-station-simulator) | crowd toy, one html | MIT | ATTRIBUTIONS.md, not opened | not used: its people queue, board in 12 s and vanish; `waiters.js` does more |
| [hallowmere](https://github.com/miguelsolorio/hallowmere) | action RPG, three.js | no licence in the root | sound credits only | ideas only: wind-up 0.6–0.85 s for light enemies, 0.32 s unhurt after a hit; the first confirms `WINDUP`, the second is R3 |
| [threejs_car_demo](https://github.com/cconsta1/threejs_car_demo) | small car demo | MIT | not opened | not used: camera eases at 7/s behind a pivot, which lags a complaint about the old camera |
| [friesenbergstrasse19](https://github.com/henrikkvamme/friesenbergstrasse19) | Zurich in the browser | MIT | CREDITS.md, mixed CC0/CC BY/ODbL | idea: furniture placed after parked cars, sagging spans `y-4*c*t*(1-t)` in 9 quads (`overhead.js`); Swiss tram wiring itself does not fit |
| [three.js SkyscraperGenerator](https://app.unpkg.com/three@0.186.1/files/examples/jsm/generators/city/SkyscraperGenerator.js) | Official example, brick tower | three.js is MIT; not shown on this page | none | not used: American brick towers; confirms reveals of 0.12-0.22 m |
| [three-fenestra](https://www.jsdelivr.com/package/npm/three-fenestra) | Interior mapping material | MIT (package page) | not checked | not used: our wall shader already has rooms |
| [Hillbrow Facade Generator](https://plrcodes.github.io/hillbrowfacadegenerator/) | Facade grammar page | none stated | none stated | not used: no licence, simple boxes |
| [city-tour](https://github.com/jstrait/city-tour) | Fly-through city | MIT-style text | - | not used: file list only; window grids on boxes not used: American grid |
| [aldervale](https://github.com/ojja/aldervale) | three.js project | no LICENSE file found | - | not used: no licence |
| [enesimo16/Minibus-Tycoon-All-Aboard](https://github.com/enesimo16/Minibus-Tycoon-All-Aboard) | Minibus line tycoon, React Three Fiber | MIT | buildings from a Sketchfab pack, CC BY (says CREDITS.md; also "NoAI"); own GLBs (tea-house, buses) have no separate line in the credits | idea: stop-approach HUD (distance, "slow down", payout); cartoon models clash with our realistic look |
| [berkbavas/DoganGaugeCluster](https://github.com/berkbavas/DoganGaugeCluster) | Tofas Dogan instrument panel in Qt/QML | MIT | Roboto font has its own licence file | noted, not taken so far: dial layout for our old saloon in `js/veh/cockpit.js`; small gain |
| [erendikmenn/gokyuzu](https://github.com/erendikmenn/gokyuzu) | Flight simulator over Istanbul | Apache-2.0 | separate ASSETS-LICENSE.md, not read in depth | not used: aerial view, nothing for street level |
| [mehmetkzlldev/lezzet-sokagi](https://github.com/mehmetkzlldev/lezzet-sokagi) | Istanbul street-food game | MIT | KayKit models CC0 | not used: toy style; our simit cart and kiosk are already there |
| [galbenyosef/simit-firini](https://github.com/galbenyosef/simit-firini) | Simit bakery tycoon | MIT | pictures made with an image generator, per CREDITS.md | not used: 2D cut-outs |
| [nejdettut/ankara-gta](https://github.com/nejdettut/ankara-gta) | Ankara open world, three.js | none | none | idea only: third blow of a combo is a slower, stronger finisher; dodge roll 0.46 s |
| [Joxer1/korfez-hatlari](https://github.com/Joxer1/korfez-hatlari) | Godot city-bus game | none at root, so no code | `vehicles/CREDITS.md`: `dolmus.glb`, sedans, hatchback, SUV, van are Mint models, CC0 1.0; people Quaternius CC0; textures Poly Haven CC0 | noted, not taken so far, BEST MODEL FOUND: `vehicles/dolmus.glb`, a classic Turkish dolmus, see recipe 0. CC0 is the repo's statement; confirm on the mint.gg page it links |
| [onatvural/bogaz-turu](https://github.com/onatvural/bogaz-turu), [1batu/dolmus](https://github.com/1batu/dolmus), [azmedalab-cmd/sokak-krali](https://github.com/azmedalab-cmd/sokak-krali), [eraydmry/Dokuz-Can-Istanbul](https://github.com/eraydmry/Dokuz-Can-Istanbul), [sucreistaken/ieu-balcova-sim](https://github.com/sucreistaken/ieu-balcova-sim), [emirrcodes/istanbul](https://github.com/emirrcodes/istanbul), [YildizDikme/istanbul-signpost-3d](https://github.com/YildizDikme/istanbul-signpost-3d), [efeozcelik32/sile-taksi](https://github.com/efeozcelik32/sile-taksi) | Turkish browser games | none | none | file lists only; no licence, so nothing can be taken |
| [yigittaha338-collab/Bursa-yolcu-simulat-r-](https://github.com/yigittaha338-collab/Bursa-yolcu-simulat-r-), [MURATDAYAN56/m1a-makinist](https://github.com/MURATDAYAN56/m1a-makinist) | Bursa passenger game; M1A train simulator | none | none | not used: empty repo / downloads only |
| [kblood/OpenCity](https://github.com/kblood/OpenCity) | three.js open-world crime game, closest relative found (police, melee, guns, transit, car entry, radio) | MIT | listed per file in LICENSE-NOTES.md, own ones CC0 | noted, not taken so far: vehicle camera re-centring, own-shot ducking, police response; physics is Jolt (WebAssembly), so whole modules do not drop in |
| [rawcommit-dev/engine-sound-synth](https://github.com/rawcommit-dev/engine-sound-synth) | Procedural engine sound in an AudioWorklet, calibrated engine orders, room models | MIT | no recordings | idea: our engine-sound.js already does firing-order synthesis; only the idle speed governor and the street reflections are worth a later try |
| [Antonio-R1/engine-sound-generator](https://github.com/Antonio-R1/engine-sound-generator) | Waveguide engine sound worklet | MIT | none | not used, skim: covered by our synth |
| [alexbieber/GTA-mini](https://github.com/alexbieber/GTA-mini) | "Night Drop", Godot 4 + Unity crime sandbox | MIT | CC0 (assets/CREDITS.txt) | idea: heat points with witnessed/unwitnessed weights, two-ray cover test |
| [YoungFaithful/RheineWelt](https://github.com/YoungFaithful/RheineWelt) | Duesseldorf open world, real trams, people, places | MIT code, separate LICENSE-CONTENT and LICENSE-DATA | per item in CREDITS.md | idea: 26-line two-tone horn (German 440/585 Hz, wrong for Turkey), trams with stops |
| [duy-phamduc68/Longitudinal-Car-Physics](https://github.com/duy-phamduc68/Longitudinal-Car-Physics) | Engine/gear/drag maths step by step | MIT | none | not used, skim: realistic, not more fun on a keyboard |
| [Atthree/VehiclePhysics](https://github.com/Atthree/VehiclePhysics) | Ray-cast car for Unity 6 | MIT | not checked | not used, skim: suspension physics we do not need |
| [takJohn/rolling-start](https://github.com/takJohn/rolling-start) | Daytona-like 40-car racer, three.js | MIT | not checked | not used, skim: closed circuits |
| [trustworthy-coder/Neon-Drift](https://github.com/trustworthy-coder/Neon-Drift) | Small open-world drift/police page | MIT | none | not used, skim: 3 files, simpler than ours |
| [ThivankaChathuranga/horizon-open-road](https://github.com/ThivankaChathuranga/horizon-open-road) | Open-world racer in the browser | MIT | not checked | not used, skim |
| [ilkerzg/cabsolutely](https://github.com/ilkerzg/cabsolutely) | San Francisco taxi game | MIT | AI-generated media, THIRD_PARTY_NOTICES.md | idea, skim: taxi fares as a side job; media not used |
| [Ciudad-Libre](https://github.com/Ciudad-Libre-El-Videojuego/ciudad-libre) | Spanish open-world debt story, three.js | MIT | none seen | idea, skim: standing debt as the money pressure |
| [dangzitou/xmu-gta](https://github.com/dangzitou/xmu-gta) | Xiamen University campus open world | no licence file in the repo root found by us (GitHub reports MIT) | separate notices | ideas only until the licence text is seen: fallen-rider recovery, facade trim pieces |
| [zhuyilun0409/SEU-Jiulonghu-Campus](https://github.com/zhuyilun0409/SEU-Jiulonghu-Campus) | Nanjing campus world, phone and desktop | MIT | NOTICE.md | idea, skim: hand-made facades per real building |
| [andyhuo520/grandma-gta](https://github.com/andyhuo520/grandma-gta) | Rural Taiwan open world | MIT text, GitHub says "other" | 3D by Tripo (AI) | not used: asset terms unclear |
| [alexandephilia/JakSim](https://github.com/alexandephilia/JakSim) | Living Jakarta city simulation, WebGL2 three.js r180 | MIT | sounds partly CC BY-SA and NC | idea: synthetic rail-joint clacks at axle spacing; recordings not used |
| [billpwchan/neon-zenith](https://github.com/billpwchan/neon-zenith) | Rainy Hong Kong, WebGPU | MIT | many CC BY Sketchfab models | idea: far facades baked from a real model; brands in car titles, not used |
| [StarKnightt/island](https://github.com/StarKnightt/island) | Tropical island, WebGPU | MIT | CC0 / MIT / OFL, exemplary list | idea: way to write a credits file; no city content |
| [webKing021/dustfall](https://github.com/webKing021/dustfall) | Western open world | MIT | Quaternius + Poly Haven CC0 | not used, skim: same Quaternius clips we know |
| [TheAgencyMGE/uw-simulator](https://github.com/TheAgencyMGE/uw-simulator) | Multiplayer campus with jobs, chess, geese | MIT | CC0, CC BY, CC BY-SA mixed; some logos reserved | idea: odd jobs as filler; sounds need a per-file check, not used |
| [hh-hang/three-player-controller](https://github.com/hh-hang/three-player-controller) | First/third-person controller, foot IK, cars | MIT | demo sounds without a stated source | idea, skim: foot IK plug-in for job 4; sounds not used |
| [iniGlowee/three-thirdperson-camera](https://github.com/iniGlowee/three-thirdperson-camera) | One-file orbit camera | MIT | none | not used: ours handles more (shoulder, vans, slopes) |
| [AaronGhent/camera-lab](https://github.com/AaronGhent/camera-lab) | Large camera toolkit | MIT | some third-party | not used, skim: far more than needed |
| [SahilK-027/TPP-Orbit-Camera-Controller](https://github.com/SahilK-027/TPP-Orbit-Camera-Controller) | Orbit camera demo | MIT | Link model is a Nintendo figure | not used |
| [GloriousPtr/SpringArmComponent](https://github.com/GloriousPtr/SpringArmComponent) | Unreal spring arm for Unity | Apache-2.0 | not checked | not used, skim: our boom does it |
| [gdquest third-person controller](https://github.com/gdquest-demos/godot-4-3d-third-person-controller) | Godot shooter controller | MIT code | CC BY-NC-SA 4.0 | not used: art is non-commercial |
| [catprisbrey Souls-like template](https://github.com/catprisbrey/Cats-Godot4-Modular-Souls-like-Template) | Godot melee template | Unlicense | hit sounds without separate source notes | idea, skim: sounds not used because their origin is not stated |
| [redfox1187/ATLAS](https://github.com/redfox1187/ATLAS) | Cover shooter prototype | MIT | not checked | not used, skim |
| [UstymUkhman/YetAnotherZombieHorror](https://github.com/UstymUkhman/YetAnotherZombieHorror) | three.js zombie shooter | MIT | not stated | not used, skim |
| [NafisRayan/Third-Person-Shooter R3F](https://github.com/NafisRayan/Third-Person-Shooter-Game-R3F) | React shooter demo | MIT | gunshot without source | not used |
| [Mugen87/yuka](https://github.com/Mugen87/yuka) | Steering, vision, goals for games in plain JS | MIT | sample sounds unclear | not used: our nav.js and pilot.js already cover it |
| [isaac-mason/navcat](https://github.com/isaac-mason/navcat) | Navigation mesh in pure JavaScript (no WASM) | MIT | none | idea: the only navmesh that would pass our CSP, if nav.js ever has to go |
| [in0finite/SanAndreasUnity](https://github.com/in0finite/SanAndreasUnity) | GTA:SA engine in Unity | MIT | needs the original game | not used: tied to GTA files |
| [codenamecpp/carnage3d](https://github.com/codenamecpp/carnage3d) | GTA1 engine | MIT | needs the original game | not used: tied to GTA files |
| [KilledByAPixel/ZzFX](https://github.com/KilledByAPixel/ZzFX) | Tiny sound synth | MIT | none | not used: chip sounds, not wanted here |
| [jaduzzside-glitch/farshore-bridge](https://github.com/jaduzzside-glitch/farshore-bridge) | Tested three.js answers, e.g. distant NPC updates | MIT | none | idea, skim: update distant people less often |
| [vladi21k/3DSceneRenderer](https://github.com/vladi21k/3DSceneRenderer) | Photoreal tram ride | MIT | THIRD_PARTY_NOTICES.md | idea, skim |
| [blajak/city-emergency-sim](https://github.com/blajak/city-emergency-sim) | Emergency dispatch city | MIT | not checked | not used, skim |
| [gkjohnson/three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) | Fast mesh rays | MIT | none | not used: our solid.ray grid is enough |
| [Frutiger Drive (GitLab)](https://gitlab.com/frutiger-drive/frutiger-drive) | Rust/Bevy open-world driving | no licence file found | same | ideas only; ray traced, not relevant |
| [lucsandrade/gta-osasco](https://github.com/lucsandrade/gta-osasco), [toddgoates/gta-provo](https://github.com/toddgoates/gta-provo), [Faizankhan17623/OpenCity](https://github.com/Faizankhan17623/OpenCity), [GauravYadav-G/threejs-punk-drive](https://github.com/GauravYadav-G/threejs-punk-drive), [GitHubJackson/three-gta](https://github.com/GitHubJackson/three-gta), [ozgurmermertas/deliveryguy](https://github.com/ozgurmermertas/deliveryguy) (Turkish city courier) | GTA-like browser games on real or invented cities | NONE | NONE | not used: no licence (only search entry read) |
| [TACH open-world car game](https://forum.godotengine.org/t/3d-open-world-car-game-set-in-city-godot-4-4-4-6/139836.md) | Godot city driving game | source is sold | CC BY-NC-ND | not used |
| [Battle Circle AI](https://code.tutsplus.com/battle-circle-ai-let-your-player-feel-like-theyre-fighting-lots-of-enemies--gamedev-13535t) | Article: attack permission, two at once | article | - | idea, already in brawl.js (ATTACKERS = 2) |
| [Enemy AI for melee](https://www.gamedeveloper.com/design/enemy-design-and-enemy-ai-for-melee-combat-systems) | Survey of brawlers: an attack every 2-3 s, none from off screen | article | - | idea: off-screen rule is missing here, see recipe 3 |
| [Naughty Dog melee](https://www.gamedeveloper.com/design/how-naughty-dog-defined-melee-attacks-and-behaviors-in-i-the-last-of-us-part-ii-i-) | Longer, clearer tells | article | - | idea, confirms WINDUP |
| [50 camera mistakes, notes](https://matellion.blogspot.com/2016/08/50-common-game-camera-mistakes-and-how.html) | Notes on Nesky's talk | article | - | idea: player intent beats automation; distance follows pitch |
| [Vehicle feel, Criterion](https://www.gamedeveloper.com/design/video-balancing-accessibility-with-depth-to-make-vehicles-feel-great) | GDC talk page | article | - | not used: page has no concrete numbers, video not seen |
| [One draw call crowd](https://discourse.threejs.org/t/one-draw-call-massive-crowd-performance-engineering-in-three-js/89928) | three.js forum: spread updates over frames | no licence stated | - | idea only |
| [Quaternius Downtown City MegaKit](https://quaternius.com/packs/downtowncitymegakit.html) | 315 modular city pieces, part of it free | - | CC0 | noted, not taken so far for props only (street pieces); American look, facades wrong for Ataevler; free part not listed on the page |
| [Quaternius UAL 1](https://quaternius.itch.io/universal-animation-library) | 45 clips in the free Standard zip (15 MB) | - | CC0 (stated on its page) | already in the game; Pro (from 9.99 USD) not bought |
| [Quaternius UAL 2](https://quaternius.itch.io/universal-animation-library-2) | about 42 free clips in Standard (17 MB) | - | CC0 (stated on its page) | already in the game; the unused free clips are largely in mesh2motion too |
| [KayKit Character Animations](https://kaylousberg.itch.io/kaykit-character-animations) | 161 clips, FBX/GLTF, 14 MB | - | CC0 (stated on its page) | not used: made for short stylised bodies; reserve for melee |
| [Kenney Animated Characters 3](https://kenney-assets.itch.io/animated-characters-3) | idle, jump, run only | - | CC0 (stated on its page) | not used: nothing we lack |
| [100STYLE](https://zenodo.org/record/8127870) | 4 million frames of styled walking and running, BVH, 1.5 GB zip | - | CC BY 4.0 | not downloaded; reserve if more walking styles are wanted |
| [CMU mocap](https://mocap.cs.cmu.edu/) and its [glTF conversion](https://rancidmilk.itch.io/free-character-animations) | 2000+ raw motions | - | custom: products allowed, no resale of the data itself. Read only as quoted by the conversion page, not at CMU | not used: not a standard open licence, and a public repo redistributes the data |
