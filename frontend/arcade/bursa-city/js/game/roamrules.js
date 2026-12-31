/** Things to own, to find and to work at while roaming: numbers and choices only, so tests can read them without a city. */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---- shares in a business -------------------------------------------------------------------------------------------
/** id, name, the place it belongs to, price, what it earns in a day of the game (24 minutes), and what else one has of it. */
export const FIRMS = [
  { id: 'tea', name: 'Copper Kettle Teahouse', place: 'teahouse', price: 12000, day: 3200, perk: 'Tea and food are free everywhere.', free: { tea: /./, bakery: /./, grocer: /./, kebab: /./ } },
  { id: 'arena', name: 'Civciv Arena', place: 'netcafe', price: 18000, day: 4600, perk: 'Challenges pay half as much again.' },
  { id: 'rank', name: 'Cumhuriyet Square Taxi Rank', place: 'taxi_nilufer', price: 24000, day: 6000, perk: 'Fares pay half as much again.' },
  { id: 'club', name: 'Yeşilova Supporters Club', place: 'club', price: 30000, day: 7200, perk: 'Two supporters come running when you fight.' },
  { id: 'fuel', name: 'Crossroads Fuel', place: 'fuel', price: 38000, day: 9000, perk: 'Petrol and car washes are free everywhere.', free: { fuel: /^(Fuel|Fill tank|Add up to|Car wash)/ } },
  { id: 'garage', name: 'Zafer’s Garage', place: 'garage', price: 52000, day: 12000, perk: 'Repairs and paint are free everywhere.', free: { garage: /^(Repair|Respray)/ } },
  { id: 'outdoor', name: 'Pine Ridge Outdoor', place: 'weapons', price: 66000, day: 14500, perk: 'Rounds and bangers are free.', free: { hunting: /^(Pistol rounds|Sporting cartridges|Bangers)/ } },
];
/** The till holds two days; then somebody has to come by. */
export const FULL = 2;
/** What lies in the till, `hours` of the game after it was last emptied. */
export const till = (firm, hours) => Math.floor((firm.day * clamp((hours || 0) / 24, 0, FULL)) / 5) * 5;
/** Is this row of a counter free to somebody who owns these firms? */
export const isFree = (owned, kind, title) => FIRMS.some((f) => owned.includes(f.id) && !!f.free?.[kind]?.test(title));

// ---- blue beads -----------------------------------------------------------------------------------------------------
export const BEADS = 60;
/** At so many beads: lira, and what waits outside the front door from then on. */
export const LUCK = [
  { at: 5, pay: 500 }, { at: 10, pay: 1000, gift: 'armour' }, { at: 20, pay: 2500, gift: 'bangers' }, { at: 30, pay: 4000, gift: 'rounds' },
  { at: 45, pay: 7500 }, { at: 60, pay: 25000, gift: 'all' },
];
export const GIFTS = { armour: 'A protective vest waits by your door from now on.', bangers: 'Bangers wait by your door from now on.', rounds: 'Rounds wait by your door from now on.', all: 'Every last one. No evil eye can touch you.' };
/** Points as far from each other as the list allows: the first is the one nearest to `from`. */
export function spreadOut(list, n, from = { x: 0, z: 0 }) {
  if (!list.length) return [];
  const d2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
  let next = 0;
  list.forEach((p, i) => { if (d2(p, from) < d2(list[next], from)) next = i; });
  const far = list.map(() => Infinity);
  const out = [];
  while (out.length < Math.min(n, list.length)) {
    out.push(list[next]);
    let best = -1;
    const last = list[next];
    list.forEach((p, i) => {
      far[i] = Math.min(far[i], d2(p, last));
      if (far[i] > 0 && (best < 0 || far[i] > far[best])) best = i;
    });
    if (best < 0) break;
    next = best;
  }
  return out;
}

// ---- the till of somebody else --------------------------------------------------------------------------------------
/** What a till holds, how many seconds it takes to empty, and the share of them after which somebody presses the button. */
export const TILLS = { grocer: 1400, bakery: 1100, barber: 900, clothes: 2200, phone: 2600, tea: 800, kebab: 1600, fuel: 2400, bank: 14000 };
export const EMPTYING = { shop: 10, bank: 22 };
export const alarmAt = (kind, r) => (kind === 'bank' ? 0.05 + 0.1 * r : 0.4 + 0.45 * r);

// ---- shifts ---------------------------------------------------------------------------------------------------------
/** Seconds, and what each success pays; n counts from 1 within one shift. */
export const SHIFTS = {
  patrol: { start: 150, more: 60, pay: (n) => 350 + 150 * Math.min(12, n) },
  ambulance: { start: 0, more: 0, pay: (n, left) => 300 + 120 * Math.min(12, n) + Math.round(left) * 6 },
  courier: { start: 75, more: 13, pay: (n) => 60 + 15 * Math.min(20, n) },
};
export const rideTime = (metres, n) => Math.round((metres / 11 + 24) * Math.max(0.72, 1 - n * 0.03));
/** A parcel thrown from the saddle: at most so far, and the steeper the bend past the customer the better it is caught. */
export const REACH = 15;
export const tipOf = (d, speed) => Math.round((20 + 40 * clamp((speed - 4) / 12, 0, 1) + 25 * clamp((d - 4) / 9, 0, 1)) / 5) * 5;
