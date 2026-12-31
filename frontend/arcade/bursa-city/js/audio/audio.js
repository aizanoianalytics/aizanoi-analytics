import { G, clamp, seeded, TAU } from '../core/g.js';
import { Music } from './music.js';
import { Engines, engineClass } from './engine-sound.js';
import { Ambience } from './ambience.js';
import { Radio } from './radio.js';
import { Space } from './space.js';
import { StreetMusic } from './street-music.js';
import { fall, stepBack } from './room.js';
import { loadBand } from './music/band.js';

const bank = new URL('../../data/sfx/', import.meta.url);
const fade = 0.012;
const cap = 44;
const stopless = { stop() {}, set() {}, active: false };
const surfaces = ['asphalt', 'paved', 'grass', 'gravel', 'snow', 'tile'];
const ui = ['click', 'back', 'move', 'ok', 'error', 'cash', 'message', 'win', 'lose'];
const tones = Object.fromEntries(ui.map((n) => [n, ['cash', 'message'].includes(n) ? n : `ui_${n}`]));
// Non-monotonic pitch table so footsteps never sound like an ascending scale.
const stepRates = [0.96, 1.04, 0.92, 1.07];

// Acoustic layer helpers: [start, len, fStart, fEnd, gain, type]
const h = (f, end, len, vol = 1, t = 0) => [t, len, f, end, vol, 'noise'];
const m = (f, end, len, vol = 1, t = 0) => [t, len, f, end, vol, 'fm'];
const s = (f, end, len, vol = 1, t = 0) => [t, len, f, end, vol, 'sine'];
const r = (f, end, len, vol = 1, t = 0) => [t, len, f, end, vol, 'reed'];
const b = (f, end, len, vol = 1, t = 0) => [t, len, f, end, vol, 'body'];
const hit = (f, len, vol = 1, t = 0) => [h(f * 4.5, f * 1.6, len * 0.55, vol * 0.9, t), s(f, f * 0.55, len, vol * 0.65, t)];
const tap = (f = 540) => [s(f, f * 0.72, 0.032, 0.45), h(2400, 1400, 0.024, 0.42)];
const bell = (f, len, t = 0) => [s(f, f, len, 0.46, t), s(f * 2.0, f * 2.0, len * 0.52, 0.16, t), s(f * 3.01, f * 3.0, len * 0.28, 0.08, t), h(3400, 2200, 0.014, 0.16, t)];
const air = (f, len, t = 0) => [h(f, f * 0.42, len, 0.78, t), h(f * 2.1, f * 0.85, len * 0.65, 0.34, t)];

