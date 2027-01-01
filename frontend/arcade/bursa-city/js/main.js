/** Starts the game and runs the frame loop. */
import * as THREE from './vendor/three.module.min.js';
import { G, clamp, damp } from './core/g.js';
import { quicken } from './core/quick.js';
import { cost, steps } from './core/steps.js';
import { Input } from './core/input.js';
import { Camera } from './core/camera.js';
import './gfx/shading.js';
import { Sky } from './gfx/sky.js';
import { Post } from './gfx/post.js';
import { firstQuality } from './gfx/tempo.js';
import { marker, pointer, updateMarkers } from './gfx/marker.js';
import { inTurn, onlyMoved } from './gfx/moved.js';
import { updateRoadline } from './gfx/roadline.js';
import { City } from './world/index.js';
import { Models } from './veh/models.js';
import { Vehicles } from './veh/vehicles.js';
import { Peds } from './char/peds.js';
import { Player } from './char/player.js';
import { Fx } from './gfx/fx.js';
import { CarLights } from './gfx/carlights.js';
import { Contact } from './gfx/contact.js';
import { Cockpit } from './veh/cockpit.js';
import { installState } from './game/state.js';
import { buildPlaces, district, street } from './game/places.js';
import { createUI } from './ui/hud.js';
import { createMap } from './ui/map.js';
import { createMenus } from './ui/menu.js';
import { Phone } from './ui/phone.js';
import { Audio } from './audio/audio.js';
import { Combat } from './game/combat.js';
import { Police } from './game/police.js';
import { Traffic } from './game/traffic.js';
import { Transit } from './game/transit.js';
import { Missions } from './game/runner.js';
import { installActivities } from './game/activities.js';
import { installShops } from './game/shops.js';
import { installCollect } from './game/collect.js';
import { discover, installDiscover } from './game/discover.js';
import { installAchievements } from './game/achievements.js';
import { installTips } from './game/tips.js';
import { installEncounters } from './game/encounters.js';
import { updateLimits } from './game/limits.js';
import { installStunts } from './game/stunts.js';
import { installCarLife } from './game/carlife.js';
import { installStreetRace } from './game/streetrace.js';
import { installBook } from './game/book.js';
import { installDares } from './game/dares.js';
import { installFares } from './game/fares.js';
import { installLeisure } from './game/leisure.js';
import { installStrays } from './game/strays.js';
import { installMatch } from './game/match.js';
import { installStreetsBook } from './game/streetsbook.js';
import { installCompanion } from './game/companion.js';
import { installPhotoMode } from './ui/photomode.js';
import { installHelpCard } from './ui/helpcard.js';
import { installAir } from './game/air.js';
import { installCheats } from './game/cheats.js';
import { installBeads } from './game/beads.js';
import { installBusiness } from './game/business.js';
import { installHeist } from './game/heist.js';
import { installDuty } from './game/duty.js';
import { installComfort } from './ui/comfort.js';
import { installArms } from './ui/arms.js';
import { installRadars } from './game/radars.js';
import { installGhost } from './game/ghost.js';
import { installAutoDrive } from './veh/autodrive.js';
import { installNearby } from './ui/nearby.js';
import { installGestures } from './game/gestures.js';

const canvas = document.getElementById('view');
const bar = document.getElementById('boot-bar');
const line = document.getElementById('boot-text');
const query = new URLSearchParams(location.search);
const LOOK = query.has('look');
const BACK = 'bursa-city:back';
/** slow flights behind the title: from, to, looking at (metres above ground) */
const FLIGHTS = [
  { from: [120, 62, 330], to: [10, 48, 210], look: [-150, 6, 40] },
  { from: [-345, 62, 540], to: [-250, 40, 430], look: [-120, 8, 300] },
  { from: [330, 80, -420], to: [240, 60, -300], look: [60, 10, -80] },
  { from: [-560, 34, 700], to: [-520, 26, 780], look: [-568, 4, 900] },
  { from: [-3270, 34, 5905], to: [-3310, 24, 5870], look: [-3392, 5, 5812] },
  { from: [3930, 70, 1330], to: [4010, 46, 1290], look: [4240, 14, 1067] },
];
let shot = null;

