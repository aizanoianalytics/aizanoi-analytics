/**
 * Roaming for its own sake, rules only: what the City Book counts and pays, what a fare is worth, what the street
 * challenges ask for, and how the camera of the photo mode moves. Nothing here knows the city, so tests can read it alone.
 */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const count = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

// ---- the City Book --------------------------------------------------------------------------------------------------
/** id, name, what to do for it, the three marks and what each pays. */
export const GOALS = [
  { id: 'corners', name: 'Corners of the city', how: 'Rooftops, courtyards and odd places. Only on foot.', marks: [3, 10, 24], pays: [750, 1500, 5000] },
  { id: 'streets', name: 'Streets of the city, in percent', how: 'Every street you walk or drive along turns green on the big map.', marks: [1, 5, 15], pays: [750, 2500, 8000] },
  { id: 'jumps', name: 'Stunt jumps', how: 'Take the ramps at speed and land on the wheels.', marks: [3, 7, 14], pays: [750, 2000, 5000] },
  { id: 'dares', name: 'Street challenges', how: 'Drive or walk into a purple ring. Any medal counts. Five begin beside a paramotor or a helicopter.', marks: [2, 6, 15], pays: [750, 1500, 4000] },
  { id: 'fares', name: 'Fares carried', how: 'Take any taxi or minibus and press the interact key at the wheel.', marks: [3, 12, 30], pays: [500, 1500, 4000] },
  { id: 'people', name: 'Street encounters', how: 'Help, play or haggle when something happens on the pavement.', marks: [3, 8, 16], pays: [500, 1250, 3000] },
  { id: 'races', name: 'Races won at the lights', how: 'Sound the horn when the driver beside you revs his engine.', marks: [1, 3, 8], pays: [500, 1250, 3000] },
  { id: 'stations', name: 'Stations and squares', how: 'Stand once at every BursaRay station, taxi rank and village square.', marks: [3, 7, 12], pays: [500, 1250, 3000] },
  { id: 'photos', name: 'Photographs', how: 'With the phone, or with the photo mode.', marks: [1, 8, 20], pays: [250, 750, 2000] },
  { id: 'goals', name: 'Street football goals', how: 'The children always need one more player.', marks: [1, 5, 15], pays: [250, 750, 2000] },
  { id: 'animals', name: 'Cats and dogs stroked', how: 'Walk up slowly.', marks: [2, 8, 20], pays: [250, 750, 2000] },
  { id: 'teas', name: 'Glasses of tea', how: 'Sit down at any tea table.', marks: [1, 5, 12], pays: [150, 500, 1500] },
  { id: 'beads', name: 'Blue beads', how: 'They hang on roofs and in quiet corners. A paramotor finds the high ones.', marks: [10, 30, 60], pays: [500, 1500, 4000] },
  { id: 'flights', name: 'Soft landings', how: 'By helicopter, paramotor or parachute, from high up and in one piece.', marks: [1, 5, 15], pays: [500, 1250, 3000] },
  { id: 'duty', name: 'Calls answered', how: 'Take a police car, an ambulance or a courier scooter and press the interact key at the wheel.', marks: [3, 15, 40], pays: [500, 1500, 4000] },
  { id: 'firms', name: 'Shares in the city', how: 'A gold ring stands before every business that is for sale.', marks: [1, 3, 7], pays: [500, 2000, 6000] },
  { id: 'radars', name: 'Speed cameras', how: 'Grey boxes beside the big roads flash whoever is too fast. It costs nothing, and the figure stays.', marks: [2, 5, 10], pays: [300, 800, 2500] },
  { id: 'tills', name: 'Tills emptied', how: 'Point a gun over the counter. The police hear of it.', marks: [1, 3, 8], pays: [250, 1000, 3000] },
];
/** For every last mark in the book. */
export const WHOLE = 25000;
export const goal = (id) => GOALS.find((g) => g.id === id);
/** Marks reached with `n`, 0 to 3. */
export const reached = (g, n) => g.marks.filter((m) => count(n) >= m).length;
/**
 * One line of the book: how far, what comes next and what it pays. `next` null when all is done.
 * What was reached once stays reached (`paid`), also when the city has more to find since than it had then.
 */
