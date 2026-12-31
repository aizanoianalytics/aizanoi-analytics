/**
 * The film camera: whoever drives, or lets himself be driven, sees the ride from the kerb, from low behind the car, from
 * beside its wheels and from the height of the roofs, with a cut every few seconds. Which shot comes when is in
 * filmrules.js. That a cinematic camera has four such places is an idea of port-calloway (NovaIMario); own code.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, damp, dampAngle, wrap } from './g.js';
import { SURF } from '../world/data.js';
import { Cutter, lens } from './filmrules.js';

const at = new THREE.Vector3();
const eye = new THREE.Vector3();

/** Nothing solid between two points, and no post close before the lens (the first 80 % of the way). */
export function clearView(x, y, z, tx, ty, tz) {
  const w = G.world;
  const d = Math.hypot(tx - x, tz - z);
  if (d > 0.5 && w.solid.ray(x, y, z, (tx - x) / d, (tz - z) / d, d, (ty - y) / d) < d - 0.5) return false;
  let clear = true;
  for (let k = 0; k <= 0.8 && clear; k += Math.min(0.2, 2.5 / Math.max(d, 1))) {
    const px = x + (tx - x) * k, py = y + (ty - y) * k, pz = z + (tz - z) * k;
    w.solid.near(px, pz, 1, null, (q) => {
      if (q.y1 > py - 0.1 && q.y0 < py + 0.4 && q.ref !== 'bush' && Math.hypot(q.x - px, q.z - pz) < q.r + (k < 0.3 ? 0.75 : 0.2)) clear = false;
    });
  }
  return clear;
}
/** Somebody or something tall in the first metres before the lens. */
function crowded(x, y, z, own = null) {
  for (const v of G.vehicles.list) if (v !== own && Math.abs(v.pos.y - y) < 3 && (v.pos.x - x) ** 2 + (v.pos.z - z) ** 2 < (v.length / 2 + 0.8) ** 2) return true;
  let yes = false;
  G.vehicles.around(x, z, 4, (o) => { if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.hl + 0.6) ** 2) yes = true; });
  return yes;
}

/** A car, driven or parked, between a low camera and what it films. */
function hidden(x, z, o) {
  const dx = o.pos.x - x, dz = o.pos.z - z;
  const d = Math.hypot(dx, dz) || 1;
  let yes = false;
  const test = (px, pz, r) => {
    const f = ((px - x) * dx + (pz - z) * dz) / d;
    if (f > 0 && f < d - o.length * 0.7 && Math.abs((px - x) * dz - (pz - z) * dx) / d < r) yes = true;
  };
  for (const v of G.vehicles.list) if (v !== o.car && Math.abs(v.pos.y - o.pos.y) < 2.5) test(v.pos.x, v.pos.z, v.width * 0.6);
  if (d < 45) G.vehicles.around((x + o.pos.x) / 2, (z + o.pos.z) / 2, d / 2, (q) => test(q.x, q.z, 0.9));
  return yes;
}

export class FilmCam {
  constructor(camera) {
    this.camera = camera;
    this.cut = new Cutter();
    this.of = null;
    this.on = false;
  }

  /** The way on: a point `d` metres ahead, and which way it runs there. */
  ahead(o, d) {
    if (o.ahead) return o.ahead(d);
    const p = o.car?.pilot;
    if (p?.pts?.length > p.at + 1 && !p.free) {
      const s = p.s + d;
      let i = p.at;
      while (i < p.pts.length - 1 && p.pts[i].s < s) i++;
      const q = p.pts[i];
      if (q.s >= s - 6) return { x: q.x, z: q.z, tx: q.tx, tz: q.tz };
    }
    const way = Math.atan2(o.vx, o.vz);
    const h = o.speed > 2 ? way : o.heading;
    const x = o.pos.x + Math.sin(h) * d, z = o.pos.z + Math.cos(h) * d;
    // By hand he will most likely stay on the street.
    const n = G.world.nearestRoad(x, z);
    if (n && n.d < 14 && Math.abs(n.tx * Math.sin(h) + n.tz * Math.cos(h)) > 0.8) {
      const k = n.tx * Math.sin(h) + n.tz * Math.cos(h) > 0 ? 1 : -1;
      return { x: n.x, z: n.z, tx: n.tx * k, tz: n.tz * k };
    }
    return { x, z, tx: Math.sin(h), tz: Math.cos(h) };
  }

