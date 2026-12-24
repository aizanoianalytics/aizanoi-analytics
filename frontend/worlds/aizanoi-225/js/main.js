/**
 * main.js — Aizanoi AD 225 Orchestration & Render Loop
 * Aizanoi Analytics unified worlds runtime
 */

import * as THREE from '../../shared/vendor/three.module.js';

import {
  CITY, SOURCES, TELEPORTS, TOUR_STOPS, DISTRICT_STYLES, HERO_LANDMARK_ID, CONTEXT_LAYERS,
  compactAizanoiLayout,
} from './city-data.js';
import { getMaterial, getEvidenceMaterial, MATERIAL_DEFINITIONS } from '../../shared/assets/materials.js';
import {
  buildGroundRelief,
  buildRiverbank,
  buildCourtyards,
  buildStreetFurniture,
  buildDistrictPaving
} from '../../shared/engine/fabric.js';
import { batchStatic } from '../../shared/engine/batch.js';
import { buildStructure, KIT_MANIFEST, setAssetKit } from './builders.js';
import { loadAssetKit } from '../../shared/engine/asset-kit.js';
import { Environment } from '../../shared/engine/environment.js';
import { arrivalPose } from '../../shared/engine/framing.js';
import { WaterSystem, buildWaterSamplePoints } from '../../shared/engine/water.js';
import { VegetationSystem } from '../../shared/engine/vegetation.js';
import { ParticleSystem } from '../../shared/engine/particles.js';
import { CollisionSystem, PLAYER_HEIGHT } from '../../shared/engine/collision.js';
import { Controls, inputState } from '../../shared/engine/controls.js';
import { AudioSystem } from '../../shared/engine/audio.js';
import { UISystem } from '../../shared/engine/ui.js';
import { TourSystem } from '../../shared/engine/tour.js';
import { IntroSequence } from '../../shared/engine/intro.js';
import { GameLoop, PoseBlender, FrameMetrics, SIM_DT } from '../../shared/engine/loop.js';
import { showFatalInitError, installLoadingWatchdog, revealLoadingScreen } from '../../shared/engine/loading-safety.js';
import { installContextLossGuard } from '../../shared/engine/gl-recovery.js';
import { DeviceProfile, AdaptiveResolution } from '../../shared/engine/quality.js';
import {
  buildMarketStall,
  buildAmphoraCluster,
  buildBrazier,
  buildStatueMonument,
  buildInscribedStele,
  buildStoneBench,
  buildRomanFountain,
  buildWoodenCart,
  buildSacrificialAltar,
  buildMerchantVessel,
  buildSundialMonument,
  buildRiverReeds,
  buildCargoSkiff,
  buildWoodenFootbridge,
  buildBirdFlock,
  buildRomanSarcophagus,
  buildPenkalasWaterMill,
  buildRiverQuayCrane,
  buildAizanoiMacellumFoodCounter,
  buildTempleOfZeusBronzeTripod,
} from '../../shared/assets/props.js';

const { REGIONS, STREETS, BUILDINGS, WATERS, BOUNDS, SPAWN, LAYOUT } = compactAizanoiLayout();

// The hero monument. Entry and the opening arrival both frame this one object,
// so the product's first impression is the Temple of Zeus rather than a
// leftover layout constant.
const HERO_LANDMARK = BUILDINGS.find((building) => building.id === HERO_LANDMARK_ID);
// Clear ground kept between a monument and the houses around it.
const MONUMENT_CLEARANCE = 20.5;

// Dense sample points along rivers + springs — feeds proximity-based water ambience
const WATER_POINTS = buildWaterSamplePoints(WATERS, 25);
const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const prefersReducedMotion = () => Boolean(reducedMotionQuery?.matches);

let renderer, scene, camera;
let environment, waterSystem, vegetation, particles;
let collision, controls, audio, ui, tour, intro, birdFlock;
let penkalasMillWheel = null; // Penkalas water mill paddle wheel (animated in drawFrame)
let contextLost = false;

// Everything evidence mode can tint, each with the level it is entitled to.
const evidenceLayers = [];
// What Inspect may say about a collider id: monuments, houses, dressing.
const inspectable = new Map();

// Fixed-step simulation state. The authoritative player position lives here —
// NOT in camera.position. The renderer blends between the previous and current
// sim state each display frame (PoseBlender); writing a blended position back
// into the sim would make the player drift at fractional speed.
let simPos, pose, frameMetrics, gameLoop, resolutionGovernor;

// The feet take a step at once, the eyes follow in about a tenth of a second.
// Without this every tread of a stair is a jolt of the whole picture.
let eyeLag = 0;

// Per-frame scratch.
const hudEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const audioSurroundings = { waters: WATER_POINTS, surface: 'stone' };

/** Let the browser paint the progress bar and answer input between build steps. */
const breathe = () => new Promise((resolve) => { setTimeout(resolve, 0); });

/** Is this point on or right beside a monument? Keeps street kit out of it. */
const nearMonument = (x, z, pad = 1.5) => BUILDINGS.some((b) => (
  Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad
));

