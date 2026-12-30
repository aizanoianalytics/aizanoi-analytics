// Progress in this browser only, under one key this game owns.
import { LEGS, TURN } from './sim/legs.js';
import { PERK_IDS } from './sim/perks.js';
import { Ghost } from './sim/ghost.js';
import { EGG_IDS } from './eggs.js';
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
      assist: s.assist !== false,
      ease: s.ease === true,
      ghost: s.ghost !== false,
      haptic: s.haptic !== false,
      left: s.left === true,
      feel: typeof s.feel === 'number' && s.feel >= 0.5 && s.feel <= 1.5 ? s.feel : 1,
      quality: ['auto', 'high', 'low'].includes(s.quality) ? s.quality : 'auto',
    },
    reached: {},
    legs: {},
    tiles: {},
    seen: {},
    eggs: {},
    ghosts: {},
    pink: r.pink === true,
    daily: null,
    best: int(r.best),
    finished: r.finished === true,
    home: r.home === true,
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
  // Whoever reached the Nile before there was a road back finds it open.
  const last = LEGS[TURN - 1].id,
    first = LEGS[TURN].id;
  if (out.legs[last] && out.reached[last] && !out.reached[first])
    out.reached[first] = { flock: out.legs[last].flock, perks: [...out.reached[last].perks] };
  // A journey has no gaps: a stop counts only if every stop before it does.
  let open = true;
  for (const leg of LEGS) {
    if (!out.reached[leg.id]) open = false;
    else if (!open) delete out.reached[leg.id];
  }
  if (r.daily && typeof r.daily.date === 'number')
    out.daily = {
      date: int(r.daily.date, 1e9),
      distance: int(r.daily.distance),
      flock: int(r.daily.flock, 999),
      streak: int(r.daily.streak, 9999),
    };
  if (r.seen && typeof r.seen === 'object')
    for (const k of Object.keys(r.seen).slice(0, 40)) if (r.seen[k] === true) out.seen[k] = true;
  for (const id of EGG_IDS) if (r.eggs?.[id] === true) out.eggs[id] = true;
  for (const id of [...LEGS.map((l) => l.id), 'gunluk'])
    if (Ghost.valid(r.ghosts?.[id])) out.ghosts[id] = r.ghosts[id];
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
  // If the browser is short of room, the remembered flights go first, never the journey.
  for (const what of [state, { ...state, ghosts: {} }])
    try {
      localStorage.setItem(KEY, JSON.stringify(what));
      return true;
    } catch {
      /* full or forbidden */
    }
  return false;
}
export const tilesFound = (state) => Object.values(state.tiles).reduce((n, list) => n + list.length, 0);
export function daySeed(date = new Date()) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}