const recipes = {
  jump: [h(900, 420, 0.12, 0.55), ...hit(115, 0.11, 0.7)],
  land: [...hit(86, 0.24, 0.95), h(680, 260, 0.14, 0.45, 0.01)],
  door_open: [...tap(720), h(1100, 520, 0.16, 0.42, 0.04), s(165, 110, 0.14, 0.35, 0.05)],
  door_close: [...hit(92, 0.22, 1.0), ...tap(860), h(1400, 580, 0.09, 0.5, 0.015)],
  // The doors of houses, shops and tea rooms; those of cars are recordings.
  house_door_open: [...tap(520), h(700, 380, 0.2, 0.3, 0.05), s(130, 95, 0.12, 0.25, 0.06)],
  house_door_close: [...hit(78, 0.24, 0.9), ...tap(560)],
  gear_shift: [...tap(420), s(120, 84, 0.06, 0.5, 0.01), ...hit(160, 0.05, 0.35, 0.07)],
  scrape: [h(1500, 700, 0.8, 0.5, 0), h(3200, 1800, 0.6, 0.25, 0.02)],
  car_start: [r(46, 52, 0.22, 0.65, 0), r(52, 56, 0.22, 0.7, 0.22), h(950, 520, 0.45, 0.55, 0), r(56, 84, 0.42, 0.9, 0.42), s(42, 30, 0.55, 0.6, 0.44)],
  // Realistic dual-tone automotive diaphragm horns (reed synthesis with bell formant).
  car_horn: [r(396, 395, 0.42, 0.85, 0), r(497, 495, 0.43, 0.72, 0.008), h(1600, 1200, 0.025, 0.22, 0)],
  horn_van: [r(332, 330, 0.52, 0.88, 0), r(416, 414, 0.51, 0.74, 0.01), h(1300, 900, 0.03, 0.24, 0)],
  horn_bus: [r(166, 164, 0.72, 0.95, 0), r(209, 206, 0.71, 0.84, 0.018), h(900, 620, 0.06, 0.35, 0)],
  horn_scooter: [r(478, 474, 0.24, 0.9, 0), r(956, 948, 0.22, 0.32, 0.005), h(2400, 1800, 0.018, 0.2, 0)],
  crash_small: [...hit(135, 0.22, 0.9), h(1800, 620, 0.18, 0.75, 0.01), s(340, 190, 0.14, 0.35, 0.02)],
  crash_medium: [...hit(88, 0.38, 1.0), h(2400, 480, 0.36, 0.85, 0.01), h(920, 220, 0.42, 0.7, 0.03), ...bell(460, 0.22, 0.02)],
  crash_big: [...hit(64, 0.58, 1.0), h(3100, 420, 0.52, 0.95, 0.008), h(740, 160, 0.72, 0.8, 0.04), s(52, 28, 0.48, 0.75, 0), ...bell(380, 0.35, 0.04)],
  glass: [0, 0.014, 0.032, 0.055, 0.088, 0.13, 0.18].flatMap((t, i) => [
    s(2400 + i * 380, 2380 + i * 380, 0.09 + (i % 3) * 0.04, 0.38 / (1 + i * 0.12), t),
    h(6200 - i * 350, 2600, 0.065, 0.55 / (1 + i * 0.15), t),
  ]),
  punch: [...hit(138, 0.15, 0.95), h(950, 320, 0.08, 0.55, 0)],
  punch_heavy: [...hit(88, 0.23, 1.0), h(1200, 280, 0.12, 0.65, 0)],
  body_hit: [...hit(82, 0.2, 0.9), h(640, 220, 0.11, 0.5, 0)],
  block: [...hit(195, 0.11, 0.85), h(1400, 620, 0.06, 0.45, 0)],
  bat_hit: [...hit(124, 0.2, 0.95), ...tap(680)],
  whoosh: [h(720, 310, 0.15, 0.65, 0)],
  // Realistic firearms: supersonic crack + muzzle punch + urban street reflection tail.
  pistol: [
    h(5600, 1400, 0.028, 1.0, 0),
    s(195, 62, 0.075, 0.85, 0),
    h(1800, 420, 0.13, 0.82, 0.008),
    h(980, 260, 0.34, 0.34, 0.055),
    h(620, 180, 0.42, 0.18, 0.17),
  ],
  // The same shot from some streets away: no crack left, only the thump and what the houses send back.
  pistol_far: [
    s(150, 58, 0.09, 0.7, 0),
    h(720, 240, 0.2, 0.8, 0.004),
    h(420, 140, 0.5, 0.4, 0.09),
  ],
  shotgun: [
    h(5200, 950, 0.042, 1.0, 0),
    s(118, 38, 0.14, 0.95, 0),
    h(1350, 240, 0.26, 0.9, 0.01),
    h(760, 165, 0.58, 0.46, 0.07),
    h(460, 120, 0.62, 0.24, 0.24),
  ],
  empty: [h(3600, 1800, 0.018, 0.72, 0), s(1420, 980, 0.022, 0.38, 0)],
  // Crisp mechanical magazine eject + seat + metallic slide rack (no synth sweep).
  reload: [
    h(3400, 1800, 0.022, 0.62, 0), s(1180, 920, 0.025, 0.32, 0),
    h(1600, 720, 0.045, 0.55, 0.13), s(210, 130, 0.05, 0.58, 0.13),
    h(4200, 2100, 0.032, 0.72, 0.31), h(3100, 1500, 0.036, 0.82, 0.39), s(1650, 1250, 0.022, 0.3, 0.39),
  ],
  ricochet: [s(2850, 920, 0.19, 0.65, 0), h(4400, 1400, 0.09, 0.48, 0), ...tap(1450)],
  explosion: [
    h(4200, 380, 0.18, 1.0, 0),
    s(72, 24, 0.65, 0.95, 0),
    h(340, 62, 1.45, 0.9, 0.02),
    h(980, 140, 1.1, 0.58, 0.06),
  ],
  // Rubber that gives way: a dry crack, and the air behind it.
  balloon_pop: [h(4600, 1500, 0.016, 1.1, 0), h(1500, 320, 0.075, 0.7, 0.002), s(310, 110, 0.06, 0.5, 0.001)],
  // A dozen pigeons going up: soft claps close upon each other that thin out as they get away. Kept low, or it hisses.
  pigeons: Array.from({ length: 34 }, (_, k) => {
    const t = 0.055 * k ** 0.93 + 0.021 * Math.sin(k * 12.9898), f = 760 + 260 * Math.sin(k * 7.3), v = (0.62 + 0.3 * Math.sin(k * 4.7)) * Math.exp(-k / 17);
    return [h(f, f * 0.55, 0.042, v, t), s(f * 0.3, f * 0.2, 0.034, v * 0.32, t)];
  }).flat(),
  indicator: [h(2800, 1600, 0.016, 0.52, 0), s(760, 620, 0.02, 0.32, 0)],
  handbrake: [0, 0.036, 0.072, 0.108, 0.144].flatMap((t) => [h(3200, 1700, 0.02, 0.65, t), s(980, 760, 0.022, 0.25, t)]),
  // Pneumatic air release + sliding track + muffled seal thump.
  bus_doors: [h(2800, 1100, 0.42, 0.72, 0), h(1400, 520, 0.78, 0.46, 0.15), ...hit(105, 0.18, 0.65, 0.82)],
  bus_kneel: [h(3100, 1300, 0.35, 0.82, 0), h(1600, 650, 0.92, 0.58, 0.08)],
  // BursaRay electric train: deep rail rumble, smooth electric traction hum, natural bogie clacks, air rush.
  metro_pass: [
    h(135, 165, 4.6, 0.85, 0),
    h(760, 480, 4.2, 0.50, 0.2),
    s(218, 178, 3.8, 0.11, 0.30),
    s(436, 356, 3.6, 0.055, 0.35),
    ...([0.55, 0.74, 1.38, 1.57, 2.21, 2.40, 3.04, 3.23].flatMap((t) => [
      h(980, 420, 0.085, 0.28, t),
      s(92, 56, 0.10, 0.26, t),
    ])),
  ],
  metro_doors: [h(2600, 1100, 0.32, 0.72, 0), h(1100, 480, 0.62, 0.45, 0.12), ...hit(112, 0.18, 0.68, 0.68)],
  // BursaRay two-tone polite door chime (G5 -> D5).
  metro_chime: [...bell(784, 0.44, 0), ...bell(587.3, 0.56, 0.24)],
  thunder_near: [h(155, 36, 4.8, 0.95, 0), s(52, 24, 2.2, 0.62, 0), h(460, 82, 2.8, 0.54, 0.14)],
  thunder_far: [h(92, 28, 4.6, 0.85, 0), h(165, 58, 3.8, 0.36, 0.24)],
  // Naturalistic acoustic birds & neighbourhood details (no harsh kazoo FM).
  dogs: [0, 0.34].flatMap((t) => [b(225, 132, 0.14, 0.75, t), h(560, 260, 0.13, 0.52, t)]),
  cats: [s(620, 860, 0.26, 0.42, 0), s(860, 510, 0.38, 0.46, 0.24), h(1800, 1100, 0.4, 0.12, 0.08)],
  sparrows: [
    s(3850, 4650, 0.055, 0.58, 0), s(4500, 3700, 0.05, 0.5, 0.068),
    s(4100, 4950, 0.06, 0.55, 0.22), s(4850, 3950, 0.055, 0.48, 0.295),
    s(3950, 4700, 0.052, 0.5, 0.51),
  ],
  doves: [
    s(460, 520, 0.28, 0.55, 0), s(520, 445, 0.32, 0.52, 0.26),
    s(480, 510, 0.16, 0.45, 0.72), s(510, 430, 0.42, 0.58, 0.88),
  ],
  seagulls: [s(1420, 1860, 0.16, 0.5, 0), s(1860, 1120, 0.34, 0.54, 0.14), h(2400, 1400, 0.36, 0.18, 0.08)],
  crows: [0, 0.44].flatMap((t) => [r(580, 430, 0.22, 0.46, t), h(1450, 920, 0.22, 0.42, t)]),
  playground: [h(1100, 560, 0.65, 0.42, 0), ...hit(175, 0.14, 0.55, 0.22), s(680, 820, 0.18, 0.16, 0.35), ...hit(195, 0.15, 0.5, 0.78)],
  tile: hit(820, 0.05, 0.62, 0),
  tavla: [...hit(560, 0.07, 0.75, 0), ...hit(740, 0.06, 0.68, 0.048), ...hit(920, 0.05, 0.52, 0.095)],
  tea_glass: bell(1680, 0.34),
  school_bell: [0, 0.28, 0.56].flatMap((t) => bell(740, 0.58, t)),
  simit_bell: [...bell(1180, 0.42, 0), ...bell(1180, 0.42, 0.21)],
  // Neighbours one hears without seeing them (occasions.js).
  scops_owl: [0, 2.7, 5.5].flatMap((t) => [s(1290, 1240, 0.24, 0.6, t), s(1240, 1225, 0.12, 0.2, t + 0.06)]),
  carpet_beat: [0, 0.52, 1.02, 1.56, 2.9, 3.4, 3.95].flatMap((t) => [h(230, 120, 0.13, 0.9, t), s(88, 62, 0.12, 0.5, t), h(620, 380, 0.05, 0.3, t)]),
  shutter_roll: [...Array.from({ length: 34 }, (_, i) => h(1500 - i * 12, 820, 0.045, 0.24 + 0.2 * ((i * 7) % 5) / 5, i * (0.036 + i * 0.0004))), ...hit(150, 0.16, 0.8, 1.7)],
  cutlery: [0, 0.19, 0.31, 0.92, 1.04, 1.7].flatMap((t, i) => [s(2350 + 240 * (i % 3), 2320 + 240 * (i % 3), 0.09, 0.3, t), h(2400, 1500, 0.012, 0.3, t)]),
  ball_bounce: [0, 0.62, 1.15, 1.6, 1.98, 2.3].flatMap((t, i) => [s(165, 105, 0.09, 0.8 - i * 0.1, t), h(540, 300, 0.05, 0.35 - i * 0.04, t)]),
  gutter_drip: [0, 0.71, 1.18, 2.02, 2.6, 3.41, 3.9].flatMap((t, i) => [s(1050 + 130 * (i % 4), 1500 + 130 * (i % 4), 0.05, 0.42, t), h(1500, 900, 0.02, 0.1, t)]),
  moped_far: [r(84, 116, 1.3, 0.5, 0), r(104, 90, 1.5, 0.5, 1.2)],
  // The gas bottle lorry: its few notes over a horn loudspeaker, two streets away. The tune is our own.
  gas_truck: [[523, 0], [659, 0.24], [784, 0.48], [659, 0.72], [880, 0.96], [784, 1.32], [587, 1.68], [698, 1.92], [659, 2.16], [523, 2.52]].flatMap(([f, t]) => [s(f, f, 0.42, 0.5, t), s(f * 2, f * 2, 0.3, 0.3, t), s(f * 3, f * 3, 0.16, 0.12, t)]),
  bicycle_bell: [...bell(2100, 0.25, 0), ...bell(2100, 0.3, 0.16)],
  // Two fingers in the mouth: up, a breath, and up and over.
  whistle: [s(1720, 2480, 0.17, 0.62, 0), s(2480, 2520, 0.07, 0.6, 0.15), s(1850, 2850, 0.2, 0.7, 0.34), s(2850, 2100, 0.26, 0.6, 0.53), h(2600, 2300, 0.4, 0.05, 0.34)],
  drill: [r(138, 165, 0.95, 0.48, 0), h(2600, 1950, 0.96, 0.75, 0)],
  hammer: [0, 0.38, 0.74].flatMap((t) => [...hit(210, 0.18, 0.95, t), h(2400, 1200, 0.06, 0.5, t)]),
  saw: [r(185, 255, 1.45, 0.42, 0), h(2900, 2100, 1.45, 0.78, 0)],
  cash: [0, 0.075, 0.125, 0.165].flatMap((t, i) => bell(2150 + i * 240, 0.14, t)),
  phone_ring: [0, 0.22, 0.88, 1.1].map((t) => s(660, 660, 0.16, 0.85, t)),
  phone_ring_2: [0, 0.46, 0.92].map((t) => s(784, 784, 0.24, 0.8, t)),
  phone_ring_3: [0, 0.14, 0.28, 0.92, 1.06, 1.2].map((t) => s(523, 523, 0.09, 0.85, t)),
  message: [...bell(1046, 0.16, 0), ...bell(1318, 0.22, 0.08)],
  camera: [...tap(640), h(2900, 1500, 0.055, 0.55, 0.045)],
  pickup: [...bell(988, 0.14, 0), ...bell(1318, 0.18, 0.06)],
  // Clean tactile UI (zero swoosh/whoosh).
  ui_click: tap(620),
  ui_back: tap(440),
  ui_move: tap(760),
  ui_ok: [...bell(880, 0.13, 0)],
  ui_error: [s(260, 220, 0.08, 0.6, 0), s(210, 185, 0.1, 0.55, 0.065)],
  ui_win: [...bell(784, 0.16, 0), ...bell(1046, 0.24, 0.09)],
  ui_lose: [s(330, 270, 0.12, 0.55, 0), s(260, 210, 0.16, 0.55, 0.1)],
  static: [h(2900, 1600, 0.13, 0.65, 0)],
};

