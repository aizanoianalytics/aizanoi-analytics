import { G, clamp, rnd, wrap } from '../core/g.js';
import { AIM, harmOf } from '../core/comfort.js';
import { PEOPLE, PLAYER, taken } from './tough.js';
import {
  BLOWS, COMMIT, CONTACT, COUNTER, GAP, GUARD, HARM, MISS, PARRY, PAUSE, RING, SOAK, STAGGER, STAGGER_ARMED, STEADY, UNHURT, VIEW, WARY, WINDUP,
  breaks, lands, parried, turns, wary,
} from './brawl.js';
import { DriveBy } from './driveby.js';
import { Bangers } from './bangers.js';
import { BLOOM, CALM, DRY, HELP, Hitstop, Press, Recoil, STOP, canReload, filled, pick, spreadOf } from './feel.js';

const V = (x = 0, y = 0, z = 0) => new G.THREE.Vector3(x, y, z);
const gear = {
  fists: { range: 1.65, delay: .34 },
  bat: { power: 26, range: 2.15, delay: .62, clip: 'bat_a', wait: .21, show: { from: .1 } },
  wrench: { power: 21, range: 1.72, delay: .52, clip: 'bat_heavy', wait: .21, show: { from: .045, to: .2 } },
  bottle: { power: 18, range: 1.7, delay: .53, clip: 'bat_a', wait: .2, show: { from: .1 } },
  pistol: { power: 34, range: 85, delay: .32, size: 8, reload: 1.35, spread: .012, pellets: 1, kick: .02 },
  shotgun: { power: 15, range: 48, delay: .86, size: 2, reload: 1.8, spread: .06, pellets: 6, kick: .065 },
  torpil: { range: 0, delay: .5, thrown: true },
};
/** What a bullet of somebody else takes from the player, and how wide it may go. */
const THEIRS = { power: 0.32, spread: 0.035 };
const REACH = 2.7; // from here on a blow turns to the opponent and steps up to him
const active = (p) => p?.pos && !p.gone && !p.kid && (p.health ?? 100) > 0;
const fallen = (p) => p.state !== 'foot';
const meters = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const eye = (p, h = 1.4) => V(p.pos.x, p.pos.y + h, p.pos.z);

function wall(o, d, max) {
  const flat = Math.hypot(d.x, d.z);
  if (flat < .001) return max;
  return (G.world?.solid?.ray(o.x, o.y, o.z, d.x / flat, d.z / flat, max * flat, d.y / flat) ?? max * flat) / flat;
}

function sphere(o, d, p, r) {
  const delta = p.clone().sub(o);
  const b = delta.dot(d), q = r * r - delta.lengthSq() + b * b;
  if (q < 0 || b + Math.sqrt(q) < 0) return Infinity;
  return Math.max(0, b - Math.sqrt(q));
}

function capsule(o, d, p) {
  const y = p.pos.y, r = .34;
  const lo = y + .4, hi = y + (p.state === 'ragdoll' ? .45 : 1.32);
  const at = (h) => V(p.pos.x, h, p.pos.z);
  let hit = Math.min(sphere(o, d, at(lo), r), sphere(o, d, at(hi), r));
  const x = o.x - p.pos.x, z = o.z - p.pos.z;
  const a = d.x * d.x + d.z * d.z, b = x * d.x + z * d.z;
  const q = b * b - a * (x * x + z * z - r * r);
  if (a > .00001 && q >= 0) {
    const t = Math.max(0, (-b - Math.sqrt(q)) / a);
    if (o.y + t * d.y >= lo && o.y + t * d.y <= hi && t <= (-b + Math.sqrt(q)) / a) hit = Math.min(t, hit);
  }
  const head = hi > lo + .1 ? sphere(o, d, at(y + 1.58), .21) : Infinity;
  if (head <= hit + .08 && head < Infinity) return { t: head, part: 'head' };
  return { t: hit, part: o.y + hit * d.y < y + .8 ? 'legs' : 'torso' };
}

function box(o, d, min, max) {
  let near = 0, far = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < .00001) {
      if (o[i] < min[i] || o[i] > max[i]) return Infinity;
      continue;
    }
    const a = (min[i] - o[i]) / d[i], b = (max[i] - o[i]) / d[i];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (far < near) return Infinity;
  }
  return near;
}

function carHit(o, d, car) {
  const [x, z] = car.local(o.x, o.z);
  const [dx, dz] = car.local(o.x + d.x, o.z + d.z);
  const start = [x, o.y - car.pos.y, z], dir = [dx - x, d.y, dz - z];
  const w = car.width / 2, l = car.length / 2, h = car.height;
  const body = box(start, dir, [-w, .24, -l], [w, h * .55, l]);
  const glass = box(start, dir, [-w * .86, h * .55, -l * .62], [w * .86, h * .93, l * .50]);
  let result = body <= glass ? { t: body, part: 'body' } : { t: glass, part: 'glass' };
  if (result.part === 'glass' && car.driver && car.glassBroken) {
    const seat = car.look?.model?.at?.seat_fl;
    const t = sphere(o, d, car.point(seat?.x ?? -.38, h * .77, seat?.z ?? .3), .28);
    if (t < Infinity && t >= glass - .08 && t < body) result = { t, part: 'driver' };
  }
  for (const wheel of car.wheels ?? []) {
    const p = wheel.at, r = car.wr ?? .3;
    const t = box(start, dir, [p.x - .12, .02, p.z - r], [p.x + .12, 2 * r, p.z + r]);
    if (t < result.t) result = { t, part: 'tyre', wheel };
  }
  return result;
}

