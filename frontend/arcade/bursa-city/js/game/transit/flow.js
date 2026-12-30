/**
 * The rules of a ride on BursaRay, without anything to draw: reasons, words, presses and ways.
 * Boarding by walking in, seconds instead of clock times and the wish to get off are after the street tram of
 * "İstanbul: Two Sides" by emnakyz (src/gameplay/streetTram.ts, MIT licence); the kept press after "Leonida"
 * (src/systems/weapons/index.ts, MIT licence). Texts of both licences: js/vendor/ported.LICENSE.
 */
import { tl } from './fares.js';

export const REACH = 3.9;
export const OPEN = 0.35;
export const EARLY = 3;
/** Nobody waits longer than this for the first train of the morning. */
const NIGHT = 62;

const clean = (n) => Math.max(0, Math.ceil(n - 0.05));

/** A press counts for a moment, so that one made too early is not lost. */
export class Press {
  constructor(keep = EARLY) { this.keep = keep; this.left = 0; }
  tick(dt, hit) { this.left = hit ? this.keep : Math.max(0, this.left - dt); }
  get kept() { return this.left > 0; }
  take() { const yes = this.left > 0; this.left = 0; return yes; }
}

/** Walking at an open door. `door` and `vel` are vectors on the ground; `past`: on the very edge, walking off it. */
export class WalkIn {
  constructor() { this.time = 0; this.rest = 0; }
  /** Just got off: nobody is taken straight back in. */
  pause(seconds = 1.5) { this.rest = seconds; this.time = 0; }
  tick(dt, door, vel, past = false) {
    this.rest = Math.max(0, this.rest - dt);
    const v = door ? Math.hypot(vel.x, vel.z) : 0, d = door ? Math.hypot(door.x, door.z) : Infinity;
    const at = v > 0.4 && (past || d < 1.2 && (d < 0.45 || (door.x * vel.x + door.z * vel.z) / (d * v) > 0.5));
    this.time = at && !this.rest ? this.time + dt : 0;
    return this.time >= 0.15;
  }
}

/** A walking key that went down while the doors stood open. One held since before means nothing. */
export class WalkOut {
  constructor() { this.held = true; }
  tick(amount, open) {
    const now = amount > 0.5, fresh = now && !this.held && open;
    this.held = now;
    return fresh;
  }
}

export const hhmm = (when) => {
  const min = ((Math.round(when) % 1440) + 1440) % 1440;
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
};

/** The first train of a line that can still be caught. A game minute is a second of play. */
export function nextTrain(starts, arrival, dwell, now) {
  let at = Infinity;
  for (const s of starts) if (s + arrival + dwell - 2 >= now && s + arrival < at) at = s + arrival;
  return at < Infinity ? { at, eta: Math.max(0, at - now), left: Math.max(0, at + dwell - now), here: at <= now } : null;
}

/** Whether a line rests until the morning: its next train is one of the first after four o'clock. */
const rests = ({ next }) => !next || next.eta > NIGHT && next.at % 1440 > 240 && next.at % 1440 < 400;
/** Whether no train comes before the morning: nobody pays then. */
export const shut = (rows) => rows.every(rests);

/** Why there is no riding now, in words, or null. */
export function why({ vehicle, stars, mission, activity, rows, ticket, balance = 0, price = 0 }) {
  if (vehicle) return 'Get out of the vehicle to take the train';
  if (stars) return 'No train while the police are after you: lose them first';
  if (mission) return 'No train during a job: finish it first';
  if (activity) return 'No train now: finish what you are doing first';
  if (rows && shut(rows)) {
    const first = Math.min(...rows.map((r) => r.next?.at ?? Infinity));
    return `BursaRay is closed${first < Infinity ? ` · first train at ${hhmm(first)}` : ''}`;
  }
  if (!ticket && balance < price) return `Not enough money: a journey costs ${tl(price)}, you have ${tl(Math.max(0, balance))}`;
  return null;
}