async function init() {
  const loadingEl = document.getElementById('loading-screen');
  const loadingProgress = document.getElementById('loading-progress');
  const loadingBar = loadingProgress?.parentElement;
  const loadingText = document.querySelector('.loading-title');

  async function setProgress(pct, msg) {
    if (loadingProgress) loadingProgress.style.width = `${pct}%`;
    loadingBar?.setAttribute('aria-valuenow', String(pct));
    if (loadingText) loadingText.textContent = msg;
    await breathe();
  }

  await setProgress(10, 'Starting Aizanoi…');

  // 1. Renderer
  const canvas = document.getElementById('viewport');
  const profile = DeviceProfile();
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: profile.antialias,
    alpha: false,
    logarithmicDepthBuffer: true,
    powerPreference: 'high-performance',
  });
  // Guard at once: building the city is when a phone is most likely to run out
  // of graphics memory.
  installContextLossGuard(renderer, { onLost: stopWorld });
  renderer.setPixelRatio(profile.startPixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = profile.tier === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // 2. Scene & Camera
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.3, 3000);
  // Pre-intro pose only. The first frame a visitor actually sees is composed by
  // composeArrivalAt() when the cinematic lands, not by this placeholder.
  camera.position.set(SPAWN.x, PLAYER_HEIGHT, SPAWN.z);

  // Fixed-timestep loop state: sim runs at 60 Hz regardless of display rate.
  simPos = new THREE.Vector3(SPAWN.x, PLAYER_HEIGHT, SPAWN.z);
  pose = new PoseBlender(simPos);
  frameMetrics = new FrameMetrics();
  // Adaptive resolution: walk DPR down when p95 blows the budget (thermal
  // throttling, SwiftShader), recover when there is sustained headroom.
  resolutionGovernor = new AdaptiveResolution(renderer, frameMetrics, {
    minRatio: profile.tier === 'low' ? 0.6 : 0.75,
    maxRatio: profile.startPixelRatio,
  });

  collision = new CollisionSystem();
  collision.setBounds(BOUNDS);
  collision.setRivers(WATERS);

  // The kit is the only download left; let it run while the ground is built.
  const kitBase = new URL('../assets/', import.meta.url);
  const kitReady = loadAssetKit(kitBase, KIT_MANIFEST, (frac) => {
    setProgress(20 + Math.round(frac * 30), 'Bringing in the monuments…');
  }, { material: (name) => (MATERIAL_DEFINITIONS[name] ? getMaterial(name, { side: THREE.DoubleSide }) : null) });
  kitReady.catch(() => {}); // reported by the await below, not as unhandled

  await setProgress(20, 'Shaping the Penkalas valley…');

  // 3. Ground: level inside the city, rising into terraces beyond it.
  const river = WATERS[0];
  const groundMesh = new THREE.Mesh(buildGroundRelief(BOUNDS, river?.points || []), getMaterial('ground'));
  groundMesh.name = 'ground-terrain';
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  // 4. Streets, then the fabric that makes them read as a city: the riverbank
  // embankment and its steps, monument courtyards, kerbside furniture and the
  // district paving that gives each quarter its own surface.
  const fabricMaterials = {
    road: getMaterial('road'),
    bank: getMaterial('travertine'),
    courtyard: getMaterial('limestone'),
    furniture: getMaterial('travertine'),
    lamp: getMaterial('poros')
  };
  const quayStreet = STREETS.find((s) => s.id === 'quay');
  const embankment = buildRiverbank(scene, river, quayStreet, fabricMaterials, {
    scale: LAYOUT.fit,
    isBlocked: (x, z) => nearMonument(x, z, 0.5),
  });
  const furniture = buildStreetFurniture(scene, STREETS, river, fabricMaterials, {
    isBlocked: (x, z) => nearMonument(x, z),
  });
  const paving = [
    buildStreets(),
    buildCourtyards(scene, BUILDINGS, fabricMaterials),
    buildDistrictPaving(scene, REGIONS, BOUNDS, fabricMaterials),
  ];
  collision.addObject(embankment, 'quay');
  furniture.traverse((o) => {
    if (/^lamp-post/.test(o.name)) collision.keepClear.push({ x: o.position.x, z: o.position.z, r: 4 });
  });
  for (const group of [...paving, embankment, furniture]) batchStatic(group);
  evidenceLayers.push({ root: embankment, level: 'atmospheric' }, { root: furniture, level: 'atmospheric' });

  // 4b. Blender asset kit (monuments + houses resolve to local GLBs)
  const kit = await kitReady;
  if (kit.failures.includes('temple_of_zeus')) throw new Error('The Temple of Zeus model could not be downloaded.');
  setAssetKit(kit);

  await setProgress(55, 'Building the Temple of Zeus, the Macellum and the theatre–stadium…');

  // 5. Monuments
  const monuments = buildAllMonuments();

  await setProgress(65, 'Filling the river and laying the bridges…');

  // 6. Water System
  waterSystem = new WaterSystem(scene);
  waterSystem.buildFromData(WATERS);

  await setProgress(75, 'Raising houses along the streets…');

  // 7. Urban Infill
  buildUrbanFabric();

  await setProgress(85, 'Planting olive trees and reeds…');

  // 8. Vegetation
  vegetation = new VegetationSystem(scene);
  // Keep the sanctuary and spectacle axis open so the Temple and theatre
  // silhouettes read from the arrival path instead of being hidden by trees.
  vegetation.populateCity(REGIONS.filter((region) => !['sanctuary', 'spectacle'].includes(region.id)), BUILDINGS, STREETS, LAYOUT.fit,
    (x, z) => collision.inRiver(x, z) || collision.isBlocked(x, z, 0));
  collision.keepClear.push(...vegetation.trees);
  evidenceLayers.push({ root: vegetation, level: 'atmospheric' });

  // 9. Environment
  environment = new Environment(scene, renderer, {
    startTime: 0.45, cycleSpeed: 0.005, mood: 'aizanoi',
    shadowMapSize: profile.shadowMapSize, shadowRadius: profile.shadowRadius,
  });

  // 10. Particles & Audio
  particles = new ParticleSystem(scene);
  audio = new AudioSystem();

  // 12. Street Dressing & Cultural Props
  const fires = populateAizanoiDressing();
  environment.setFires(fires, profile.tier === 'low' ? 0 : 2);
  particles.fires = fires;

  // 13. Controls
  controls = new Controls(camera, canvas, document.body);

  // 14. UI & Tour
  ui = new UISystem(
    { CITY, SOURCES, REGIONS, STREETS, BUILDINGS: monuments, TELEPORTS, BOUNDS, WATERS, CONTEXT_LAYERS },
    camera,
    collision
  );
  ui.initMinimap();
  ui.onModalChange = (open) => {
    // Nothing behind a dialog may keep walking, and the dialog needs the mouse.
    if (!open) return;
    controls.releaseAll();
    if (document.pointerLockElement) document.exitPointerLock();
  };

  tour = new TourSystem(TOUR_STOPS, controls, ui, scene, {
    viewOf: viewLandmark,
    isPaused: () => ui.isModalOpen,
    reducedMotion: prefersReducedMotion(),
  });
  tour.onActiveChange = (active) => {
    document.getElementById('btn-tour')?.setAttribute('aria-pressed', String(active));
    document.body.classList.toggle('is-touring', active);
  };

  // 15. Cinematic Intro
  intro = new IntroSequence(camera, scene, controls, {
    heading:  CITY.title,
    subtitle: 'Temple of Zeus · Roman Phrygia',
    reducedMotion: prefersReducedMotion(),
  });
  setIntroPath();

  intro.onComplete = () => {
    // Complete and skipped intros share one deterministic, collision-safe
    // arrival -- the same composer fast travel uses, aimed at the Temple of
    // Zeus so the first frame after Enter is deliberately composed rather than
    // whatever the compact SPAWN constant happened to point at.
    composeArrivalAt(HERO_LANDMARK);
    controls.enable();
  };

  await setProgress(100, 'Aizanoi is ready');
  if (contextLost) return;

  // No await from here on: bootstrap.js presses Enter for the visitor as soon as
  // the handle below reports ready, and must find the dialog already open.
  bindEvents();
  installWorldDebugHandle();
  ui.openModal('intro-modal', canvas, document.getElementById('btn-enter'));
  if (loadingEl) {
    setTimeout(() => {
      loadingEl.classList.add('fade-out');
      setTimeout(() => { if (!contextLost) loadingEl.style.display = 'none'; }, 600);
    }, 300);
  }

  renderer.setAnimationLoop(render);
}