function courtyard(p) {
  const grounds = G.world?.mosques;
  if (grounds?.length) return grounds.some((m) => {
    const b = m.bounds;
    return b ? p.x >= b.x0 && p.x <= b.x1 && p.z >= b.z0 && p.z <= b.z1 : meters(p, m.court ?? m) < 17;
  });
  return G.places?.mosque && meters(p, G.places.mosque) < 22;
}

export class Combat {
  constructor() {
    this.weapon = 'fists';
    this.weapons = { fists: {} };
    this.fights = new Map();
    this.guards = new WeakMap();
    this.combo = 0;
    this.cool = this.chain = this.dodge = this.bloom = 0;
    this.press = new Press();
    this.driveby = new DriveBy(this);
    this.bangers = new Bangers(this);
    this.stop = new Hitstop();
    this.recoil = new Recoil();
    /** Whom the crosshair is on, and what it says after a hit. */
    this.over = null;
    this.marker = { until: 0, down: false };
    this.epoch = 0;
    this.off = ['load', 'newGame', 'switchChar', 'arrested'].map((type) => G.on(type, () => {
      this.epoch++;
      this.fights.clear();
      for (const p of G.peds?.list ?? []) if (p.order?.kind === 'fight') p.set_(null);
      this.sync();
    }));
  }

  sync() {
    const saved = G.state?.chars?.[G.state.char]?.weapons;
    if (this.saved !== saved) {
      this.weapons = saved && !Array.isArray(saved) ? saved : { fists: { ammo: 0 } };
      this.weapons.fists ??= { ammo: 0 };
      this.weapon = 'fists';
      this.reload = null;
      this.strike = null;
      this.combo = 0;
      this.cool = this.chain = this.dodge = 0;
      this.saved = saved;
    }
  }

  give(id, ammo = 0) {
    this.sync();
    const spec = gear[id];
    if (!spec || !Object.hasOwn(gear, id)) return false;
    const slot = this.weapons[id] ??= { ammo: 0 };
    if (spec.thrown) slot.ammo = (slot.ammo ?? 0) + Math.max(0, Math.floor(ammo) || 0);
    if (spec.size) {
      slot.ammo = (slot.ammo ?? 0) + Math.max(0, Math.floor(ammo) || 0);
      slot.loaded ||= Math.min(spec.size, slot.ammo);
    }
    return true;
  }

  take(id) {
    this.sync();
    if (id === 'fists' || !Object.hasOwn(this.weapons, id)) return false;
    delete this.weapons[id];
    if (this.weapon === id) this.select('fists');
    return true;
  }

  select(id) {
    this.sync();
    if (!Object.hasOwn(this.weapons, id) || !Object.hasOwn(gear, id)) return false;
    if (this.weapon === id) return true;
    this.weapon = id;
    this.lower();
    this.strike = this.over = null;
    this.combo = this.chain = this.bloom = 0;
    this.press.take();
    return true;
  }

  /** Breaks off changing the magazine. */
  lower() {
    if (!this.reload) return;
    this.reload = null;
    G.player?.body?.end?.(false);
  }

  /** The part of a frame that passes: heavy blows hold the world for a moment. */
  slow(dt) {
    return this.stop.scale(dt);
  }

  /** Means harm to the player: fights with him, or wears a uniform while he is wanted. */
  isFoe(p) {
    return active(p) && (this.fights.get(p)?.target === G.player || !!p.hostile || !!p.lawOfficer && (G.police?.level ?? 0) > 0);
  }

  /** Somebody is about to strike the player: Space steps aside instead of jumping. */
  get threat() {
    const p = G.player;
    if (!p || p.vehicle || p.state !== 'foot') return false;
    for (const [q, f] of this.fights) if (f.wind && f.target === p && meters(q.pos, p.pos) < 3) return true;
    return false;
  }

  /** Half the angle of the cone the next shot may go to. */
  spread() {
    const p = G.player;
    // From a seat: steadier than on the run, worse than on both feet.
    if (p.vehicle) return spreadOf(gear.pistol.spread, { aim: true, speed: Math.min(3, Math.abs(p.vehicle.speed) / 9), bloom: this.bloom });
    return spreadOf(gear[this.weapon].spread ?? 0, { aim: !!G.cam?.aiming, speed: p.speed, bloom: this.bloom, crouch: p.crouching });
  }
  get gun() {
    return !!gear[this.weapon].size;
  }
  get thrown() {
    return !!gear[this.weapon].thrown;
  }

  fight(a, b, { weapon = 'fists' } = {}) {
    if (!active(a) || !active(b) || a === b || a === G.player || !Object.hasOwn(gear, weapon)) return false;
    this.fights.set(a, { target: b, weapon, wait: rnd(.5, .9), move: 0, stun: 0, hits: 0, side: Math.random() < .5 ? 1 : -1 });
    return true;
  }

  actors() {
    return [G.player, ...(G.peds?.list ?? [])];
  }