const textures = {
  skid: [1100, 3200, 0.25],
  tyre_roll: [110, 620, 0.12], tyre_paved: [140, 860, 0.14],
  tyre_gravel: [340, 2600, 0.22], tyre_grass: [160, 1450, 0.16],
  tyre_snow: [140, 760, 0.2], tyre_tile: [190, 1150, 0.14], tyre_wet: [680, 4200, 0.18],
  rain: [950, 5600, 0.14], rain_heavy: [650, 6800, 0.18], rain_roof: [240, 1550, 0.24],
  wind: [130, 620, 0.34], lodos: [165, 1180, 0.52], fire: [220, 2800, 0.4],
  market: [340, 2400, 0.26], teahouse: [240, 1850, 0.22], yard: [120, 760, 0.16], road: [82, 420, 0.16],
  park: [190, 1280, 0.22], field: [210, 2200, 0.30], courtyard: [140, 860, 0.15],
  fountain: [340, 1750, 0.16],
  industry: [96, 720, 0.22], station: [145, 860, 0.18], night: [95, 360, 0.16],
  crickets: [3900, 5100, 0.4], refrigerator: [100, 340, 0.12],
  tractor_idle: [45, 720, 0.16], tractor_pull: [60, 1180, 0.20],
  helicopter: [42, 420, 0.45],
  // Rails under a carriage, for as long as it rolls.
  metro_roll: [70, 900, 0.2],
  siren: [620, 1480, 0.5], siren_yelp: [640, 1520, 0.5], siren_ambulance: [680, 1180, 0.72],
};

const alias = {
  thunder: 'thunder_near', construction: 'drill', market_murmur: 'market', fridge: 'refrigerator',
  simit_seller_bell: 'simit_bell', rain_light: 'rain', siren_police: 'siren', dice: 'tavla',
  checker: 'ui_click', tea: 'tea_glass', ...tones,
};

const sections = (t, d) => Math.min(1, t / 0.005, (d - t) / 0.008);
const family = (name) => /^(ui_|phone_ring|message|pickup|cash)/.test(name) ? 5 : /^(pistol|shotgun|siren|explosion|crash_big)/.test(name) ? 4 : 2;
// What the houses throw back, and what of it makes everything else step aside for a moment: [how much, seconds].
const LOUD = /^(pistol|shotgun|explosion|crash_|car_horn|horn_|thunder|glass|scrape|helicopter)/;
const PUSH = { pistol: [0.5, 0.16], pistol_far: [0.15, 0.1], shotgun: [0.6, 0.22], explosion: [0.72, 0.9], crash_big: [0.6, 0.45], crash_medium: [0.35, 0.25], thunder_near: [0.3, 1.2] };
const PEOPLE = /^(market|teahouse|playground)/;

function step(name, variant) {
  const f = { asphalt: 1350, paved: 1950, grass: 2650, gravel: 3600, snow: 1050, tile: 3200 }[name.slice(5)];
  const r = seeded(70 + variant * 129);
  const a = [...hit(105 + r() * 38, 0.11, 0.72), h(f, f * 0.52, 0.13, 0.78, 0.008)];
  if (['step_gravel', 'step_grass', 'step_snow'].includes(name)) {
    for (let i = 0; i < 12; i++) {
      a.push(h(f * (0.65 + r() * 0.85), f * 0.45, 0.018 + r() * 0.032, 0.18 + r() * 0.44, i * 0.012 + r() * 0.009));
    }
  }
  if (name === 'step_tile') a.push(h(2100, 1180, 0.075, 0.28, 0.025));
  return a;
}

function seam(a, n) {
  const end = a.length - n;
  for (let i = 0; i < n; i++) {
    const ph = (0.5 * Math.PI * i) / (n - 1);
    a[i] = a[end + i] * Math.cos(ph) + a[i] * Math.sin(ph);
  }
  return end;
}

// Trims AAC encoder priming/trailing padding and applies an equal-power crossfade loop.
function trimLoop(ctx, b) {
  const sr = b.sampleRate;
  const src = b.getChannelData(0);
  const trim = src.length > sr * 1.2 ? Math.round(sr * 0.06) : 0;
  const xf = Math.min(Math.round(sr * 0.16), Math.floor((src.length - trim * 2) * 0.2));
  const len = src.length - trim * 2 - xf;
  if (len <= sr * 0.25 || xf < 16) {
    const n = src.length > sr / 2 ? seam(src, Math.round(sr * 0.15)) : src.length;
    return { buffer: b, end: n / sr };
  }
  const out = ctx.createBuffer(1, len, sr);
  const dst = out.getChannelData(0);
  dst.set(src.subarray(trim, trim + len));
  const tail = trim + len;
  for (let i = 0; i < xf; i++) {
    const ph = (0.5 * Math.PI * i) / (xf - 1);
    dst[i] = src[tail + i] * Math.cos(ph) + dst[i] * Math.sin(ph);
  }
  return { buffer: out, end: len / sr };
}

