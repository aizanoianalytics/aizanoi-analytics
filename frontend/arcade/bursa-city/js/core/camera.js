/** The camera: over the shoulder, behind and inside vehicles, and the shots of scenes. */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, damp, dampAngle, lerp, wrap } from './g.js';
import { eyeOf } from '../veh/specs.js';
import { calm } from './calm.js';
import { LEAF } from '../world/trees.js';
import { FilmCam } from './filmcam.js';

const V = (a) => (Array.isArray(a) ? new THREE.Vector3(...a) : new THREE.Vector3(a.x, a.y, a.z));
const EASE = {
  linear: (t) => t,
  smooth: (t) => t * t * (3 - 2 * t),
  in: (t) => t * t,
  out: (t) => t * (2 - t),
};
const pivot = new THREE.Vector3();
const dir = new THREE.Vector3();
const at = new THREE.Vector3();
const spot = new THREE.Vector3();
const tilt = new THREE.Matrix4();
const NEAR = [2.3, 3.3, 5]; // metres behind who walks
const WALL = 0.36; // what the eye keeps free on either side
/** Seconds the picture takes from one who walks to the car he sits in, and back; from further off it is a cut. */
const GLIDE = 0.5;
const REACH = 11;
const turned = new THREE.Quaternion();

export class Camera {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = -0.12;
    this.dist = 3.4;
    this.shift = 0;
    this.side = 0.42;
    this.high = 1.5;
    this.lift = 0;
    this.fov = G.settings.fov;
    this.free = 0;
    this.quake = { power: 0, left: 0, time: 1 };
    /** 0 near, 1 far, 2 from the driver's seat, 3 as in a film */
    this.view = 0;
    /** the last of the first three that was more than leafed past */
    this.liked = 0;
    this.film = new FilmCam(camera);
    this.still = null;
    this.at = new THREE.Vector3();
  }

  get aiming() {
    const p = G.player;
    return !!p?.free && !p.vehicle && p.state === 'foot' && G.input.down('aim');
  }

  /** Behind the player at once. */
  snap() {
    const p = G.player;
    if (!p) return;
    this.yaw = p.vehicle?.heading ?? p.heading;
    if (!p.vehicle) {
      // With a wall at the back (every front door) look along the street instead.
      const room = (yaw) => G.world.solid.ray(p.pos.x, p.pos.y + 1.4, p.pos.z, -Math.sin(yaw), -Math.cos(yaw), 4);
      const best = [0, 0.8, -0.8, 1.5, -1.5, Math.PI].map((o) => [this.yaw + o, Math.min(3.6, room(this.yaw + o))]);
      this.yaw = wrap(best.reduce((a, b) => (b[1] > a[1] + 0.3 ? b : a))[0]);
    }
    this.pitch = -0.12;
    this.fresh = true;
    this.slide = null;
  }

  /** As in a film: at the wheel or as a passenger. */
  get filming() {
    return this.film.on;
  }

  // ---- scenes -------------------------------------------------------------------------------------------------------
  shot({ from, to = from, look, lookTo = look, fov = 45, fovTo = fov, seconds = 3, ease = 'smooth' }) {
    this.still?.done(false);
    return new Promise((done) => {
      this.still = { from: V(from), to: V(to), look, lookTo, fov, fovTo, seconds, ease: EASE[ease] ?? EASE.smooth, t: 0, done };
    });
  }
  release() {
    const s = this.still;
    this.still = null;
    if (!s) return;
    s.done(false);
    this.fresh = true;
  }
  /** From where the picture is now to wherever the camera belongs next, in one movement instead of a jump. `on`: whom it goes along with. */
  glide(on = null, seconds = GLIDE) {
    if (calm.matches || this.still) return void (this.slide = null);
    const { position, quaternion } = this.camera;
    const o = on?.pos;
    this.slide = { t: 0, seconds, on, from: position.clone().sub(o ?? spot.set(0, 0, 0)), q: quaternion.clone(), fov: this.camera.fov };
  }
  sliding(dt) {
    const g = this.slide;
    const c = this.camera;
    const from = at.copy(g.from);
    if (g.on) from.add(g.on.pos);
    if ((g.t += dt) >= g.seconds || g.on?.gone || from.distanceTo(c.position) > REACH) return void (this.slide = null);
    const t = g.t / g.seconds;
    const k = t * t * (3 - 2 * t);
    c.position.lerpVectors(from, c.position, k);
    c.quaternion.copy(turned.copy(g.q).slerp(c.quaternion, k));
    this.lens(lerp(g.fov, c.fov, k));
  }
  target(look, out) {
    if (!look) return out.copy(G.player.pos).setY(G.player.pos.y + 1.4);
    if (Array.isArray(look)) return out.set(...look);
    const p = look.pos ?? look;
    return out.set(p.x, p.y + (look.pos ? (look.width ? 0.9 : 1.5) : 0), p.z);
  }
  scene(dt) {
    const s = this.still;
    s.t += dt;
    const k = s.ease(clamp(s.t / Math.max(0.01, s.seconds), 0, 1));
    const c = this.camera;
    c.position.lerpVectors(s.from, s.to, k);
    this.target(s.look, at);
    if (s.lookTo !== s.look) at.lerp(this.target(s.lookTo, new THREE.Vector3()), k);
    c.up.set(0, 1, 0);
    c.lookAt(at);
    this.lens(lerp(s.fov, s.fovTo, k));
    if (s.t >= s.seconds && !s.over) {
      s.over = true;
      s.done(true);
    }
  }

  shake(power = 0.2, seconds = 0.3) {
    power *= G.settings.shake ?? 1;
    const q = this.quake;
    if (power * seconds < q.power * q.left) return;
    Object.assign(q, { power, left: seconds, time: seconds });
  }
  lens(fov) {
    if (Math.abs(this.camera.fov - fov) < 0.02) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  // ---- play ---------------------------------------------------------------------------------------------------------
  update(dt) {
    const c = this.camera;
    const p = G.player;
    if (this.close && (this.still || p?.vehicle)) p.invisible = this.close = false;
    if (this.still) this.scene(dt);
    else if (p) {
      const i = G.input;
      const looking = G.mode === 'play' && !G.paused && !G.phone?.shown;
      const aim = this.aiming;
      const lx = looking ? i.look.x : 0;
      const ly = looking ? i.look.y : 0;
      // The view goes slower over somebody who means harm.
      const slow = G.combat?.driveby?.on ? 0.6 : aim ? (G.combat?.over && G.combat.isFoe(G.combat.over) ? 0.38 : 0.6) : 1;
      this.yaw = wrap(this.yaw - lx * slow);
      this.pitch = clamp(this.pitch - ly * slow, -1.25, 0.95);
      this.free = lx || ly ? (p.vehicle ? 0.35 : 1.4) : Math.max(0, this.free - dt);
      const v = p.vehicle;
      const rider = v ?? G.air?.rig ?? null;
      if (rider !== (this.rider ?? null)) {
        // In and out of a car, on and off a bicycle.
        if (!this.fresh && !(v && this.view === 2)) this.glide(v);
        this.rider = rider;
        if (this.view === 3) this.view = this.liked;
      }
      if (looking && i.hit('camera') && v) {
        if (this.view === 3) this.fresh = true;
        this.view = (this.view + 1) % (v.aircraft ? 2 : v.driver === p ? 4 : 3);
        this.film.stop();
        this.shown = 0;
      }
      if (v && this.view < 3 && (this.shown = (this.shown ?? 0) + dt) > 2.5) this.liked = this.view;
      if (this.view === 3 && this.filmed(dt, v, lx, ly)) {
        // The picture is made.
      } else if (v && this.view === 2 && !v.aircraft) this.inside(dt, v);
      else if (rider) this.behind(dt, rider);
      else {
        // The kick of a gun shows in the picture and never stays in the aim.
        const { yaw, pitch } = this;
        const r = G.combat?.recoil;
        if (r) {
          this.yaw += r.yaw;
          this.pitch = Math.min(0.95, pitch + r.pitch);
        }
        this.shoulder(dt, p, aim);
        if (r?.punch > 0.05) this.lens(this.fov + r.punch);
        if (r) {
          this.pitch += pitch - Math.min(0.95, pitch + r.pitch);
          this.yaw = wrap(this.yaw + yaw - (yaw + r.yaw));
        }
      }
      this.fresh = false;
      if (this.slide) this.sliding(dt);
    }
    const q = this.quake;
    if (q.left > 0) {
      q.left -= dt;
      const k = q.power * clamp(q.left / q.time, 0, 1);
      const t = G.time * 31;
      c.position.x += Math.sin(t * 1.3) * k * 0.3;
      c.position.y += Math.sin(t * 1.7 + 2) * k * 0.3;
      c.rotateZ(Math.sin(t * 1.1 + 1) * k * 0.05);
    }
    c.updateMatrixWorld();
    const clear = LEAF.uClear.value;
    clear.w = 0;
    if (p && !this.still && !(p.vehicle && this.view === 2)) {
      const v = p.vehicle;
      const o = v ? v.pos : p.pos;
      spot.set(o.x, o.y + (v ? v.height * 0.6 : 1), o.z).applyMatrix4(c.matrixWorldInverse);
      clear.set(spot.x, spot.y, spot.z, v ? v.width * 0.5 + 0.9 : 0.95);
    }
  }

  /** Back from the film to the view he usually has. */
  unfilm() {
    if (this.view !== 3) return;
    this.view = this.liked;
    this.film.stop();
    this.fresh = true;
  }
  /** The film view of the car he sits in. A look round with the mouse, trouble or a gun out of the window ends it. */
  filmed(dt, v, lx, ly) {
    this.looked = Math.max(0, (this.looked ?? 0) * Math.exp(-2 * dt) + Math.abs(lx) + Math.abs(ly));
    if (!v || v.aircraft || v.wrecked || v.burning || this.looked > 0.35 || G.police?.level > 1 || G.combat?.driveby?.on || !G.player.free && G.mode === 'play' && !G.phone?.shown) {
      this.looked = 0;
      this.unfilm();
      return false;
    }
    if (G.input.down('crouch') && G.player.free || !this.film.update(dt, this.subject(v), !G.auto?.on)) {
      // From the last shot back behind the car: a cut, not a swing.
      if (this.cutBack) this.fresh = true;
      return (this.cutBack = false);
    }
    this.yaw = this.film.yaw;
    this.pitch = -0.12;
    this.cutBack = true;
    return true;
  }
  subject(v) {
    const o = (this.seenCar ??= {});
    return Object.assign(o, { car: v, pos: v.pos, heading: v.heading, vx: v.vx, vz: v.vz, height: v.height, length: v.length, width: v.width });
  }

  /** Puts the camera at `length` from the pivot, nearer if something is in between. */
  boom(length, side, dt, close = 0.35, over = false, out = 0) {
    const c = this.camera;
    const w = G.world;
    if (this.room) length = Math.min(length, this.room); // indoors
    const cp = Math.cos(this.pitch);
    const sx = Math.sin(this.yaw);
    const sz = Math.cos(this.yaw);
    // Sideways first, so the shoulder never looks through a wall.
    if (side) {
      const s = Math.sign(side);
      const room = w.solid.ray(pivot.x, pivot.y, pivot.z, -sz * s, sx * s, Math.abs(side) + 0.25);
      const go = s * Math.max(0, Math.min(Math.abs(side), room - 0.25));
      pivot.x -= sz * go;
      pivot.z += sx * go;
    }
    dir.set(-sx * cp, -Math.sin(this.pitch), -sz * cp);
    let room = length;
    // Rays run level per metre of ground, the third part is their rise.
    const flat = Math.max(1e-3, cp);
    for (const o of [-0.16, 0.16]) {
      const d = w.solid.ray(pivot.x - sz * o, pivot.y, pivot.z + sx * o, dir.x / flat, dir.z / flat, length * flat + 0.3, dir.y / flat);
      room = Math.min(room, (d - 0.25) / flat);
    }
    // With the back to a wall there may be less than the usual least.
    if (side) close = clamp(room, 0.02, close);
    for (let t = 1; t <= 6; t++) {
      const l = (room * t) / 6;
      const x = pivot.x + dir.x * l;
      const z = pivot.z + dir.z * l;
      const y = pivot.y + dir.y * l;
      const g = w.height(x, z, pivot.y) + 0.22;
      if (y < g) {
        const before = (room * (t - 1)) / 6;
        room = Math.max(close, Math.min(room, before + (room / 6) * 0.4));
        break;
      }
    }
    room = Math.max(close, room);
    // A bus or a van cannot be looked over; the camera slides up to it instead of standing among the seats.
    const van = Math.max(close, this.van(room) - 0.2);
    if (van < room && !this.fresh) this.dist = van < this.dist ? Math.min(room, damp(this.dist, van, 24, dt)) : damp(this.dist, van, 5, dt);
    else {
      room = Math.min(room, van);
      this.dist = this.fresh || room < this.dist ? room : damp(this.dist, room, 5, dt);
    }
    c.position.copy(pivot).addScaledVector(dir, this.dist);
    c.up.set(0, 1, 0);
    // A wall the view runs along must not come in between the eye and the corner of the picture.
    let shift = 0;
    if (side) {
      const free = (s) => Math.min(WALL, w.solid.ray(c.position.x, c.position.y, c.position.z, -sz * s, sx * s, WALL));
      const [a, b] = [free(1), free(-1)];
      shift = a < WALL && b < WALL ? (a - b) / 2 : a - b;
    }
    this.shift = this.fresh ? shift : damp(this.shift, shift, Math.abs(shift) > Math.abs(this.shift) ? 30 : 6, dt);
    c.position.x -= sz * this.shift;
    c.position.z += sx * this.shift;
    pivot.x -= sz * this.shift;
    pivot.z += sx * this.shift;
    // In a bend the eye alone goes to the outside, as far as there is room.
    if (out) {
      const s = Math.sign(out);
      const go = Math.max(0, Math.min(Math.abs(out), w.solid.ray(c.position.x, c.position.y, c.position.z, -sz * s, sx * s, Math.abs(out) + WALL) - WALL)) * s;
      c.position.x -= sz * go;
      c.position.z += sx * go;
    }
    // A car behind the player would fill the picture with its roof: look over it.
    let lift = 0;
    if (over && this.dist > 1.2) {
      const chest = pivot.y - 0.5;
      for (const t of [0.3, 0.45, 0.6, 0.75, 0.9, 1]) {
        spot.lerpVectors(pivot, c.position, t);
        lift = Math.max(lift, chest + (this.roof(spot) + 0.1 - chest) / t - c.position.y);
      }
      lift = Math.min(lift, 1.25);
    }
    this.lift = this.fresh ? lift : damp(this.lift, lift, lift > this.lift ? 10 : 4, dt);
    c.position.y += this.lift;
    c.lookAt(pivot.x - dir.x * 5, pivot.y - dir.y * 5, pivot.z - dir.z * 5);
  }

  /** How far the way from the pivot along `dir` is free of tall vehicles. */
  van(length) {
    let best = length;
    const own = G.player.vehicle;
    const one = (x, y, z, h, hw, hl, high) => {
      const px = pivot.x - x;
      const pz = pivot.z - z;
      if (px * px + pz * pz > (length + hl + 1.5) ** 2) return;
      const s = Math.sin(h);
      const k = Math.cos(h);
      const slabs = [
        [px * k - pz * s, dir.x * k - dir.z * s, -hw - 0.15, hw + 0.15],
        [px * s + pz * k, dir.x * s + dir.z * k, -hl - 0.15, hl + 0.15],
        [pivot.y - y, dir.y, 0, high + 0.15],
      ];
      let a = -Infinity;
      let b = Infinity;
      for (const [o, d, lo, hi] of slabs) {
        if (Math.abs(d) < 1e-6) {
          if (o < lo || o > hi) return;
          continue;
        }
        a = Math.max(a, Math.min((lo - o) / d, (hi - o) / d));
        b = Math.min(b, Math.max((lo - o) / d, (hi - o) / d));
      }
      // Who starts inside the box is a passenger or squeezed against it.
      if (a <= b && a > 0) best = Math.min(best, a);
    };
    for (const v of G.vehicles?.list ?? []) if (v !== own && v.height >= 2.1) one(v.pos.x, v.pos.y, v.pos.z, v.heading, v.width / 2, v.length / 2, v.height);
    G.vehicles?.around(pivot.x, pivot.z, length + 5, (o) => o.top >= 2.1 && one(o.x, o.y, o.z, o.h, o.hw, o.hl, o.top));
    return best;
  }

  /** The top of a car under or around a point, or minus infinity. */
  roof({ x, y, z }) {
    let top = -Infinity;
    const one = (cx, cz, base, h, hw, hl, high) => {
      const s = Math.sin(h);
      const k = Math.cos(h);
      const a = (x - cx) * k - (z - cz) * s;
      const b = (x - cx) * s + (z - cz) * k;
      if (Math.abs(a) < hw + 0.05 && Math.abs(b) < hl + 0.05 && high < 2.1 && y > base) top = Math.max(top, base + high);
    };
    for (const v of G.vehicles?.list ?? []) if (!v.bike && (v.pos.x - x) ** 2 + (v.pos.z - z) ** 2 < 16) one(v.pos.x, v.pos.z, v.pos.y, v.heading, v.width / 2, v.length / 2, v.height);
    G.vehicles?.around(x, z, 5, (o) => one(o.x, o.z, o.y, o.h, o.hw, o.hl, o.top));
    return top;
  }

  shoulder(dt, p, aim) {
    const down = p.state === 'ragdoll' || p.health <= 0;
    const high = down ? 0.9 : aim ? 1.52 : 1.48 - 0.42 * p.body.crouch;
    this.high = this.fresh ? high : damp(this.high, high, 9, dt);
    this.side = damp(this.side, aim ? 0.55 : p.speed > 4.5 ? 0.16 : 0.34, 7, dt);
    // The pivot trails a little; steps and kerbs do not shake the picture.
    const k = this.fresh ? 1 : 1 - Math.exp(-18 * dt);
    this.at.x = lerp(this.at.x, p.pos.x, k);
    this.at.z = lerp(this.at.z, p.pos.z, k);
    this.at.y = this.fresh ? p.pos.y : damp(this.at.y, p.pos.y, p.state === 'fly' ? 60 : 10, dt);
    pivot.set(this.at.x, this.at.y + this.high, this.at.z);
    if (down) this.pitch = damp(this.pitch, -0.5, 1.5, dt);
    // On the pad the camera swings behind who runs.
    if (G.input.device !== 'keys' && !this.free && p.speed > 1 && !aim) {
      const off = wrap(p.heading - this.yaw);
      if (Math.abs(off) < 2.2) this.yaw = wrap(this.yaw + off * (1 - Math.exp(-1.1 * dt)));
    }
    this.want = this.want ?? 3.3;
    // With something in the pockets the wheel changes that; the camera key goes through three distances.
    const wheel = Object.keys(G.combat?.weapons ?? {}).length > 1 ? 0 : G.input.turn;
    if (G.input.hit('camera') && p.free && !G.missions?.active && !G.activities?.run && G.collect?.target?.kind !== 'cat') this.want = NEAR.find((d) => d > this.want + 0.1) ?? NEAR[0];
    if (wheel && G.mode === 'play') this.want = clamp(this.want + wheel * 0.4, 1.8, 6);
    this.boom(aim ? 1.35 : down ? 4.4 : Math.max(this.want, G.gestures?.wide ?? 0) + (p.speed > 4.5 ? 0.5 : 0) + (p.state === 'fly' ? 2 : 0), this.side, dt, 0.35, !aim);
    this.fov = damp(this.fov, aim ? G.settings.fov - 17 : G.settings.fov + (p.speed > 4.5 ? 4 : 0), 8, dt);
    this.lens(this.fov);
    // Close to a wall the player would fill the picture.
    p.invisible = this.close = this.dist < 0.55 && !aim;
  }

  /**
   * The car leans on the camera without hanging behind it: the boom grows under gas and shrinks under brakes, swings to
   * the outside of a bend and looks ahead of the car; it turns round only for whoever really reverses. After
   * src/gameplay/cameraSystem.ts of grand-theft-austerity (MIT, js/vendor/ported.LICENSE), at half its strength.
   */
  behind(dt, v) {
    const speed = Math.hypot(v.vx, v.vz);
    const fast = Math.min(1, speed / 26);
    if (this.fresh || this.ridden !== v) this.lag = this.swing = this.away = 0;
    this.away = v.speed < -1.8 ? Math.min(1, this.away + dt) : Math.max(0, this.away - 2.5 * dt);
    this.back = this.fresh ? false : this.back ? this.away > 0.15 && v.speed < 1 : this.away > 0.75;
    const { back } = this;
    // Whoever looks round with the mouse keeps that look relative to the car, which goes on turning under it.
    if (this.free && !this.fresh && this.ridden === v) this.yaw = wrap(this.yaw + wrap(v.heading - this.course));
    this.ridden = v;
    this.course = v.heading;
    // Then, and always without the mouse, the camera comes round behind; how fast follows kamera.js of istanbul-3d
    // (MIT, js/vendor/ported.LICENSE).
    this.come = this.free ? 0 : Math.min(1, (this.come ?? 1) + dt * 2.5);
    if (!this.free) {
      const drift = speed > 4 && v.speed > 0 ? Math.atan2(v.vx, v.vz) : v.heading;
      const off = wrap(drift - v.heading);
      const want = v.heading + clamp(off, -0.6, 0.6) * 0.6 + (back ? Math.PI : 0);
      const next = this.fresh ? want : dampAngle(this.yaw, want, (1.2 + Math.min(3.2, speed * 0.16)) * this.come, dt);
      // However the car is thrown about, the picture never turns faster than one can follow.
      this.yaw = this.fresh ? next : wrap(this.yaw + clamp(wrap(next - this.yaw), -3.4 * dt, 3.4 * dt));
      this.pitch = damp(this.pitch, -0.17 + clamp(v.groundPitch ?? 0, -0.2, 0.2) * 0.4, 1.6, dt);
    }
    const still = calm.matches ? 0 : 1;
    this.lag = damp(this.lag, still * clamp((v.accel ?? 0) * 0.14, -0.6, 1.1), 3.5, dt);
    // A turn to the left (w positive) throws the camera to the right.
    // In a slide it stays behind the way the car goes, so that one sees it slide.
    this.swing = damp(this.swing, still * clamp(v.w * (0.4 + fast * 1.2), -1.1, 1.1) * (1 - 0.9 * (v.slip ?? 0)), 4, dt);
    const far = this.view === 1 ? 1.45 : 1;
    // Straight on the car: trailing behind it only reads as slow steering.
    this.at.x = v.pos.x;
    this.at.z = v.pos.z;
    this.at.y = this.fresh ? v.pos.y : damp(this.at.y, v.pos.y, v.height && !v.look ? 30 : v.aircraft ? 16 : 9, dt);
    const behind = this.yaw;
    const over = G.mode === 'play' && G.player?.free && G.input.down('crouch');
    if (over) this.yaw = wrap(v.heading + (back ? 0 : Math.PI));
    pivot.set(this.at.x, this.at.y + v.height * 0.85 + 0.45, this.at.z);
    // Its own roof must not count as an obstacle; the boom only knows walls and posts.
    this.boom((v.length * 0.75 + 2.9) * far + clamp(speed * 0.035, 0, 1.4) + (over ? 0 : this.lag), 0, dt, 1.4, false, over ? 0 : this.swing);
    if (over !== !!this.over) this.dist = Math.min(this.dist, v.length * 0.75 + 2.9);
    this.over = over;
    this.yaw = behind;
    // Wider with speed, and in good time: that is what makes 60 feel like 60 in a street.
    const gun = G.combat?.driveby?.on;
    this.fov = damp(this.fov, G.settings.fov + (gun ? -12 : still ? 15 * clamp((speed - 6) / 30, 0, 1) ** 0.8 : 0), gun ? 8 : 3, dt);
    this.lens(this.fov);
    if (speed > 34 && still && this.quake.left <= 0) this.shake((speed - 34) * 0.004, 0.2);
  }

  inside(dt, v) {
    const c = this.camera;
    const seat = G.player.place;
    // Not the matrix of its model: that rests while the machine is out of the picture.
    const matrix = v.frame(tilt);
    const [up, ahead, down] = eyeOf(v);
    // On two wheels the head leans with them.
    if (v.bike) c.position.set(seat.x, seat.y + up, seat.z + ahead).applyMatrix4(matrix);
    else v.point(seat.x, seat.y + up, seat.z + ahead + (G.player.shift ?? 0), c.position);
    if (!this.free) {
      this.yaw = this.fresh ? v.heading : dampAngle(this.yaw, v.heading, v.bike ? 14 : 9, dt);
      this.pitch = damp(this.pitch, down, 3, dt);
    }
    const cp = Math.cos(this.pitch);
    c.up.set(0, 1, 0);
    c.lookAt(c.position.x + Math.sin(this.yaw) * cp, c.position.y + Math.sin(this.pitch), c.position.z + Math.cos(this.yaw) * cp);
    if (v.bike) c.rotateZ(Math.asin(clamp(dir.setFromMatrixColumn(matrix, 0).y, -1, 1)) * -0.4);
    this.fov = damp(this.fov, G.settings.fov + 4, 6, dt);
    this.lens(this.fov);
  }
}