  aim(by, assist, from) {
    const camera = G.cam?.camera ?? G.camera;
    const forward = V(Math.sin(by.heading ?? 0), 0, Math.cos(by.heading ?? 0));
    const o = from ?? eye(by, 1.43);
    if (!camera?.getWorldDirection) return { o, d: forward };
    const d = camera.getWorldDirection(V()).normalize();
    const c = camera.getWorldPosition?.(V()) ?? camera.position;
    if (!c) return { o, d };
    const hit = this.trace(c, d, 85, by);
    if (assist) {
      let best = assist.near, target;
      for (const p of this.actors()) {
        if (p === by || !active(p) || p.vehicle || meters(p.pos, by.pos) > 30) continue;
        const t = eye(p, 1.16), v = t.clone().sub(c);
        const dot = v.normalize().dot(d);
        if (dot <= best) continue;
        const ray = t.clone().sub(o), distance = ray.length();
        if (wall(o, ray.normalize(), distance) < distance - .25) continue;
        best = dot;
        target = t;
      }
      if (target) return { o, d: d.lerp(target.sub(o).normalize(), assist.pull).normalize() };
    }
    if (hit.t > 1) d.copy(c.clone().addScaledVector(d, hit.t).sub(o).normalize());
    return { o, d };
  }

  trace(o, d, range, by) {
    const stop = wall(o, d, range);
    let hit = { t: stop, part: stop < range - .001 ? 'wall' : 'air' };
    for (const ped of this.actors()) {
      if (ped === by || !active(ped) || ped.vehicle || meters(ped.pos, o) > hit.t + 1) continue;
      const q = capsule(o, d, ped);
      if (q.t < hit.t) hit = { ...q, ped };
    }
    for (const car of G.vehicles?.list ?? []) {
      if (car === by.vehicle || car.gone || !car.local || meters(car.pos, o) > hit.t + car.length) continue;
      const q = carHit(o, d, car);
      if (q.t < hit.t) hit = { ...q, car };
    }
    if (by === G.player) for (const target of this.targets ?? []) {
      const x = target.pos.x - o.x, y = target.pos.y - o.y, z = target.pos.z - o.z;
      const t = x * d.x + y * d.y + z * d.z;
      if (t > 0 && t < hit.t && (x - d.x * t) ** 2 + (y - d.y * t) ** 2 + (z - d.z * t) ** 2 < target.r ** 2) hit = { t, part: 'air', target };
    }
    return hit;
  }

  impact(ped, amount, by, part, dir, melee = false, knock = false) {
    if (!active(ped)) return;
    if (ped === G.player && (G.police?.booking || melee && (this.dodge > 0 || G.time < (this.safe ?? 0)))) return;
    const f = this.fights.get(ped);
    if (melee && this.shields(ped, dir)) {
      if (ped === G.player) {
        if (parried(G.time, this.raisedAt ?? -9, this.raisedBefore ?? -9)) return this.parry(by);
        amount *= GUARD;
        knock = false;
      } else if (breaks(part === 'head' ? 2 : 1, by === G.player ? this.weapon : 'fists')) {
        this.guards.delete(ped);
        if (f) f.guard = null;
        this.stagger(ped, melee, 2, by);
      } else {
        amount *= SOAK;
        knock = false;
      }
    } else {
      if (melee && f?.open > G.time && by === G.player) amount *= COUNTER;
      this.stagger(ped, melee, part === 'head' ? 2 : 1, by);
    }
    if (ped === G.player && melee) this.safe = G.time + UNHURT;
    const worn = taken(ped === G.player ? amount * harmOf(G.settings) : amount, ped === G.player ? PLAYER : PEOPLE);
    const absorbed = Math.min(ped.armor ?? 0, worn * .65);
    if (absorbed) ped.armor -= absorbed;
    ped.health = Math.max(0, (ped.health ?? 100) - worn + absorbed);
    if (ped === G.player) {
      G.emit('hurt', { amount, by, part });
      G.cam?.shake?.(.12, .18);
    } else G.emit('pedHit', { ped, by, power: amount, part });
    if (!ped.health || knock || amount >= 45) {
      ped.ragdoll?.({ x: dir.x * 3.4, y: 1.2, z: dir.z * 3.4 });
      if (!ped.health) ped.dead?.(by);
      else this.answer(ped, by, 1.8);
      return;
    }
    ped.play?.(part === 'head' ? 'hit_head' : 'hit_chest', { loop: false });
    if (ped !== G.player && !ped.lawOfficer && !this.fights.has(ped)) {
      if (!melee && ped.health < 48 && ped.state !== 'ragdoll') {
        G.emit('surrender', { ped });
        ped.play?.('hands_up', { loop: false });
      } else if (!melee || ped.health < 65) ped.flee?.(by);
      else this.answer(ped, by, 0);
    }
  }

  /** The guard is up and turned towards the blow. */
  shields(ped, dir) {
    return !!this.guards.get(ped) && Math.sin(ped.heading ?? 0) * dir.x + Math.cos(ped.heading ?? 0) * dir.z < -.3;
  }