/** Where something lies for somebody looking along yaw (forward is sin, cos). */
export function side(dx, dz, yaw) {
  const a = Math.atan2(dz * Math.sin(yaw) - dx * Math.cos(yaw), dx * Math.sin(yaw) + dz * Math.cos(yaw));
  return Math.abs(a) < Math.PI / 4 ? 'ahead' : Math.abs(a) > Math.PI * 0.75 ? 'behind you' : a > 0 ? 'on your right' : 'on your left';
}

/** The train the green ring stands for: one that is here, the nearer first, or else the next to come. It stays with `last` while that can be caught. */
export function ringRow(rows, last) {
  const at = (r) => (r.next.here ? r.metres / 1000 : 1 + r.next.eta);
  const seen = rows.filter((r) => r.next && r.metres != null && (r.next.here ? r.next.left > r.metres / 5 : r.next.eta < 25));
  return seen.find((r) => r.name === last) ?? (seen.length ? seen.reduce((a, b) => (at(b) < at(a) ? b : a)) : null);
}

/** Both directions on one line, the one that comes first in front. `ring`: the ring shows its door, `metres` away. */
export function platformText(rows) {
  return [...rows].sort((a, b) => (a.next?.at ?? Infinity) - (b.next?.at ?? Infinity)).map((row) => {
    const { name, next, where } = row;
    if (rests(row)) return `${name}: no more trains tonight`;
    if (row.ring) {
      const spot = row.metres < 2.5 ? 'wait here' : `green ring, ${Math.round(row.metres)} m ${where}`;
      return next.here ? `${name} is here: ${spot}` : next.eta < 1 ? `${name} arriving: ${spot}` : `${name} in ${clean(next.eta)} s: ${spot}`;
    }
    if (next.here) return `${name} is here, ${where}`;
    return next.eta < 4 ? `${name} arriving ${where}` : `${name} in ${clean(next.eta)} s ${where}`;
  }).join(' · ');
}

export function gateText(price, ticket) {
  return ticket ? 'Go through · your journey is paid' : `Pay ${tl(price)} and go through`;
}

export function doorText(name, left, price, ticket) {
  const rest = left < 7 ? `doors closing in ${clean(left)} s` : `${clean(left)} s`;
  return ticket ? `Doors open: walk in · ${name} · ${rest}` : `Pay ${tl(price)} and board · ${name} · ${rest}`;
}

export function wayText(kind, metres, where, dy) {
  const steps = dy > 1.5 ? ', up the stairs' : dy < -1.5 ? ', down the stairs' : '';
  const goal = { pay: 'BursaRay: the green ring leads to the turnstile', in: 'To the trains: follow the green ring', out: 'Way out: follow the green ring' }[kind];
  return `${goal} · ${Math.max(1, Math.round(metres))} m ${where}${steps}`;
}

/** The calls of a ride as seen by its passenger: where the train stands or what comes next. */
export function ahead(stops, dwell, age) {
  const i = stops.findIndex((s) => s.arrival + dwell > age);
  if (i < 0) return { stop: null, left: 0, last: true };
  const s = stops[i], here = age >= s.arrival;
  return { stop: s, here, eta: Math.max(0, s.arrival - age), left: s.arrival + dwell - age, last: i === stops.length - 1 };
}

/** What stands on the screen aboard, and whether the interact key does anything now. */
export function rideText({ line, name, here, eta, left, last, open, boarded, want }, back) {
  if (!name) return { key: true, text: `Turn back now · or stay seated, this train brings you back to ${back}` };
  if (here && open) {
    const rest = `leaves in ${clean(left)} s`;
    if (boarded) return { key: true, text: `${line} ${rest} · get off again` };
    return { key: true, text: `Doors open: walk out · ${name}${last ? ', the last stop on the map' : ''} · ${rest}` };
  }
  if (here) return { key: false, text: `${line} · ${name}` };
  const when = `${name} in ${clean(eta)} s${last ? ', the last stop on the map' : ''}`;
  return want ? { key: false, text: `${line} · you get off at ${when}` } : { key: true, text: `Get off at ${when} · ${line}` };
}