  /** A free place beside the way ahead, or null. */
  kerb(o) {
    const w = G.world;
    const far = clamp(o.speed * (o.rail ? 2.4 : 2.2), 16, o.rail ? 46 : 42);
    const p = this.ahead(o, far);
    const y = o.pos.y;
    const side = Math.random() < 0.5 ? 1 : -1;
    const near = o.rail ? [5.5, 8, 11] : [6.4, 8.5, 5, 11];
    for (const off of near) for (const e of [side, -side]) {
      const x = p.x - p.tz * off * e, z = p.z + p.tx * off * e;
      if (w.surface(x, z) === SURF.building) continue;
      const ground = w.height(x, z, y + 2);
      const h = Math.max(ground, w.terrain(x, z)) + (o.rail ? 1.9 : 1.15);
      if (Math.abs(h - y - 1) > 3.5 || crowded(x, h, z)) continue;
      const mid = y + o.height * 0.55;
      const [a, b] = [this.ahead(o, far * 0.55), this.ahead(o, far + 14)];
      if (![a, p, b].every((q) => clearView(x, h, z, q.x, mid, q.z)) || (o.car && hidden(x, z, o))) continue;
      return { x, y: h, z };
    }
    return null;
  }
  /** Where a camera that travels with it stands: metres to the left, up and ahead of its middle. */
  place(kind, o, t) {
    const long = o.length / 2, half = o.width / 2;
    if (kind === 'low') return [half * 0.5, 0.75 + o.height * 0.12, -long - 3.1 - o.height * 0.5];
    if (kind === 'wheel') return [half + 0.95, 0.62 + (o.rail ? 0.9 : 0), o.rail ? 1 : -long * 0.35];
    if (kind === 'side') return [half + 6.5, 1.7, long * 0.4];
    // Down from the roofs, slowly.
    return [2.5, 9.5 - 4.5 * Math.min(1, t / 6), -long - 9.5 + 1.5 * Math.min(1, t / 6)];
  }
  /** Is there room and a view at such a place? */
  open(o, [l, u, f]) {
    const s = Math.sin(this.turn), c = Math.cos(this.turn);
    const x = o.pos.x + c * l + s * f, z = o.pos.z - s * l + c * f;
    const y = o.pos.y + u;
    if (o.car && y < o.pos.y + 3 && crowded(x, y, z, o.car)) return false;
    const mid = o.pos.y + o.height * 0.7;
    const d = Math.hypot(x - o.pos.x, z - o.pos.z) || 1;
    if (G.world.solid.ray(o.pos.x, mid, o.pos.z, (x - o.pos.x) / d, (z - o.pos.z) / d, d + 0.5, (y - mid) / d) < d + 0.4) return false;
    return G.world.height(x, z, o.pos.y + 1.5) + 0.25 < y && G.world.surface(x, z) !== SURF.building;
  }

  start(kind, o) {
    if (kind === 'kerb') {
      const p = this.kerb(o);
      if (!p) return false;
      this.spot = p;
    } else {
      this.turn = o.speed > 3 && !o.rail ? Math.atan2(o.vx, o.vz) : o.heading;
      if (!this.open(o, this.place(kind, o, 0))) return false;
      this.spot = null;
    }
    this.fresh = true;
    return true;
  }