/** The graphics context is gone: nothing here can be drawn again. */
function stopWorld() {
  contextLost = true;
  renderer?.setAnimationLoop(null);
  controls?.disable();
  audio?.suspend();
}

/**
 * The flyover: down over the temple, across the agora to the river, round the
 * macellum and back to where the visitor will stand. Every point is read off the
 * placed monuments, and the last one IS the arrival pose, so the cut at the end
 * is invisible. (The old hand-typed points predated the compact plan; one of
 * them lay outside the world.)
 */
function setIntroPath() {
  const at = (id) => BUILDINGS.find((b) => b.id === id);
  const temple = at('temple');
  const agora = at('agora');
  const bridge = at('bridge2');
  const macellum = at('macellum');
  const arrival = viewLandmark(HERO_LANDMARK);
  intro.curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(temple.x - 34, 62, temple.z - 58),
    new THREE.Vector3(agora.x - 6, 40, agora.z - 34),
    new THREE.Vector3(bridge.x + 20, 22, bridge.z - 26),
    new THREE.Vector3(macellum.x + 4, 24, macellum.z + 34),
    new THREE.Vector3(temple.x + 26, 20, arrival.z + 22),
    new THREE.Vector3(arrival.x, arrival.y, arrival.z),
  ]);
  intro.lookAtCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(temple.x, 4, temple.z),
    new THREE.Vector3(agora.x, 2, agora.z + 10),
    new THREE.Vector3(bridge.x, 2, bridge.z),
    new THREE.Vector3(macellum.x, 2, macellum.z),
    new THREE.Vector3(temple.x, 3, temple.z),
    new THREE.Vector3(arrival.target.x, arrival.target.y, arrival.target.z),
  ]);
}

function buildStreets() {
  const group = new THREE.Group();
  group.name = 'street-paving';
  const roadMat = getMaterial('road');
  for (const street of STREETS) {
    const pts = street.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const dx = p1[0] - p0[0];
      const dz = p1[1] - p0[1];
      const len = Math.sqrt(dx * dx + dz * dz);

      const geo = new THREE.PlaneGeometry(len, street.width);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, roadMat);
      mesh.name = 'street-paving';
      mesh.receiveShadow = true;
      mesh.position.set((p0[0] + p1[0]) / 2, 0.02, (p0[1] + p1[1]) / 2);
      mesh.rotation.y = -Math.atan2(dz, dx);
      group.add(mesh);
    }
  }
  scene.add(group);
  return group;
}

const MONUMENT_LIFT = 0.03;

