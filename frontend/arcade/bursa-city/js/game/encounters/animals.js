/** Cats and dogs of the street that get up and walk: the still models of the scenery, their legs and tails moved here. */
import * as THREE from '../../vendor/three.module.min.js';
import { G, clamp, dampAngle, rnd, wrap } from '../../core/g.js';

const CAT = { kind: 'scenery_cat_tabby', walk: 0.9, run: 3.4, colors: [[0.72, 0.42, 0.18], [0.16, 0.16, 0.17], [0.52, 0.48, 0.44], [0.84, 0.78, 0.68]], voice: 'cats', step: 11 };
const DOG = { kind: 'scenery_dog_street', walk: 1.4, run: 5.2, colors: [[0.74, 0.58, 0.36], [0.54, 0.42, 0.3], [0.8, 0.74, 0.62], [0.34, 0.3, 0.28]], voice: 'dogs', step: 7.5 };
const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();

export class Animal {
  constructor(sort, x, z, heading = rnd(-3, 3)) {
    this.sort = sort === 'cat' ? CAT : DOG;
    this.cat = sort === 'cat';
    this.pos = new THREE.Vector3(x, G.world.height(x, z), z);
    this.heading = heading;
    this.speed = this.phase = this.clock = 0;
    this.goal = null;
    this.size = new THREE.Vector3(1, 1, 1);
    const lod = G.field.kinds.get(this.sort.kind).lods[0];
    const g = (this.geometry = new THREE.BufferGeometry());
    for (const [n, a] of Object.entries(lod.geometry.attributes)) if (n !== 'position') g.setAttribute(n, a);
    this.rest = Float32Array.from({ length: lod.geometry.attributes.position.count * 3 }, (_, i) => lod.geometry.attributes.position.getComponent(Math.floor(i / 3), i % 3));
    g.setAttribute('position', new THREE.BufferAttribute(this.rest.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    if (lod.geometry.index) g.setIndex(lod.geometry.index);
    let [x0, x1, top, z0, z1] = [9, -9, 0, 9, -9];
    for (let i = 0; i < this.rest.length; i += 3) {
      x0 = Math.min(x0, this.rest[i]);
      x1 = Math.max(x1, this.rest[i]);
      top = Math.max(top, this.rest[i + 1]);
      z0 = Math.min(z0, this.rest[i + 2]);
      z1 = Math.max(z1, this.rest[i + 2]);
    }
    this.box = { x0, x1, top, z0, z1 };
    this.mesh = new THREE.InstancedMesh(g, lod.material, 1);
    this.mesh.setColorAt(0, new THREE.Color(...this.sort.colors[Math.floor(Math.random() * 4)]));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'street:animal';
    G.scene.add(this.mesh);
    this.draw();
  }
  go(x, z, run = false, stop = 0.4) {
    this.goal = { x, z, run, stop };
  }
  voice(volume = 0.7) {
    G.audio?.play?.(this.sort.voice, { at: this.pos, loop: false, volume, rate: rnd(0.92, 1.1) });
  }
  /** Behind somebody, never under his feet. */
  follow(who, dt) {
    const d = Math.hypot(who.pos.x - this.pos.x, who.pos.z - this.pos.z);
    if (d > 3.2 || this.goal) this.go(who.pos.x - Math.sin(who.heading) * 1.2, who.pos.z - Math.cos(who.heading) * 1.2, d > 5.5, 1);
    if (d < 2) this.goal = null;
    this.update(dt);
    return d;
  }
  update(dt) {
    this.clock += dt;
    const g = this.goal;
    let want = 0;
    if (g) {
      const dx = g.x - this.pos.x, dz = g.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < g.stop) this.goal = null;
      else {
        const h = Math.atan2(dx, dz);
        this.heading = dampAngle(this.heading, h, 6, dt);
        want = (g.run ? this.sort.run : this.sort.walk) * (Math.abs(wrap(h - this.heading)) > 1.2 ? 0.3 : 1);
      }
    }
    this.speed += clamp(want - this.speed, -9 * dt, 6 * dt);
    if (this.speed > 0.02) {
      const p = this.pos;
      const [x, z] = [p.x, p.z];
      p.x += Math.sin(this.heading) * this.speed * dt;
      p.z += Math.cos(this.heading) * this.speed * dt;
      G.world.solid.push(p, 0.2, p.y);
      this.stuck = Math.hypot(p.x - x, p.z - z) < this.speed * dt * 0.3 ? (this.stuck ?? 0) + dt : 0;
      const y = G.world.height(p.x, p.z, p.y + 0.5);
      p.y += (y - p.y) * Math.min(1, dt * 14);
    }
    this.phase += this.speed * this.sort.step * dt;
    this.draw();
  }
  draw() {
    const { rest, box } = this;
    const a = this.geometry.attributes.position;
    const out = a.array;
    const belly = box.top * 0.42;
    const mid = (box.z0 + box.z1) / 2;
    const go = Math.min(1, this.speed / this.sort.walk);
    const wag = Math.sin(this.clock * (this.cat ? 2.2 : 11)) * (this.glad ? 1 : 0.25);
    const breath = 1 + 0.012 * Math.sin(this.clock * 3.2);
    for (let i = 0; i < out.length; i += 3) {
      let [x, y, z] = [rest[i], rest[i + 1], rest[i + 2]];
      if (y < belly) {
        // A trot: the legs of a diagonal go together.
        const pair = (x > 0) === (z > mid) ? 0 : Math.PI;
        const down = 1 - y / belly;
        z += Math.sin(this.phase + pair) * 0.32 * belly * down * go;
        y += Math.max(0, Math.cos(this.phase + pair)) * 0.22 * belly * down * go;
      } else {
        y += Math.abs(Math.sin(this.phase)) * 0.03 * box.top * go;
        x *= breath;
        const tail = clamp((box.z0 + (box.z1 - box.z0) * 0.18 - z) / ((box.z1 - box.z0) * 0.18), 0, 1);
        x += wag * tail * tail * 0.09;
      }
      out[i] = x;
      out[i + 1] = y;
      out[i + 2] = z;
    }
    a.needsUpdate = true;
    this.stand();
  }
  stand() {
    this.mesh.setMatrixAt(0, M4.compose(this.pos, Q.setFromEuler(E.set(0, this.heading, 0)), this.size));
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  /** In the middle of the back seat, ears between the two in front; `lean`: into the bend. */
  ride(v, lean, dt) {
    this.clock += dt;
    this.speed = 0;
    this.size.setScalar(0.85);
    v.point(lean * 0.4, v.height * 0.33, -v.length * 0.12, this.pos);
    this.heading = v.heading + lean;
    if (G.frame % 3 === 0) this.draw();
    else this.stand();
  }
  remove() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.mesh.dispose();
    this.gone = true;
  }
}
