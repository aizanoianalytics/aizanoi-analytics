/** Whoever waits: on the platforms for the train, at the kerb for the bus. They get on when it comes, and others get off. */
import { G, pick, rnd } from '../core/g.js';
import { railDoors } from '../game/transit/train.js';
import { DWELL, platformPoint } from '../game/transit/railway.js';

const BENCH = ['sit', 'sit', 'sit_talk'];
const STAND = ['idle', 'idle', 'idle_fold', 'idle_fold', 'phone', 'phone', 'phone'];
/** How many of the places are taken, per hour: to work and school in the morning, home in the evening. */
const RAIL = [0.05, 0, 0, 0, 0, 0, 0.14, 0.34, 0.4, 0.26, 0.2, 0.2, 0.24, 0.24, 0.22, 0.26, 0.32, 0.4, 0.42, 0.34, 0.24, 0.18, 0.14, 0.09];
const ROAD = [0, 0, 0, 0, 0, 0, 0.2, 0.5, 0.55, 0.36, 0.3, 0.3, 0.34, 0.34, 0.32, 0.4, 0.45, 0.55, 0.55, 0.42, 0.3, 0.2, 0.14, 0.08];
/** Chairs before the screen in Çalı square: taken for the evening's film. */
const FILM = Array.from({ length: 24 }, (_, h) => (h > 19 && h < 23 ? 0.7 : 0.03));
/** Places at a stop: metres along the kerb and towards it. The first three are under the shelter. */
const STOP = [[-1.1, 0.05], [0.2, -0.05], [1.2, 0.1], [-2.7, 0.2], [2.8, 0.1], [3.7, -0.2], [-3.6, -0.1]];