function stabilizeMonumentMaterials(group) {
  group.traverse((object) => {
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material || !material.color || !material.emissive) continue;
      // GLB kit roofs/backwalls can become a featureless black silhouette when
      // their authored normals face away from the arrival sun. Preserve the
      // source palette while adding a restrained ambient lift and two-sided
      // shading; this fixes readability without turning monuments into glow.
      material.side = THREE.DoubleSide;
      if (material.emissive.getHex() !== 0) continue; // burning coal keeps its own light
      material.emissive.copy(material.color);
      // Three.js starts every material at intensity 1: the lift has to be set,
      // not raised to, or the marble shines at full strength by day and night.
      material.emissiveIntensity = MONUMENT_LIFT;
      material.needsUpdate = true;
    }
  });
}

/**
 * Build, place and measure every monument.
 * @returns {Array} BUILDINGS with x/z/w/d/h replaced by what was really drawn,
 *          which is what the minimap, the framing and Inspect should all use
 */
function buildAllMonuments() {
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const centre = new THREE.Vector3();
  return BUILDINGS.map((b) => {
    const drawn = { ...b };
    try {
      const group = buildStructure(b);
      stabilizeMonumentMaterials(group);
      group.position.set(b.x, 0, b.z);
      scene.add(group);
      collision.addObject(group, b.id);
      batchStatic(group);
      if (group.children.length) {
        box.setFromObject(group);
        box.getSize(size);
        box.getCenter(centre);
        Object.assign(drawn, { x: centre.x, z: centre.z, w: size.x, d: size.z, h: box.max.y });
      }
      evidenceLayers.push({ root: group, level: b.evidence.level });
    } catch (e) {
      console.warn(`Failed to build ${b.id}:`, e);
    }
    inspectable.set(b.id, drawn);
    return drawn;
  });
}

function buildUrbanFabric() {
  const cell = 24;
  const cap = 240;
  const layer = CONTEXT_LAYERS.find((l) => l.id === 'fabric');
  const group = new THREE.Group();
  group.name = 'residential-fabric';
  scene.add(group);
  const taken = [];
  const box = new THREE.Box3();

  function hash(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    }
    return ((h & 0x7fffffff) % 10000) / 10000;
  }

  // A house may not stand on a street, in the river, over the edge of the world
  // or in another house. Districts overlap and streets cross them, so this has
  // to be checked against the house's real footprint, not its grid point.
  const samples = [];
  for (const line of [
    ...STREETS.map((s) => ({ pts: s.points, half: s.width / 2 })),
    ...WATERS.map((w) => ({ pts: w.points.map((p) => [p.x, p.z]), half: w.width / 2 })),
  ]) {
    for (let i = 0; i < line.pts.length - 1; i++) {
      const [x0, z0] = line.pts[i];
      const [x1, z1] = line.pts[i + 1];
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2);
      for (let k = 0; k <= n; k++) samples.push({ x: x0 + ((x1 - x0) * k) / n, z: z0 + ((z1 - z0) * k) / n, r: line.half + 1.2 });
    }
  }
  const fits = (b) => b.min.x > BOUNDS.minX && b.max.x < BOUNDS.maxX && b.min.z > BOUNDS.minZ && b.max.z < BOUNDS.maxZ
    && !samples.some((p) => p.x > b.min.x - p.r && p.x < b.max.x + p.r && p.z > b.min.z - p.r && p.z < b.max.z + p.r)
    && !taken.some((t) => t.min.x < b.max.x + 2 && t.max.x > b.min.x - 2 && t.min.z < b.max.z + 2 && t.max.z > b.min.z - 2);

  for (const r of REGIONS) {
    const style = DISTRICT_STYLES[r.id] || { density: 0.5 };
    for (let z = r.z - r.d / 2 + cell / 2; z <= r.z + r.d / 2 - cell / 2; z += cell) {
      for (let x = r.x - r.w / 2 + cell / 2; x <= r.x + r.w / 2 - cell / 2; x += cell) {
        if (taken.length >= cap) break;
        const seed = `aizanoi:${r.id}:${Math.round(x)}:${Math.round(z)}`;
        if (hash(seed) > style.density || nearMonument(x, z, MONUMENT_CLEARANCE)) continue;

        const kitPick = hash(`${seed}:kit`);
        const kit = kitPick < 0.3 ? 'insula_a' : kitPick < 0.55 ? 'insula_b' : kitPick < 0.75 ? 'insula_c' : kitPick < 0.9 ? 'domus' : 'shop_row';
        const kitYaw = [0, Math.PI / 2, Math.PI, -Math.PI / 2][Math.floor(hash(`${seed}:yaw`) * 4)];
        const house = buildStructure({ id: `fabric-${taken.length}`, kit, kitYaw, fitScale: LAYOUT.fit });
        house.position.set(x, 0, z);
        house.updateMatrixWorld(true);
        box.setFromObject(house);
        if (!house.children.length || !fits(box)) continue;

        taken.push(box.clone());
        group.add(house);
        collision.addObject(house, layer.id);
      }
    }
  }
  batchStatic(group);
  evidenceLayers.push({ root: group, level: layer.evidence.level });
  inspectable.set(layer.id, layer);
}

/* ── Street Dressing & Cultural Props for Aizanoi ─────────── */

