/**
 * Passengers of trains, buses and minibuses. They never leave their places, so everybody of one model shares one pose:
 * a full carriage costs a handful of pose rows and a few instanced calls.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, seeded } from '../core/g.js';
import { seatPoint } from './person.js';
import { B, Bodies, Clips, Crowd, Pose, solve, store, takeRow } from './rig.js';

const CAST = ['m_young', 'f_adult', 'm_adult', 'f_young', 'f_scarf', 'm_old', 'f_young2', 'm_hoodie', 'f_old', 'f_scarf2', 'm_young2', 'm_adult2', 'f_suit', 'm_suit', 'm_old2', 'm_shop'];
const STANDING = ['m_young2', 'f_young2', 'm_adult2', 'm_hoodie', 'f_suit'];
/** At the wheel of vehicles nobody was spawned for; the same order as in traffic.js, so that whoever is spawned later looks alike. */
const DRIVERS = ['m_adult', 'f_adult', 'm_worker', 'm_old2', 'f_scarf', 'm_young2'];
/** Seen as single people up to here; beyond, the tinted glass hides them. */
export const SIGHT = 70;
const CLOSE = 6.5;

const groups = new Set();
const poses = new Map();
let P = null;
const at = new THREE.Vector3(), wheel = new THREE.Vector3(), eye = new THREE.Vector3(), M = new THREE.Matrix4(), T = new THREE.Matrix4();
const view = new THREE.Frustum(), ball = new THREE.Sphere();
const nod = new THREE.Quaternion(), own = new THREE.Quaternion(), euler = new THREE.Euler();

/** Turns one bone further, in the axes of the body. */
function bend(bone, x, y) {
  const i = B[bone] * 4;
  own.fromArray(P.r, i).premultiply(nod.setFromEuler(euler.set(x, y, 0)));
  own.toArray(P.r, i);
}

/** The pose everybody of a model shares; `hip` is where its pelvis is. */
function pose(id, stands, moving, drives) {
  const key = drives ? `${id}=` : stands ? `${id}+` : id;
  let p = poses.get(key);
  if (!p) {
    const n = CAST.indexOf(id);
    const her = Bodies[id].index.sex === 'female' ? 'f' : 'm';
    p = { row: takeRow(), n, hip: [0, 0, 0], time: -1, clip: drives ? 'drive' : stands ? (n % 2 ? `idle_${her}` : 'idle_fold') : n % 5 === 1 ? 'sit_talk' : `sit_${her}` };
    if (p.row < 0) return null;
    poses.set(key, p);
  }
  if (p.time < 0 || (moving && p.time !== G.time)) {
    p.time = G.time;
    const t = G.time * (0.82 + 0.03 * (p.n % 7)) + p.n * 0.7;
    P ??= new Pose();
    P.sample(Clips[p.clip], t);
    // Leaning back rather than over the knees, as at a table.
    if (!stands && !drives) bend('spine_01', p.clip === 'sit_talk' ? -0.2 : -0.06, 0);
    // Some look out of the window, some at the phone in their lap.
    const turn = Math.sin(t * 0.21) * Math.min(1, Math.abs(Math.sin(t * 0.09)) * 3);
    if (p.clip.startsWith('sit_') && p.clip !== 'sit_talk' && p.n % 3 === 0) bend('neck_01', 0.42 + 0.05 * turn, 0);
    else bend('neck_01', 0.04, 0.5 * turn);
    const kind = Bodies[id], s = solve(P, kind, false), k = B.pelvis * 3;
    p.hip = [s.p[k], s.p[k + 1], s.p[k + 2]];
    store(p.row, s, kind);
  }
  return p;
}

/** Fills places [x, y, z, heading, stands] with people: `share` of them are taken. y is the cushion, or the floor for those who stand. */
export function board(places, seed, share) {
  const r = seeded(seed), people = [];
  for (const [x, y, z, h = 0, stands] of places) {
    if (r() > (stands ? share * 0.7 : share)) continue;
    const cast = stands ? STANDING : CAST;
    people.push({ x, y, z, h: h + (r() - 0.5) * (stands ? 2.4 : 0.16), stands, id: cast[Math.floor(r() * cast.length)], layer: Math.floor(r() * 3), tone: 0.84 + r() * 0.24 });
  }
  return people;
}

