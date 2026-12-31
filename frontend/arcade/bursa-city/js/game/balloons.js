/** Balloons to shoot at, as on every seafront: a few at a time in a half round before the shooter, the next rises as one bursts. */
import * as THREE from '../vendor/three.module.min.js';
import { G, pick, rnd } from '../core/g.js';

const TONES = ['#e2453c', '#f2b632', '#3f8ee0', '#3fae5a', '#d65aa8', '#f07a2e'];
const AT_ONCE = 5;
let shape = null, line = null;

export class Balloons {
  /** at: where the shooter stands, heading: the way the stall looks, n: how many there are in all, popped(): told of each. */
  constructor(at, heading, n, popped) {
    Object.assign(this, { at, heading, left: n, popped, list: [] });
    shape ??= new THREE.SphereGeometry(0.3, 20, 16).scale(1, 1.18, 1);
    line ??= new THREE.CylinderGeometry(0.006, 0.006, 0.9, 4).translate(0, -0.8, 0);
    G.combat.targets = this.list;
  }
  rise() {
    const w = G.world;
    for (let k = 0; k < 14; k++) {
      const a = this.heading + rnd(-0.85, 0.85), d = rnd(9, 23);
      const x = this.at.x + Math.sin(a) * d, z = this.at.z + Math.cos(a) * d;
      const y = w.height(x, z, this.at.y + 2);
      if (Math.abs(y - this.at.y) > 2 || w.solid.between(this.at.x, this.at.z, x, z, this.at.y + 1.4)) continue;
      if (this.list.some((b) => Math.hypot(b.pos.x - x, b.pos.z - z) < 2)) continue;
      const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: pick(TONES), roughness: 0.25 }));
      mesh.add(new THREE.Mesh(line, new THREE.MeshBasicMaterial({ color: '#d8d8d0' })));
      mesh.position.set(x, y + 0.2, z);
      mesh.castShadow = true;
      G.scene.add(mesh);
      const b = { mesh, pos: mesh.position, r: 0.36, x, z, y, high: rnd(1.3, 3.6), way: rnd(0, 6.28), t: 0, hit: () => this.burst(b) };
      this.list.push(b);
      this.left--;
      return;
    }
  }
  burst(b) {
    const i = this.list.indexOf(b);
    if (i < 0) return;
    this.list.splice(i, 1);
    this.drop(b);
    G.audio?.play?.('balloon_pop', { at: b.pos, rate: rnd(0.9, 1.15) });
    G.fx?.sparks?.(b.pos, null, 14);
    this.popped();
  }
  drop(b) {
    b.mesh.removeFromParent();
    b.mesh.material.dispose();
    b.mesh.children[0].material.dispose();
  }
  update(dt) {
    if (this.left > 0 && this.list.length < AT_ONCE && G.frame % 14 === 0) this.rise();
    for (const b of this.list) {
      b.t += dt;
      const up = Math.min(1, b.t / 0.9);
      b.pos.set(b.x + Math.sin(b.t * 0.8 + b.way) * 0.9, b.y + 0.2 + b.high * up * (2 - up) + Math.sin(b.t * 1.3 + b.way) * 0.2, b.z + Math.cos(b.t * 0.6 + b.way) * 0.5);
      b.mesh.rotation.z = Math.sin(b.t * 1.7 + b.way) * 0.12;
    }
  }
  stop() {
    for (const b of this.list.splice(0)) this.drop(b);
    if (G.combat.targets === this.list) G.combat.targets = null;
  }
}