// Synthesizes buffers at native AudioContext sample rate (no crude resampling).
function bake(ctx, name, variant) {
  const sr = ctx.sampleRate || 48000;
  const tex = textures[name];
  const layers = tex ? null : recipes[name] ?? step(name, variant);
  const alarm = name.startsWith('siren');
  const dur = tex ? alarm ? (name === 'siren' ? 3.22 : name === 'siren_yelp' ? 1.32 : 2.32) : 8.2 : Math.max(...layers.map(([t, d]) => t + d)) + 0.014;
  const data = new Float32Array(Math.ceil(dur * sr));
  const rnd = seeded([...name].reduce((n, c) => (n * 37 + c.charCodeAt(0)) | 0, variant + 1));
  if (tex) {
    const [lo, hi, motion] = tex;
    const loA = 1 - Math.exp(-TAU * lo / sr);
    const hiA = 1 - Math.exp(-TAU * hi / sr);
    let a = 0, b = 0, ph = 0, drip = 0, p0 = 0, p1 = 0, p2 = 0;
    // Resonator states for skid & market formants & crickets.
    let s1y1 = 0, s1y2 = 0, s2y1 = 0, s2y2 = 0, s3y1 = 0, s3y2 = 0;
    let m1 = 0, m2 = 0, m3 = 0, m4 = 0, m5 = 0, m6 = 0;
    let crPh1 = 0, crPh2 = 0, crPh3 = 0;
    // Precompute two-pole bandpass helper for natural resonances.
    const bpCoeff = (freq, Q) => {
      const w0 = TAU * freq / sr;
      const alpha = Math.sin(w0) / (2 * Q);
      const a0 = 1 + alpha;
      return { b0: alpha / a0, a1: (-2 * Math.cos(w0)) / a0, a2: (1 - alpha) / a0 };
    };
    const sk1 = bpCoeff(1180, 14), sk2 = bpCoeff(1680, 16), sk3 = bpCoeff(2420, 15);
    const mk1 = bpCoeff(520, 3.8), mk2 = bpCoeff(1180, 4.0), mk3 = bpCoeff(2250, 3.6), mkS = bpCoeff(3600, 2.4);
    const sirenBp1 = bpCoeff(1180, 2.4), sirenBp2 = bpCoeff(2250, 2.8);
    const dropBp = bpCoeff(2150, 2.6);
    const grassBp = bpCoeff(1850, 1.4);
    let srX1 = 0, srX2 = 0, srY1 = 0, srY2 = 0, sr2Y1 = 0, sr2Y2 = 0;
    let ms1 = 0, ms2 = 0, drY1 = 0, drY2 = 0, grY1 = 0, grY2 = 0;
    let bubPhase = 0, bubFreq = 700, bubEnv = 0;
    // Random speech-burst envelopes for diffuse market chatter (no periodic breathing).
    const voices = Array.from({ length: 18 }, (_, k) => ({
      rate: 0.85 + rnd() * 1.75,
      phase: rnd() * TAU,
      syll: 3.8 + rnd() * 4.8,
      band: k % 3,
    }));
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      const w = rnd() * 2 - 1;
      // Pinkish broadband bed (smoother than raw white noise).
      p0 = 0.997 * p0 + w * 0.029;
      p1 = 0.985 * p1 + w * 0.068;
      p2 = 0.950 * p2 + w * 0.145;
      const pink = p0 + p1 + p2 + w * 0.12;
      // Slow non-obvious natural breeze drift (incommensurate low frequencies).
      const drift = 0.5 + 0.22 * Math.sin(t * 0.77 + 0.4) + 0.16 * Math.sin(t * 1.31 + 2.1) + 0.12 * Math.sin(t * 2.19 + 4.3);

      if (alarm) {
        const x = name === 'siren' ? t / 3.1 : name === 'siren_yelp' ? t / 0.3 : t / 0.55;
        const amp = name !== 'siren_ambulance'
          ? 0.5 - 0.5 * Math.cos(TAU * x)
          : 0.5 + 0.5 * Math.tanh(7.5 * Math.sin(Math.PI * x));
        ph += TAU * (lo + (hi - lo) * amp) / sr;
        // PA roof horn speaker: asymmetric diaphragm saturation + twin megaphone nasal resonances.
        const core = Math.sin(ph) + 0.34 * Math.sin(2 * ph) + 0.26 * Math.sin(3 * ph) + 0.14 * Math.sin(4 * ph) + 0.08 * Math.sin(5 * ph);
        const raw = Math.tanh((core + 0.12 * core * core) * 1.35);
        const y1 = sirenBp1.b0 * (raw - srX2) - sirenBp1.a1 * srY1 - sirenBp1.a2 * srY2;
        const y2 = sirenBp2.b0 * (raw - srX2) - sirenBp2.a1 * sr2Y1 - sirenBp2.a2 * sr2Y2;
        srX2 = srX1; srX1 = raw; srY2 = srY1; srY1 = y1; sr2Y2 = sr2Y1; sr2Y1 = y2;
        data[i] = y1 * 0.62 + y2 * 0.36 + raw * 0.12;
        continue;
      }

      if (name === 'crickets') {
        // Real Mediterranean field crickets: 3 distinct distant insects with warm tonal pulse-trains.
        crPh1 += TAU * 4280 / sr;
        crPh2 += TAU * 4620 / sr;
        crPh3 += TAU * 3980 / sr;
        const chirp = (time, period, offset, pulses) => {
          const cyc = ((time + offset) % period);
          const slot = 0.045;
          const idx = Math.floor(cyc / slot);
          if (idx >= pulses) return 0;
          const u = (cyc - idx * slot) / slot;
          if (u > 0.62) return 0;
          return Math.sin(Math.PI * u / 0.62) ** 2;
        };
        const c1 = chirp(t, 0.78, 0.05, 4) * (0.92 * Math.sin(crPh1) + 0.08 * Math.sin(2 * crPh1)) * 0.85;
        const c2 = chirp(t, 1.07, 0.41, 3) * (0.93 * Math.sin(crPh2) + 0.07 * Math.sin(2 * crPh2)) * 0.58;
        const c3 = chirp(t, 1.39, 0.89, 4) * (0.95 * Math.sin(crPh3)) * 0.36;
        a += (pink - a) * (1 - Math.exp(-TAU * 380 / sr));
        data[i] = (c1 + c2 + c3) * 0.75 + a * 0.08;
        continue;
      }

      if (name === 'skid') {
        // Real rubber screech: 3 narrowband friction modes excited by gritty noise (no synth sine!).
        const exc = w * (0.65 + 0.35 * Math.sin(t * 23 + 2.5 * Math.sin(t * 5.7)));
        const y1 = sk1.b0 * exc - sk1.a1 * s1y1 - sk1.a2 * s1y2; s1y2 = s1y1; s1y1 = y1;
        const y2 = sk2.b0 * exc - sk2.a1 * s2y1 - sk2.a2 * s2y2; s2y2 = s2y1; s2y1 = y2;
        const y3 = sk3.b0 * exc - sk3.a1 * s3y1 - sk3.a2 * s3y2; s3y2 = s3y1; s3y1 = y3;
        a += (w - a) * hiA;
        b += (a - b) * loA;
        data[i] = y1 * 0.9 + y2 * 0.75 + y3 * 0.45 + (a - b) * 0.28;
        continue;
      }

      if (name === 'market' || name === 'teahouse') {
        // Diffuse bazaar or warm indoor tea-house murmur: vocal-formant bands without intelligible speech.
        const b1 = mk1.b0 * pink - mk1.a1 * m1 - mk1.a2 * m2; m2 = m1; m1 = b1;
        const b2 = mk2.b0 * pink - mk2.a1 * m3 - mk2.a2 * m4; m4 = m3; m3 = b2;
        const b3 = mk3.b0 * pink - mk3.a1 * m5 - mk3.a2 * m6; m6 = m5; m5 = b3;
        const bs = mkS.b0 * w - mkS.a1 * ms1 - mkS.a2 * ms2; ms2 = ms1; ms1 = bs;
        let e0 = 0.18, e1 = 0.26, e2 = 0.26;
        for (let k = 0; k < voices.length; k++) {
          const vc = voices[k];
          const gate = Math.max(0, Math.sin(t * vc.rate + vc.phase));
          const syll = 0.45 + 0.55 * Math.sin(t * vc.syll + vc.phase * 1.7);
          const lvl = gate * gate * syll * 0.17;
          if (vc.band === 0) e0 += lvl;
          else if (vc.band === 1) e1 += lvl;
          else e2 += lvl;
        }
        a += (pink - a) * hiA;
        b += (a - b) * loA;
        const warm = name === 'teahouse';
        data[i] = b1 * e0 * (warm ? 0.92 : 0.62) + b2 * e1 * (warm ? 1.05 : 1.28) + b3 * e2 * (warm ? 0.62 : 1.12) + bs * e2 * (warm ? 0.12 : 0.28) + (a - b) * (warm ? 0.22 : 0.14);
        continue;
      }

      if (name === 'tractor_idle' || name === 'tractor_pull') {
        const pull = name === 'tractor_pull';
        const fire = pull ? 24 : 11.5;
        const chug = Math.pow(Math.max(0, Math.sin(Math.PI * fire * t)), pull ? 2 : 3);
        a += (pink - a) * hiA;
        b += (a - b) * loA;
        const tone = Math.sin(TAU * (pull ? 72 : 38) * t) * 0.45 + Math.sin(TAU * (pull ? 144 : 76) * t) * 0.24;
        data[i] = (a - b) * (0.42 + 0.88 * chug) + tone * (0.55 + 0.45 * chug);
        continue;
      }

      if (name === 'fountain') {
        // Gentle mosque courtyard şadırvan: warm muffled water trickle + resonant stone-basin bubble plops.
        a += (pink - a) * hiA;
        b += (a - b) * loA;
        if (bubEnv < 0.025 && rnd() < 0.00082) {
          bubEnv = 0.50 + rnd() * 0.45;
          bubFreq = 480 + rnd() * 500;
          bubPhase = 0;
        }
        bubPhase += TAU * bubFreq / sr;
        bubFreq *= 1.00028;
        bubEnv *= 0.9964;
        const plop = Math.sin(bubPhase) * bubEnv * 0.36;
        data[i] = (a - b) * (0.66 + (drift - 0.5) * 0.16) + plop;
        continue;
      }

      if (name === 'field') {
        // Open Yaylacık hillside field: soft warm air + swaying dry-grass rustle gusts.
        a += (pink - a) * hiA;
        b += (a - b) * loA;
        const gr = grassBp.b0 * pink - grassBp.a1 * grY1 - grassBp.a2 * grY2; grY2 = grY1; grY1 = gr;
        const sway = Math.max(0, 0.35 + 0.65 * Math.sin(t * 0.53 + 0.7) * Math.sin(t * 0.29 + 1.4));
        data[i] = (a - b) * (0.55 + (drift - 0.5) * 0.25) + gr * (0.35 + 0.85 * sway);
        continue;
      }

      if (name === 'helicopter') {
        // Rhythmic main-rotor blade slap (~11.5 Hz) + deep turbine hum.
        const blade = Math.pow(Math.max(0, Math.sin(Math.PI * 11.5 * t)), 3);
        a += (pink - a) * hiA;
        b += (a - b) * loA;
        data[i] = (a - b) * (0.35 + 1.3 * blade) + 0.18 * Math.sin(TAU * 92 * t) + 0.08 * Math.sin(TAU * 184 * t);
        continue;
      }

      a += (pink - a) * hiA;
      b += (a - b) * loA;
      let v = (a - b) * (0.76 + (drift - 0.5) * motion);
      if (/^(rain|fire|tyre_gravel|tyre_snow|tyre_wet)/.test(name)) {
        const prob = name === 'rain_heavy' ? 0.015 : name === 'rain' ? 0.009 : 0.004;
        if (rnd() < prob) drip = (rnd() * 2 - 1) * (name === 'rain_roof' ? 1.25 : 0.85);
        drip *= name === 'rain_roof' ? 0.96 : 0.965;
        const dy = dropBp.b0 * drip - dropBp.a1 * drY1 - dropBp.a2 * drY2; drY2 = drY1; drY1 = dy;
        v += (name.startsWith('rain') ? dy * 1.45 + drip * 0.25 : drip * (0.35 + Math.abs(a) * 0.8));
      }
      if (name === 'refrigerator' || name === 'industry' || name === 'station') {
        v += 0.14 * Math.sin(TAU * 100 * t) + 0.03 * Math.sin(TAU * 150 * t);
      }
      data[i] = v;
    }
  } else {
    const held = /^(car_horn|horn_|phone_ring|metro_pass|saw|drill|moped_far)/.test(name);
    for (const [start, len, f, end, gain, type] of layers) {
      let a = 0, b = 0, ph = 0;
      let fx1 = 0, fx2 = 0, fy1 = 0, fy2 = 0;
      // Bell/horn formant filter for reed voices (1150 Hz resonant bell).
      const w0 = TAU * Math.min(2400, f * 2.6) / sr;
      const alpha = Math.sin(w0) / (2 * 1.4);
      const a0 = 1 + alpha;
      const rb0 = alpha / a0, ra1 = (-2 * Math.cos(w0)) / a0, ra2 = (1 - alpha) / a0;
      const n = Math.ceil(len * sr);
      const from = Math.round(start * sr);
      for (let j = 0; j < n; j++) {
        const t = j / sr;
        const x = t / len;
        const hz = f * (end / f) ** x;
        const env = sections(t, len) * (held ? 0.84 + 0.16 * Math.sin(Math.PI * x) : Math.exp(-4.2 * x));
        let v;
        if (type === 'noise') {
          a += (rnd() * 2 - 1 - a) * (1 - Math.exp(-TAU * Math.min(11500, hz * 1.95) / sr));
          b += (a - b) * (1 - Math.exp(-TAU * Math.max(20, hz * 0.42) / sr));
          v = (a - b) * 1.85;
        } else if (type === 'reed') {
          ph += TAU * hz / sr;
          // Rich brassy horn diaphragm wave (odd + even harmonics) through horn bell resonance.
          let raw = 0;
          for (let k = 1; k <= 7; k++) raw += Math.sin(k * ph) / (k ** 0.82);
          raw = Math.tanh(raw * 0.85);
          const res = rb0 * (raw - fx2) - ra1 * fy1 - ra2 * fy2;
          fx2 = fx1; fx1 = raw; fy2 = fy1; fy1 = res;
          v = raw * 0.45 + res * 0.95;
        } else if (type === 'body') {
          // Warm muffled animal vocal burst (dog bark / chest tone).
          ph += TAU * hz / sr;
          const raw = Math.sin(ph) + 0.45 * Math.sin(2 * ph) + 0.2 * Math.sin(3 * ph);
          a += (raw - a) * (1 - Math.exp(-TAU * 620 / sr));
          v = a * 0.9;
        } else {
          ph += TAU * hz / sr;
          v = type === 'fm' ? Math.sin(ph + (0.65 + (1 - x) * 0.85) * Math.sin(ph * 2)) : Math.sin(ph);
        }
        if (from + j < data.length) data[from + j] += v * env * gain;
      }
    }
  }
  const len = tex ? seam(data, Math.round(sr * (alarm ? 0.12 : 0.22))) : data.length;
  let sum = 0, peak = 0;
  for (let i = 0; i < len; i++) sum += data[i];
  const mean = sum / len;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(data[i] - mean));
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const scale = peak > 0 ? 0.76 / peak : 1;
  for (let i = 0; i < len; i++) out[i] = (data[i] - mean) * scale;
  return buf;
}

