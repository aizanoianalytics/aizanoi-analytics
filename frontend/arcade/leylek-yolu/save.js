// Progress in this browser only, under one key this game owns.
import { LEGS } from './sim/legs.js';
import { PERK_IDS } from './sim/perks.js';
const KEY = 'leylek-yolu:v1';
const int = (v, max = 1e6) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);

export function clean(raw) {
  const r = raw && typeof raw === 'object' ? raw : {},
    s = r.settings && typeof r.settings === 'object' ? r.settings : {};
  const vol = (v, d) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);
  const out = {
    lang: r.lang === 'tr' || r.lang === 'en' ? r.lang : null,
    settings: {
      music: vol(s.music, 0.7),
      sound: vol(s.sound, 0.8),
      invert: s.invert === true,
      calm: typeof s.calm === 'boolean' ? s.calm : null,
      quality: ['auto', 'high', 'low'].includes(s.quality) ? s.quality : 'auto',
    },
    reached: {},
    legs: {},
    tiles: {},
    seen: {},
    daily: null,
    best: int(r.best),
    finished: r.finished === true,
  };
  for (const [i, leg] of LEGS.entries()) {
    const a = r.reached?.[leg.id],
      b = r.legs?.[leg.id],
      t = r.tiles?.[leg.id];
    if (a || i === 0)
      out.reached[leg.id] = {
        flock: a ? int(a.flock, 999) : leg.flock,
        perks: Array.isArray(a?.perks) ? [...new Set(a.perks.filter((p) => PERK_IDS.includes(p)))] : [],
      };
    if (b) out.legs[leg.id] = { feathers: int(b.feathers, 3), flock: int(b.flock, 999), time: int(b.time, 9999) };
    if (Array.isArray(t))
      out.tiles[leg.id] = [...new Set(t.filter((n) => Number.isInteger(n) && n >= 0 && n < leg.tiles.length))];
  }
  // A journey has no gaps: a stop counts only if every stop before it does.
  let open = true;
  for (const leg of LEGS) {
    if (!out.reached[leg.id]) open = false;
    else if (!open) delete out.reached[leg.id];
  }
  if (r.daily && typeof r.daily.date === 'number')
    out.daily = { date: int(r.daily.date, 1e9), distance: int(r.daily.distance), flock: int(r.daily.flock, 999) };
  if (r.seen && typeof r.seen === 'object')
    for (const k of Object.keys(r.seen).slice(0, 40)) if (r.seen[k] === true) out.seen[k] = true;
  return out;
}
export function load() {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) || 'null'));
  } catch {
    return clean(null);
  }
}
export function store(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
export const tilesFound = (state) => Object.values(state.tiles).reduce((n, list) => n + list.length, 0);
export function daySeed(date = new Date()) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}