/** @returns {Array<{x,y,z}>} where the braziers burn, for the fire lights */
function populateAizanoiDressing() {
  const layer = CONTEXT_LAYERS.find((l) => l.id === 'dressing');
  const dressingGroup = new THREE.Group();
  dressingGroup.name = 'aizanoi-dressing';
  scene.add(dressingGroup);
  const fires = [];

  // Props are authored in the survey frame. Each is moved to its scene position
  // on its own and keeps its proportions; scaling the whole group instead both
  // stretched every prop and put it in the wrong street, because the scale's
  // height and depth factors had been swapped.
  // `facing` is a survey yaw (0 = facing north), turned over with the map.
  const put = (prop, x, z, facing = 0) => {
    const at = LAYOUT.toWorld(x, z);
    prop.position.set(at.x, prop.position.y * LAYOUT.fit, at.z);
    prop.rotation.y = Math.PI - facing;
    prop.scale.setScalar(LAYOUT.fit);
    dressingGroup.add(prop);
    return prop;
  };

  // 1. Temple of Zeus Sanctuary Props, south of the temple where the arrival
  // view looks across them.
  put(buildSacrificialAltar(0, 0), -80, -20);

  // Bronze Tripod Braziers along the temple approach and podium corners
  const braziers = [
    { x: -112, z: 5 },
    { x: -48, z: 9 },
    { x: -95, z: -16 },
    { x: -65, z: -16 },
    { x: -49, z: -12 },  // Propylon
    { x: 27, z: -131 },  // Macellum south gate
    { x: 43, z: -131 },
    { x: 27, z: -79 },   // Macellum north gate
  ];
  for (const b of braziers) {
    const { position } = put(buildBrazier(0, 0, 1.4), b.x, b.z);
    fires.push({ x: position.x, y: 1.8 * LAYOUT.fit, z: position.z });
  }

  // Statues of Zeus and Roman Emperors on marble pedestals
  put(buildStatueMonument(0, 0, 0, false), -90, -26, Math.PI);
  put(buildStatueMonument(0, 0, 0, false), -70, -26, Math.PI);
  put(buildStatueMonument(0, 0, 0, true), -46, -18, Math.PI); // Cult statue near Propylon

  // Carved marble sundial in the sanctuary temenos
  put(buildSundialMonument(0, 0), -56, -20);

  // Sacred bronze sacrificial tripods dedicated to Zeus
  put(buildTempleOfZeusBronzeTripod(0, 0), -86, -18);
  put(buildTempleOfZeusBronzeTripod(0, 0), -74, -18);

  // Stone benches in the temenos courtyard
  for (const b of [
    { x: -102, z: -20, rot: 0 },
    { x: -62, z: -24, rot: 0 },
    { x: -22, z: 4, rot: 0.3 },
    { x: -4, z: 4, rot: -0.3 },
  ]) put(buildStoneBench(0, 0), b.x, b.z, b.rot);

  // 2. Agora & Propylon Marketplace
  // Central Roman nymphaeum fountain
  put(buildRomanFountain(0, 0), -13, -5);

  // Agora Market Stalls
  for (const s of [
    { x: -24, z: -12, rot: 0.1, color: 0x9e3824 },
    { x: -24, z: 2, rot: -0.05, color: 0xb8860b },
    { x: 0, z: -12, rot: Math.PI + 0.1, color: 0x4a7c59 },
    { x: 0, z: 2, rot: Math.PI - 0.05, color: 0x8b3a3a },
  ]) put(buildMarketStall(0, 0, 0, s.color), s.x, s.z, s.rot);

  // Amphora clusters in Agora
  put(buildAmphoraCluster(0, 0, 6), -26, -15, 0.3);
  put(buildAmphoraCluster(0, 0, 5), 3, -15, -0.2);

  // 3. Macellum Market
  // Boundary stones at its south gate. The Price Edict itself is not shown: it
  // was carved on the building in AD 301, after the date of this scene.
  put(buildInscribedStele(0, 0, 0, 'Macellum'), 24, -138);
  put(buildInscribedStele(0, 0, 0, 'Macellum Lex'), 46, -138, 0.4);

  // Market stalls inside and around the circular Macellum
  for (const s of [
    { x: 22, z: -105, rot: 0.3, color: 0xc45c38 },
    { x: 48, z: -105, rot: -0.3, color: 0xd2a842 },
    { x: 26, z: -94, rot: Math.PI * 0.5, color: 0x4a7c59 },
    { x: 44, z: -116, rot: -Math.PI * 0.5, color: 0x2e6b9e },
  ]) put(buildMarketStall(0, 0, 0, s.color), s.x, s.z, s.rot);

  // Food amphora clusters and merchant carts at Macellum
  put(buildAmphoraCluster(0, 0, 7), 24, -112, 0.5);
  put(buildAmphoraCluster(0, 0, 6), 46, -98, -0.4);
  put(buildWoodenCart(0, 0), 20, -74, 0.15);
  put(buildWoodenCart(0, 0), 14, -134, -0.4);

  // Curved food counters inside the round market
  put(buildAizanoiMacellumFoodCounter(0, 0), 44, -93, 0.8);
  put(buildAizanoiMacellumFoodCounter(0, 0), 26, -117, 0.8);

  // 4. Penkalas River Quays & Bridges
  // Merchant cargo vessels moored in the river between the bridges and beyond
  put(buildMerchantVessel(0, 0), 63.5, -18, 0.03);
  put(buildMerchantVessel(0, 0), 65, 100, -0.02);

  // River cargo amphora clusters stacked along the quays
  put(buildAmphoraCluster(0, 0, 8), 45, -30, 0.2);
  put(buildAmphoraCluster(0, 0, 6), 46, 30, -0.3);
  put(buildAmphoraCluster(0, 0, 8), 47, 100, 0.1);
  put(buildWoodenCart(0, 0), 41, 10, 0.3);

  // Roman treadwheel quay crane for unloading river barges
  put(buildRiverQuayCrane(0, 0), 52, -18, Math.PI + 0.15);

  // Penkalas river grain water mill on the east bank, its wheel over the water
  const penkalasMill = put(buildPenkalasWaterMill(0, 0), 73.5, 20, 0);
  penkalasMillWheel = penkalasMill.children.find((c) => typeof c.userData?.update === 'function') || null;

  // Roman marble sarcophagi along the northern sanctuary approach
  put(buildRomanSarcophagus(0, 0), -110, 46, 0.2);
  put(buildRomanSarcophagus(0, 0), -100, 60, -0.15);
  put(buildRomanSarcophagus(0, 0), -60, 60, 0.1);

  // 5. Colonnaded Street Furnishings
  put(buildInscribedStele(0, 0, 0, 'Miliarium Aizanorum'), -10, -246);
  put(buildStatueMonument(0, 0, 0, false), -10, -110, 0);
  put(buildStatueMonument(0, 0, 0, false), -10, -210, Math.PI);
  for (const [x, z] of [[-6.5, -140], [-13.5, -140], [-6.5, -180], [-13.5, -180]]) {
    put(buildStoneBench(0, 0), x, z, Math.PI / 2);
  }

  // 6. Penkalas River Living Assets & Sanctuary Birds
  // Riverbank reeds along Penkalas shallows and quays
  put(buildRiverReeds(0, 0, 14, 3.2), 67.5, -140);
  put(buildRiverReeds(0, 0, 12, 3.0), 69, 0);
  put(buildRiverReeds(0, 0, 15, 3.5), 71, 120);
  put(buildRiverReeds(0, 0, 10, 2.5), 68, -25);

  // Ancient wooden cargo skiffs moored along Penkalas riverbank
  put(buildCargoSkiff(0, 0), 57.5, -150, 0.05);
  put(buildCargoSkiff(0, 0), 61, 130, -0.05);

  // Rustic wooden footbridge spanning the upper Penkalas, bank to bank
  put(buildWoodenFootbridge(0, 0, 0, 20, 2.4), 59, -230, Math.PI / 2);

  collision.addObject(dressingGroup, layer.id);
  batchStatic(dressingGroup);
  evidenceLayers.push({ root: dressingGroup, level: layer.evidence.level });
  inspectable.set(layer.id, layer);

  // Aerial bird flock circling over the Temple of Zeus sanctuary
  birdFlock = buildBirdFlock(HERO_LANDMARK.x, 16, HERO_LANDMARK.z, 10, 28);
  birdFlock.scale.setScalar(LAYOUT.fit);
  scene.add(birdFlock);
  return fires;
}

