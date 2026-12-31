import { clamp } from '../../core/g.js';

export const CAR = 27;
export const GAP = 27.25;
/** Long enough to find a door. */
export const DWELL = 26;
export const EDGE = 95;
export const PEAK = 19;
const DAY = 1440;
const OPEN = 360;
const CLOSE = 1470;
/** Least time between two trains on the same rails: one has left its stop before the next pulls in. */
export const BLOCK = DWELL + 18;

export const clock = (sky) => Math.floor(+sky.date / 86400000) * DAY + sky.hour * 60;
export const headway = (h) => h >= 7 && h < 10 || h >= 16 && h < 20 ? 6 : h >= 10 && h < 16 ? 8 : 10;

export function railPoint(track, s) {
  const pts = track.pts;
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (pts[m].s <= s) lo = m;
    else hi = m;
  }
  const a = pts[lo], b = pts[hi];
  const l = b.s - a.s;
  const t = clamp((s - a.s) / l, 0, 1);
  const tx = (b.x - a.x) / l, tz = (b.z - a.z) / l;
  return { x: a.x + (s - a.s) * tx, z: a.z + (s - a.s) * tz, d: a.d + (b.d - a.d) * t, tx, tz };
}

export function carPose(world, track, s) {
  const a = railPoint(track, s - 9), b = railPoint(track, s + 9);
  const ya = world.terrain(a.x, a.z) - a.d + 0.3, yb = world.terrain(b.x, b.z) - b.d + 0.3;
  return {
    x: (a.x + b.x) / 2, y: (ya + yb) / 2, z: (a.z + b.z) / 2,
    heading: Math.atan2(b.x - a.x, b.z - a.z),
    pitch: Math.atan2(yb - ya, Math.hypot(b.x - a.x, b.z - a.z)),
  };
}

function leg(from, to, start) {
  const length = to - from;
  const ramp = Math.min(14, Math.sqrt(length / 1.45));
  const top = Math.min(PEAK, length / ramp);
  return { from, to, start, top, ramp, time: length / top + ramp };
}

export function railLine(track, stations, index) {
  const stops = stations.flatMap((station) => station.stops.filter((t) => t.track === index).map(({ s }) => ({ station, s }))).sort((a, b) => a.s - b.s);
  let from = -EDGE, start = 0;
  const legs = [];
  for (const stop of [...stops, { s: track.length + EDGE }]) {
    const l = leg(from, stop.s, start);
    legs.push(l);
    start += l.time;
    if (stop.station) {
      stop.arrival = start;
      start += DWELL;
    }
    from = stop.s;
  }
  return { index, track, stops, legs, duration: start };
}

function rampDist(t, l) {
  return l.top * (t - l.ramp / Math.PI * Math.sin(Math.PI * t / l.ramp)) / 2;
}

export function runAt(line, age) {
  for (let i = 0; i < line.legs.length; i++) {
    const l = line.legs[i], t = age - l.start;
    if (t < 0) break;
    if (t < l.time) {
      const left = l.time - t;
      if (t < l.ramp) return { s: l.from + rampDist(t, l), v: l.top * (1 - Math.cos(Math.PI * t / l.ramp)) / 2 };
      if (left < l.ramp) return { s: l.to - rampDist(left, l), v: l.top * (1 - Math.cos(Math.PI * left / l.ramp)) / 2 };
      return { s: l.from + l.top * (t - l.ramp / 2), v: l.top };
    }
    if (line.stops[i] && t < l.time + DWELL) return { s: l.to, v: 0, stop: line.stops[i], dwell: t - l.time };
  }
  return null;
}

export function doorAmount(dwell) {
  if (dwell == null) return 0;
  const x = clamp(Math.min((dwell - 0.35) / 0.95, (DWELL - dwell) / 1.2), 0, 1);
  return x * x * (3 - 2 * x);
}

/** Age at which the front of a train passes s. */
export function ageAt(line, s) {
  let lo = 0, hi = line.duration - 0.01;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if ((runAt(line, mid)?.s ?? Infinity) < s) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** Ties an M1 line to the M2 line it shares rails with: its trains pass the junction this long after an M2 train. */
export function follow(line, own, lead, shared) {
  line.lead = lead;
  line.lag = ageAt(lead, shared) + 20 - ageAt(line, own);
}

export const following = (line, trips) =>
  trips.map((t) => ({ ...t, line, start: t.start + line.lag, model: t.model === 'metro_a' ? 'metro_b' : 'metro_a' }));

export function departures(line, day) {
  if (line.lead) return following(line, departures(line.lead, day));
  const { index, duration } = line;
  const out = [];
  let last = -Infinity;
  // A game minute is one simulation second. Merge unrenderable slots behind a red block rather than stacking trains.
  for (let t = OPEN + index * 4; t + duration < CLOSE; t += headway((t / 60) % 24)) {
    if (t - last < BLOCK) continue;
    last = t;
    out.push({ line, start: day * DAY + t, model: out.length % 2 ? 'metro_b' : 'metro_a', count: (out.length + index) % 3 ? 2 : 1 });
  }
  return out;
}

export function platformPoint(car, station, offset = 0, world) {
  const [a, b] = station.platforms;
  const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
  const tx = Math.sin(a.heading), tz = Math.cos(a.heading);
  const s = clamp((car.x - cx) * tx + (car.z - cz) * tz + offset, -53, 53);
  const side = Math.sign((car.x - cx) * tz - (car.z - cz) * tx) || 1;
  const x = cx + tx * s, z = cz + tz * s;
  return { x: x + tz * side * 2.55, z: z - tx * side * 2.55, y: world ? world.terrain(x, z) + 1.25 : a.y, heading: car.heading, side };
}

export function nextDeparture(line, after) {
  const day = Math.floor(after / DAY);
  for (let d = day - 1; d <= day + 1; d++) {
    const trip = departures(line, d).find((r) => r.start >= after);
    if (trip) return trip;
  }
  return null;
}

export function entryAge(line) {
  let lo = 0, hi = line.stops[0].arrival;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (runAt(line, mid).s < 52) lo = mid;
    else hi = mid;
  }
  return hi;
}
