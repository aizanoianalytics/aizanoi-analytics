// The journey: eight legs from the stork village on Uluabat to the Nile.
// x is across the route, s is along it. Distances are game metres.
export const LEGS = Object.freeze([
  {
    id: 'uluabat',
    seed: 1107,
    daylight: 420,
    dawn: 0.1,
    flock: 4,
    segments: [{ biome: 'gol', len: 3900 }],
    features: [
      { type: 'lake', x: 330, s: 1500, rx: 430, rs: 620 },
      { type: 'pad', x: 0, s: -40, r: 90, h: 12 },
      { type: 'pad', x: 0, s: 3900, r: 120, h: 16 },
    ],
    marks: [
      { kind: 'village', x: 0, s: -10, seed: 3, nests: true },
      { kind: 'village', x: 0, s: 3910, seed: 8, nests: true },
      { kind: 'boats', x: 330, s: 1400 },
    ],
    wind: [1.5, -1],
    start: [0, 40, 125],
    thermals: { gap: 620, strength: 12, radius: 105, top: 330, wide: 260 },
    groups: 0.75,
    tiles: [
      [-160, 1000, 150],
      [330, 1600, 60],
      [150, 3050, 210],
    ],
  },
  {
    id: 'uludag',
    seed: 2214,
    daylight: 460,
    dawn: 0.12,
    flock: 8,
    segments: [
      { biome: 'gol', len: 700 },
      { biome: 'dag', len: 3700 },
    ],
    features: [{ type: 'pad', x: 0, s: 4400, r: 120, h: 60 }],
    marks: [
      { kind: 'village', x: 0, s: 4405, seed: 14 },
      { kind: 'minaret', x: -240, s: 520 },
    ],
    wind: [2, -8.5],
    start: [0, 0, 230],
    thermals: { gap: 780, strength: 11.5, radius: 95, top: 470, wide: 380 },
    groups: 0.6,
    ribbons: 1,
    tiles: [
      [-300, 1500, 165],
      [260, 2500, 420],
      [0, 3500, 240],
    ],
  },
  {
    id: 'aizanoi',
    seed: 3225,
    daylight: 400,
    dawn: 0.2,
    flock: 10,
    segments: [
      { biome: 'dag', len: 500 },
      { biome: 'ova', len: 4300 },
    ],
    features: [
      { type: 'river', x: 40, from: 1100, to: 5200, wave: 420, sway: 130, width: 22 },
      { type: 'pad', x: -290, s: 4800, r: 110, h: 20 },
      { type: 'pad', x: -430, s: 4330, r: 105, h: 18 },
    ],
    marks: [
      { kind: 'temple', x: -290, s: 4800 },
      { kind: 'stadium', x: -430, s: 4330 },
      { kind: 'bridge', x: 40, s: 3500, onRiver: 0 },
      { kind: 'village', x: 380, s: 2300, seed: 21 },
    ],
    goal: [-290, 4800],
    wind: [3, 1],
    start: [0, 0, 190],
    thermals: { gap: 820, strength: 9.5, radius: 92, top: 360, wide: 420 },
    groups: 0.7,
    ribbons: 1,
    tiles: [
      [40, 1900, 34],
      [-420, 3000, 300],
      [40, 3500, 26],
    ],
  },
  {
    id: 'frig',
    seed: 4242,
    daylight: 470,
    dawn: 0.15,
    flock: 12,
    segments: [
      { biome: 'ova', len: 600 },
      { biome: 'frig', len: 4300 },
    ],
    features: [
      { type: 'pad', x: 0, s: 4900, r: 110, h: 14 },
      { type: 'pad', x: 210, s: 2500, r: 90, h: 20 },
    ],
    marks: [
      { kind: 'midas', x: 210, s: 2500 },
      { kind: 'chimneys', x: -200, s: 1700, seed: 5 },
      { kind: 'chimneys', x: 160, s: 3700, seed: 9 },
      { kind: 'village', x: 0, s: 4905, seed: 31 },
    ],
    wind: [6, -4],
    start: [0, 0, 190],
    thermals: { gap: 900, strength: 10.5, radius: 78, top: 390, wide: 440 },
    groups: 0.8,
    eagles: 3,
    ribbons: 1,
    tiles: [
      [-200, 1700, 90],
      [210, 2560, 70],
      [-330, 3900, 260],
    ],
  },
  {
    id: 'tuzgolu',
    seed: 5303,
    daylight: 480,
    dawn: 0.2,
    flock: 14,
    segments: [
      { biome: 'ova', len: 900 },
      { biome: 'tuz', len: 4400 },
    ],
    features: [
      { type: 'pad', x: 60, s: 900, r: 120, h: 14 },
      { type: 'pad', x: 0, s: 5300, r: 130, h: 10 },
    ],
    marks: [
      { kind: 'caravanserai', x: 60, s: 900 },
      { kind: 'camels', x: 260, s: 1500 },
      { kind: 'caravanserai', x: 0, s: 5300 },
    ],
    wind: [-3, 2],
    start: [0, 0, 180],
    thermals: { gap: 760, strength: 12, radius: 80, top: 430, wide: 720 },
    groups: 0.6,
    devils: 5,
    ribbons: 2,
    tiles: [
      [0, 2100, 24],
      [-480, 3100, 330],
      [380, 4300, 180],
    ],
  },
  {
    id: 'toros',
    seed: 6411,
    daylight: 560,
    dawn: 0.18,
    flock: 16,
    segments: [
      { biome: 'ova', len: 500 },
      { biome: 'toros', len: 4700 },
      { biome: 'gol', len: 400 },
    ],
    features: [{ type: 'pad', x: 0, s: 5500, r: 130, h: 20 }],
    marks: [
      { kind: 'castle', x: 0, s: 5500, seed: 4 },
      { kind: 'minaret', x: 120, s: 420 },
    ],
    wind: [7, -3],
    start: [0, 0, 220],
    thermals: { gap: 880, strength: 13, radius: 84, top: 540, wide: 300 },
    groups: 0.9,
    eagles: 2,
    storms: 3,
    ribbons: 1,
    tiles: [
      [260, 1600, 330],
      [-330, 2900, 420],
      [-100, 4300, 160],
    ],
  },
  {
    id: 'korfez',
    seed: 7509,
    daylight: 530,
    dawn: 0.2,
    flock: 18,
    segments: [
      { biome: 'gol', len: 500 },
      { biome: 'deniz', len: 4600 },
      { biome: 'gol', len: 500 },
    ],
    features: [
      { type: 'pad', x: 0, s: 5600, r: 130, h: 16 },
      { type: 'pad', x: 300, s: 2500, r: 60, h: 6 },
    ],
    marks: [
      { kind: 'castle', x: 300, s: 2500, seed: 2, sea: true },
      { kind: 'boats', x: 200, s: 1500 },
      { kind: 'boats', x: 420, s: 3800 },
      { kind: 'waterwheel', x: 0, s: 5600 },
    ],
    wind: [-4, 3],
    start: [0, 0, 210],
    thermals: { gap: 760, strength: 12, radius: 84, top: 430, wide: 420 },
    groups: 0.8,
    storms: 2,
    eagles: 1,
    ribbons: 2,
    tiles: [
      [300, 2500, 60],
      [560, 3700, 40],
      [-420, 4600, 300],
    ],
  },
  {
    id: 'nil',
    seed: 8620,
    daylight: 500,
    dawn: 0.24,
    flock: 20,
    segments: [
      { biome: 'col', len: 4300 },
      { biome: 'nil', len: 2000 },
    ],
    features: [
      { type: 'pad', x: -420, s: 5700, r: 330, h: 16 },
      { type: 'pad', x: -90, s: 6200, r: 80, h: 8 },
    ],
    marks: [
      { kind: 'camels', x: -160, s: 1500 },
      { kind: 'pyramids', x: -420, s: 5700 },
      { kind: 'boats', x: 90, s: 5500, onRiver: 1 },
      { kind: 'village', x: -90, s: 6200, seed: 44, palms: true },
    ],
    wind: [4, -3],
    start: [0, 0, 200],
    thermals: { gap: 1000, strength: 13, radius: 92, top: 520, wide: 560 },
    groups: 0.85,
    devils: 5,
    storms: 1,
    eagles: 2,
    ribbons: 2,
    tiles: [
      [-300, 1300, 50],
      [420, 3000, 380],
      [-420, 5700, 150],
    ],
  },
]);