export function line(g, n, paid = 0) {
  const level = Math.max(reached(g, n), Math.min(3, count(paid)));
  const next = g.marks[level] ?? null;
  const last = g.marks[level - 1] ?? 0;
  return { n: count(n), level, next, pays: next === null ? 0 : g.pays[level], share: next === null ? 1 : clamp((count(n) - last) / (next - last), 0, 1) };
}
/** Marks reached but not paid yet: [level, lira]. `paid` is the last level paid. */
export function due(g, n, paid = 0) {
  const out = [];
  for (let k = count(paid); k < reached(g, n); k++) out.push([k + 1, g.pays[k]]);
  return out;
}
/** 0 to 100 for the whole book. */
export function percent(counts, paid) {
  let sum = 0;
  for (const g of GOALS) sum += Math.min(1, Math.max(count(counts?.[g.id]), g.marks[Math.min(3, count(paid?.[g.id])) - 1] ?? 0) / g.marks[2]);
  return Math.floor((sum / GOALS.length) * 100 + 1e-9);
}
/** What is kept in the save; anything else in it is left out. */
export function openBook(saved) {
  const out = { count: {}, paid: {}, first: {}, dares: {}, whole: saved?.whole === true };
  for (const g of GOALS) {
    if (count(saved?.count?.[g.id])) out.count[g.id] = count(saved.count[g.id]);
    if (count(saved?.paid?.[g.id])) out.paid[g.id] = Math.min(3, count(saved.paid[g.id]));
  }
  for (const s of FIRST) if (saved?.first?.[s.id] === true) out.first[s.id] = true;
  for (const d of DARES) {
    const row = saved?.dares?.[d.id];
    if (Array.isArray(row) && row.length === 2 && row.every(Number.isFinite)) out.dares[d.id] = [row[0], clamp(Math.floor(row[1]), 0, 3)];
  }
  return out;
}

// ---- the first hour -------------------------------------------------------------------------------------------------
/** What somebody does first who only wants to roam; `at`: a place of the city to point to. */
export const FIRST = [
  { id: 'car', name: 'Take a car', how: 'Stand beside any car and press the enter key.' },
  { id: 'jump', name: 'Fly off a ramp', how: 'A ramp is marked on your map. Take it at full speed.' },
  { id: 'fly', name: 'Take off', how: 'A paramotor stands ready in the park. Run, and it lifts you.' },
  { id: 'bat', name: 'Buy a baseball bat', how: 'Pine Ridge Outdoor sells them, open until 23:00.', at: 'weapons' },
  { id: 'metro', name: 'Ride the BursaRay', how: 'Walk in at a station, pay at the gate, step aboard.', at: 'station_ata' },
  { id: 'garage', name: 'See Zafer at the garage', how: 'Paint, repairs, tuning. New paint shakes off the police.', at: 'garage' },
];
export const FIRST_PAY = 300;
export const FIRST_ALL = 2500;
export const nextFirst = (done) => FIRST.find((s) => !done?.[s.id]) ?? null;

// ---- fares ----------------------------------------------------------------------------------------------------------
/** What a car carries: how many get in, what a kilometre pays per head, what getting in pays. */
export const CABS = { taxi: { heads: [1, 1], flag: 60, km: 180 }, minibus: { heads: [2, 3], flag: 25, km: 80 } };
/** Seconds for a way of `metres`: a brisk drive with lights and corners, a little less for each fare in a row. */
export const fareTime = (metres, streak = 0) => Math.round((metres / 10.5 + 16) * Math.max(0.78, 1 - streak * 0.02));
/** What the passenger pays at the end. `left`: seconds to spare, `smooth`: 1 for a ride without a knock, 0 for a wild one. */
export function farePay(kind, { metres, heads = 1, left = 0, time = 1, smooth = 1, streak = 0, rate = 1 }) {
  const cab = CABS[kind];
  const fare = Math.round(((cab.flag + (cab.km * metres) / 1000) * heads * rate) / 5) * 5;
  const tip = left <= 0 ? 0 : Math.round((fare * (0.25 + 0.6 * clamp(left / time, 0, 1)) * (0.35 + 0.65 * clamp(smooth, 0, 1)) * (1 + 0.12 * Math.min(10, streak))) / 5) * 5;
  return { fare, tip };
}
/** By night and in the rain nobody wants to walk: what the fare is multiplied by, fixed when they get in. */
export const rateOf = (hour, wet) => Math.round((hour >= 22 || hour < 6 ? 1.3 : 1) * (wet > 0.3 ? 1.2 : 1) * 100) / 100;
/** Seconds within which somebody who calls for his stop wants to stand on the pavement, and the seconds the clock gives back for it. */
export const CALL = { within: 13, back: 7 };
/** When those who get off early call, as shares of the time for the whole way; the last one rides to the end. */
export const callTimes = (heads, random = Math.random) => Array.from({ length: Math.max(0, heads - 1) }, (_, i) => (0.24 + 0.3 * i + 0.14 * random()));
/** One who got off where he wanted to: his share, and a little more for each stop in a row that was no wait. */
export const stopPay = (share, combo) => Math.round((share * (1 + 0.15 * Math.min(6, combo))) / 5) * 5;
/** Every fifth fare in a row pays something on top. */
export const rowBonus = (streak) => (streak > 0 && streak % 5 === 0 ? 100 * streak : 0);

