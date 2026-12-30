/**
 * Rules for the life in the streets, without anything drawn: what a trade puts on the pavement, what hangs over its
 * door, how a house is clad, how stairs climb a wall. Nothing is imported here, so that `node --test` can read them.
 */

/** Tall lit signs that stick out from the wall, by trade: a common word, never a name. */
export const BLADES = {
  barber: 'BERBER', hairdresser: 'KUAFÖR', bakery: 'FIRIN', kebab: 'KEBAP', pide: 'PİDE', cafe: 'KAHVE', patisserie: 'PASTANE', phone: 'TELEFON',
  optician: 'OPTİK', dentist: 'DİŞ', bank: 'BANKA', clothes: 'GİYİM', grocer: 'MARKET', estate: 'EMLAK', driving: 'KURS', drycleaner: 'TEMİZLEME',
  electronics: 'ELEKTRONİK', butcher: 'KASAP', greengrocer: 'MANAV', hardware: 'NALBUR', furniture: 'MOBİLYA', nuts: 'KURUYEMİŞ',
};
/** Who works on the first floor over the shops, on boards along the balconies: big line, small line. */
export const OFFICES = [
  ['DİŞ KLİNİĞİ', 'Randevu ile'], ['AVUKATLIK BÜROSU', 'Kat 1'], ['MALİ MÜŞAVİR', 'Muhasebe, bordro'], ['DANS KURSU', 'Vals, zeybek, salsa'],
  ['İNGİLİZCE', 'Hafta sonu grupları'], ['TERZİ', 'Tadilat yapılır'], ['FİZİK TEDAVİ', 'Kat 2'], ['PİLATES', 'Kadın, erkek'],
  ['SATRANÇ KULÜBÜ', 'Her akşam açık'], ['GÜZELLİK SALONU', 'Cilt, tırnak'], ['KİRALIK OFİS', '0224 000 00 00'], ['ETÜT MERKEZİ', 'Matematik, fen'],
  ['VETERİNER', 'Kedi, köpek, kuş'], ['BAĞLAMA KURSU', 'Saz evi'], ['MİMARLIK', 'Proje, ruhsat'], ['BİLARDO SALONU', '8 masa'],
];

/** What stands along the wall beside a shop's door, in the order it is tried: [thing, how wide]. */
const WARES = {
  barber: [['pole', 0.5], ['towels', 0.9]], hairdresser: [['towels', 0.9]],
  grocer: [['bread', 0.9], ['fridge', 0.75], ['gum', 0.5]], bakery: [['bread', 0.9], ['flour', 0.8]],
  nuts: [['sacks', 1.5], ['gum', 0.5]], greengrocer: [['melons', 1]], florist: [['tins', 0.9]],
  kebab: [['menu', 0.6], ['fridge', 0.75]], pide: [['menu', 0.6], ['wood', 0.9]], cafe: [['menu', 0.6]], tea: [['tins', 0.9]], patisserie: [['ices', 1]],
  clothes: [['rail', 1.3], ['dummy', 0.55]], tailor: [['dummy', 0.55]], sports: [['balls', 0.7]], toys: [['balls', 0.7]],
  hardware: [['brooms', 0.6], ['basins', 0.7], ['ladder', 0.6]], furniture: [['carpets', 0.8]], stationery: [['rack', 0.7]],
  estate: [['listings', 0.8]], bank: [['atm', 0.8]], tyre: [['tyres', 0.8]], electronics: [['boxes', 0.8]], drycleaner: [['rail', 1.3]], butcher: [['menu', 0.6]],
};
export const waresOf = (type) => WARES[type] ?? [];

/** Room a customer needs before the shop, and whoever is sent to it by the story: metres around the spot 1.2 m out. */
export const COUNTER = 1.05;
/**
 * Where a thing `wide` metres broad may stand along a front `w` wide, its middle `out` metres from the wall: clear of the
 * door at `door` and of the counter spot in the middle. Null where there is no such place. `turn` tries the other side first.
 */