export const Riders = {
  /** `group`: {matrix, people, shown(), taken: [x, z] of a place the player has}. */
  add(group) {
    groups.add(group);
    return group;
  },
  remove(group) {
    groups.delete(group);
  },

  /** Between Crowd.begin and Crowd.end. */
  draw() {
    const cam = G.camera;
    if (!cam || !Bodies[CAST[0]]) return;
    cam.updateMatrixWorld();
    view.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    eye.setFromMatrixPosition(cam.matrixWorld);
    for (const g of groups) {
      g.seen = false;
      if (!g.people.length || !g.shown()) continue;
      at.setFromMatrixPosition(g.matrix);
      const away = at.distanceTo(eye);
      if (away > SIGHT) continue;
      g.seen = true;
      if (!view.intersectsSphere(ball.set(at, 14))) continue;
      for (const q of g.people) {
        if (g.taken && Math.hypot(q.x - g.taken[0], q.z - g.taken[1]) < 0.36) continue;
        at.set(q.x, q.y + (q.stands ? 1.4 : 0.5), q.z).applyMatrix4(g.matrix);
        const d = at.distanceTo(eye);
        if (d < 0.6) continue;
        const kind = Bodies[q.id], p = pose(q.id, q.stands, d < 25);
        if (!p) continue;
        M.copy(g.matrix).multiply(T.makeRotationY(q.h).setPosition(q.x, q.y, q.z));
        // The hips rest on the cushion; feet stay on the floor of those who stand.
        if (!q.stands) M.multiply(T.makeTranslation(-p.hip[0], 0.1 - p.hip[1], -p.hip[2]));
        Crowd.put(kind, M, p.row, Math.min(q.layer, kind.layers - 1), q.tone, d > CLOSE);
      }
    }
    for (const v of G.vehicles?.list ?? []) if ((v.eye ?? 99) < 45) this.drawDriver(v);
  },

  /** Vehicles in service and far traffic only know the name of their driver, or none at all. */
  drawDriver(v) {
    const named = v.driver && !v.driver.body;
    if (v.gone || v.bike || v.wrecked || !v.look.group.visible || !(named || (!v.driver && v.pilot && v.ambient && !v.ambient.driver))) return;
    const id = named ? (v.driver.name === 'Taxi driver' ? 'm_adult2' : 'm_adult') : DRIVERS[v.uid % DRIVERS.length];
    const p = pose(id, false, v.eye < 25, true);
    if (!p) return;
    seatPoint(v, 0, wheel);
    M.copy(v.look.group.matrix).multiply(T.makeTranslation(wheel.x - p.hip[0], wheel.y - p.hip[1], wheel.z - p.hip[2]));
    Crowd.put(Bodies[id], M, p.row, v.uid % Bodies[id].layers, 1, v.eye > CLOSE);
  },
};

/** Buses and minibuses on the road: whoever they carry gets out when the vehicle is taken or breaks down. */
export function busRiders() {
  for (const v of G.vehicles?.list ?? []) {
    const places = v.look?.model?.index.places;
    if (!places) continue;
    const own = v.driver === G.player || v.wrecked || v.gone;
    if (v.crew) {
      v.crew.taken = G.transit?.ride?.rec?.car === v ? G.transit.ride.place : null;
      if (own) {
        Riders.remove(v.crew);
        if (!v.gone) flee(v);
        v.crew = null;
        v.crewed = true;
      }
      continue;
    }
    if (own || !v.driver || v.crewed) continue;
    v.crewed = true;
    // The school run has dropped everybody off.
    const people = v.livery === 8 ? [] : board(places, Math.floor(v.pos.x * 7 + v.pos.z * 13) & 0xffff, v.id === 'citybus' ? 0.42 : 0.5);
    v.crew = Riders.add({ vehicle: v, matrix: v.look.group.matrix, people, shown: () => v.look.group.visible && !v.gone });
  }
  for (const g of groups) if (g.vehicle?.gone) groups.delete(g);
}

function flee(v) {
  for (const [i, q] of v.crew.people.slice(0, 3).entries()) {
    const p = v.point(-v.width / 2 - 0.7 - i * 0.5, 0, 0.3 - i * 0.8);
    if (G.world.solid.between(v.pos.x, v.pos.z, p.x, p.z, v.pos.y + 0.6)) continue;
    const ped = G.peds.person(p.x, p.z, G.world.height(p.x, p.z, v.pos.y + 0.8), { heading: v.heading - Math.PI / 2, variant: q.layer, tone: q.tone }, q.id);
    G.peds.stroll(ped);
    ped.flee(G.player.pos, 6 + i);
  }
}
