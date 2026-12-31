/** Where people are off to, by the hour and the day: plain rules without a city around them. */

const bell = (h, from, to, soft = 0.5) => Math.max(0, Math.min(1, (h - from) / soft + 1, (to - h) / soft + 1));

/** Rough hours of the five prayers in Bursa for a month (0 = January): dawn, noon, afternoon, sunset, night. */
export function prayers(month) {
  const k = (1 - Math.cos(((month - 5) / 6) * Math.PI)) / 2; // 0 at midsummer, 1 at midwinter
  return [4 + 2.6 * k, 13.2, 17 - 1.7 * k, 20.6 - 2.9 * k, 22.2 - 2.9 * k];
}
/** 0 ... 1: how much of a stream there is towards a mosque now. Friday noon is the big one. */
export function calls(hour, { month = 3, weekday = 2 } = {}) {
  let best = 0;
  prayers(month).forEach((t, i) => {
    const big = i === 1 && weekday === 5;
    const before = big ? 0.75 : 0.35;
    if (hour > t - before && hour < t + 0.08) best = Math.max(best, big ? 1 : i === 1 || i === 3 ? 0.5 : 0.32);
  });
  return best;
}

/**
 * Reasons to be in the street. to: what sort of place; when: 0 ... 1 by hour and day; who: which bodies; pace: of the usual
 * step; far: metres they will go. `with`: share that comes in company.
 */
export const REASONS = {
  work: { to: 'station', far: 260, pace: 1.18, with: 0.06, who: /suit|adult|worker|young/, when: (h, d) => (d.weekend ? 0.1 : 1.5 * bell(h, 6.7, 9.2)) },
  home: { to: 'door', far: 170, pace: 1.06, with: 0.12, who: /./, when: (h) => 0.35 + 1.3 * bell(h, 16.9, 20) + 0.6 * bell(h, 21.5, 26) },
  school: { to: 'school', far: 300, pace: 1.1, with: 0.7, who: /young|hoodie|adult|scarf/, when: (h, d) => (d.weekend || d.month === 6 || d.month === 7 ? 0 : 1.7 * bell(h, 7.4, 8.6, 0.3)) },
  shopping: { to: 'shop', far: 130, pace: 0.92, with: 0.24, who: /./, when: (h, d) => 0.95 * bell(h, 9.5, 19.5) + (d.weekend ? 0.4 * bell(h, 11, 19) : 0) },
  market: { to: 'market', far: 340, pace: 0.95, with: 0.3, who: /adult|scarf|old|shop/, when: (h, d) => (d.weekday === 6 ? 2.2 : 0.7) * bell(h, 8.5, 17) },
  mosque: { to: 'mosque', far: 320, pace: 1.05, with: 0.2, who: /m_(old|adult|worker|shop|young2)/, when: (h, d) => 5 * calls(h, d) },
  match: { to: 'stadium', far: 420, pace: 1.12, with: 0.75, who: /m_|f_young/, when: (h, d) => (d.match ? 5 : 0.15) * bell(h, 16.5, 20) },
  stroll: { to: null, far: 0, pace: 0.86, with: 0.46, who: /./, when: (h) => 0.45 * bell(h, 9, 17) + 1.35 * bell(h, 18, 23) },
  jog: { to: null, far: 0, pace: 1.9, with: 0.12, who: /m_young|m_hoodie|f_young|m_adult2/, when: (h) => 0.22 * bell(h, 6.2, 9) + 0.12 * bell(h, 18, 21) },
};

/** What brings this body into the street now; `can` tells which sorts of place are near enough. */
export function reason(model, day, can = () => true, random = Math.random) {
  let sum = 0;
  let pick = 'stroll';
  for (const id in REASONS) {
    const r = REASONS[id];
    if (!r.who.test(model) || (r.to && !can(r.to, r.far))) continue;
    const w = r.when(day.hour, day);
    if (w <= 0) continue;
    sum += w;
    if (random() * sum < w) pick = id;
  }
  return pick;
}

/** Who goes with whom: the model of a companion, and whether it is a child of the first. */
export function company(model, why, random = Math.random) {
  const her = model[0] === 'f';
  const u = random();
  if (/old/.test(model)) return { model: u < 0.5 ? (her ? 'm_old' : 'f_old') : her ? 'f_old' : 'm_old2', kid: false };
  if (why === 'match') return { model: u < 0.6 ? 'm_fan' : 'm_young2', kid: false };
  if (why === 'school' && /adult|scarf/.test(model)) return { model: u < 0.5 ? 'm_hoodie' : 'f_young', kid: true };
  if (/adult|scarf|suit|shop/.test(model)) {
    if (u < 0.3) return { model: random() < 0.5 ? 'm_young' : 'f_young2', kid: true };
    return { model: u < 0.75 ? (her ? 'm_adult' : 'f_scarf') : her ? 'f_adult' : 'm_adult2', kid: false };
  }
  return { model: u < 0.5 ? (her ? 'm_young' : 'f_young') : her ? 'f_young2' : 'm_young2', kid: false };
}

/** How long somebody bears a grudge or remembers a kindness, in seconds. */
export const REMEMBERS = 240;
/** What a passer-by thinks of the player: < 0 rude, > 0 kind, fading with time. */
export function regard(entry, now) {
  if (!entry || now - entry.at > REMEMBERS) return 0;
  return entry.score * (1 - (now - entry.at) / REMEMBERS);
}