const setIcon = (button, name) => button.querySelector('use').setAttribute('href', `#i-${name}`);

/** Keep the sun/moon button honest: night also falls on its own. */
let shownNight = null;
function syncDayNightButton() {
  const night = environment.isNight;
  if (night === shownNight) return;
  shownNight = night;
  const b = document.getElementById('btn-daynight');
  if (!b) return;
  setIcon(b, night ? 'sun' : 'moon');
  b.title = night ? 'Switch to day' : 'Switch to night';
  b.setAttribute('aria-label', b.title);
  b.setAttribute('aria-pressed', String(night));
}

function syncAudioButton() {
  const b = document.getElementById('btn-audio');
  if (!b) return;
  setIcon(b, audio.muted ? 'muted' : 'sound');
  b.setAttribute('aria-pressed', String(audio.muted));
  b.title = audio.muted ? 'Unmute ambient audio' : 'Mute ambient audio';
}

function bindEvents() {
  window.addEventListener('resize', () => {
    if (!window.innerWidth || !window.innerHeight) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const begin = () => {
    if (intro.isRunning || intro.isComplete) return;
    ui.closeModal('intro-modal');
    // Sound first: it needs this click, and it never throws.
    audio.init();
    audio.installLifecycleResume();
    audio.setSoundset('aizanoi');
    intro.start();
  };
  document.getElementById('btn-enter')?.addEventListener('click', begin);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!intro.isComplete) {
      // On the entry card as well as during the flyover: straight to the city.
      begin();
      intro.skipIntro();
    } else if (!e.defaultPrevented && !ui.isModalOpen) {
      tour.stop();
    }
  });

  const bind = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', fn);
  };

  bind('btn-teleport', (e) => ui.toggleTeleportMenu(e.currentTarget));
  bind('btn-inspect', () => inspectLookedAt());
  bind('btn-map', () => ui.toggleMinimap());
  bind('btn-mobile-map', () => ui.toggleMinimap());
  bind('btn-audio', () => {
    audio.resume();
    if (audio.muted) audio.unmute();
    else audio.mute();
    syncAudioButton();
  });
  syncAudioButton();
  bind('btn-evidence', () => {
    ui.toggleEvidence();
    applyEvidenceMode(ui.evidenceActive);
  });
  bind('btn-sources', (e) => ui.showSourcesModal(e.currentTarget));
  bind('btn-daynight', () => {
    // Jump to night and hold it, or back to noon and let the day run on.
    if (environment.isNight) {
      environment.jumpToNoon();
      if (!environment.cycleSpeed) environment.toggleCycle();
    } else {
      environment.jumpToNight();
      if (environment.cycleSpeed) environment.toggleCycle();
    }
    syncDayNightButton();
  });
  bind('btn-tour', () => {
    if (tour.isActive) tour.stop();
    else tour.start();
  });

  ui.onTeleport = (teleportId) => {
    const building = BUILDINGS.find(b => b.id === teleportId);
    if (!building) return;
    // A tour flight in progress would carry the camera straight back.
    tour.stop();
    composeArrivalAt(building);
    window.__WORLD_LAST_TELEPORT__ = building.id; // read by the capture suites
    ui.hideTeleportMenu();
    // The visitor is in the world again, not on the button that sent them.
    document.getElementById('viewport').focus({ preventScroll: true });
  };
}