export function glide(param, value, now, dur = 0.04) {
  if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
  else {
    const v = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(v, now);
  }
  param.linearRampToValueAtTime(value, now + Math.max(0.005, dur));
}

// Balanced per-sound level trim: impactful shots/crashes, natural steps, clean UI, non-harsh sirens.
const level = {
  whoosh: 0.08, static: 0.16,
  pistol: 2.5, pistol_far: 1.3, shotgun: 2.3, explosion: 1.9, reload: 0.85, empty: 0.6, balloon_pop: 0.95, pigeons: 0.34,
  crash_small: 0.8, crash_medium: 1.15, crash_big: 1.6, glass: 0.8, scrape: 0.7,
  car_horn: 0.92, horn_van: 0.58, horn_bus: 0.64, horn_scooter: 0.44,
  siren: 0.4, siren_yelp: 0.36, siren_ambulance: 0.4, helicopter: 2.9,
  door_open: 0.62, door_close: 0.95, gear_shift: 0.3, dogs: 0.8, cats: 0.55, crows: 0.6, seagulls: 0.6, hammer: 0.6, drill: 0.34, saw: 0.34, phone_ring: 0.32, phone_ring_2: 0.32, phone_ring_3: 0.32, shutter_roll: 0.45, bicycle_bell: 0.4, whistle: 0.5, scops_owl: 0.55, gas_truck: 0.5,
  tyre_roll: 0.92, tyre_paved: 0.95, tyre_gravel: 0.95, tyre_wet: 0.95, skid: 2.3,
  punch: 0.72, punch_heavy: 0.85, body_hit: 0.68, bat_hit: 0.78, block: 0.62,
  metro_pass: 0.64, metro_roll: 0.95, metro_doors: 0.54, metro_chime: 0.42,
  thunder_near: 0.86, thunder_far: 0.62, cash: 0.48,
};

export class Audio {
  constructor(ctx = null) {
    this.ctx = ctx;
    this.voices = new Set();
    this.samples = new Map();
    this.synth = new Map();
    this.variants = new Map();
    this.lastStep = new Map();
    this.off = [];
    this.paused = !!G.paused;
    if (ctx) this.init();
    for (const [type, run] of Object.entries({
      settings: () => this.setVolumes(), pause: () => this.pause(true), resume: () => this.pause(false),
      talk: (e) => this.talk(e), start: () => this.theme(null),
      horn: ({ vehicle }) => this.play(vehicle?.id === 'bicycle' ? 'bicycle_bell' : 'car_horn', { vehicle, at: vehicle?.pos }),
      crash: ({ power, at, vehicle }) => this.play(power > 0.72 ? 'crash_big' : power > 0.32 ? 'crash_medium' : 'crash_small', { at: at ?? vehicle?.pos }),
      thunder: ({ delay = 0 } = {}) => setTimeout(() => this.play(delay < 1.3 ? 'thunder_near' : 'thunder_far'), delay * 1000),
    })) this.off.push(G.on(type, run));
    if (!ctx) {
      const gesture = () => { void this.unlock(); };
      this.gestures = [];
      for (const type of ['pointerdown', 'keydown', 'touchend']) {
        window.addEventListener(type, gesture, true);
        this.gestures.push(() => window.removeEventListener(type, gesture, true));
      }
      this.off.push(() => this.gestures.splice(0).forEach((off) => off()));
    }
    const visibility = () => this.sync();
    document.addEventListener('visibilitychange', visibility);
    this.off.push(() => document.removeEventListener('visibilitychange', visibility));
  }

  node(value = 1) {
    const n = this.ctx.createGain();
    n.gain.value = value;
    return n;
  }