  /** The guard came up just as the blow did: no harm, and the other one stands open. The answer is the hook. */
  parry(by) {
    const f = this.fights.get(by);
    this.safe = G.time + UNHURT;
    this.combo = 1;
    this.chain = PARRY.stun;
    this.cool = 0;
    this.stop.hit(STOP.parry);
    G.cam?.shake?.(.1, .14);
    G.input?.rumble?.(.5, .1);
    by?.play?.('stagger', { loop: false, rate: .95 });
    if (f) {
      f.wind = f.guard = null;
      f.stun = Math.max(f.stun, PARRY.stun);
      f.open = G.time + PARRY.stun;
      f.wait = Math.max(f.wait, .4);
      const d = meters(by.pos, G.player.pos) || 1;
      f.push = { x: (by.pos.x - G.player.pos.x) / d, z: (by.pos.z - G.player.pos.z) / d, v: 1.2 };
    }
    G.emit('parried', { by });
  }

  /** A blow breaks off what the other one was about to do and holds him for a moment, though not for ever. */
  stagger(ped, melee, index, by) {
    const f = this.fights.get(ped);
    if (!f || by === ped) return;
    if (G.time > (f.steady ?? 0)) {
      f.hits = G.time - (f.last ?? -9) < 1.6 ? f.hits + 1 : 1;
      f.stun = Math.max(f.stun, melee && this.weapon !== 'fists' && by === G.player ? STAGGER_ARMED : STAGGER[index]);
      f.wind = f.guard = null;
      if (f.hits >= STEADY.after) {
        f.hits = 0;
        f.steady = G.time + STEADY.seconds;
        f.stun = Math.min(f.stun, .3);
        f.wait = Math.min(f.wait, .1);
      }
      const d = meters(ped.pos, by?.pos ?? ped.pos);
      if (melee && d > .1 && ped.state === 'foot') f.push = { x: (ped.pos.x - by.pos.x) / d, z: (ped.pos.z - by.pos.z) / d, v: index === 2 ? 3.3 : 1.5 };
    }
    f.last = G.time;
  }

  /** Somebody who was hit decides once: some hit back, the rest run. */
  answer(ped, by, delay) {
    if (ped === G.player || ped.lawOfficer || !ped.ambient || by !== G.player || this.fights.has(ped) || ped.order?.kind === 'flee') return;
    ped.stance ??= Math.random() < 0.3 ? 'fight' : 'flee';
    const { epoch } = this;
    ped.wait?.(delay + 0.35).then(() => {
      if (epoch !== this.epoch || !active(ped) || !active(G.player) || ped.order?.kind === 'flee' || this.fights.has(ped)) return;
      if (ped.stance === 'fight' && ped.health >= 40) ped.attack(G.player);
      else ped.flee(G.player);
    });
  }

  hitCar(hit, amount, by, dir) {
    const { car, part, wheel } = hit;
    if (part === 'driver' && car.driver) return this.impact(car.driver, amount, by, 'torso', dir);
    if (part === 'tyre') {
      car.punctured ??= new Set();
      if (car.punctured.has(wheel.name)) return;
      car.punctured.add(wheel.name);
      G.emit('tyrePunctured', { vehicle: car, wheel: wheel.name, by });
      if (Math.abs(car.speed) > 3) {
        const q = car.point(wheel.at.x, 0, wheel.at.z);
        car.kick?.(dir.x * car.mass * .34, dir.z * car.mass * .34, q.x - car.pos.x, q.z - car.pos.z);
      }
    }
    if (part === 'glass' && !car.glassBroken) {
      car.glassBroken = true;
      G.audio?.play?.('glass', { at: car.pos });
    }
    car.damage?.(amount * (part === 'body' ? .32 : .12), by);
  }

  fire(by, id, aim, tyre = null) {
    const other = by !== G.player;
    if (!active(by) || !Object.hasOwn(gear, id) || !gear[id].size) return false;
    if (courtyard(by.pos)) {
      if (by === G.player) G.ui?.help?.('Put it away. This is a mosque courtyard.', 3);
      return false;
    }
    const spec = gear[id], { o, d } = aim;
    G.emit('shot', { at: o, by, weapon: id });
    by.play?.('pistol_shoot', { loop: false });
    G.fx?.muzzle?.(o, d, id);
    G.fx?.shell?.(o, d, id);
    G.audio?.play?.(id === 'pistol' && other && G.player && meters(o, G.player.pos) > 45 ? 'pistol_far' : id, { at: o });
    const wide = other ? Math.max(spec.spread, THEIRS.spread) : this.spread();
    if (!other) {
      by.raised = G.time + 1;
      if (!by.vehicle) by.heading = Math.atan2(d.x, d.z);
      this.recoil.kick(spec.kick);
      this.bloom = Math.min(.04, this.bloom + BLOOM * (id === 'shotgun' ? 2 : 1));
      G.cam?.shake?.(id === 'shotgun' ? .2 : .05, .16);
      G.input?.rumble?.(id === 'shotgun' ? .9 : .45, .12);
    }
    const right = V(d.z, 0, -d.x).normalize();
    const up = V().crossVectors(d, right);
    const hits = new Map();
    for (let i = 0; i < (tyre ? 1 : spec.pellets); i++) {
      const ray = d.clone();
      if (!tyre) {
        // The player's shots stay inside the round the crosshair shows.
        const a = rnd(0, Math.PI * 2), r = wide * Math.sqrt(Math.random());
        const x = other ? rnd(-wide, wide) : Math.sin(a) * r, y = other ? rnd(-wide, wide) : Math.cos(a) * r;
        ray.addScaledVector(right, x).addScaledVector(up, y).normalize();
      }
      const q = this.trace(o, ray, spec.range, by);
      const end = o.clone().addScaledVector(ray, q.t);
      G.fx?.tracer?.(o, end, id);
      if (q.part !== 'air') G.fx?.impact?.(end, q.part, ray);
      if (tyre && (q.car !== tyre || q.part !== 'tyre')) continue;
      const power = spec.power * (id === 'shotgun' ? clamp(1.1 - q.t / 35, .23, 1) : 1);
      if (q.car) this.hitCar(q, power, by, ray);
      q.target?.hit();
      if (q.ped) {
        const last = hits.get(q.ped);
        const amount = power * (q.part === 'head' && id === 'pistol' ? 1.55 : q.part === 'legs' ? .65 : 1);
        hits.set(q.ped, { amount: (last?.amount ?? 0) + amount, part: last?.part === 'head' ? 'head' : q.part, t: q.t });
      }
    }
    for (const [ped, h] of hits) {
      const mine = other && ped === G.player;
      this.impact(ped, h.amount * (mine ? THEIRS.power : 1), by, h.part, d, false, !mine && h.part === 'legs' && h.amount >= 27);
      if (other) continue;
      this.marker = { until: G.time + (ped.health > 0 ? .18 : .4), down: !(ped.health > 0) };
      const f = this.fights.get(ped);
      if (id === 'shotgun' && h.t < 8 && f && ped.state === 'foot') f.push = { x: d.x, z: d.z, v: 4.2 };
    }
    return true;
  }