export const TILE_COUNT = LEGS.reduce((n, leg) => n + leg.tiles.length, 0);
export const legById = (id) => LEGS.find((leg) => leg.id === id) || null;

/** Endless sky: every country in turn, reshuffled by the day's seed. */
export function endlessLeg(seed, { zen = false, biome = null } = {}) {
  const order = ['gol', 'ova', 'frig', 'dag', 'tuz', 'toros', 'deniz', 'col', 'nil'];
  let h = seed >>> 0;
  for (let i = order.length - 1; i > 0; i--) {
    h = (Math.imul(h ^ (h >>> 13), 0x5bd1e995) + 0x3c6ef372) >>> 0;
    const j = h % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (biome) {
    order.splice(order.indexOf(biome), 1);
    order.unshift(biome);
  }
  return {
    id: zen ? 'gezinti' : 'gunluk',
    endless: true,
    zen,
    seed,
    daylight: zen ? 600 : 300,
    dawn: 0.12,
    flock: zen ? 24 : 10,
    segments: order.map((b) => ({ biome: b, len: 2300 })),
    features: [],
    marks: [],
    wind: [((h >>> 3) % 9) - 4, ((h >>> 7) % 7) - 4],
    start: [0, 0, 230],
    thermals: { gap: zen ? 640 : 800, strength: 11, radius: 92, top: 430, wide: 400 },
    groups: 0.7,
    eagles: zen ? 0 : 1,
    storms: zen ? 0 : 1,
    devils: zen ? 0 : 1,
    ribbons: 1,
    tiles: [],
  };
}