  init() {
    const ctx = this.ctx;
    this.master = this.node();
    this.gate = this.node(this.paused || document.hidden ? 0 : 1);
    this.mix = this.node();
    // Generous clean headroom with transparent compression (no hard waveshaper clipping).
    this.headroom = this.node(0.62);
    this.buses = {};
    // Everything but music, radio and the menu can step aside for a shot or a crash.
    this.aside = this.node();
    this.aside.connect(this.master);
    for (const name of ['music', 'radio', 'sfx', 'voices', 'ambience', 'engine']) {
      this.buses[name] = this.node();
      this.buses[name].connect(['ambience', 'engine', 'voices'].includes(name) ? this.aside : this.master);
    }
    // What the surroundings answer (space.js): `live` for everyday sounds, `loud` for what rings through the street.
    this.wet = this.node();
    this.wet.connect(this.buses.sfx);
    this.space = new Space(this);
    this.live = this.node(0.22);
    this.loud = this.node(0.85);
    this.live.connect(this.space.input);
    this.loud.connect(this.space.input);
    this.buses.ui = this.node();
    this.menuGate = this.node(document.hidden ? 0 : 1);
    this.buses.ui.connect(this.menuGate).connect(this.mix);
    this.duck = { music: this.node(), radio: this.node() };
    for (const name of Object.keys(this.duck)) this.duck[name].connect(this.buses[name]);
    const highpass = (hz) => {
      const n = ctx.createBiquadFilter();
      n.type = 'highpass';
      n.frequency.value = hz;
      n.Q.value = 0.707;
      return n;
    };
    // Glue first: slow, two to one, so that a shot keeps its edge. Then a wall for peaks, and a soft ceiling behind it.
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -20;
    this.comp.knee.value = 14;
    this.comp.ratio.value = 1.8;
    this.comp.attack.value = 0.018;
    this.comp.release.value = 0.24;
    this.wallComp = ctx.createDynamicsCompressor();
    this.wallComp.threshold.value = -7;
    this.wallComp.knee.value = 3;
    this.wallComp.ratio.value = 16;
    this.wallComp.attack.value = 0.0015;
    this.wallComp.release.value = 0.11;
    this.guard = ctx.createWaveShaper();
    this.guard.oversample = '2x';
    this.guard.curve = Float32Array.from({ length: 8193 }, (_, i) => {
      const x = i / 4096 - 1;
      const a = Math.abs(x);
      return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.18 * Math.tanh((a - 0.7) / 0.18));
    });
    this.master.connect(this.gate).connect(this.mix);
    const trimmed = this.mix.connect(highpass(24)).connect(this.headroom);
    // A telephone cannot play an engine's lowest tones: it gets their overtones instead, and no bass to rattle with.
    this.full = this.node(1);
    this.small = this.node(0);
    trimmed.connect(this.full).connect(this.comp);
    const thin = highpass(190), under = ctx.createBiquadFilter(), over = ctx.createWaveShaper(), band = ctx.createBiquadFilter(), top = highpass(170);
    under.type = band.type = 'lowpass';
    under.frequency.value = 170;
    band.frequency.value = 900;
    over.curve = Float32Array.from({ length: 1025 }, (_, i) => { const x = i / 512 - 1; return Math.tanh(3.2 * x) * 0.55 + (Math.abs(x) - 0.25) * 0.35; });
    over.oversample = '2x';
    this.trimmed = trimmed;
    this.small.connect(thin).connect(this.comp);
    this.small.connect(under).connect(over).connect(band).connect(top).connect(this.comp);
    this.comp.connect(this.wallComp).connect(this.guard).connect(this.node(0.94)).connect(ctx.destination);
    this.music = this.makeMusic(this.duck.music);
    this.radio = new Radio(this);
    this.engines = new Engines(this);
    this.ambience = new Ambience(this);
    this.streetMusic = new StreetMusic(this);
    this.duckUntil = 0;
    this.ducking = false;
    this.setVolumes(true);
  }

  makeMusic(dest) {
    return new Music(this.ctx, dest);
  }

  /** The two worklets: the band and the engines. The game sounds without them, too, only plainer. */
  ready() {
    return this.worklets ??= Promise.all([loadBand(this.ctx), this.engines.load()]);
  }

  load() {
    return this.loading ??= (async () => {
      const res = await fetch(new URL('index.json', bank));
      if (!res.ok) throw new Error(`SFX index: ${res.status}`);
      const rows = await res.json();
      const byName = new Map();
      const jobs = rows.filter((r) => r.license === 'CC0' && /^[\w-]+\.m4a$/.test(r.file));
      // What everybody hears in the first minute comes first; thunder can wait.
      const first = /^(ui_|step_|door_|car_door|road|sparrows|tyre_roll|wind|punch|crash_)/;
      jobs.sort((a, b) => first.test(b.file) - first.test(a.file));
      let next = 0;
      await Promise.all(Array.from({ length: 5 }, async () => {
        while (next < jobs.length) {
          const r = jobs[next++];
          try {
            const res = await fetch(new URL(r.file, bank));
            if (!res.ok) throw new Error(`${r.file}: ${res.status}`);
            const b = await this.ctx.decodeAudioData(await res.arrayBuffer());
            const entry = r.loop ? trimLoop(this.ctx, b) : { buffer: b, end: b.length / b.sampleRate };
            if (!byName.has(r.name)) byName.set(r.name, []);
            byName.get(r.name).push({ ...entry, file: r.file });
            // Heard as soon as it is here, not when the last of them has come.
            this.samples.set(r.name, byName.get(r.name).sort((x, y) => x.file.localeCompare(y.file)));
          } catch (err) {
            console.warn(err);
          }
        }
      }));
      return this.samples;
    })();
  }

  async unlock() {
    if (this.disposed) return false;
    if (this.unlocked) return true;
    if (!this.ctx) {
      const Context = window.AudioContext ?? window.webkitAudioContext;
      if (!Context) return false;
      this.ctx = new Context({ latencyHint: 0.03 });
      this.init();
    }
    const ctx = this.ctx;
    try {
      if (ctx.resume && ctx.state !== 'running' && !document.hidden) await ctx.resume();
    } catch { return false; }
    if (document.hidden || this.disposed) return false;
    this.unlocked = true;
    this.gestures?.splice(0).forEach((off) => off());
    void this.ready();
    void this.load().catch((err) => console.warn(err));
    // A phone call or another app takes the sound away on iOS; the next touch brings it back.
    ctx.onstatechange = () => {
      if (ctx.state === 'running' || ctx.state === 'closed' || this.paused || document.hidden) return;
      void ctx.resume().catch(() => {});
      const again = () => { if (!this.paused && ctx.state !== 'closed') void ctx.resume().catch(() => {}); };
      for (const type of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(type, again, { capture: true, once: true });
    };
    if (this.nextTheme !== undefined) this.music.theme(this.nextTheme);
    this.sync();
    return true;
  }

  setVolumes(instant = false) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    // Natural perceptual volume curve (1.45 decade slope instead of overly quiet 2.1).
    const curve = (x) => x <= 0 ? 0 : 10 ** ((Math.min(x, 1) - 1) * 1.45);
    const master = curve(G.settings?.master ?? 1);
    const sfx = curve(G.settings?.sfx ?? 0.78);
    // Keep music & radio slightly below SFX/voices so music never buries gameplay or speech.
    const busTrim = { master: 1, sfx: 1.05, voices: 1.05, ambience: 1.05, engine: 1.05, ui: 0.75, music: 1.5, radio: 2.1 };
    for (const [name, node] of Object.entries({ master: this.master, ...this.buses })) {
      const base = name === 'ui' ? master * sfx : name === 'master' ? master : curve(G.settings?.[name] ?? 0.78);
      const v = base * (busTrim[name] ?? 1);
      if (instant === true) node.gain.value = v;
      else glide(node.gain, v, t, 0.065);
    }
    const small = this.smallSpeaker() ? 1 : 0;
    if (small && !this.phone) this.trimmed.connect(this.small); // Three filters and a shaper that nobody else has to pay for.
    this.phone ||= !!small;
    for (const [node, v] of [[this.full, 1 - small], [this.small, small * 0.62]]) {
      if (instant === true) node.gain.value = v;
      else glide(node.gain, v, t, 0.1);
    }
  }

  /** Left to itself: a touch screen the size of a hand plays through a speaker the size of a fingernail. */
  smallSpeaker() {
    const want = G.settings?.speaker ?? 'auto';
    if (want !== 'auto') return want === 'phone';
    return !!globalThis.matchMedia?.('(pointer: coarse)').matches && Math.min(globalThis.screen?.width ?? 9999, globalThis.screen?.height ?? 9999) < 520;
  }

  /** Room for something loud: city, engines and people step back for a moment, music and radio a little less. */
  push(deep, seconds) {
    const t = this.ctx.currentTime;
    if (t < (this.pushed ?? 0) && deep <= (this.pushDeep ?? 0)) return;
    this.pushed = t + seconds;
    this.pushDeep = deep;
    const step = (p, v, back) => { p.cancelScheduledValues(t); p.setTargetAtTime(v, t, 0.012); p.setTargetAtTime(back, t + seconds, 0.22); };
    step(this.aside.gain, 1 - deep, 1);
  }

  sync() {
    if (!this.gate) return;
    const ctx = this.ctx;
    const hidden = document.hidden;
    const sleeping = this.paused || hidden;
    clearTimeout(this.sleep);
    glide(this.gate.gain, sleeping ? 0 : 1, ctx.currentTime, 0.026);
    glide(this.menuGate.gain, hidden ? 0 : 1, ctx.currentTime, 0.018);
    if (!ctx.close || !ctx.suspend || !ctx.resume || ctx.state === 'closed') return;
    if (sleeping) {
      const hasUi = !hidden && [...this.voices].some((v) => v.ui && v.active);
      const tail = !hidden ? Math.max(0, (this.uiUntil ?? 0) - performance.now()) : 0;
      if (hasUi || tail) {
        void ctx.resume().catch(() => {});
        if (hasUi) return;
      }
      this.sleep = setTimeout(() => {
        if ((this.paused || document.hidden) && ctx.state === 'running' && (document.hidden || ![...this.voices].some((v) => v.ui && v.active))) {
          void ctx.suspend().catch(() => {});
        }
      }, Math.max(48, tail));
    } else void ctx.resume().catch(() => {});
  }

  pause(paused) {
    this.paused = paused;
    this.sync();
  }

  /** Somebody speaks: music and radio step back, as far as it matters. */
  talk(e) {
    if (!this.duck) return;
    const seconds = clamp(e?.seconds ?? (e?.text ? 1.15 + e.text.length * 0.055 : 3), 0.7, 15);
    const t = this.ctx.currentTime;
    const at = e?.who?.pos, me = G.player?.pos;
    const story = !e?.who || e.who === G.player || !!G.missions?.active;
    const deep = stepBack({ story, distance: at && me ? Math.hypot(at.x - me.x, at.z - me.z) : 0 });
    if (deep === 1) return;
    if (this.ducking && t < this.duckUntil && deep > this.duckDeep) return;
    this.duckUntil = Math.max(this.duckUntil, t + seconds);
    this.duckDeep = deep;
    this.ducking = true;
    for (const n of Object.values(this.duck)) glide(n.gain, deep, t, 0.085);
  }

  theme(name) {
    this.nextTheme = name;
    this.music?.theme(name);
  }

  ui(name) {
    if (document.hidden) return stopless;
    const v = this.play(tones[name] ?? name, { bus: 'ui', loop: false, volume: name === 'move' ? 0.36 : 0.62, priority: 6 });
    if (v.active && this.paused && this.ctx.close) {
      this.uiUntil = Math.max(this.uiUntil ?? 0, performance.now() + 1000 * (v.end - this.ctx.currentTime) + 50);
      this.sync();
    }
    return v;
  }

  inCabin() {
    if (G.transit?.ride?.inside) return true;
    const v = G.player?.vehicle;
    if (!v || v.bike) return false;
    if (G.cam) return !!G.cam.within;
    return true;
  }

  spatial(at) {
    const pos = G.player?.pos;
    if (!at || !pos) return { d: 0, pan: 0, gain: 1, cut: 21000 };
    const dx = at.x - pos.x;
    const dz = at.z - pos.z;
    const d = Math.hypot(dx, (at.y ?? pos.y ?? 0) - (pos.y ?? 0), dz);
    let h = G.cam?.yaw ?? G.player.heading ?? 0;
    if (G.cam?.still && G.cam?.camera?.matrixWorld?.elements) {
      // During fixed/cutscene shots, pan against the actual camera forward vector on screen.
      const e = G.cam.camera.matrixWorld.elements;
      h = Math.atan2(-e[8], -e[10]);
    }
    return {
      d,
      pan: clamp((-Math.cos(h) * dx + Math.sin(h) * dz) / Math.max(2, d), -1, 1),
      gain: fall(d),
      cut: 520 + 16200 / (1 + (d / 16) ** 1.55),
    };
  }

  voice(o, make) {
    if (!this.buses || this.disposed) return stopless;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const at = o.at ?? null;
    const priority = o.priority ?? 2;
    const score = (p, loc) => p - Math.min(this.spatial(loc).d, 200) / 23;
    let start = now + 0.006;
    let taken = null;
    if (this.voices.size >= cap) {
      let low = Infinity;
      for (const v of this.voices) {
        if (v.swap) continue;
        const weight = v.stopping ? -Infinity : score(v.priority, v.at);
        if (weight < low) { taken = v; low = weight; }
      }
      if (!taken || low > score(priority, at)) return stopless;
      taken.stop(fade);
      taken.swap = true;
      start = Math.max(start, taken.end + 0.001);
    }
    const g = this.node(0);
    const vol = this.node(o.volume ?? 1);
    const distance = this.node();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.5;
    const pan = ctx.createStereoPanner();
    const bus = o.bus === 'radio' ? this.duck.radio : this.buses[o.bus ?? o.group] ?? this.buses.sfx;
    g.connect(vol).connect(distance).connect(lp).connect(pan).connect(bus);
    // Beds and the menu have no place in the street; everything else gets its answer from the houses.
    if (o.loud || (o.bus !== 'ui' && o.bus !== 'radio' && o.group !== 'ambience' && o.bus !== 'ambience')) pan.connect(o.loud ? this.loud : this.live);
    const nodes = [g, vol, distance, lp, pan];
    const v = { at, priority, atTime: start, end: Infinity, active: true, stopping: false, swap: false, ui: o.bus === 'ui', near: !at || o.near };
    const position = (instant) => {
      const p = this.spatial(v.at);
      const t = ctx.currentTime;
      const muffled = !!v.at && !o.inside && this.inCabin();
      const ownVeh = muffled && o.vehicle && o.vehicle === G.player?.vehicle;
      const cabGain = muffled ? (ownVeh ? 0.46 : 0.36) : 1;
      const cabCut = muffled ? (ownVeh ? 1350 : 1050) : 22000;
      const heard = this.space.through(v, p.gain * cabGain, Math.min(p.cut, o.cut ?? 22000, cabCut));
      const gain = heard.gain;
      const cut = clamp(heard.cut, 80, 22000);
      if (instant) {
        distance.gain.value = gain;
        lp.frequency.value = cut;
        pan.pan.value = p.pan;
      } else {
        // Exponential smoothing avoids Chromium BiquadFilterNode instability on rapid cancelAndHoldAtTime updates.
        distance.gain.setTargetAtTime(gain, t, 0.035);
        lp.frequency.setTargetAtTime(cut, t, 0.035);
        pan.pan.setTargetAtTime(p.pan, t, 0.035);
      }
    };
    v.position = position;
    // A short sound is over before the feelers reach it: ask at once.
    if (at && !o.near && !o.loop) v.wall = this.space.shut(at);
    v.set = (x = {}) => {
      if (!v.active || v.stopping) return;
      const moved = v.at !== x.at && x.at !== undefined;
      if (x.at !== undefined) v.at = x.at;
      if (x.cut !== undefined) o.cut = x.cut;
      if (moved || x.cut !== undefined) position(false);
      if (x.volume !== undefined) glide(vol.gain, x.volume, ctx.currentTime, x.fade ?? 0.08);
      if (x.rate !== undefined && v.rate) glide(v.rate, clamp(x.rate, 0.3, 3), ctx.currentTime, 0.09);
    };
    position(true);
    const made = make(g, start);
    nodes.push(...made.nodes);
    v.rate = made.rate;
    v.detail = made.detail;
    const length = made.duration ?? Infinity;
    v.end = start + length;
    const attack = Math.min(Math.max(0.005, o.attack ?? fade), Math.max(0.005, length * 0.45));
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(1, start + attack);
    if (Number.isFinite(length)) {
      g.gain.setValueAtTime(1, Math.max(start + attack, v.end - fade));
      g.gain.linearRampToValueAtTime(0, v.end);
    }
    v.stop = (sec = fade) => {
      if (!v.active || v.stopping) return;
      v.stopping = true;
      const t = ctx.currentTime;
      const end = t + Math.max(0.005, sec);
      if (t < start) {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(0, t);
      } else if (end < v.end) glide(g.gain, 0, t, sec);
      v.end = Math.min(end, v.end);
      for (const src of made.sources) src.stop(v.end);
    };
    let count = made.sources.length;
    const slot = taken?.slot ?? { live: null, next: null };
    v.slot = slot;
    if (taken) slot.next = v;
    else { slot.live = v; this.voices.add(v); }
    for (const src of made.sources) src.onended = () => {
      if (--count) return;
      v.active = false;
      for (const node of nodes) node.disconnect();
      if (slot.next === v) {
        slot.next = null;
        if (slot.live) slot.live.swap = false;
      } else if (slot.live === v) {
        this.voices.delete(v);
        slot.live = slot.next;
        slot.next = null;
        if (slot.live?.active) this.voices.add(slot.live);
      }
      if (v.ui && this.paused) this.sync();
    };
    return v;
  }

  play(name, o = {}) {
    if (!this.ctx || !this.buses || this.disposed) return stopless;
    if (name === 'car_horn') {
      const kind = o.class ?? engineClass(o.vehicle ?? G.player?.vehicle);
      if (['bus', 'truck', 'heavy'].includes(kind)) name = 'horn_bus';
      else if (['van', 'diesel', 'minibus'].includes(kind)) name = 'horn_van';
      else if (['scooter', 'scooter2', 'scooter4', 'motor', 'motorbike'].includes(kind)) name = 'horn_scooter';
    } else if (name === 'siren' && (o.pattern === 'ambulance' || o.vehicle?.id === 'ambulans')) name = 'siren_ambulance';
    else if (name === 'rain') name = o.roof ? 'rain_roof' : o.heavy ? 'rain_heavy' : name;
    else if (name === 'tyre_roll') {
      if (o.wet) name = 'tyre_wet';
      else if (['gravel', 'grass', 'snow'].includes(o.surface)) {
        name = this.samples.get('tyre_gravel')?.length ? 'tyre_gravel' : (textures[`tyre_${o.surface}`] ? `tyre_${o.surface}` : name);
      } else if (o.surface && o.surface !== 'asphalt') {
        name = this.samples.get(`tyre_${o.surface}`)?.length
          ? `tyre_${o.surface}`
          : (this.samples.get('tyre_roll')?.length ? 'tyre_roll' : (textures[`tyre_${o.surface}`] ? `tyre_${o.surface}` : name));
      }
    }
    else if (name === 'phone_ring' && [2, 3].includes(o.variant)) name += `_${o.variant}`;
    if (Object.hasOwn(alias, name)) name = alias[name];
    const walking = surfaces.some((s) => name === `step_${s}`);
    if (!walking && !Object.hasOwn(recipes, name) && !Object.hasOwn(textures, name)) return stopless;
    const samples = this.samples.get(name);
    const n = this.variants.get(name) ?? 0;
    this.variants.set(name, n + 1);
    let i;
    if (o.stepVariant !== undefined) {
      i = o.stepVariant % (walking ? 4 : samples?.length ?? 1);
    } else if (walking) {
      // Non-repeating shuffled step variant so running never sounds like a pitch staircase.
      const prev = this.lastStep.get(name) ?? -1;
      const cand = Math.floor(Math.random() * 4);
      i = cand === prev ? (cand + 1 + Math.floor(Math.random() * 3)) % 4 : cand;
      this.lastStep.set(name, i);
    } else {
      i = n % (samples?.length ?? 1);
    }
    const baseRate = walking
      ? (o.stepVariant !== undefined ? stepRates[i] : stepRates[i] * (0.965 + Math.random() * 0.07))
      : 1;
    const rate = clamp((o.rate ?? 1) * baseRate, 0.3, 3);
    const loop = o.loop ?? !!textures[name];
    const at = !loop && o.at ? { x: o.at.x, y: o.at.y, z: o.at.z } : o.at;
    const stepVol = walking ? 0.5 * (o.stepVariant !== undefined ? 1 : 0.92 + Math.random() * 0.16) : 0.62;
    const volume = (o.volume ?? 1) * (level[name] ?? stepVol);
    const cut = o.cut ?? (name === 'step_asphalt' ? 4200 : name === 'step_grass' ? 5200 : undefined);
    if (PUSH[name] && !o.bus) this.push(PUSH[name][0] * clamp((o.volume ?? 1) * (at ? this.spatial(at).gain : 1), 0, 1), PUSH[name][1]);
    const group = o.group ?? (PEOPLE.test(name) ? 'voices' : undefined);
    return this.voice({ ...o, at, volume, cut, group, loud: o.loud ?? LOUD.test(name), priority: o.priority ?? family(name) }, (input, at) => {
      const ctx = this.ctx;
      const key = `${name}:${i}`;
      let asset = samples?.[i];
      if (!asset) {
        if (!this.synth.has(key)) this.synth.set(key, bake(ctx, name, i));
        const buffer = this.synth.get(key);
        asset = { buffer, end: buffer.duration };
      }
      const src = ctx.createBufferSource();
      src.buffer = asset.buffer;
      src.loop = loop;
      src.loopEnd = asset.end;
      src.playbackRate.value = rate;
      src.connect(input);
      const startOffset = loop && o.offset
        ? (typeof o.offset === 'number' ? (((o.offset % 1) + 1) % 1) * asset.end : (n * 0.731) % asset.end)
        : 0;
      src.start(at, startOffset);
      const duration = loop ? Infinity : asset.end / rate;
      if (!loop) src.stop(at + duration);
      const nodes = [src], sources = [src];
      // Add subtle low-end chassis thump / blast weight behind AAC crash & explosion samples.
      if (!loop && samples?.[i] && ['crash_medium', 'crash_big', 'explosion', 'pistol'].includes(name)) {
        const sub = ctx.createOscillator();
        const sg = this.node(0);
        const big = name === 'explosion' ? 0.75 : name === 'crash_big' ? 0.65 : 0.42; // a crash or the shot of a pistol
        const len = name === 'explosion' ? 0.55 : name === 'crash_big' ? 0.35 : name === 'pistol' ? 0.12 : 0.22;
        sub.type = 'sine';
        sub.frequency.setValueAtTime(name === 'explosion' ? 78 : 96, at);
        sub.frequency.exponentialRampToValueAtTime(28, at + len);
        sg.gain.setValueAtTime(0.0001, at);
        sg.gain.linearRampToValueAtTime(big, at + 0.008);
        sg.gain.exponentialRampToValueAtTime(0.0001, at + len);
        sub.connect(sg).connect(input);
        sub.start(at);
        sub.stop(at + len + 0.02);
        nodes.push(sub, sg);
        sources.push(sub);
      }
      return { nodes, sources, duration: !loop && name === 'explosion' ? Math.max(duration, 0.58) : duration, rate: loop ? src.playbackRate : null };
    });
  }

  update(dt) {
    if (!this.buses || this.disposed) return;
    if (this.paused !== !!G.paused) this.pause(!!G.paused);
    if (this.paused || document.hidden) return;
    const t = this.ctx.currentTime;
    if (this.ducking && t >= this.duckUntil) {
      this.ducking = false;
      for (const n of Object.values(this.duck)) glide(n.gain, 1, t, 0.42);
    }
    this.space.update(dt, this.voices);
    this.engines.update(dt);
    this.ambience.update(dt, this.engines.near);
    this.radio.update(dt);
    this.streetMusic.update(dt);
    this.music.tick();
    for (const v of this.voices) {
      if (v.at && !v.stopping) v.position(false);
      if (v.slot.next?.at && !v.slot.next.stopping) v.slot.next.position(false);
    }
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.sleep);
    for (const off of this.off.splice(0)) off();
    for (const v of this.voices) { v.stop(); v.slot.next?.stop(); }
    this.music?.theme(null);
    this.radio?.dispose();
    if (this.ctx?.close) {
      this.pause(true);
      clearTimeout(this.sleep);
      const ctx = this.ctx;
      setTimeout(() => { if (ctx.state !== 'closed') void ctx.close().catch(() => {}); }, 40);
    }
  }
}