  officerShot(by, target, tyre) {
    if (!active(target) || !active(by)) return false;
    const o = eye(by, 1.38);
    const wheel = tyre ? (target.wheels ?? []).filter((w) => !target.punctured?.has(w.name)).sort((a, b) => {
      const point = (w) => target.point(w.at.x, target.wr, w.at.z);
      return point(a).distanceToSquared(o) - point(b).distanceToSquared(o);
    })[0] : null;
    if (tyre && !wheel) return false;
    const p = wheel ? target.point(wheel.at.x, target.wr, wheel.at.z) : target.vehicle ? eye(target.vehicle, target.vehicle.height * .76) : eye(target, 1.15);
    return this.fire(by, 'pistol', { o, d: p.sub(o).normalize() }, tyre ? target : null);
  }

  melee(by, id, index, target) {
    const spec = gear[id], o = eye(by, 1.18);
    const f = V(Math.sin(by.heading ?? 0), 0, Math.cos(by.heading ?? 0));
    let best = spec.range, victim;
    for (const ped of target ? [target] : this.actors()) {
      if (ped === by || !active(ped) || ped.vehicle) continue;
      const p = eye(ped, 1.14), v = p.sub(o), d = v.length();
      if (d > best || (!target && v.normalize().dot(f) < .48) || wall(o, v.normalize(), d) < d - .22) continue;
      best = d;
      victim = ped;
    }
    if (!victim) return false;
    const dir = eye(victim, 1.14).sub(o).normalize();
    const missed = victim === G.player && (this.dodge > 0 || G.time < (this.safe ?? 0));
    const guarded = this.shields(victim, dir) && (victim === G.player || !breaks(index, id));
    const sound = guarded ? 'block' : id === 'bottle' ? 'glass' : id !== 'fists' ? 'bat_hit' : index === 2 ? 'punch_heavy' : 'punch';
    if (!missed) G.audio?.play?.(sound, { at: victim.pos, rate: rnd(.93, 1.07) });
    if (by === G.player) {
      const heavy = id !== 'fists' || index === 2;
      this.stop.hit(guarded ? STOP.guard : id === 'fists' ? STOP.fists[index] : STOP.armed);
      G.cam?.shake?.(guarded ? .03 : heavy ? .16 : .06, heavy ? .18 : .1);
      G.input?.rumble?.(heavy ? .6 : .25, .08);
    }
    const harm = HARM[id] ?? HARM.fists;
    const power = victim === G.player ? harm[index % harm.length] : spec.power ?? BLOWS[index].power;
    this.impact(victim, power, by, index === 2 ? 'head' : 'torso', dir, true,
      victim !== G.player && (id === 'bat' && victim.health < 60 || (id === 'fists' && index === 2 && victim.health < 46)));
    if (id === 'bottle' && by === G.player) this.take('bottle');
    return true;
  }