const step = (share, text) => {
  bar.style.width = `${Math.round(share * 100)}%`;
  if (text) line.textContent = text;
  return new Promise((r) => setTimeout(r));
};

function device(renderer) {
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    coarse: matchMedia('(pointer: coarse)').matches, memory: navigator.deviceMemory, cores: navigator.hardwareConcurrency,
    gpu: String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
  };
}

async function boot() {
  installState();
  if (query.has('q')) Object.assign(G.settings, { quality: query.get('q'), picked: true });
  G.mode = 'title';
  G.paused = false;
  G.input = new Input(canvas);
  const renderer = (G.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }));
  if (!G.settings.picked) G.settings.quality = firstQuality(device(renderer));
  renderer.info.autoReset = false;
  renderer.debug.checkShaderErrors = G.debug; // asking costs seconds
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setOpaqueSort(inTurn);
  G.scene = onlyMoved(new THREE.Scene());
  G.camera = new THREE.PerspectiveCamera(G.settings.fov, innerWidth / innerHeight, 0.15, 7000);
  G.scene.add(G.camera);
  G.sky = new Sky();
  G.city = new City();
  // Cars and people travel while the city is being built.
  for (const all of [Models, Peds]) all.fetch().catch(() => {});
  await step(0, 'Building Ataevler');
  await G.city.load((p) => step(p * 0.7));
  const { world } = G;
  G.places = buildPlaces(world);
  world.district = (x, z) => district(world, x, z);
  world.street = (x, z) => street(world, x, z);
  await step(0.72, 'Parking the cars');
  await Models.load();
  G.vehicles = new Vehicles();
  installDiscover();
  await step(0.82, 'Waking the neighbours');
  await Peds.load();
  G.peds = new Peds();
  G.cam = new Camera(G.camera);
  G.combat = new Combat();
  G.fx = new Fx();
  G.carLights = new CarLights();
  G.contact = new Contact();
  G.cockpit = new Cockpit();
  G.post = new Post();
  G.marker = marker;
  G.pointer = pointer;
  quicken();
  await step(0.94, 'Putting the kettle on');
  people(world);
  addEventListener('resize', () => {
    G.post.resize();
    if (G.field) G.field.dirty = true;
    G.emit('resize');
  });
  // What was painted on the graphics card is gone with it: begin again from the last save.
  canvas.addEventListener('webglcontextlost', () => {
    if (G.player && quiet()) G.save(0);
    // Phones take the graphics card away from a game in the background: go on where it was.
    if (G.mode === 'play') sessionStorage.setItem(BACK, '1');
    const again = () => setTimeout(() => !document.hidden && location.reload(), 2500);
    again();
    document.addEventListener('visibilitychange', again);
    G.paused = true;
    line.textContent = 'The graphics card was reset. If nothing happens, reload the page.';
    document.body.classList.remove('ready');
  });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  if (G.debug) window.G = G;
  await step(0.97, 'Switching on the street lamps');
  await G.post.warm();
  await step(1);
  if (LOOK) G.lookMode = true;
  else if (query.has('play')) play(() => G.newGame({ roam: query.has('roam') }));
  else if (sessionStorage.getItem(BACK) && G.slots()[0]) {
    sessionStorage.removeItem(BACK);
    play(() => G.load(0) || G.newGame());
  } else G.menu.title();
  requestAnimationFrame((now) => {
    last = now;
    frame(now);
    // The first picture takes seconds (everything goes to the graphics card): the curtain stays down until it is there.
    document.body.classList.add('ready');
  });
  G.emit('boot');
  void world.plots.rest(() => G.camera.position);
}

/** Interface, player and rules. */
function people(world) {
  G.ui = createUI(document.getElementById('ui'));
  G.map = createMap(world);
  G.menu = createMenus();
  G.phone = new Phone();
  G.audio = new Audio();
  const home = G.places.kerem_home;
  G.player = new Player('kerem', { x: home.x, z: home.z, heading: home.heading });
  G.police = new Police();
  G.traffic = new Traffic();
  G.transit = new Transit();
  G.missions = new Missions();
  installActivities();
  installShops();
  installCollect();
  installAchievements();
  installTips();
  installEncounters();
  installStunts();
  installCarLife();
  installStreetRace();
  installBook();
  installFares();
  installDares();
  installLeisure();
  installStrays();
  installCompanion();
  installStreetsBook();
  installMatch();
  installPhotoMode();
  installHelpCard();
  installAir();
  installCheats();
  installBeads();
  installBusiness();
  installHeist();
  installDuty();
  installComfort();
  installNearby();
  installArms();
  installGestures();
  installAutoDrive();
  installGhost();
  installRadars();
  rules();
}

