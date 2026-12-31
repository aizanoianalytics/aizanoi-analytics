/**
 * How drivers think of one another: pure rules, so tests can read them without a city around them.
 *
 * Car following is the Intelligent Driver Model, changing lanes is MOBIL (Treiber, Kesting; both published formulas, own
 * code). Keeping a junction free as long as there is no room behind it follows `downstreamSpace` in src/sim/simulation.js
 * of gridlock-traffic-simulation, Copyright (c) 2026 DelilahG, MIT. Licence text: js/vendor/ported.LICENSE.
 */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** The hash of core/g.js, which needs a browser around it. */
const hash = (n) => {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

/**
 * Sorts of drivers. near: how much distance; foot: how briskly; pace: of the limit; patience: seconds behind something
 * before the horn; gives: share that stops for somebody who still waits at a zebra; polite: how much the others count when
 * he changes lanes; late: seconds asleep at a green light.
 */
export const TEMPER = {
  timid: { near: 1.4, foot: 0.8, pace: 0.86, patience: 30, gives: 1, polite: 0.8, late: 1.1, changes: 0.3 },
  calm: { near: 1.12, foot: 0.95, pace: 0.96, patience: 11, gives: 0.8, polite: 0.5, late: 0.6, changes: 0.2 },
  brisk: { near: 0.9, foot: 1.12, pace: 1.06, patience: 6, gives: 0.45, polite: 0.25, late: 0.3, changes: 0.12 },
  hasty: { near: 0.72, foot: 1.28, pace: 1.17, patience: 2.6, gives: 0.12, polite: 0, late: 0.1, changes: 0.05 },
};
/** Who sits in what: the minibus is always late, the learner always afraid. */
const SHARE = {
  driving: ['timid'], school: ['calm'], wedding: ['calm'], minibus: ['hasty', 'hasty', 'brisk'], courier: ['hasty', 'brisk'], cargo: ['calm', 'brisk'],
  '': ['timid', 'calm', 'calm', 'calm', 'brisk', 'brisk', 'brisk', 'hasty'],
};
export function temperOf(uid, kind = '') {
  const list = SHARE[kind] ?? SHARE[''];
  return list[Math.floor(hash(uid * 7 + 3) * list.length)];
}

/** Acceleration of the Intelligent Driver Model: speed, wished speed, free distance, how fast one closes in. */
export function idm(v, v0, gap, closing = 0, { a = 2.1, b = 2.6, near = 2.2, time = 1.1 } = {}) {
  const wish = near + Math.max(0, v * time + (v * closing) / (2 * Math.sqrt(a * b)));
  return a * (1 - Math.min(2, v / Math.max(v0, 0.5)) ** 4 - (wish / Math.max(gap, 0.3)) ** 2);
}

/**
 * Is the next lane worth it? `here` and `there`: { gap, v } of whoever drives ahead (gap Infinity: nobody), `back`: { gap, v,
 * v0 } of the one behind over there. MOBIL: my gain, less what he loses times my manners, must beat the bother of it.
 */
export function wantsLane(me, here, there, back, { polite = 0.4, changes = 0.2, safe = 2.6, bias = 0 } = {}) {
  if (there.gap < 3 + me.v * 0.35 || back.gap < 2.5 + Math.max(0, back.v - me.v) * 1.5) return false;
  const after = idm(back.v, back.v0 ?? back.v + 2, back.gap, back.v - me.v);
  if (back.gap < 60 && after < -safe) return false;
  const before = idm(back.v, back.v0 ?? back.v + 2, back.gap + there.gap, back.v - there.v);
  const gain = idm(me.v, me.v0, there.gap, me.v - there.v) - idm(me.v, me.v0, here.gap, me.v - here.v);
  return clamp(gain, -9, 9) - polite * Math.max(0, before - after) + bias > changes;
}

/** Do two ways through a junction touch? Points [x, z] every metre and a half or so. */
export function waysCross(a, b, r = 2.7) {
  for (const p of a) for (const q of b) if ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 < r * r) return true;
  return false;
}

/** Would `length` metres of car still fit behind the junction, if the last one of the queue there stands `rear` metres past it? */
export const roomBehind = (rear, length) => rear > length + 1.6;

/**
 * Must a car stop before a zebra? `lane`: where it will cross it, in metres right of the middle; `half`: of its width;
 * people: { b, vb, waits } with their place and speed across the road. `gives`: does he stop for those who still wait?
 */
export function yields(lane, half, people, gives) {
  for (const p of people) {
    const d = lane - p.b;
    if (p.waits) {
      if (gives) return true;
      continue;
    }
    if (Math.abs(d) < half + 0.75) return true;
    // On the way towards the lane, and near it.
    if (d * p.vb > 0 && Math.abs(d) < half + 1 + Math.abs(p.vb) * 3) return true;
  }
  return false;
}

/** Speed that still stops `gap` metres on, gently; and whether that is still possible without a skid. */
export const stopWithin = (gap, brake) => Math.sqrt(2 * brake * Math.max(0, gap));
export const canStop = (v, gap, hard = 5) => v * v < 2 * hard * Math.max(0.05, gap);

/**
 * May somebody step off the kerb? cars: { time, stops } seconds until each is there and whether he is slowing down for him;
 * `need` seconds to get over; `waited` seconds at the kerb: patience makes bold, up to a point.
 */
export function mayCross(cars, need, waited = 0) {
  const least = Math.max(2.4, need * clamp(1.05 - waited * 0.05, 0.6, 1.05));
  return cars.every((c) => c.stops || c.time > least);
}

/** Room for passing something slow on a road with traffic from the front: metres that must be free of it. */
export function passRoom(v, slow, length, coming = 11) {
  const dv = Math.max(1.6, v - slow);
  const time = (length + 9) / dv;
  return { time, own: v * time, free: (v + coming) * time * 1.15 + 6 };
}