  /** Those who fight, one frame: come up, wait for the turn, draw back, strike. */
  brawl(dt) {
    const at = [];
    const lens = (G.cam?.camera ?? G.camera)?.position;
    let near = false;
    for (const [p, f] of this.fights) {
      if (!active(p) || !active(f.target)) { this.fights.delete(p); continue; }
      if (p.ambient && p.health < 40 && f.target === G.player && !fallen(p)) {
        this.fights.delete(p);
        p.flee?.(G.player);
        continue;
      }
      const d = meters(p.pos, f.target.pos);
      f.seen = !lens || Math.abs(wrap(Math.atan2(p.pos.x - lens.x, p.pos.z - lens.z) - (G.cam?.yaw ?? 0))) < VIEW;
      if (f.target === G.player && d < 5) near = true;
      if (f.target === G.player) at.push({ id: p, d, seen: f.seen, busy: !!f.wind || !!f.turn, able: !fallen(p) && !p.vehicle && !(f.stun > 0) && !gear[f.weapon].size });
    }
    const mayAttack = turns(at);
    // A fight that goes on draws a few people who stop and look.
    this.long = near ? (this.long ?? 0) + dt : Math.max(0, (this.long ?? 0) - dt * 2);
    if (near && this.long > 3 && G.time > (this.crowdAt ?? 0)) {
      this.crowdAt = G.time + 2;
      G.peds?.watchers?.(G.player.pos);
    }
    for (const [p, f] of this.fights) {
      if (f.push) {
        // Shoved back by the blow; walls and cars stop him as they stop everybody.
        p.move?.(f.push.x * f.push.v, f.push.z * f.push.v, dt);
        if ((f.push.v -= 9 * dt) <= 0) f.push = null;
      }
      if (fallen(p) || p.vehicle) { f.wind = f.guard = null; this.guards.delete(p); f.stun = Math.max(f.stun, .4); continue; }
      f.wait -= dt;
      if (this.wards(p, f, dt)) continue;
      if (f.stun > 0) { f.stun -= dt; f.turn = false; continue; }
      const { target } = f;
      const spec = gear[f.weapon];
      const d = meters(p.pos, target.pos);
      f.turn = target !== G.player || !!spec.size || mayAttack.has(p);
      const stand = () => { if (p.order?.kind !== 'fight') p.set_?.({ kind: 'fight', target, until: Infinity }); };
      if (f.wind) {
        f.wind.left -= dt;
        // Slowly back, then the blow itself at its own speed, so that the fist arrives when it counts.
        const a = p.body?.action;
        if (a && a.c?.name === f.wind.clip && f.wind.left <= f.wind.fast) a.rate = 1;
        if (p.order?.kind === 'fight') p.order.held = f.wind.left < COMMIT;
        if (f.wind.left > 0) continue;
        const { index } = f.wind;
        f.wind = null;
        if (p.order) p.order.held = false;
        f.wait = rnd(...PAUSE);
        if (lands(p.pos, p.heading, target.pos, spec.range + .25) && this.melee(p, f.weapon, index, target) && f.weapon === 'bottle') f.weapon = 'fists';
        continue;
      }
      if (!f.turn) {
        // Not his turn: he keeps his distance and works his way round.
        if (f.wait > 0) continue;
        f.wait = rnd(.5, .9);
        if (d > RING + 1.6 || d < RING - .8 || !f.seen) {
          const at = Math.atan2(p.pos.x - target.pos.x, p.pos.z - target.pos.z);
          // From behind the player he comes round to where he can be seen.
          if (!f.seen && target === G.player) f.side = wrap((G.cam?.yaw ?? at) - at) > 0 ? 1 : -1;
          const a = at + f.side * (f.seen ? .7 : 1.1);
          p.walkTo?.(target.pos.x + Math.sin(a) * RING, target.pos.z + Math.cos(a) * RING, { run: d > 6, stop: .4 });
        } else stand();
        continue;
      }
      if (d > (spec.size ? 22 : spec.range * .92)) {
        if (f.near > 0 && (f.near -= dt) > 0) continue;
        f.near = .25;
        p.walkTo?.(target.pos.x, target.pos.z, { run: d > 2.6, stop: spec.size ? 3 : spec.range * .6 });
        continue;
      }
      stand();
      p.lookAt?.(target);
      if (f.wait > 0 || target === G.player && !spec.size && G.time < (this.lull ?? 0)) continue;
      if (spec.size) {
        const o = eye(p);
        this.fire(p, f.weapon, { o, d: eye(target, 1.19).sub(o).normalize() });
        f.wait = spec.delay + rnd(.8, 1.5);
      } else if (f.weapon === 'fists' || !courtyard(p.pos)) {
        const index = f.move++ % 3;
        const clip = spec.clip ?? BLOWS[index].clip;
        const wind = WINDUP[f.weapon];
        const fast = .14;
        f.wind = { index, left: wind, clip, fast };
        if (target === G.player) this.lull = G.time + GAP;
        p.play?.(clip, { loop: false, rate: Math.max(.08, (CONTACT[clip] - fast) / (wind - fast)), fade: .12, ...clip === 'bat_heavy' ? { to: .2 } : {} });
      } else f.wait = 1;
    }
    this.warnings();
  }

  /** An opponent who saw the blow coming holds his guard or steps back. */
  wards(p, f, dt) {
    const g = f.guard;
    if (!g) return false;
    if (g.wait > 0) {
      if ((g.wait -= dt) > 0) return false;
      if (g.kind === 'back') {
        const d = meters(p.pos, f.target.pos) || 1;
        f.push = { x: (p.pos.x - f.target.pos.x) / d, z: (p.pos.z - f.target.pos.z) / d, v: 4 };
        f.guard = null;
        return false;
      }
      p.play?.('block', { loop: false, from: .05, fade: .06 });
      this.guards.set(p, true);
    }
    if ((g.left -= dt) > 0) return true;
    f.guard = null;
    this.guards.delete(p);
    return false;
  }
  /** The player strikes: does the other one see it in time? */
  alert(q) {
    const f = this.fights.get(q);
    if (!f || f.target !== G.player || f.wind || f.guard || f.stun > 0 || gear[f.weapon].size || q.state !== 'foot' || G.time < (f.ward ?? 0)) return;
    const kind = wary(Math.random());
    if (!kind) return;
    f.ward = G.time + 1.6;
    f.guard = { kind, wait: rnd(...WARY.delay), left: rnd(...WARY.seconds) };
  }