// ---- modes ----------------------------------------------------------------------------------------------------------
G.pause = (on) => {
  // Behind the title the city goes on living.
  if (G.mode === 'title') return void (on || begin());
  on = !!on;
  if (G.paused === on) return;
  G.paused = on;
  G.emit(on ? 'pause' : 'resume');
};
/** The title, at the start and after "Quit to title". */
G.toTitle = () => {
  G.missions.cancel?.();
  G.activities.cancel?.();
  G.police.clear();
  G.transit.reset(false);
  G.phone?.close?.();
  G.shops?.close?.();
  G.paused = false;
  G.mode = 'title';
  G.ui.dismiss();
  const p = G.player, car = p.vehicle;
  p.control(false);
  // Out of the car, or its engine and radio would play on under the title.
  p.teleport(p.pos.x, p.pos.z, p.heading, p.pos.y);
  if (car) car.engine.on = false;
  G.cam.close = false;
  p.invisible = true;
  G.post.fx.hurt = G.post.fx.grey = 0;
  G.sky.setTime(18.6);
  G.audio.theme('menu');
  shot = null;
};
function begin() {
  G.cam.release();
  shot = null;
  G.focus = null;
  G.mode = 'play';
  minute = Math.floor(G.sky.hour * 60);
  if (!G.transit.ride) {
    G.player.invisible = false;
    G.player.control(true);
  }
  G.cam.snap();
  G.peds.reset();
  G.emit('start');
}
const play = (load) => {
  load();
  begin();
};

function flight() {
  if (shot) return;
  const f = FLIGHTS[(flight.n = (flight.n ?? -1) + 1) % FLIGHTS.length];
  const up = ([x, y, z]) => [x, G.world.height(x, z, 1e9) + y, z];
  const [x, y, z] = up(f.look);
  G.focus = new THREE.Vector3(x, y, z);
  G.peds.reset();
  shot = G.cam.shot({ from: up(f.from), to: up(f.to), look: [x, y, z], fov: 42, seconds: 26, ease: 'linear' });
  const mine = shot;
  mine.then(() => shot === mine && (shot = null));
}

/** The floor somebody was left on: under a bridge is not on top of it. */
const level = ({ x, y, z }) => G.world.height(x, z, Number.isFinite(y) ? y + 0.3 : undefined);

// ---- rules ----------------------------------------------------------------------------------------------------------
function rules() {
  const same = () => {
    const { player, state } = G;
    const c = state.chars[state.char];
    if (player.vehicle) player.detach();
    player.become(state.char);
    player.revive(c.health || 100);
    player.armor = c.armor;
    player.teleport(c.x, c.z, c.heading, level(c));
    player.outfit(c.outfit);
    G.police.clear();
    G.post.fx.grey = G.post.fx.hurt = 0;
    G.ui.fade(false, 0.6);
  };
  G.on('newGame', () => {
    G.ui.dismiss();
    same();
    recall(null);
  });
  G.on('load', () => {
    same();
    recall(G.state.ride);
    G.transit.reset(true); // back aboard the train, or at the last safe stop
  });
  G.on('missionPass', () => setTimeout(() => quiet() && G.save(0), 1500));
  G.on('hurt', ({ amount }) => (G.post.fx.hurt = clamp(G.post.fx.hurt + amount / 45, 0, 1)));
  G.on('death', () => void hospital());
  const picture = () => ['quality', 'scale', 'shadows'].map((name) => G.settings[name]).join();
  let drawn = picture();
  G.on('settings', () => {
    if (G.field) G.field.dirty = true;
    if (drawn === (drawn = picture())) return;
    G.post.resize();
    if (G.settings.quality !== 'lowest' || G.post.lowered) return G.sky.setShadows();
    // Without shadows and reflections every shader is another one: the old light stays until they are there.
    void G.post.lowest().then(() => G.sky.setShadows());
  });
  addEventListener('pagehide', () => quiet() && G.save(0));
  G.on('wantPause', () => {
    const { player, phone, shops, police } = G;
    if (G.photomode?.on || G.paused || switching || G.map.isOpen || G.mode === 'title') return;
    if (G.incident || police.booking || player.health <= 0 || phone?.shown || shops?.active) return;
    G.menu.pause();
  });
}