function installWorldDebugHandle() {
  window.__WORLD_DEBUG__ = {
    id: 'aizanoi',
    get scene() { return scene; },
    get ready() { return Boolean(renderer && camera && controls && collision && ui); },
    audio,
    get player() {
      if (!camera) return null;
      return { x: camera.position.x, y: camera.position.y, z: camera.position.z, controlsEnabled: Boolean(controls?.enabled) };
    },
    announce: (text, ms) => ui.announce(text, ms),
    /** Stand at {x,y,z} (eye height); the camera keeps its direction. */
    place(at) { camera.position.copy(at); adoptCameraPosition(); },
    get camera() { return camera; },
    get collision() { return collision; },
    get environment() { return environment; },
    get evidenceActive() { return Boolean(ui?.evidenceActive); },
    start() {
      if (!controls || !collision) return false;
      intro?.skipIntro();
      controls.enable();
      return true;
    },
    step(dt = SIM_DT) {
      if (!controls?.enabled || !collision) return false;
      const delta = Math.max(0, Math.min(Number(dt) || 0, 0.5));
      controls.update(delta);
      const moveVec = controls.getMovementVector(delta);
      collision.moveAndSlide(simPos, moveVec, delta);
      camera.position.copy(simPos);
      pose.snap();
      return true;
    },
    metrics() {
      return frameMetrics ? frameMetrics.summary() : null;
    },
    get tour() {
      if (!tour) return null;
      const b = tour.beacon;
      return {
        isActive: tour.isActive,
        beacon: b ? { visible: b.visible, x: b.position.x, y: b.position.y, z: b.position.z, inScene: !!(b.parent && b.parent.isScene), parentType: b.parent ? b.parent.type : 'none' } : null,
      };
    },
    teleport(id) {
      if (!ui?.onTeleport || !BUILDINGS.some((building) => building.id === id)) return false;
      ui.onTeleport(id);
      return true;
    },
    toggleEvidence() {
      if (!ui) return false;
      ui.toggleEvidence();
      applyEvidenceMode(ui.evidenceActive);
      return ui.evidenceActive;
    },
  };
  document.documentElement.dataset.worldReady = 'true';
}

/** Where to stand and look for a landmark, as it was really drawn. */
function viewLandmark(building) {
  return arrivalPose(inspectable.get(building.id) || building, [...inspectable.values()].filter((b) => b.w), collision, {
    verticalFov: camera.fov, aspect: camera.aspect, eyeHeight: PLAYER_HEIGHT,
  });
}

/**
 * Put the visitor at a landmark's arrival pose.
 *
 * Fast travel and the opening arrival both call it, and every tour stop flies to
 * the same pose, so they can never disagree. It is a discrete jump: the sim
 * state must land exactly there, or the pose blender glides across the map (or
 * back to where the visitor was) on the next frames.
 */
function composeArrivalAt(building) {
  const view = viewLandmark(building);
  controls.teleportFacing(view.x, view.z, view.target.x, view.target.y, view.target.z, view.y);
  adoptCameraPosition();
  return view;
}

/** The camera was moved by something other than the simulation; follow it. */
function adoptCameraPosition() {
  simPos.copy(camera.position);
  eyeLag = 0;
  pose.snap();
  collision.settle();
}

function applyEvidenceMode(active) {
  for (const { root, level } of evidenceLayers) {
    const tint = getEvidenceMaterial(level);
    const swap = (mesh) => {
      if (!mesh?.isMesh) return;
      if (active) {
        mesh.userData.ownMaterial ??= mesh.material;
        mesh.material = tint;
      } else if (mesh.userData.ownMaterial) {
        mesh.material = mesh.userData.ownMaterial;
        delete mesh.userData.ownMaterial;
      }
    };
    if (root.traverse) root.traverse(swap);
    else Object.values(root).forEach(swap); // VegetationSystem: one mesh per species
  }
}

const inspectDirection = new THREE.Vector3();

function inspectLookedAt() {
  camera.getWorldDirection(inspectDirection);
  const hit = collision.raycast(camera.position, inspectDirection, 80);
  let found = hit && inspectable.get(hit.id);
  if (!found) {
    // Rays slip between columns and over low ruins. Take the monument nearest to
    // where the visitor is looking. It used to be the last fast-travel target,
    // wherever they had walked since, so a house next to the macellum was
    // introduced as the Temple of Zeus.
    let bestScore = -Infinity;
    for (const item of ui.cityData.BUILDINGS) {
      const dx = item.x - camera.position.x;
      const dz = item.z - camera.position.z;
      const distance = Math.hypot(dx, dz) || 1;
      const facing = (dx * inspectDirection.x + dz * inspectDirection.z) / distance;
      const score = facing - distance / 120;
      if (facing > 0.5 && score > bestScore) { bestScore = score; found = item; }
    }
  }
  if (found) ui.showInfoCard(found, SOURCES);
  else ui.announce('Nothing to inspect in this direction.');
}

