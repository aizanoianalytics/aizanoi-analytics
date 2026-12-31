/** "Where is the nearest …?": which places answer it, what the line about each of them says, and what a taxi there costs. Rules only. */

/** id, name on the panel, letter and colour of the map, and what answers it: kinds of shops, names of places, or a list of its own. */
export const WANTS = [
  { id: 'food', name: 'Food and tea', char: 'F', color: '#a3541b', kinds: ['bakery', 'grocer', 'kebab', 'tea'] },
  { id: 'metro', name: 'BursaRay station', char: 'T', color: '#20615e', places: /^station_/ },
  { id: 'garage', name: 'Garage', char: 'G', color: '#3f5673', kinds: ['garage'] },
  { id: 'fuel', name: 'Petrol station', char: 'P', color: '#3f5673', kinds: ['fuel'] },
  { id: 'weapons', name: 'Weapons', char: 'W', color: '#8c1f2b', kinds: ['hunting'] },
  { id: 'help', name: 'Hospital', char: '+', color: '#b0223a', places: /hospital/ },
  { id: 'clothes', name: 'Clothes', char: 'S', color: '#8d431e', kinds: ['clothes'] },
  { id: 'barber', name: 'Barber', char: 'S', color: '#8d431e', kinds: ['barber'] },
  { id: 'bank', name: 'Bank', char: 'B', color: '#8d431e', kinds: ['bank'] },
  { id: 'dare', name: 'Street challenge', char: 'C', color: '#7a4fb0' },
  { id: 'job', name: 'Work', char: 'J', color: '#5f4281' },
  { id: 'car', name: 'Your car', char: 'A', color: '#2f6649' },
];
export const want = (id) => WANTS.find((w) => w.id === id);
/** Which group of the map a shop belongs to. */
export const groupOf = (kind) => ({ bakery: 'food', grocer: 'food', kebab: 'food', tea: 'food', garage: 'cars', fuel: 'cars', hunting: 'weapons', estate: 'jobs' }[kind] ?? (kind ? 'shops' : null));

const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** The nearest of them; a closed one only if it is much nearer than any that is open. */
export function nearest(list, from) {
  let best = null, least = Infinity;
  for (const p of list) {
    const d = gap(p, from);
    const cost = p.open === false ? d * 3 + 400 : d;
    if (cost < least) [best, least] = [{ ...p, d }, cost];
  }
  return best;
}
const clock = (h) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${h % 1 ? '30' : '00'}`;
/** "Open until 20:00", "Closed, opens at 07:00", or nothing for what never closes. */
export function status(shop, open) {
  if (!shop?.hours) return '';
  return open ? `Open until ${clock(shop.hours[1])}` : `Closed, opens at ${clock(shop.hours[0])}`;
}
/** Somebody has been here once: near enough to have seen it. */
export const SEEN = 60;
/** Places are known by the first visit; the way there again may be spent in a taxi. */
export const known = (flags, id) => !!flags?.seenPlaces?.[id] || !!flags?.visitedHubs?.includes(id);
/** Metres by street are about a third more than by air. */
export const byStreet = (d) => d * 1.35;
/** Hours of the day a ride of that length takes. */
export const rideHours = (metres) => Math.min(1, metres / 2500);