/** Puts the vehicle of a saved game back where it stood, with the player at the wheel if that was so. */
function recall(ride) {
  const { player: p, vehicles } = G;
  const cut = G.state.flags?.shopsByChar?.[G.state.char]?.haircut;
  p.setHaircut(cut ?? null);
  p.ride = null;
  // What was driven since is not part of that game.
  for (const v of [...vehicles.list]) if (!v.gone && (v.owned || v.stolen || v.authorized)) v.remove();
  if (!ride || !vehicles.spec(ride.id) || ![ride.x, ride.y, ride.z, ride.heading].every(Number.isFinite)) return;
  vehicles.clear(ride.x, ride.z, 5, ride.id, ride.heading);
  const opts = { x: ride.x, y: ride.y, z: ride.z, heading: ride.heading, plate: ride.plate };
  if (ride.color) opts.color = ride.color;
  if (ride.livery != null) opts.livery = ride.livery;
  const v = vehicles.spawn(ride.id, opts);
  if (Number.isInteger(ride.radio)) v.radioStation = ride.radio;
  Object.assign(v, { owned: !!ride.owned, stolen: !!ride.stolen, authorized: true });
  if (ride.health > 0) v.health = Math.min(100, ride.health);
  if (ride.fuelLitres >= 0) v.fuelLitres = Math.min(v.fuelCapacity, ride.fuelLitres);
  G.shops.setVehicleOptions(v, { upgrades: ride.upgrades });
  p.ride = v;
  if (ride.seated) p.enter(v, 0);
}

/** Nothing under way that a saved game could not hold. */
const quiet = () => G.mode === 'play' && G.player.health > 0 && !switching && !G.player.boarding &&
  !G.missions.active && !G.activities.active && !G.police.level && !G.transit.ride && !G.cam.still && !G.air.flying;

/** Out cold: the hospital, a bill, and half the night gone. */
async function hospital() {
  if (hospital.busy) return;
  hospital.busy = true;
  try {
    await G.player.wait(2.8);
    while (G.missions.undecided && G.player.health <= 0) await G.player.wait(0.2);
    if (G.player.health <= 0) await treat();
  } finally {
    hospital.busy = false;
  }
}
async function treat() {
  await G.ui.fade(true, 0.8);
  await G.menu.wasted();
  const p = G.player;
  const at = [G.places.hospital, G.places.doruk_hospital].sort((a, b) => Math.hypot(a.x - p.pos.x, a.z - p.pos.z) - Math.hypot(b.x - p.pos.x, b.z - p.pos.z))[0];
  G.police.clear();
  G.vehicles.clear(at.x, at.z, 6);
  p.revive(100);
  G.combat?.select?.('fists');
  p.armor = 0;
  p.teleport(at.x, at.z, at.heading);
  G.sky.pass(6);
  const bill = Math.min(10000, Math.floor(G.econ.balance * 0.1));
  if (bill && G.econ.spend(bill, 'Hospital bill')) G.ui.notify(`You paid ${bill.toLocaleString('en-US')} TL.`, { title: at.name });
  G.peds.reset();
  p.control(true);
  await G.ui.fade(false, 0.8);
}

