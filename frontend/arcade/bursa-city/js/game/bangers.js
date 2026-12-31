/** Bangers, the plague of every Turkish side street: light, throw, look innocent. Loud rather than deadly. */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp } from '../core/g.js';
import { M } from '../gfx/props.js';
import { Grips, wearable } from '../char/held.js';
import { Mesher } from '../gfx/mesher.js';
import { propMaterial } from '../gfx/props.js';
import { FUSE, arcOf, bounce, burstOf, throwOf } from './bangrules.js';

function stick(m) {
  m.data = M.plain;
  m.tint('#c22d24').tube(0, -0.07, 0, 0.021, 0.021, 0.15, 10);
  m.tint('#e8c84a').tube(0, -0.02, 0, 0.0215, 0.0215, 0.025, 10);
  m.tint('#d8d2c2').tube(0.004, 0.08, 0, 0.004, 0.003, 0.05, 5);
}
wearable('torpil', stick);
Grips.torpil = { matrix: Grips.bottle.matrix, second: null };

const DOTS = 22;
let body = null, material = null;

export class Bangers {
  constructor(combat) {
    this.c = combat;
    this.live = [];
    this.power = 0;
    this.hold = null;
    for (const type of ['load', 'newGame']) G.on(type, () => this.clear());
  }
  clear() {
    for (const b of this.live.splice(0)) b.mesh.removeFromParent();
    this.show(false);
    this.hold = null;
  }
  lower(p) {
    if (!this.posed) return;
    this.posed = false;
    p.body.overlay(null);
  }
  /** The way it would fly, as a row of dots. */
  show(on, from, v) {
    if (!on) {
      if (this.dots) this.dots.visible = false;
      return;
    }
    if (!this.dots) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DOTS * 3), 3));
      this.dots = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffd27a', size: 0.09, transparent: true, opacity: 0.85, depthWrite: false }));
      this.dots.frustumCulled = false;
      G.scene.add(this.dots);
    }
    const a = this.dots.geometry.attributes.position;
    let n = 0;
    for (; n < DOTS; n++) {
      const [x, y, z] = arcOf(from, v, n * 0.055);
      if (y < G.world.height(x, z, y + 0.4)) break;
      a.setXYZ(n, x, y, z);
    }
    a.needsUpdate = true;
    this.dots.geometry.setDrawRange(0, n);
    this.dots.visible = true;
  }
  /** From the weapon in hand; called while it is chosen. */
  hand(dt, p, slot) {
    const i = G.input;
    const down = i.down('attack');
    if (this.wait > 0) this.wait -= dt;
    if (!slot.ammo) {
      if (i.hit('attack')) G.ui.help('No bangers left. Pine Ridge Outdoor sells them by the handful.', 3);
      this.show(false);
      return;
    }
    const cam = G.cam;
    const from = { x: p.pos.x - Math.cos(cam.yaw) * 0.25, y: p.pos.y + 1.62, z: p.pos.z + Math.sin(cam.yaw) * 0.25 };
    if (down && !(this.wait > 0)) {
      this.hold = (this.hold ?? 0) + dt;
      p.raised = G.time + 0.4;
      if (!p.speed) p.heading += Math.atan2(Math.sin(cam.yaw - p.heading), Math.cos(cam.yaw - p.heading)) * Math.min(1, dt * 12);
      // The arm goes back and waits there.
      if (p.body.over !== 'throw' || !p.body.overOn) {
        p.body.overlay('throw', 0);
        p.body.overTime = ((p.body.clip('throw')?.frames ?? 30) / 30) * 0.27;
        this.posed = true;
      }
      this.show(this.hold > 0.12, from, throwOf(cam.yaw, cam.pitch, this.hold));
      return;
    }
    this.show(false);
    this.lower(p);
    if (this.hold === null) return;
    const v = throwOf(cam.yaw, cam.pitch, this.hold);
    this.hold = null;
    this.wait = 0.55;
    slot.ammo--;
    p.heading = cam.yaw;
    void p.play('throw', { loop: false, from: 0.3, rate: 1.9, fade: 0.08 });
    p.wait(0.16).then(() => this.toss(from, v, p));
    if (!slot.ammo) p.wait(0.5).then(() => { if (this.c.weapon === 'torpil') this.c.select('fists'); });
  }
  toss(from, v, by) {
    if (!body) {
      const m = new Mesher({ extra: true });
      stick(m);
      body = m.build();
      material = propMaterial({ key: 'banger', solid: true });
    }
    const mesh = new THREE.Mesh(body, material);
    mesh.position.set(from.x, from.y, from.z);
    mesh.castShadow = true;
    G.scene.add(mesh);
    this.live.push({ mesh, by, s: { ...from, vx: v.x, vy: v.y, vz: v.z }, left: FUSE, spin: 14 });
    G.audio?.play?.('land', { at: from, volume: 0.2, rate: 1.6 });
  }
  update(dt) {
    for (let k = this.live.length - 1; k >= 0; k--) {
      const b = this.live[k];
      const { s, mesh } = b;
      const n = Math.max(1, Math.ceil((Math.hypot(s.vx, s.vy, s.vz) * dt) / 0.25));
      for (let i = 0; i < n; i++) {
        const [x, z] = [s.x, s.z];
        s.vy -= (13 * dt) / n;
        s.x += (s.vx * dt) / n;
        s.y += (s.vy * dt) / n;
        s.z += (s.vz * dt) / n;
        const q = { x: s.x, z: s.z };
        if (G.world.solid.push(q, 0.06, s.y, 0.1, 0) || G.vehicles.block(q, 0.06, s.y)) {
          const [nx, nz] = [q.x - s.x, q.z - s.z];
          const d = Math.hypot(nx, nz) || 1;
          bounce(s, nx / d, 0, nz / d, 0.35);
          [s.x, s.z] = [x, z];
        }
        const g = G.world.height(s.x, s.z, s.y + 0.4) + 0.025;
        if (s.y < g) {
          s.y = g;
          if (s.vy < -1.5) G.audio?.play?.('land', { at: s, volume: 0.25, rate: 1.8 });
          bounce(s, 0, 1, 0, 0.38);
          s.vx *= 0.72;
          s.vz *= 0.72;
          b.spin *= 0.6;
        }
      }
      mesh.position.set(s.x, s.y, s.z);
      mesh.rotation.x += b.spin * dt;
      mesh.rotation.z = 1.2;
      if (G.frame % 3 === 0) G.fx?.sparks?.(mesh.position, null, 1);
      if ((b.left -= dt) > 0) continue;
      this.live.splice(k, 1);
      mesh.removeFromParent();
      this.bang(s, b.by);
    }
  }
  bang(at, by) {
    const p = { x: at.x, y: at.y + 0.1, z: at.z };
    G.fx?.explosion?.(p, 0.42);
    G.audio?.play?.('explosion', { at: p, volume: 0.62, rate: 1.55 });
    const d = Math.hypot(p.x - G.player.pos.x, p.z - G.player.pos.z);
    if (d < 25) G.cam.shake(clamp(0.4 - d * 0.015, 0.05, 0.4), 0.3);
    for (const q of [G.player, ...G.peds.list]) {
      if (q.gone || q.vehicle || q.health <= 0) continue;
      const far = Math.hypot(q.pos.x - p.x, q.pos.z - p.z);
      const b = burstOf(far);
      if (!b || Math.abs(q.pos.y - p.y) > 2.5) continue;
      const [dx, dz] = [(q.pos.x - p.x) / (far || 1), (q.pos.z - p.z) / (far || 1)];
      if (b.throws) q.ragdoll?.({ x: dx * b.throws, y: 3, z: dz * b.throws }, { power: 3 });
      q.hurt?.(b.harm, by);
      if (q !== G.player) G.emit('pedHit', { ped: q, by, power: b.harm, part: 'legs' });
    }
    for (const v of G.vehicles.list) {
      const far = Math.hypot(v.pos.x - p.x, v.pos.z - p.z) - v.width / 2;
      if (far < 4) {
        v.damage(14 * (1 - far / 4.5), by);
        v.sp.rv += 1.2;
        v.sp.hv += 0.8;
        v.asleep = false;
      }
      if (far < 26 && v.parked) G.carlife.alarm(v, 7);
    }
    G.vehicles.around(p.x, p.z, 3, (o) => G.vehicles.wake(o));
    G.peds.scare(p, 24, by);
    G.emit('bang', { at: p, by });
  }
}