/* ── Fixed-step simulation (60 Hz, dt is always SIM_DT) ─────────────── */

function stepSimulation(dt) {
  // Physics-only step: player movement + collision + jump state.
  // Look stays display-rate (drawFrame → controls.applyLook) for latency.
  // A dialog, the intro or a tour flight has the floor.
  if (!controls?.enabled || tour._isFlying || ui.isModalOpen) return;

  controls.update(dt);
  const moveVec = controls.getMovementVector(dt);
  const wasAirborne = !collision.onGround;
  const velBefore = collision.playerVelocityY;
  const heightBefore = simPos.y;
  collision.moveAndSlide(simPos, moveVec, dt);
  if (!wasAirborne && collision.onGround) eyeLag += simPos.y - heightBefore;
  const jump = controls.getJumpImpulse();
  if (jump > 0 && collision.jump(jump)) audio.jump();
  // Landing thud: airborne -> grounded transition this step
  if (wasAirborne && collision.onGround && velBefore < -3) {
    audio.land(-velBefore);
  }
}

/* ── Display frame (every animation frame, variable rate) ───────────── */

function drawFrame(frameDt, alpha) {
  // Intro still owns the camera entirely — no fixed-step movement yet.
  if (!intro.isComplete) {
    intro.update(frameDt);
    environment.update(frameDt, camera.position);
    waterSystem.update(frameDt);
    if (!prefersReducedMotion()) particles.update(frameDt, camera.position, environment.isNight);
    // Animate Penkalas water mill paddle wheel (display-rate; runs during intro too)
    if (penkalasMillWheel) penkalasMillWheel.userData.update(frameDt);
    renderer.render(scene, camera);
    return;
  }

  // Animate Penkalas water mill paddle wheel
  if (penkalasMillWheel) penkalasMillWheel.userData.update(frameDt);

  // Camera look (mouse/touch) stays display-rate for zero input latency.
  controls.applyLook();

  // Asked before the update: the frame a flight lands on still belongs to it.
  const wasFlying = tour._isFlying;
  if (tour.isActive) tour.update(frameDt);

  // Tour flights and the cinematic intro move the camera directly; during a
  // flight the sim position must follow so the next handoff doesn't glide.
  if (wasFlying || tour._isFlying) {
    adoptCameraPosition();
  } else {
    // Show the simulation one step behind, blended by the fractional remainder.
    eyeLag *= Math.exp(-14 * frameDt);
    camera.position.copy(pose.sample(alpha));
    camera.position.y -= eyeLag;
  }

  if (birdFlock?.userData?.update) {
    birdFlock.userData.update(frameDt);
  }

  // Ecosystems & audio keep their own integration (display-rate is fine —
  // purely cosmetic layers with no collision coupling).
  environment.update(frameDt, camera.position);
  waterSystem.update(
    frameDt,
    environment.skyUniforms.uSunDir.value,
    environment.skyUniforms.uSkyTop.value
  );
  if (!prefersReducedMotion()) particles.update(frameDt, camera.position, environment.isNight);

  const isMoving = Math.abs(inputState.forward) > 0.1 || Math.abs(inputState.strafe) > 0.1;
  // Feet below street level means wading.
  audioSurroundings.surface = simPos.y < PLAYER_HEIGHT - 0.1 ? 'water' : 'stone';
  audio.update(frameDt, camera.position, environment.isNight, isMoving && collision.onGround, inputState.run, audioSurroundings);

  hudEuler.setFromQuaternion(camera.quaternion);
  ui.updateHud(frameDt, camera.position.x, camera.position.z, hudEuler.y);
  syncDayNightButton();

  if (inputState.interact) {
    inputState.interact = false;
    inspectLookedAt();
  }

  renderer.render(scene, camera);
}

function render(now) {
  if (!gameLoop) {
    gameLoop = new GameLoop({
      step: stepSimulation,
      render: drawFrame,
      beforeSteps: () => pose.capture(),
      metrics: frameMetrics,
    });
  }
  gameLoop.frame(now);
  if (resolutionGovernor) resolutionGovernor.update();
}

// three.js r174 renders through WebGL 2 only; gate the boot on it so devices
// without WebGL 2 get a repair message instead of a fatal crash card.
if (!window.__WORLDS_ENTRY_NET__.requireWebGL2('Aizanoi')) {
  console.warn('Aizanoi: WebGL 2 unavailable; entry blocked by worlds-entry-net.');
  revealLoadingScreen();
  window.__WORLD_BOOTSTRAP__?.fail?.(new Error('WebGL 2 unavailable'));
} else {
  // From the first second, not after init(): a stalled download is exactly when
  // the visitor needs the way out.
  const watchdog = installLoadingWatchdog({ ready: () => window.__WORLD_DEBUG__?.ready === true });
  init().catch(err => {
    watchdog.cancel();
    stopWorld();
    console.error('Aizanoi init failed:', err);
    window.__WORLDS_ENTRY_NET__.recordInitCatch('Aizanoi', err);
    showFatalInitError(err, 'Aizanoi');
    window.__WORLD_BOOTSTRAP__?.fail?.(err);
  });
}