/** The camera rises over the roofs and comes down where the other one is. */
G.switchChar = async (id = G.state.char === 'kerem' ? 'defne' : 'kerem') => {
  const { player: p, state } = G;
  if (switching || id === state.char || !state.chars[id] || G.mode !== 'play' || p.health <= 0) return false;
  if (!state.unlocked.includes(id)) return void G.ui.help('There is nobody to switch to yet.', 3);
  if (G.missions.active || G.missions.undecided || G.activities.active || G.police.level || G.transit.ride) return void G.ui.help('Not now.', 2);
  switching = true;
  p.control(false);
  const from = state.chars[state.char];
  Object.assign(from, { x: p.pos.x, y: p.pos.y, z: p.pos.z, heading: p.heading, health: Math.max(1, p.health), armor: p.armor });
  const to = state.chars[id];
  const h = (q, up) => [q.x, G.world.height(q.x, q.z, 1e9) + up, q.z - 0.5];
  const far = Math.hypot(to.x - from.x, to.z - from.z);
  await G.cam.shot({ from: G.camera.position.toArray(), to: h(from, 150), look: h(from, 0), fov: 50, seconds: 1.5, ease: 'in' });
  const left = p.vehicle;
  if (left) {
    p.detach();
    left.engine.on = false;
    Object.assign(left.control, { throttle: 0, brake: 0, steer: 0, hand: true });
  }
  p.ride = null;
  state.char = id;
  p.become(id);
  p.revive(to.health || 100);
  p.armor = to.armor;
  p.teleport(to.x, to.z, to.heading, level(to));
  await G.cam.shot({ from: h(from, 150), to: h(to, 150), look: h(from, 0), lookTo: h(to, 0), fov: 50, seconds: clamp(far / 500, 0.6, 2.2) });
  G.peds.reset();
  await G.cam.shot({ from: h(to, 150), to: [to.x - Math.sin(to.heading) * 4, h(to, 2.4)[1], to.z - Math.cos(to.heading) * 4], look: h(to, 0), lookTo: h(to, 1.4), fov: 50, seconds: 1.5, ease: 'out' });
  G.cam.release();
  G.cam.snap();
  p.control(true);
  switching = false;
  G.emit('switchChar', { id });
  return true;
};
let switching = false;

/** A JPEG of the next frame. */
G.captureFrame = (w = 1280, h = 720) => new Promise((done) => captures.push({ w, h, done }));
const captures = [];
function capture() {
  for (const { w, h, done } of captures.splice(0)) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const k = Math.max(w / canvas.width, h / canvas.height);
    c.getContext('2d').drawImage(canvas, (w - canvas.width * k) / 2, (h - canvas.height * k) / 2, canvas.width * k, canvas.height * k);
    c.toBlob(done, 'image/jpeg', 0.88);
  }
}

// ---- frames ---------------------------------------------------------------------------------------------------------
let last = 0;
let minute = -1;
let near = 0;
let nearText = '';

function keys() {
  const i = G.input;
  // Nothing may begin while the camera is on its way to the other one.
  if (switching) i.hits.clear();
  if (G.mode !== 'play' || G.paused || G.map.isOpen || switching) return;
  if (G.player.health <= 0 || G.police.booking) return void (G.phone.shown && G.phone.close());
  if (i.hit('pause') && !G.phone.shown && !G.shops.active) return G.menu.pause();
  if (i.hit('photo') && G.photomode.open()) return;
  if (i.hit('map') && !G.phone.shown) G.map.open();
  if (i.hit('switch') && !G.phone.shown && !G.shops.active) void G.switchChar();
}

/** "F  Get in" beside a car, unless the bus or a mission has something to say. */
function hints() {
  if (G.frame % 8 || G.gestures.on || G.transit.hint || G.encounters.hint || G.race.hint || G.fares.hint || G.dares.hint || G.leisure.hint || G.air.hint || G.duty.hint || G.business.hint) return;
  const p = G.player;
  let text = '';
  if (p.free && p.state === 'foot' && !p.vehicle && !p.boarding && !G.heist.run) {
    const v = G.vehicles.reach(p.pos.x, p.pos.z, p.pos.y, 2.6);
    if (v && !v.wrecked) text = v.driver ? (v.mission ? 'Get in' : 'Take the car') : v.bike ? 'Ride' : 'Get in';
  } else if (p.free && p.vehicle?.burning && p.vehicle.driver === p) text = 'On fire! Stop, get out and run';
  if (text === nearText && G.time < near) return;
  nearText = text;
  near = G.time + 0.6;
  G.ui.prompt(text ? G.input.label?.('enter') ?? 'F' : null, text, 'enter');
}