// ---- street challenges ----------------------------------------------------------------------------------------------
/**
 * kind: skittles (knock street furniture over), drift (metres), near (close passes), dash (on foot through rings).
 * marks: bronze, silver, gold; for a dash seconds, so less is better. x, z: roughly where; the ring goes to the kerb.
 */
export const DARES = [
  { id: 'fsm_skittles', kind: 'skittles', name: 'Boulevard Skittles', x: 150, z: 640, seconds: 75, marks: [4, 8, 14] },
  { id: 'ata_slide', kind: 'drift', name: 'Sideways in Ataevler', x: -480, z: 560, seconds: 60, marks: [40, 90, 160] },
  { id: 'west_shave', kind: 'near', name: 'Close Shave West', x: -700, z: 330, seconds: 75, marks: [2, 5, 9] },
  { id: 'home_dash', kind: 'dash', name: 'Late for the Bus', x: -330, z: 240, seconds: 90, marks: [1.45, 1.15, 0.95] },
  { id: 'north_skittles', kind: 'skittles', name: 'Bin Day', x: -260, z: -300, seconds: 75, marks: [4, 8, 14] },
  { id: 'besevler_dash', kind: 'dash', name: 'Last Metro', x: 520, z: 760, seconds: 90, marks: [1.45, 1.15, 0.95] },
  { id: 'east_shave', kind: 'near', name: 'Close Shave East', x: 1900, z: 1010, seconds: 75, marks: [2, 5, 9] },
  { id: 'nilufer_slide', kind: 'drift', name: 'Nilüfer Sideways', x: 2380, z: 420, seconds: 60, marks: [40, 90, 160] },
  { id: 'karaman_dash', kind: 'dash', name: 'Forgot the Oven', x: 3200, z: 420, seconds: 90, marks: [1.45, 1.15, 0.95] },
  { id: 'stadium_skittles', kind: 'skittles', name: 'Stadium Skittles', x: 4080, z: 1010, seconds: 75, marks: [4, 8, 14] },
  { id: 'sky_park', kind: 'sky', name: 'Over the Rooftops', stand: 'park', x: -109, z: 180, seconds: 180, marks: [1.65, 1.3, 1.08] },
  { id: 'sky_konak', kind: 'sky', name: 'Laundry Line', stand: 'konak', x: 2450, z: 1700, seconds: 180, marks: [1.65, 1.3, 1.08] },
  { id: 'sky_mihrapli', kind: 'sky', name: 'Stork’s Way Home', stand: 'mihrapli', x: 3630, z: 1330, seconds: 180, marks: [1.65, 1.3, 1.08] },
  { id: 'pop_hill', kind: 'pop', name: 'Balloon Stall', stand: 'hill', x: 621, z: 162, seconds: 40, marks: [6, 11, 16] },
  { id: 'pop_cali', kind: 'pop', name: 'Village Balloons', stand: 'cali', x: -3388, z: 5812, seconds: 40, marks: [6, 11, 16] },
];
export const MEDALS = ['no medal', 'bronze', 'silver', 'gold'];
export const DARE_PAY = [0, 300, 700, 1500];
/** For a dash: seconds that bronze, silver and gold allow on a way of so many metres, at 6.6 m/s (the way as the map draws it; corners can be cut). */
export const dashMarks = (dare, metres) => dare.marks.map((k) => Math.round((metres / 6.6) * k));
/** The same for a way through the air, at 11.5 m/s and with the strapping on. */
export const skyMarks = (dare, metres) => dare.marks.map((k) => Math.round((metres / 11.5) * k + 4));
/**
 * Rings in the air: a round of `n` that ends near where it began, over whatever stands in between.
 * top(x, z): what is highest there; free(x, z): still within the city. Null when there is no such round.
 */
