/** Two wipers on the windscreen, seen from the driver's seat while it rains. At rest the ones of the model itself are enough. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { K } from './models.js';

const TURNS = 24;
const JOINTS = 9;
const SWEEP = 1.75;
/** Along the blade: half width in metres, and lift off the glass. */
const HALF = (s) => (s < 0.55 ? 0.0075 : 0.0055);
const LIFT = (s) => 0.012 + 0.02 * Math.max(0, 0.55 - s);

/** Points of every blade at every turn, on the glass; null where a vehicle has no windscreen to speak of. */
function survey(v, eye) {
  const { position, extra } = v.look.model.geometry.attributes;
  const idx = v.look.model.geometry.index.array;
  const n = new THREE.Vector3();
  let panes = [];
  for (let i = 0; i < idx.length; i += 3) {
    if ((extra.array[idx[i] * 4 + 3] & 63) !== K.glass) continue;
    const t = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(position.array, idx[i + k] * 3));
    if (Math.max(t[0].z, t[1].z, t[2].z) < eye.z + 0.1) continue;
    n.subVectors(t[1], t[0]).cross(t[2].clone().sub(t[0])).normalize();
    if (Math.abs(n.x) < 0.75) panes.push(t);
  }
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  const cast = (from, dir, reach) => {
    ray.origin.copy(from);
    ray.direction.copy(dir);
    let best = reach;
    for (const [a, b, c] of panes) if (ray.intersectTriangle(a, b, c, false, hit)) best = Math.min(best, hit.distanceTo(from));
    return best < reach ? ray.at(best, new THREE.Vector3()) : null;
  };
  const middle = new THREE.Vector3(0, eye.y, eye.z);
  const seen = [-0.14, -0.05, 0.03, 0.12, 0.2].map((y) => cast(middle, new THREE.Vector3(0, y, 1).normalize(), 2.5)).filter(Boolean);
  if (seen.length < 2) return null;
  const [low, high] = [seen[0], seen.at(-1)];
  const up = high.clone().sub(low).setX(0).normalize();
  if (up.y < 0.2) return null;
  const out = new THREE.Vector3(0, -up.z, up.y);
  const flat = (p) => p.clone().sub(low);
  panes = panes.filter((t) => t.every((p) => Math.abs(flat(p).dot(out)) < 0.4));
  let [side, foot, head] = [0, 0, 0];
  for (const t of panes) for (const p of t) {
    side = Math.max(side, Math.abs(p.x));
    if (Math.abs(p.x) > side * 0.6) continue;
    foot = Math.min(foot, flat(p).dot(up));
    head = Math.max(head, flat(p).dot(up));
  }
  if (side < 0.4 || head - foot < 0.25) return null;
  const long = Math.min(0.62, (head - foot) * 0.93, side * 0.85);
  return [0.72, -0.12].map((at) => {
    const rows = [];
    const p = new THREE.Vector3();
    for (let j = 0; j <= TURNS; j++) {
      const a = 0.03 + (SWEEP * j) / TURNS;
      const row = [];
      let off = 0;
      for (let i = 0; i < JOINTS; i++) {
        const s = i / (JOINTS - 1);
        p.copy(low).addScaledVector(up, foot + 0.02 + Math.sin(a) * s * long);
        p.x = at * side - Math.cos(a) * s * long;
        const on = cast(p.clone().addScaledVector(out, 0.5), out.clone().negate(), 1);
        if (on) off = on.sub(p).dot(out);
        row.push(p.clone().addScaledVector(out, off + LIFT(s)));
      }
      rows.push(row);
    }
    return { rows, out };
  });
}

export class Wipers {
  constructor() {
    this.plans = {};
    this.turn = 0;
    this.rest = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * JOINTS * 2 * 3), 3));
    const idx = [];
    for (let b = 0; b < 2; b++) for (let i = 0; i < JOINTS - 1; i++) {
      const o = (b * JOINTS + i) * 2;
      idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
    }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x050506, side: THREE.DoubleSide }));
    this.mesh.matrixAutoUpdate = false;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** The car one sits in, and where the eye is; or nothing. */
  use(v, eye) {
    this.mesh.removeFromParent();
    this.mesh.visible = false;
    this.turn = this.rest = 0;
    this.plan = null;
    if (!v) return;
    this.plan = this.plans[v.id] === undefined ? (this.plans[v.id] = survey(v, eye)) : this.plans[v.id];
    if (this.plan) v.look.group.add(this.mesh);
  }

  update(v, body, dt) {
    if (!this.plan) return;
    const rain = v.driver && v.health > 0 && G.sky.isRaining;
    if (this.turn === 0) {
      this.rest -= dt;
      if (!rain || this.rest > 0) {
        this.mesh.visible = false;
        return;
      }
    }
    // Up and down again in a little over a second; between two strokes they pause unless it pours.
    const storm = G.sky.weather === 'storm';
    this.turn += dt / (storm ? 1.05 : 1.35);
    if (this.turn >= 1) {
      this.turn = rain && storm ? this.turn % 1 : 0;
      this.rest = 1.6;
    }
    const at = (0.5 - 0.5 * Math.cos(this.turn * 2 * Math.PI)) * TURNS;
    const j = Math.min(TURNS - 1, Math.floor(at));
    const f = at - j;
    const pos = this.mesh.geometry.attributes.position;
    this.plan.forEach(({ rows, out }, b) => {
      for (let i = 0; i < JOINTS; i++) {
        A.lerpVectors(rows[j][i], rows[j + 1][i], f);
        if (!i) B.lerpVectors(rows[j][JOINTS - 1], rows[j + 1][JOINTS - 1], f).sub(A).normalize().cross(out).normalize();
        const w = HALF(i / (JOINTS - 1));
        const o = (b * JOINTS + i) * 2;
        pos.setXYZ(o, A.x + B.x * w, A.y + B.y * w, A.z + B.z * w);
        pos.setXYZ(o + 1, A.x - B.x * w, A.y - B.y * w, A.z - B.z * w);
      }
    });
    pos.needsUpdate = true;
    this.mesh.matrix.copy(body);
    this.mesh.matrixWorldNeedsUpdate = true;
    this.mesh.visible = true;
  }
}

const A = new THREE.Vector3();
const B = new THREE.Vector3();
