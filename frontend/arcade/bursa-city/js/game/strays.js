/**
 * The animals of the street that live by themselves: flocks of pigeons that peck, and go up in one clatter when somebody
 * runs through them, dogs that cannot let a motorcycle pass, and cats that have better places to be.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, dampAngle, dist2, pick, rnd } from '../core/g.js';
import { patch } from '../gfx/shading.js';
import { Animal } from './encounters/animals.js';

const CAP = 48;
const NEAR = 95;
const GREY = [[0.075, 0.085, 0.11], [0.11, 0.12, 0.145], [0.075, 0.085, 0.11], [0.04, 0.044, 0.056], [0.13, 0.085, 0.065], [0.3, 0.3, 0.31]];

/** A pigeon of forty triangles, looking along +z: the wings fold or beat in the shader (`wing`: side, 0 on the body). */
function bird() {
  const pos = [];
  const col = [];
  const wing = [];
  const tri = (a, b, c, shade, w = 0) => {
    pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) {
      col.push(shade);
      wing.push(w);
    }
  };
  const ring = (z, y, r, n = 5) => Array.from({ length: n }, (_, i) => [Math.sin((i / n) * 6.283) * r, y + Math.cos((i / n) * 6.283) * r * 0.95, z]);
  const body = [ring(-0.13, 0.115, 0.012), ring(-0.05, 0.11, 0.055), ring(0.055, 0.12, 0.056), ring(0.092, 0.158, 0.037), ring(0.112, 0.19, 0.028)];
  for (let k = 0; k < body.length - 1; k++)
    for (let i = 0; i < 5; i++) {
      const [a, b, c, d] = [body[k][i], body[k][(i + 1) % 5], body[k + 1][(i + 1) % 5], body[k + 1][i]];
      const s = k > 1 ? 0.6 : 1;
      tri(a, b, c, s);
      tri(a, c, d, s);
    }
  for (let i = 0; i < 5; i++) tri(body[4][i], body[4][(i + 1) % 5], [0, 0.184, 0.155], 0.4);
  for (const s of [-1, 1]) {
    // Tail, then a wing of two plates.
    tri([0, 0.12, -0.11], [s * 0.035, 0.108, -0.225], [0, 0.112, -0.235], 0.55);
    for (const flip of [0, 1]) {
      const put = (a, b, c, k) => (flip ? tri(a, c, b, k, s) : tri(a, b, c, k, s));
      put([s * 0.035, 0.14, 0.06], [s * 0.2, 0.14, 0.05], [s * 0.035, 0.14, -0.08], 1.15);
      put([s * 0.2, 0.14, 0.05], [s * 0.2, 0.14, -0.06], [s * 0.035, 0.14, -0.08], 0.9);
      put([s * 0.2, 0.14, 0.05], [s * 0.34, 0.14, -0.05], [s * 0.2, 0.14, -0.06], 0.5);
    }
    tri([s * 0.02, 0.07, 0.02], [s * 0.025, 0, 0.03], [s * 0.012, 0.07, 0.035], 1.6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.setAttribute('shade', new THREE.Float32BufferAttribute(col, 1));
  g.setAttribute('wing', new THREE.Float32BufferAttribute(wing, 1));
  return g;
}

const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler(0, 0, 0, 'YXZ');
const P = new THREE.Vector3();
const S = new THREE.Vector3();

export class Strays {
  constructor() {
    this.flocks = [];
    this.awake = [];
    this.wait = 1;
    const g = bird();
    this.fly = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('fly', this.fly);
    const material = patch(new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), {
      key: 'pigeon',
      vertex: 'attribute float shade, wing; attribute vec2 fly; varying float vShade;',
      fragment: 'varying float vShade;',
      vs: { begin_vertex: /* glsl */ `
vShade = shade;
if (wing != 0.) {
  // Folded along the body, or beating.
  float out_ = abs(transformed.x) - .035, a = sin(fly.x) * 1.05 + .12;
  vec3 folded = vec3(wing * (.05 + out_ * .06), .15 - out_ * .06, transformed.z * .8 - out_ * .55);
  vec3 open_ = vec3(wing * (.035 + out_ * cos(a)), .14 + out_ * sin(a) * (1. + out_ * 1.2), transformed.z);
  transformed = mix(folded, open_, fly.y);
}` },
      fs: { map_fragment: 'diffuseColor.rgb *= vShade;' },
    });
    const m = (this.mesh = new THREE.InstancedMesh(g, material, CAP));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color(1, 1, 1));
    m.name = 'pigeons';
    m.frustumCulled = false;
    m.count = 0;
    m.visible = false;
    G.scene.add(m);
    this.off = [G.on('shot', ({ at }) => this.fright(at, 60)), G.on('explosion', ({ at }) => this.fright(at, 120)), G.on('horn', ({ vehicle }) => vehicle && this.fright(vehicle.pos, 9))];
  }

  /** Squares, parks, courtyards and the market: where somebody throws crumbs. */
  get hubs() {
    if (this.places) return this.places;
    const w = G.world;
    const list = [...(w.mosques ?? []).map((m) => [m.court.x, m.court.z])];
    for (const [, tags, x, z] of w.pois ?? []) if (/marketplace|leisure=park|railway=station/i.test(tags)) list.push([x, z]);
    for (const id of ['market', 'old_market', 'taxi_nilufer', 'cali_square', 'yaylacik_square', 'bursa_stadium', 'station_ata', 'school']) if (G.places[id]) list.push([G.places[id].x, G.places[id].z]);
    this.places = [];
    for (const [x, z] of list) if (!this.places.some((q) => dist2(q.x, q.z, x, z) < 45 * 45)) this.places.push({ x, z, rest: 0 });
    return this.places;
  }
  settle(hub) {
    // Level paved ground off the carriageway, a few metres free on all sides.
    for (let i = 0; i < 14; i++) {
      const p = G.nav.pavement(hub.x + rnd(-20, 20), hub.z + rnd(-20, 20), 8);
      if (!p || G.world.height(p.x, p.z) - p.y > 0.4) continue;
      let ok = true;
      for (let a = 0; a < 6 && ok; a++) {
        const [x, z] = [p.x + Math.sin(a) * 1.7, p.z + Math.cos(a) * 1.7];
        ok = G.world.surface(x, z) !== 0 && G.world.surface(x, z) !== 10 && Math.abs(G.world.height(x, z) - G.world.height(p.x, p.z)) < 0.25;
      }
      if (ok) return p;
    }
    return null;
  }
  land(hub, at) {
    const n = 6 + Math.floor(Math.random() * 9);
    const f = { hub, x: at.x, z: at.z, y: at.y, up: 0, birds: [] };
    for (let i = 0; i < n; i++) {
      const [a, r] = [rnd(-3.1, 3.1), rnd(0.2, 1.9)];
      const x = at.x + Math.sin(a) * r;
      const z = at.z + Math.cos(a) * r;
      f.birds.push({ x, z, y: G.world.height(x, z, at.y + 0.6), h: rnd(-3, 3), peck: rnd(0, 6), t: rnd(0, 3), step: 0, tone: pick(GREY), beat: rnd(0, 6), open: 0, k: rnd(0.92, 1.12), lag: rnd(0, 0.45), a: 0 });
    }
    this.flocks.push(f);
    this.paint = true;
  }
  fright(at, r) {
    if (!at) return;
    for (const f of this.flocks) if (!f.up && dist2(f.x, f.z, at.x, at.z) < r * r) this.flee(f, at);
  }
  flee(f, from) {
    f.up = G.time;
    f.away = Math.atan2(f.x - from.x, f.z - from.z) + rnd(-0.4, 0.4);
    f.next = null;
    if (dist2(f.x, f.z, G.camera.position.x, G.camera.position.z) < 15 * 15) G.audio?.play?.('pigeons', { at: { x: f.x, y: G.world.height(f.x, f.z) + 1, z: f.z }, rate: rnd(0.92, 1.08) });
    for (const b of f.birds) {
      b.a = f.away + rnd(-0.5, 0.5);
      b.vy = rnd(2.6, 4.2);
      b.v = rnd(3.5, 6);
    }
  }

  update(dt) {
    const eye = G.camera.position;
    const me = G.player;
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.4;
      const { hour } = G.sky;
      const day = hour > 6 && hour < 20.5 && G.sky.now.rain < 0.3 && !/lowest/.test(G.settings.quality);
      for (let i = this.flocks.length - 1; i >= 0; i--) {
        const f = this.flocks[i];
        if (dist2(f.x, f.z, eye.x, eye.z) < (NEAR + 30) ** 2 && (day || f.up < 1e-3 || G.time - f.up < 12)) continue;
        this.flocks.splice(i, 1);
        this.paint = true;
      }
      if (day && this.flocks.length < 3) {
        for (const hub of this.hubs) {
          const d = dist2(hub.x, hub.z, eye.x, eye.z);
          if (d > NEAR * NEAR || hub.rest > G.time || this.flocks.some((f) => f.hub === hub)) continue;
          hub.rest = G.time + 6;
          const at = this.settle(hub);
          if (!at || (dist2(at.x, at.z, eye.x, eye.z) < 90 * 90 && G.peds.sees(at))) continue;
          this.land(hub, at);
          break;
        }
      }
      this.animals(eye);
    }
    this.tend(dt);
    let n = 0;
    const m = this.mesh;
    const speed = me?.vehicle ? Math.abs(me.vehicle.speed) : me?.speed ?? 0;
    const at = me?.vehicle?.pos ?? me?.pos;
    for (const f of this.flocks) {
      if (!f.up && G.frame % 6 === 0) {
        if (at && dist2(f.x, f.z, at.x, at.z) < (me.vehicle ? 5 + speed * 0.5 : speed > 3 ? 5.5 : speed > 0.5 ? 2.6 : 1.4) ** 2) this.flee(f, at);
        // Children and dogs run into them as well; so does a car.
        else for (const v of G.vehicles.list) if (Math.abs(v.speed) > 2 && dist2(f.x, f.z, v.pos.x, v.pos.z) < 20) {
          this.flee(f, v.pos);
          break;
        }
      }
      const age = f.up ? G.time - f.up : 0;
      // Round once over the roofs, then down again a little further on.
      if (f.up && age > 9 && !f.next) {
        f.next = this.settle(f.hub) ?? { x: f.x, y: f.y, z: f.z };
        if (at && dist2(f.next.x, f.next.z, at.x, at.z) < 49) f.next = null;
        else f.birds.forEach((b) => ([b.tx, b.tz] = [f.next.x + rnd(-1.6, 1.6), f.next.z + rnd(-1.6, 1.6)]));
      }
      let down = 0;
      for (const b of f.birds) {
        if (n >= CAP) break;
        let pitch = 0;
        let roll = 0;
        if (f.up && age > b.lag) {
          b.open = Math.min(1, b.open + dt * 7);
          const lift = b.y - f.y;
          b.beat += dt * (lift < 5 || f.next ? 34 : 20);
          if (f.next) {
            const dx = b.tx - b.x;
            const dz = b.tz - b.z;
            const d = Math.hypot(dx, dz);
            b.a = dampAngle(b.a, Math.atan2(dx, dz), 2.5, dt);
            const ground = G.world.height(b.tx, b.tz, f.next.y + 0.6);
            b.v += (clamp(d * 0.7, 0.8, 9) - b.v) * Math.min(1, dt * 2);
            b.y += clamp((ground + Math.min(d * 0.42, 16) - b.y) * 1.4, -4.5, 3) * dt;
            if (d < 0.5 && b.y - ground < 0.25) {
              b.y = ground;
              b.v = 0;
              b.set = true;
            }
            if (b.set) {
              b.open = Math.max(0, b.open - dt * 11);
              down++;
            } else {
              b.x += Math.sin(b.a) * b.v * dt;
              b.z += Math.cos(b.a) * b.v * dt;
            }
          } else {
            b.vy = lift > 13 ? b.vy * (1 - dt) : b.vy;
            // A wide bend, all of them the same way.
            b.a += dt * 0.62 * (age > 1.6 ? 1 : 0);
            b.v += (10.5 - b.v) * Math.min(1, dt * 0.9);
            roll = age > 1.6 ? -0.45 : 0;
            b.x += Math.sin(b.a) * b.v * dt;
            b.z += Math.cos(b.a) * b.v * dt;
            b.y += b.vy * dt;
          }
          b.h = b.a;
          pitch = -0.35;
        } else {
          b.open = Math.max(0, b.open - dt * 8);
          // Three pecks, a few steps, a look.
          if ((b.t -= dt) <= 0) {
            b.step = b.step > 0 ? 0 : Math.random() < 0.55 ? rnd(0.15, 0.32) : 0;
            b.t = rnd(0.5, 2.4);
            const back = Math.atan2(f.x - b.x, f.z - b.z);
            if (b.step) b.h = dist2(b.x, b.z, f.x, f.z) > 3.6 ? back + rnd(-0.5, 0.5) : b.h + rnd(-1.2, 1.2);
          }
          if (b.step) {
            b.x += Math.sin(b.h) * b.step * dt;
            b.z += Math.cos(b.h) * b.step * dt;
          } else {
            b.peck += dt * 9;
            pitch = Math.max(0, Math.sin(b.peck)) * (Math.sin(b.peck * 0.21) > -0.2 ? 0.75 : 0);
          }
        }
        m.setMatrixAt(n, M4.compose(P.set(b.x, b.y, b.z), Q.setFromEuler(E.set(pitch, b.h, roll)), S.setScalar(b.k * 1.15)));
        this.fly.setXY(n, b.beat, b.open);
        n++;
      }
      if (f.next && down === f.birds.length) {
        for (const b of f.birds) b.set = false;
        Object.assign(f, { x: f.next.x, z: f.next.z, y: f.next.y, up: 0, next: null });
      }
    }
    m.count = n;
    m.visible = n > 0;
    if (!n) return;
    m.instanceMatrix.needsUpdate = true;
    this.fly.needsUpdate = true;
    if (!this.paint) return;
    this.paint = false;
    let i = 0;
    for (const f of this.flocks) for (const b of f.birds) if (i < CAP) m.setColorAt(i++, this.tone ? this.tone.setRGB(...b.tone) : (this.tone = new THREE.Color(...b.tone)));
    m.instanceColor.needsUpdate = true;
  }

  // ---- dogs and cats ------------------------------------------------------------------------------------------------
  /** One of those that lie about gets up: after a motorcycle, or out of the way of somebody in a hurry. */
  animals(eye) {
    if (this.awake.length > 2 || G.encounters?.scene?.animals?.length) return;
    const me = G.player;
    for (const [sort, kind] of [['dog', 'scenery_dog_street'], ['cat', 'scenery_cat_tabby']]) {
      const k = G.field.kinds.get(kind);
      if (!k) continue;
      for (const t of k.tiles.values()) {
        if (Math.abs(t.x - eye.x) > 75 || Math.abs(t.z - eye.z) > 75) continue;
        for (let i = 0; i < t.n; i++) {
          const o = i * 16;
          if (!t.m[o + 5]) continue;
          const at = { x: t.m[o + 12], y: t.m[o + 13], z: t.m[o + 14] };
          const d = dist2(at.x, at.z, eye.x, eye.z);
          if (d > 50 * 50) continue;
          if (sort === 'dog') {
            const v = G.vehicles.list.find((q) => q.bike && q.id !== 'bicycle' && Math.abs(q.speed) > 3 && dist2(q.pos.x, q.pos.z, at.x, at.z) < 15 * 15);
            if (v && Math.random() < 0.6) return this.wake(t, i, sort, at, { chase: v, until: G.time + rnd(3, 5) });
            if (me && !me.vehicle && d < 144 && Math.random() < 0.012) return this.wake(t, i, sort, at, { after: me, until: G.time + rnd(9, 18) });
          } else if (me && dist2(me.pos.x, me.pos.z, at.x, at.z) < (me.vehicle ? 36 : 12) && (me.vehicle ? Math.abs(me.vehicle.speed) > 4 : me.speed > 3.6)) {
            const a = Math.atan2(at.x - me.pos.x, at.z - me.pos.z) + rnd(-0.6, 0.6);
            return this.wake(t, i, sort, at, { to: { x: at.x + Math.sin(a) * 11, z: at.z + Math.cos(a) * 11 }, until: G.time + rnd(8, 16) });
          }
        }
      }
    }
  }
  wake(t, i, sort, at, plan) {
    const m = t.m.slice(i * 16, i * 16 + 16);
    G.field.hide({ t, i });
    const a = new Animal(sort, at.x, at.z, Math.atan2(m[8], m[10]));
    a.pos.y = at.y;
    if (t.c) a.mesh.setColorAt(0, new THREE.Color(t.c[i * 3], t.c[i * 3 + 1], t.c[i * 3 + 2]));
    this.awake.push({ a, t, i, m, voice: 0, ...plan });
    if (plan.to) a.go(plan.to.x, plan.to.z, true);
  }
  tend(dt) {
    for (let k = this.awake.length - 1; k >= 0; k--) {
      const o = this.awake[k];
      const { a } = o;
      const home = { x: o.m[12], z: o.m[14] };
      if (G.time < o.until) {
        if (o.chase) {
          const v = o.chase;
          if (v.gone || dist2(v.pos.x, v.pos.z, a.pos.x, a.pos.z) > 26 * 26) o.until = 0;
          // Beside the back wheel, never under it.
          else a.go(v.pos.x + Math.cos(v.heading) * 1.7 - Math.sin(v.heading) * 1.6, v.pos.z - Math.sin(v.heading) * 1.7 - Math.cos(v.heading) * 1.6, true, 0.6);
          if (G.time > o.voice) {
            o.voice = G.time + rnd(0.7, 1.3);
            a.voice(0.75);
          }
        } else if (o.after) {
          a.glad = true;
          a.follow(o.after, dt);
          continue;
        }
      } else if (!a.goal && dist2(a.pos.x, a.pos.z, home.x, home.z) > 1.5) {
        a.glad = false;
        a.go(home.x, home.z);
      }
      a.update(dt);
      const eye = G.camera.position;
      const there = dist2(a.pos.x, a.pos.z, home.x, home.z) < 1.6 && G.time > o.until;
      if (!(there && !a.goal && !G.peds.sees(a.pos)) && dist2(a.pos.x, a.pos.z, eye.x, eye.z) < 85 * 85) continue;
      this.awake.splice(k, 1);
      a.remove();
      o.t.m.set(o.m, o.i * 16);
      G.field.at.x = 1e9;
      G.field.dirty = true;
    }
  }
}
export function installStrays() {
  return (G.strays = new Strays());
}