/** One step of the city. `last`: the one that is drawn, with all the seconds since the last picture in `whole`. */
function simulate(dt, last = true, whole = dt) {
  if (LOOK) G.mode = 'look';
  else if (G.mode === 'title') flight();
  else {
    keys();
    if (G.paused) return;
    G.tips.update();
    G.nearby.update();
    G.arms.update(dt);
    G.gestures.update(dt);
    if (G.paused) return;
    G.comfort.update();
    G.carlife.update(dt);
    G.missions.update(dt);
    G.encounters.update(dt);
    G.activities.update(dt);
    G.heist.update(dt);
    G.business.update();
    G.shops.update(dt);
    G.collect.update(dt);
    discover();
    G.achievements.update?.(dt);
    G.air.update(dt);
    G.player.update(dt);
    G.auto.update(dt);
    G.cheats.update();
    updateLimits();
    G.combat.update(dt);
    G.police.update(dt);
  }
  G.traffic.update(dt);
  G.vehicles.update(dt);
  if (G.mode !== 'title' && !LOOK) {
    G.stunts.update(dt);
    G.race.update(dt);
    G.radars.update();
    G.fares.update(dt);
    G.dares.update(dt);
    G.duty.update(dt);
    G.beads.update();
    G.leisure.update(dt);
    G.book.update();
    G.streetsbook.update(dt);
    G.match.update(dt);
  }
  if (!G.lookMode) G.cam.update(dt);
  G.transit.update(dt);
  G.peds.update(dt);
  G.strays.update(dt);
  if (G.mode !== 'title' && !LOOK) G.mate.update(dt);
  G.sky.update(dt);
  G.fx.update(dt);
  G.city.update(dt);
  if (last) {
    G.carLights.update(whole);
    G.contact.update();
    G.cockpit.update(whole);
    updateMarkers();
    updateRoadline();
  }
  if (G.mode === 'title' || LOOK) return;
  hints();
  const fx = G.post.fx;
  fx.hurt = Math.max(damp(fx.hurt, 0, 1.6, dt), G.player.health < 25 && G.player.health > 0 ? 0.25 + 0.1 * Math.sin(G.time * 5) : 0);
  fx.grey = damp(fx.grey, G.player.health <= 0 ? 1 : 0, 1.5, dt);
  const now = Math.floor(G.sky.hour * 60);
  if (now !== minute) {
    minute = now;
    // The city keeps the diary: every third minute of play.
    if (now % 180 === 0 && quiet()) G.save(0);
    G.emit('minute', { hour: G.sky.hour });
  }
}

/** The city goes on by `dt` in `n` steps. Held keys count in all of them, a press and the mouse in the first. */
function advance(n, dt) {
  const { hits, look, turn } = G.input, { x, y } = look;
  const part = dt / n;
  const began = performance.now();
  try {
    for (let k = 0; k < n; k++) {
      G.dt = part;
      if (!G.paused) {
        G.time += part;
        G.frame++;
      }
      simulate(part, k === n - 1 || G.paused, dt);
      if (G.paused) break;
      if (n > 1) [G.input.hits, look.x, look.y, G.input.turn] = [new Set(), 0, 0, 0];
    }
  } finally {
    [G.input.hits, look.x, look.y, G.input.turn] = [hits, x, y, turn];
    spent = cost(spent, (performance.now() - began) / n);
  }
}
let spent = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const ms = now - last;
  last = now;
  const [n, real] = steps(ms, spent);
  let dt = real;
  if (!G.paused && G.mode === 'play' && G.combat) dt *= G.combat.slow(dt) * G.stunts.slow(dt) * G.cheats.slow() * G.settings.speed;
  G.input.update(dt);
  try {
    advance(n, dt);
    G.dt = dt;
    if (G.photomode?.on) G.photomode.update(dt);
    G.phone.update(dt);
    G.map.update?.(dt);
    G.ui.update(dt);
    G.audio.update(dt);
  } catch (e) {
    // One broken frame must not freeze the city.
    if (!frame.seen?.has(e.message)) {
      (frame.seen ??= new Set()).add(e.message);
      console.error(e);
    }
  }
  G.post.render(dt);
  if (captures.length) capture();
  if (!G.debug) G.post.watch(ms);
}

boot().catch((e) => {
  console.error(e);
  line.textContent = `Bursa City could not start: ${e.message}`;
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Reload game';
  retry.addEventListener('click', () => location.reload());
  line.after(retry);
  // The normal language setup runs after the city loads. Keep English if offline.
  import('./ui/words.js').then(({ language }) => language(G.settings?.lang)).catch(() => {});
});