  /** A red mark over the head of whoever is about to strike the player. */
  warnings() {
    this.marks ??= new Map();
    for (const [p, mark] of this.marks) if (!this.fights.get(p)?.wind) { mark.remove(); this.marks.delete(p); }
    for (const [p, f] of this.fights) if (f.wind && f.target === G.player && !this.marks.has(p) && G.pointer) this.marks.set(p, G.pointer(p, '#e0452c', 0.5));
  }

  /** The opponent a blow is meant for: the nearest in front of the player or in the middle of the picture. */
  foe(p) {
    const cam = G.cam?.yaw ?? p.heading;
    let best = null;
    let least = REACH;
    for (const q of G.peds?.list ?? []) {
      if (!active(q) || q.vehicle || q.friend || q.state === 'ragdoll' || Math.abs(q.pos.y - p.pos.y) > 1) continue;
      const d = meters(q.pos, p.pos);
      if (d > REACH) continue;
      const h = Math.atan2(q.pos.x - p.pos.x, q.pos.z - p.pos.z);
      const off = Math.min(Math.abs(wrap(h - p.heading)), Math.abs(wrap(h - cam)));
      const fighting = this.fights.get(q)?.target === p;
      if (off > (fighting ? 3.2 : .9)) continue;
      const cost = d + off * .5 - (fighting ? 1 : 0);
      if (cost < least) { least = cost; best = { q, d, h }; }
    }
    return best;
  }

  /**
   * The view turns to the opponent nearest to the middle when a gun is raised, then keeps up with him a little while the
   * mouse rests. The hand always has the last word.
   */
  help(dt) {
    const h = this.helping;
    if (!h) return;
    const { look } = G.input;
    const moved = Math.abs(look.x) + Math.abs(look.y);
    h.left -= dt;
    h.stay -= dt;
    const c = (G.cam.camera ?? G.camera).position;
    const { x, y, z } = h.ped.pos;
    const turn = wrap(Math.atan2(x - c.x, z - c.z) - G.cam.yaw);
    if (h.stay <= 0 || !active(h.ped) || moved > .02 || Math.abs(turn) > HELP.angle * 1.6) return void (this.helping = null);
    if (moved > .001 && h.left <= 0) return;
    const k = h.left > 0 ? Math.min(1, dt / Math.max(dt, h.left)) : 1 - Math.exp(-HELP.follow * dt);
    G.cam.yaw = wrap(G.cam.yaw + turn * k);
    G.cam.pitch = clamp(G.cam.pitch + (Math.atan2(y + 1.15 - c.y, Math.hypot(x - c.x, z - c.z)) - G.cam.pitch) * k, -1.25, .95);
  }
  /** Whom raising the gun is meant for. */
  mark(p) {
    const camera = G.cam?.camera ?? G.camera;
    if (!camera?.getWorldDirection) return null;
    const c = camera.position, d = camera.getWorldDirection(V());
    const list = [];
    for (const q of G.peds?.list ?? []) {
      if (!this.isFoe(q) || q.vehicle || q.state === 'ragdoll') continue;
      const t = eye(q, 1.15), away = meters(q.pos, p.pos);
      if (away > HELP.range) continue;
      const from = eye(p, 1.43), ray = t.clone().sub(from), distance = ray.length();
      if (wall(from, ray.normalize(), distance) < distance - .25) continue;
      list.push({ ped: q, foe: true, d: away, angle: Math.acos(clamp(t.sub(c).normalize().dot(d), -1, 1)) });
    }
    return pick(list)?.ped ?? null;
  }

  /** What the raised gun points at; now and then is enough. */
  sight(dt, p, aim) {
    if (!aim) {
      this.over = this.helping = null;
      this.aimed = false;
      return;
    }
    if (!this.aimed) {
      this.aimed = true;
      const ped = this.mark(p);
      this.helping = ped ? { ped, left: HELP.turn, stay: HELP.stay } : null;
      this.look = 0;
    }
    this.help(dt);
    if ((this.look -= dt) > 0) return;
    this.look = .1;
    const { o, d } = this.aim(p);
    const hit = this.trace(o, d, 60, p);
    this.over = hit.ped ?? null;
    if (hit.ped && hit.t < 12) G.peds?.underGun?.(hit.ped, .1);
  }

  /** A magazine out, another in. */
  fill(p, id) {
    const spec = gear[id], slot = this.weapons[id];
    if (!spec.size || this.reload || !canReload(spec.size, slot.ammo, slot.loaded)) return false;
    this.reload = { wait: spec.reload, time: spec.reload };
    this.bloom = 0;
    p.play?.('pistol_reload', { loop: false, rate: (p.clips?.pistol_reload?.length ?? 1.667) / spec.reload, fade: .12 });
    G.audio?.play?.('reload', { at: p.pos, rate: 1.35 / spec.reload });
    return true;
  }