const noise = (a, b) => {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** Free to stand on: nothing within 0.4 m, and level with the place it belongs to. */
function room(world, x, z, y) {
  const q = { x, z };
  world.solid.push(q, 0.4, y);
  return Math.hypot(q.x - x, q.z - z) < 0.02 && Math.abs(world.height(x, z, y + 0.8) - y) < 0.12;
}

/** Entries for `Peds.seats()`: `when` says whether somebody is there at this hour. */
export function waitingPlaces(world) {
  const list = [];
  const add = (seat, busy) => {
    const id = list.length;
    seat.share = 1.2;
    // Another hour, other people in other places.
    seat.when = () => {
      const hour = Math.floor(G.sky.hour) % 24;
      return noise(id, hour) < busy[hour] && !(G.time < seat.next);
    };
    list.push(seat);
  };
  for (const st of world.stations ?? []) {
    st.platforms.forEach((side, i) => {
      const out = Math.sign((side.x - st.x) * Math.cos(st.heading) - (side.z - st.z) * Math.sin(st.heading));
      for (let o = -46.5; o < 47; o += 2.4) {
        const at = o + (noise(o, i + st.x) - 0.5) * 1.2;
        const [x, z] = st.along(at, out * (st.half(at, out) - 1.25 - noise(at, 3) * 0.55));
        const y = world.height(x, z, side.y + 1.2);
        if (Math.abs(y - side.y) > 1.3 || !room(world, x, z, y)) continue;
        const heading = st.heading + (out * Math.PI) / 2 + (noise(at, 5) - 0.5) * 1.5;
        add({ x, z, y, heading, station: st, out, stands: true, roofed: Math.abs(at) < 35, clip: () => pick(STAND) }, RAIL);
      }
    });
  }
  for (const s of world.seats ?? []) {
    // Whoever sits on a platform bench waits for the train on the side they face.
    const st = (world.stations ?? []).find((q) => Math.hypot(q.x - s.x, q.z - s.z) < 60 && Math.abs(q.platforms[0].y - s.y) < 1.3);
    const wait = st && { station: st, out: Math.sign(Math.sin(s.heading) * Math.cos(st.heading) - Math.cos(s.heading) * Math.sin(st.heading)) || 1 };
    for (const e of s.one ? [0] : [-(s.gap ?? 0.45), s.gap ?? 0.45])
      add({ x: s.x + Math.cos(s.heading) * e, z: s.z - Math.sin(s.heading) * e, y: s.y, heading: s.heading, ahead: s.ahead, roofed: !s.open, clip: () => pick(BENCH), ...wait }, s.film ? FILM : RAIL);
  }
  for (const stop of world.stops ?? []) {
    const fx = Math.sin(stop.heading);
    const fz = Math.cos(stop.heading);
    for (const [along, out] of STOP) {
      const pole = stop.shelter ? 2.8 : 0;
      let a = along + (noise(stop.x, along) - 0.5) * 0.4;
      // Beside the pole with the timetable, not inside it.
      if (Math.abs(a - pole) < 0.55) a = pole + (a < pole ? -0.55 : 0.55);
      const x = stop.x + fz * a + fx * out;
      const z = stop.z - fx * a + fz * out;
      const y = world.height(x, z, (stop.y ?? world.terrain(x, z)) + 1);
      if (world.surface(x, z) === 0 || !room(world, x, z, y)) continue;
      add({ x, z, y, heading: stop.heading + (noise(stop.z, along) - 0.5) * 1.8, stop, stands: true, clip: () => pick(STAND) }, ROAD);
    }
  }
  return list;
}

/** Walks in by the points given and is gone behind the door, unless `open` says that it has shut by then. */
function board(ped, way, open) {
  const seat = ped.seated;
  if (!seat) return;
  seat.taken = ped.seated = null;
  seat.next = G.time + rnd(12, 50);
  ped.body.held = null;
  ped.body.overlay(null);
  let up = 0;
  if (!seat.stands) {
    ped.play('stand_up', { loop: false });
    up = G.time + 1;
  } else if (ped.body.loop) ped.body.play('idle', { loop: true });
  let i = 0;
  ped.boards = () => i >= way.length || open();
  ped.life = () => {
    if (ped.fear || !ped.boards()) {
      ped.boards = null;
      return void G.peds.stroll(ped);
    }
    if (G.time < up) return;
    if (i === way.length) return void ped.remove();
    const to = way[i++];
    ped.set_({ kind: 'walk', to, speed: 1.35 * ped.pace, way: [to], i: 0, still: 0, stop: 0.22, done: () => {} });
  };
}

/** Looks for the train or bus that stands open next to someone who waits. Called while no order is there. */
export function lookOut(ped) {
  if (G.time < (ped.looks ?? 0)) return;
  ped.looks = G.time + rnd(0.4, 1.2);
  const seat = ped.seated;
  if (!seat) return;
  if (seat.station) {
    const { station: st, out } = seat;
    const nx = Math.cos(st.heading) * out;
    const nz = -Math.sin(st.heading) * out;
    for (const train of G.transit?.rail?.live.values() ?? []) {
      if (train.state.stop?.station.id !== st.id || train.state.dwell > DWELL - 6) continue;
      // Not everybody wants this line; whoever lets a train go decides again at the next one.
      if (ped.asked !== train) {
        ped.asked = train;
        ped.lets = Math.random() < 0.4;
      }
      if (ped.lets) continue;
      const point = G.transit.rail.boarding(train, ped.pos, 1.3 * (DWELL - 3 - train.state.dwell))?.point;
      if (!point) continue;
      const dx = point.x - st.x;
      const dz = point.z - st.z;
      const lat = dx * nx + dz * nz;
      // The train on the other side of the platform is not theirs.
      if (lat < 0) continue;
      const deep = st.half(dx * Math.sin(st.heading) + dz * Math.cos(st.heading), out) - lat + 0.35;
      // First along the platform until the door is opposite, then in.
      const rest = lat - (ped.pos.x - st.x) * nx - (ped.pos.z - st.z) * nz;
      const far = Math.hypot(point.x - ped.pos.x, point.z - ped.pos.z) > 3.9;
      return board(ped, [...(far ? [{ x: point.x - nx * rest, z: point.z - nz * rest }] : []), { x: point.x, z: point.z }, { x: point.x + nx * deep, z: point.z + nz * deep }], () => train.state.stop?.station.id === st.id && train.open > 0.5);
    }
    return;
  }
  for (const rec of G.transit?.road?.live ?? []) {
    if (rec.kind !== 'citybus' || !(rec.open > 0.85) || Math.hypot(rec.car.pos.x - ped.pos.x, rec.car.pos.z - ped.pos.z) > 12) continue;
    const door = G.transit.road.roadDoor(rec);
    return board(ped, [{ x: door.x, z: door.z }], () => rec.open > 0.6);
  }
}

/** A few get off every train and bus that opens its doors in the neighbourhood. */
export function alight(peds) {
  const eye = G.camera.position;
  // Too late: the doors have shut before them.
  for (const ped of peds.crowd)
    if (ped.boards && !ped.boards()) {
      ped.boards = null;
      ped.set_(null);
      peds.stroll(ped);
    }
  for (const rec of G.transit?.road?.live ?? []) {
    if (rec.kind !== 'citybus') continue;
    if (rec.open < 0.1) rec.emptied = false;
    if (rec.open < 0.85 || rec.emptied) continue;
    rec.emptied = true;
    const { car } = rec;
    const d = Math.hypot(car.pos.x - eye.x, car.pos.z - eye.z);
    if (d < 9 || d > 90) continue;
    const busy = ROAD[Math.floor(G.sky.hour) % 24];
    for (const along of [4.3, 3.3, 2.3]) {
      if (Math.random() > busy || peds.crowd.length > peds.target + 8) continue;
      const p = car.point(-car.width / 2 - 1.1, 0, along);
      const y = G.world.height(p.x, p.z, car.pos.y + 1);
      if (G.world.surface(p.x, p.z) === 0 || !room(G.world, p.x, p.z, y)) continue;
      peds.stroll(peds.person(p.x, p.z, y, { heading: car.heading - Math.PI / 2 }));
    }
  }
  for (const train of G.transit?.rail?.live.values() ?? []) {
    const { stop } = train.state;
    if (!stop) train.emptied = null;
    if (!stop || train.open < 0.83 || train.emptied === stop) continue;
    train.emptied = stop;
    const st = G.world.stations.find((s) => s.id === stop.station.id);
    if (!st || Math.hypot(st.x - eye.x, st.z - eye.z) > 110) continue;
    const busy = RAIL[Math.floor(G.sky.hour) % 24] * 1.6;
    for (const car of train.cars) {
      const sign = Math.cos(car.heading - st.platforms[0].heading) > 0 ? 1 : -1;
      for (const z of railDoors(train.model)) {
        if (Math.random() > busy || peds.crowd.length > peds.target + 8) continue;
        const p = platformPoint(car, st, sign * z, G.world);
        // Not out of thin air right before the camera.
        if (Math.hypot(p.x - eye.x, p.z - eye.z) < 9) continue;
        peds.stroll(peds.person(p.x, p.z, p.y, { heading: Math.atan2(st.x - p.x, st.z - p.z) }));
      }
    }
  }
}
