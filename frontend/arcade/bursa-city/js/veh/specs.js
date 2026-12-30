/** What the vehicles are called, cost and can do. Sizes and masses come with the models. */
const c = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255].map((v) => v ** 2.2);

/** name, class, engine kind for the sound, kW at the wheels, top speed m/s, grip, price, share in traffic, share of parked cars */
const TABLE = {
  shaheen: ['Shaheen 1600', 'saloon', 'carb', 62, 41, 0.92, 162500, 9, 10],
  kestrel: ['Kestrel Estate', 'estate', 'carb', 60, 40, 0.92, 145000, 4, 5],
  taurus: ['Taurus 12', 'saloon', 'carb', 50, 36, 0.88, 120000, 5, 6],
  lineo: ['Lineo', 'saloon', 'diesel', 80, 50, 1.02, 737500, 14, 12],
  fluans: ['Fluans', 'saloon', 'diesel', 88, 52, 1.03, 962500, 9, 9],
  fyesta: ['Fyesta', 'hatchback', 'petrol', 78, 49, 1.04, 687500, 11, 12],
  dobla: ['Dobla Combi', 'van', 'diesel', 72, 45, 0.96, 650000, 10, 10],
  clio2: ['Cloo Mk2', 'hatchback', 'petrol', 55, 47, 0.98, 310000, 5, 7],
  hatch_new: ['Eko Hatch', 'hatchback', 'petrol', 74, 51, 1.06, 1150000, 12, 12],
  suv: ['Tukson', 'suv', 'petrol', 118, 53, 1.02, 1850000, 10, 10],
  estate: ['Kodra 4x4', 'suv', 'diesel', 110, 55, 1.02, 2300000, 4, 4],
  duster: ['Dustor 4x4', 'suv', 'diesel', 86, 47, 0.98, 1025000, 5, 6],
  bavyer: ['Bavyer 330', 'sport', 'petrol', 185, 66, 1.16, 2950000, 2.5, 3],
  merzes: ['Merzes GL', 'suv', 'diesel', 210, 62, 1.04, 6125000, 1.2, 1],
  w123: ['Merzes 230', 'saloon', 'diesel', 66, 43, 0.93, 480000, 1, 1.5],
  civik: ['Civik VT', 'saloon', 'petrol', 104, 56, 1.09, 1150000, 6, 7],
  transa: ['Transa Van', 'van', 'diesel', 88, 43, 0.9, 950000, 5, 3],
  minibus: ['Minibus', 'minibus', 'diesel', 95, 38, 0.86, 1600000, 4, 0],
  citybus: ['City Bus', 'bus', 'heavy', 190, 24, 0.82, 7000000, 0, 0],
  ambulans: ['Ambulance', 'van', 'diesel', 110, 44, 0.94, 0, 0, 0],
  kamyon: ['Kamyon 1620', 'truck', 'heavy', 190, 25, 0.8, 2250000, 2, 0.6],
  courier: ['Vesper Courier', 'scooter', 'scooter4', 6.5, 26, 0.94, 105000, 4, 2],
  scooter: ['Vesper 125', 'scooter', 'scooter4', 6.5, 26, 0.95, 97500, 3, 3],
  motor: ['Mondi 150', 'motor', 'motorbike', 12, 34, 1.02, 115000, 2, 2],
  bicycle: ['Bicycle', 'bicycle', 'none', 0.5, 9.5, 0.9, 8750, 0.5, 2],
  tractor: ['Tractor', 'tractor', 'tractor', 42, 9.5, 0.9, 825000, 0.35, 0.2],
};
export const SPECS = Object.fromEntries(
  Object.entries(TABLE).map(([id, [name, cls, engine, power, top, grip, price, traffic, parked]]) => [
    id, { id, name, class: cls, engine, power: power * 1000, top, grip, price, traffic, parked },
  ]),
);
/** An old name used in some texts. */
export const ALIAS = { cloo: 'fyesta', taxi: 'lineo', police: 'lineo' };

/** Paint seen in Turkish traffic: white and greys first; the old cars came in their own colours. */
export const PAINT = {
  modern: { white: [c(0xe9e9e6), 34], silver: [c(0xa9adb0), 15], grey: [c(0x5d6165), 14], black: [c(0x141518), 11], red: [c(0x8f1518), 8], blue: [c(0x1d3a63), 7], beige: [c(0xa79a83), 5], brown: [c(0x3f2e26), 3], lightblue: [c(0x6d8ea8), 3] },
  old: { white: [c(0xdedcd2), 30], beige: [c(0xc3b28c), 12], red: [c(0x9c2620), 12], blue: [c(0x2f5483), 12], green: [c(0x3f5f46), 8], yellow: [c(0xc99b2e), 4], grey: [c(0x7b8083), 10], brown: [c(0x5b3b2a), 6], lightblue: [c(0x86a7bb), 6] },
  van: { white: [c(0xe9e9e6), 60], silver: [c(0xa9adb0), 12], grey: [c(0x5d6165), 8], blue: [c(0x1d3a63), 6], red: [c(0x8f1518), 4] },
  bus: { white: [c(0xe6e8e6), 5], yellow: [c(0xd9a514), 3], green: [c(0x2f7d4f), 2], lightblue: [c(0x3f86b5), 2] },
  tractor: { red: [c(0xa4221a), 55], blue: [c(0x1f4b85), 35], orange: [c(0xc65c14), 10] },
  bike: { red: [c(0xa01c1c), 5], black: [c(0x17181a), 5], blue: [c(0x1e4a80), 3], cream: [c(0xd8cfb4), 3], green: [c(0x3d7a5c), 1] },
};
export const TAXI = c(0xf2b705);
export const WHITE = c(0xecece8);
const AMBULANCE = { white: [WHITE, 1] };
/** The eye of whoever drives, from the seat: up, ahead, and how far the look goes down. */
const EYES = { transa: [1, -0.03, -0.2], kamyon: [0.68, 0.13, -0.2], tractor: [0.66, 0.19, -0.1], bicycle: [0.8, 0.13, -0.45] };
export const eyeOf = (v) => EYES[v.id] ?? (v.bike ? [0.8, 0.06, -0.32] : [0.66, 0.05, -0.1]);
export const paintOf = (id) => (id === 'tractor' ? PAINT.tractor : id === 'ambulans' ? AMBULANCE : /shaheen|kestrel|taurus|kamyon|w123/.test(id) ? PAINT.old : /scooter|courier|motor|bicycle/.test(id) ? PAINT.bike : /citybus/.test(id) ? PAINT.bus : /transa|minibus|dobla/.test(id) ? PAINT.van : PAINT.modern);

export function pickPaint(id, r = Math.random()) {
  const t = Object.values(paintOf(id));
  r *= t.reduce((a, p) => a + p[1], 0);
  for (const [rgb, w] of t) if ((r -= w) <= 0) return rgb;
  return t[0][0];
}

/** '#rrggbb', 0xrrggbb, a colour name or [r,g,b] (linear) to linear rgb. */
export function toPaint(v, id = 'lineo') {
  if (Array.isArray(v)) return v;
  if (typeof v === 'number') return c(v);
  if (typeof v === 'string') {
    if (v[0] === '#') return c(parseInt(v.slice(1), 16));
    const n = v.toLowerCase();
    if (n === 'taxi') return TAXI;
    return (paintOf(id)[n] ?? PAINT.modern[n] ?? PAINT.old[n] ?? [WHITE])[0];
  }
  return pickPaint(id);
}