export function skyCourse(from, heading, top, free, n = 9, leg = 82) {
  const rings = [];
  const turn = (Math.PI * 2) / (n + 1);
  const at = { x: from.x, z: from.z, h: heading, y: from.y + 4 };
  let metres = 0;
  for (let i = 0; i < n; i++) {
    const x = at.x + Math.sin(at.h) * leg, z = at.z + Math.cos(at.h) * leg;
    if (!free(x, z)) return null;
    // As high as the houses on the way ask for, with some up and down of its own.
    let least = 0;
    for (let k = 0.25; k <= 1.2; k += 0.12) least = Math.max(least, top(at.x + (x - at.x) * k, at.z + (z - at.z) * k));
    const wish = least + 13 + (i % 3 === 1 ? 9 : 0);
    const y = clamp(wish, at.y - 16, at.y + 20);
    if (y < least + 4) return null;
    rings.push({ x, y, z, h: at.h });
    metres += Math.hypot(leg, y - at.y);
    Object.assign(at, { x, y, z, h: at.h + turn * (i % 2 ? 1.5 : 0.6) });
  }
  return { rings, metres };
}
/** 0 to 3. `marks` ascending counts, or falling seconds when `less`. */
export const medal = (n, marks, less = false) => marks.filter((m) => (less ? n <= m : n >= m)).length;
/** Only what is better than the medal of last time pays. */
export const darePay = (now, before = 0) => (now > before ? DARE_PAY[now] - DARE_PAY[before] : 0);

// ---- the photo mode -------------------------------------------------------------------------------------------------
/** The free camera stays within this many metres of the player. */
export const LEASH = 45;
/** Names, colour, contrast, warmth and grey of the filters. */
export const FILTERS = [
  { name: 'Natural', sat: 1, gamma: 1, tone: [1, 1, 1], split: 1 },
  { name: 'Golden', sat: 1.12, gamma: 0.97, tone: [1.12, 1.0, 0.82], split: 1.5 },
  { name: 'Postcard 1987', sat: 0.72, gamma: 0.86, tone: [1.1, 1.02, 0.84], split: 0.4 },
  { name: 'Vivid', sat: 1.38, gamma: 1.1, tone: [1.02, 1, 1.02], split: 1.2 },
  { name: 'Cold morning', sat: 0.86, gamma: 1.02, tone: [0.9, 1, 1.16], split: 1 },
  { name: 'Black and white', sat: 0, gamma: 1.16, tone: [1.04, 1, 0.94], split: 0 },
];
/** Keeps a point {x, y, z} within the leash round `c` and `low` metres over the ground; changes it in place. */
export function tether(p, c, ground, r = LEASH, low = 0.35) {
  const [x, y, z] = [p.x - c.x, p.y - c.y, p.z - c.z];
  const d = Math.hypot(x, y, z);
  if (d > r) {
    p.x = c.x + (x * r) / d;
    p.y = c.y + (y * r) / d;
    p.z = c.z + (z * r) / d;
  }
  p.y = Math.max(p.y, ground + low);
  return p;
}
/** "bursa-city_2024-05-11_1730.jpg" */
export const fileName = (date, hour, n = 0) => {
  const mins = Math.floor((((hour % 24) + 24) % 24) * 60);
  const two = (v) => String(v).padStart(2, '0');
  return `bursa-city_${date.toISOString().slice(0, 10)}_${two(Math.floor(mins / 60))}${two(mins % 60)}${n ? `_${n}` : ''}.jpg`;
};