export function besideDoor(w, door, wide, out, turn = false) {
  const lim = w / 2 - wide / 2 - 0.12;
  const free = (s) => Math.abs(s) <= lim + 1e-6 && Math.abs(s - door) > 0.62 + wide / 2 && Math.hypot(s, 1.2 - out) > COUNTER + wide / 2 - 0.12;
  for (const side of turn ? [-1, 1] : [1, -1]) if (lim > 0 && free(side * lim)) return side * lim;
  return null;
}

/** Trades nobody can buy from give way to a roaster of nuts now and then. */
export const turnsNuts = (type, luck) => ['insurance', 'lawyer', 'drycleaner'].includes(type) && luck < 0.42;

/** Share of shops with a blade sign, by the class of the street before them. */
export const bladeShare = (cls) => ({ primary: 0.62, secondary: 0.58, tertiary: 0.42 }[cls] ?? 0.12);

/* ---------- walls ---------- */

/** How the second colour of a house is made: 0 paint, 1 composite sheets, 2 boards that look like wood, 3 glass mosaic. */
export function cladding(style, levels, luck) {
  if (levels < 4) return 0;
  if (style === 'newapart') return luck < 0.5 ? 1 : luck < 0.78 ? 2 : 0;
  if (style === 'apart') return luck < 0.14 ? 1 : luck < 0.24 ? 2 : luck < 0.42 ? 3 : 0;
  if (style === 'coop') return luck < 0.36 ? 3 : luck > 0.9 ? 1 : 0;
  return 0;
}
/** The byte the wall shader reads it from; industrial sheds own 0.4 to 0.6, brick shells 1. */
export const CLAD = [0, 0.1, 0.2, 0.3];

/** Storeys as mapped, only for houses where nothing else hangs on them: never for shops, never fewer than drawn before. */
export const storeys = (drawn, mapped, shops) => (mapped && !shops && drawn >= 4 && mapped > drawn && mapped < 30 ? mapped : drawn);

/* ---------- stairs along a wall ---------- */

export const RUN = 4.4, LANDING = 1.1, LANE = 1;
/** Flights up a height: [[from height, to height, lane, direction], ...]; they go to and fro in two lanes. */
export function flights(height, most = 2.9) {
  const n = Math.max(1, Math.ceil(height / most));
  return Array.from({ length: n }, (_, i) => [(height * i) / n, (height * (i + 1)) / n, i % 2, i % 2 ? -1 : 1]);
}
/** Height on the stairs `t` metres along and `o` out from the wall for somebody at height `y`; null off the stairs. */
export function stairAt(list, t, o, y = 1e9) {
  if (o < 0 || o > LANE * 2 || t < -LANDING || t > RUN + LANDING) return null;
  let best = null;
  const take = (h) => {
    if (h <= y + 0.7 && (best === null || h > best)) best = h;
  };
  for (const [a, b, lane, dir] of list) {
    if (t >= 0 && t <= RUN && (lane ? o >= LANE : o <= LANE)) take(a + ((b - a) * (dir > 0 ? t : RUN - t)) / RUN);
    if (dir > 0 ? t > RUN : t < 0) take(b);
  }
  return best;
}

/** Has the player come upon a place? `p` and `n` have x, y, z; `n.r` is how near counts. */
export const cameUpon = (p, n) => Math.abs(p.y - n.y) < 2.2 && (p.x - n.x) ** 2 + (p.z - n.z) ** 2 < n.r * n.r;

/** Does x, z lie within the walls of a building? */
export function within(b, x, z) {
  let odd = false;
  for (let i = 0, j = b.n - 1; i < b.n; j = i++) {
    const [ax, az, bx, bz] = [b.pts[i * 2], b.pts[i * 2 + 1], b.pts[j * 2], b.pts[j * 2 + 1]];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
  }
  return odd;
}