  update(dt) {
    this.sync();
    this.brawl(dt);
    this.bangers.update(dt);
    const p = G.player, input = G.input;
    this.cool = Math.max(0, this.cool - dt);
    this.chain -= dt;
    this.dodge = Math.max(0, this.dodge - dt);
    this.bloom = Math.max(0, this.bloom - CALM * dt);
    this.recoil.update(dt);
    if (!active(p) || !input || p.vehicle || fallen(p) || G.police?.booking || p.free === false || ['cutscene', 'minigame', 'menu'].includes(G.mode)) {
      if (p) this.guards.delete(p);
      this.strike = this.helping = null;
      this.aimed = false;
      this.press.take();
      this.bangers.show(false);
      this.bangers.lower(G.player);
      this.bangers.hold = null;
      if (active(p) && p.vehicle && input && !G.police?.booking && !['cutscene', 'minigame', 'menu'].includes(G.mode)) return this.driveby.update(dt);
      this.driveby.stop();
      this.reload = this.over = null;
      return;
    }
    this.driveby.stop();
    const id = this.weapon, spec = gear[id], slot = this.weapons[id];
    if (spec.thrown) {
      this.strike = this.reload = this.over = null;
      this.guards.set(p, false);
      return this.bangers.hand(dt, p, slot);
    }
    const aim = input.down('aim'), block = input.down('block');
    const blocking = block && !spec.size;
    const attack = input.hit('attack');
    this.press.tick(dt, attack, spec.size || id === 'fists' ? .3 : .4);
    // Hands go up as soon as the last blow has landed.
    const guard = blocking && !this.strike;
    if (guard && !this.guards.get(p)) {
      this.raisedBefore = this.raisedAt ?? -9;
      this.raisedAt = G.time;
      p.play?.('block', { loop: false, from: .05, fade: .07 });
    }
    this.guards.set(p, guard);
    if (input.hit('jump') && (block || aim || this.threat) && !this.strike && !(this.dodge > 0) && G.time >= (this.dodgeAt ?? 0)) {
      const x = input.axis('moveX'), y = -input.axis('moveY');
      const far = Math.hypot(x, y) > .3;
      const heading = far ? (G.cam?.yaw ?? p.heading) + Math.atan2(-x, y) : p.heading + Math.PI;
      if (p.dash?.(heading)) {
        this.lower();
        this.press.take();
        this.guards.delete(p);
        this.dodge = .42;
        this.dodgeAt = G.time + .6;
        this.cool = Math.max(this.cool, .34);
        return;
      }
    }
    if (this.strike && (this.strike.wait -= dt) <= 0) {
      const { index } = this.strike;
      this.strike = null;
      const hit = (id === 'fists' || !courtyard(p.pos)) && this.melee(p, id, index);
      if (!hit) this.cool += MISS;
    }
    this.sight(dt, p, !!spec.size && aim);
    if (this.reload) {
      if ((this.reload.wait -= dt) <= 0) {
        if (slot && spec.size) slot.loaded = filled(spec.size, slot.ammo);
        this.reload = null;
      }
      return;
    }
    if (blocking || this.cool > 0) return;
    if (spec.size) {
      slot.loaded ??= filled(spec.size, slot.ammo);
      // An empty magazine is changed by itself a moment later.
      this.dry = slot.loaded > 0 ? 0 : (this.dry ?? 0) + dt;
      if (input.hit('reload') || this.dry > DRY && slot.ammo > 0) {
        if (this.fill(p, id)) return;
      }
    }
    if (!this.press.take()) return;
    if (id !== 'fists' && courtyard(p.pos)) {
      G.ui?.help?.('Put it away. This is a mosque courtyard.', 3);
      this.cool = .45;
      return;
    }
    if (spec.size) {
      if (!slot.loaded) {
        if (this.fill(p, id)) return;
        G.audio?.play?.('empty', { at: p.pos });
        G.ui?.help?.('Out of ammunition.', 1.6);
        this.cool = .3;
        return;
      }
      if (this.fire(p, id, this.aim(p, aim && (input.device === 'keys' ? G.settings.aimhelp && AIM.normal : AIM[G.settings.aimpad])))) {
        slot.loaded--;
        slot.ammo--;
      }
      this.cool = spec.delay;
      return;
    }
    // Turn to whoever is meant and close the last step.
    const foe = this.foe(p);
    if (foe) {
      p.heading = foe.h;
      if (foe.d > 1.15 && !p.dashing) p.dashing = { dir: foe.h, t: .13, speed: Math.min(6, (foe.d - 1) / .13) };
      this.alert(foe.q);
    }
    this.combo = id === 'fists' && this.chain > 0 ? (this.combo + 1) % 3 : 0;
    this.chain = .85;
    const blow = BLOWS[this.combo];
    if (id === 'fists') p.play?.(blow.clip, { loop: false, from: blow.from, rate: blow.rate, fade: .09 });
    else p.play?.(spec.clip, { loop: false, fade: .09, ...spec.show });
    this.strike = { index: this.combo, wait: id === 'fists' ? blow.wait : spec.wait };
    this.cool = id === 'fists' ? blow.rest : spec.delay;
  }
}