/** Pays out what an old game still owed for its last journey. */
export function owed(ledger) {
  const amount = ledger?.refund?.amount ?? 0;
  if (ledger?.refund) delete ledger.refund;
  return amount > 0 ? amount : 0;
}

/** The recorded walks round a station as one net; points nearer than half a metre are the same. */
export function walkNet(walks) {
  const nodes = [], edges = [];
  const node = ([x, y, z]) => {
    let i = nodes.findIndex((n) => Math.hypot(n.x - x, n.y - y, n.z - z) < 0.5);
    if (i < 0) i = nodes.push({ x, y, z, links: [] }) - 1;
    return i;
  };
  for (const walk of walks) {
    let old = -1;
    for (const p of walk) {
      const i = node(p);
      if (old >= 0 && old !== i && !nodes[old].links.some((l) => l.to === i)) {
        const len = Math.hypot(nodes[i].x - nodes[old].x, nodes[i].z - nodes[old].z);
        nodes[old].links.push({ to: i, len });
        nodes[i].links.push({ to: old, len });
        edges.push([old, i, len]);
      }
      old = i;
    }
  }
  return { nodes, edges };
}

/** Metres from every node to the nearest goal, and the node to go to next. */
export function field({ nodes }, goals) {
  const d = nodes.map(() => Infinity), next = nodes.map(() => -1), left = new Set();
  for (const g of goals) { d[g] = 0; left.add(g); }
  while (left.size) {
    let i = -1;
    for (const k of left) if (i < 0 || d[k] < d[i]) i = k;
    left.delete(i);
    for (const { to, len } of nodes[i].links) if (d[i] + len < d[to] - 1e-9) { d[to] = d[i] + len; next[to] = i; left.add(to); }
  }
  return { d, next };
}

/** Stairs have railings: they are entered at their ends only. */
const steep = (p, q, len) => Math.abs(q.y - p.y) > len * 0.25;

/** The point to walk to from pos: a corner of the way that is not reached yet. `wide`: how far off a walk one may stand; `feet`: where the ways come down to the street. */
export function step(net, { d, next }, pos, wide = 5, feet = []) {
  const { nodes, edges } = net;
  let best = Infinity, at = -1;
  const offer = (cost, i) => { if (cost < best) { best = cost; at = i; } };
  for (const [a, b, len] of edges) {
    const p = nodes[a], q = nodes[b];
    const t = Math.min(1, Math.max(0, len ? ((pos.x - p.x) * (q.x - p.x) + (pos.z - p.z) * (q.z - p.z)) / (len * len) : 0));
    const off = Math.hypot(p.x + (q.x - p.x) * t - pos.x, p.z + (q.z - p.z) * t - pos.z);
    const dy = Math.abs(p.y + (q.y - p.y) * t - pos.y);
    if (off > (steep(p, q, len) ? 1.3 : wide) || dy > 1.3) continue;
    const cost = off * 2 + dy * 10; // the platform beside the stairs is on the other side of a railing
    offer(cost + len * t + d[a], a);
    offer(cost + len * (1 - t) + d[b], b);
  }
  // From the street: the foot of one of the ways up.
  if (at < 0) nodes.forEach((n, i) => {
    const off = Math.hypot(n.x - pos.x, n.z - pos.z);
    if (off < 140 && feet.some((q) => Math.hypot(n.x - q.x, n.z - q.z) < 1) && Math.abs(n.y - pos.y) < 8) offer(off * 1.5 + d[i], i);
  });
  if (at < 0) return null;
  for (let to = next[at]; to >= 0; at = to, to = next[at]) {
    const d = Math.hypot(nodes[at].x - pos.x, nodes[at].z - pos.z);
    if (d > (steep(nodes[at], nodes[to], Math.hypot(nodes[to].x - nodes[at].x, nodes[to].z - nodes[at].z)) ? 0.8 : 1.3)) break;
  }
  return nodes[at];
}