  /**
   * One frame. `o`: {pos, heading, vx, vz, height, length, width, car?, rail?, ahead?}; `hand`: somebody steers by hand and
   * has to see where he goes. False when there is no place to see it from: the usual camera helps out.
   */
  update(dt, o, hand = false) {
    const c = this.camera;
    if (this.of !== (o.key ?? o.car)) {
      this.of = o.key ?? o.car;
      this.cut.reset();
    }
    // No place just now: the usual camera for a while, instead of trying again in every picture.
    if ((this.rest = (this.rest ?? 0) - dt) > 0) return (this.on = false);
    this.on = true;
    o.speed = Math.hypot(o.vx, o.vz);
    const mid = o.pos.y + o.height * 0.55;
    // Is it to be seen? Asked a few times a second.
    if ((this.wait = (this.wait ?? 0) - dt) <= 0) {
      this.wait = 0.12;
      const { kind } = this.cut;
      if (kind === 'kerb' && this.spot) {
        const { x, y, z } = this.spot;
        const d = Math.hypot(o.pos.x - x, o.pos.z - z) || 1;
        this.cut.seen = G.world.solid.ray(x, y, z, (o.pos.x - x) / d, (o.pos.z - z) / d, d, (mid - y) / d) > d - 2 && !(o.car && hidden(x, z, o));
        this.cut.past = (x - o.pos.x) * o.vx + (z - o.pos.z) * o.vz < 0 ? d : -d;
      } else if (kind) {
        this.cut.seen = this.open(o, this.place(kind, o, this.cut.t));
        this.cut.past = -1;
      }
    }
    if (this.cut.tick(dt, { speed: o.speed, hand, rail: !!o.rail }) && !this.cut.next({ hand, rail: !!o.rail, speed: o.speed }, (kind) => this.start(kind, o))) {
      this.rest = 1.2;
      return (this.on = false);
    }
    const { kind, t } = this.cut;
    if (this.spot) {
      eye.set(this.spot.x, this.spot.y, this.spot.z);
      at.set(o.pos.x, mid, o.pos.z);
      const fov = lens(eye.distanceTo(at), o.length);
      this.fov = this.fresh ? fov : damp(this.fov, fov, 5, dt);
    } else {
      const way = o.speed > 3 && !o.rail ? Math.atan2(o.vx, o.vz) : o.heading;
      this.turn = this.fresh ? way : dampAngle(this.turn, way, kind === 'high' ? 1.4 : 4, dt);
      const [l, u, f] = this.place(kind, o, t);
      const s = Math.sin(this.turn), k = Math.cos(this.turn);
      eye.set(o.pos.x + k * l + s * f, o.pos.y + u, o.pos.z - s * l + k * f);
      this.y = this.fresh ? eye.y : damp(this.y, eye.y, 9, dt);
      eye.y = Math.max(this.y, G.world.height(eye.x, eye.z, o.pos.y + 1.5) + 0.25);
      const look = kind === 'wheel' ? [0.1, o.height * 0.4, o.length / 2 + 4] : kind === 'side' ? [0, o.height * 0.5, 1] : [0, o.height * 0.6, kind === 'high' ? 6 : 4];
      at.set(o.pos.x + k * look[0] + s * look[2], o.pos.y + look[1], o.pos.z - s * look[0] + k * look[2]);
      const fov = kind === 'wheel' ? 62 : kind === 'side' ? 44 : kind === 'high' ? 46 : 52;
      this.fov = this.fresh ? fov : damp(this.fov, fov, 5, dt);
    }
    this.fresh = false;
    c.position.copy(eye);
    c.up.set(0, 1, 0);
    c.lookAt(at);
    if (Math.abs(c.fov - this.fov) > 0.02) {
      c.fov = this.fov;
      c.updateProjectionMatrix();
    }
    return true;
  }
  /** Which way the picture looks: ears and steps go by it. */
  get yaw() {
    return wrap(Math.atan2(at.x - eye.x, at.z - eye.z));
  }
  stop() {
    this.of = null;
    this.on = false;
  }
}
