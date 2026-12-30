import { G, clamp, rnd } from '../core/g.js';

const V = (x = 0, y = 0, z = 0) => new G.THREE.Vector3(x, y, z);
const gear = {
  fists: { range: 1.65, delay: .34 },
  bat: { power: 26, range: 2.15, delay: .66, clip: 'bat_a' },
  wrench: { power: 21, range: 1.72, delay: .52, clip: 'bat_heavy' },
  bottle: { power: 18, range: 1.7, delay: .53, clip: 'bat_a' },
  pistol: { power: 34, range: 85, delay: .32, size: 8, reload: 1.35, spread: .012, pellets: 1 },
  shotgun: { power: 15, range: 48, delay: .86, size: 2, reload: 1.8, spread: .075, pellets: 6 },
};
const moves = [['jab', 8], ['cross', 11], ['hook', 14]];
const active = (p) => p?.pos && !p.gone && (p.health ?? 100) > 0;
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
    this.cool = this.chain = this.dodge = 0;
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
    this.reload = this.strike = null;
    this.combo = this.chain = 0;
    return true;
  }

  fight(a, b, { weapon = 'fists' } = {}) {
    if (!active(a) || !active(b) || a === b || a === G.player || !Object.hasOwn(gear, weapon)) return false;
    this.fights.set(a, { target: b, weapon, wait: .2, move: 0 });
    return true;
  }

  actors() {
    return [G.player, ...(G.peds?.list ?? [])];
  }

  aim(by, assist) {
    const camera = G.cam?.camera ?? G.camera;
    const forward = V(Math.sin(by.heading ?? 0), 0, Math.cos(by.heading ?? 0));
    const o = eye(by, 1.43);
    if (!camera?.getWorldDirection) return { o, d: forward };
    const d = camera.getWorldDirection(V()).normalize();
    const c = camera.getWorldPosition?.(V()) ?? camera.position;
    if (!c) return { o, d };
    const hit = this.trace(c, d, 85, by);
    if (assist) {
      let best = .974, target;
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
      if (target) return { o, d: d.lerp(target.sub(o).normalize(), .76).normalize() };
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
    return hit;
  }

  impact(ped, amount, by, part, dir, melee = false, knock = false) {
    if (!active(ped)) return;
    if (ped === G.player && (G.police?.booking || this.dodge > 0 && melee)) return;
    const front = Math.sin(ped.heading ?? 0) * dir.x + Math.cos(ped.heading ?? 0) * dir.z < -.3;
    if (melee && front && this.guards.get(ped)) { amount *= .25; knock = false; }
    const absorbed = Math.min(ped.armor ?? 0, amount * .65);
    if (absorbed) ped.armor -= absorbed;
    ped.health = Math.max(0, (ped.health ?? 100) - amount + absorbed);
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
    G.audio?.play?.(id, { at: o });
    if (by === G.player) G.cam?.shake?.(id === 'shotgun' ? .32 : .16, .2);
    const right = V(d.z, 0, -d.x).normalize();
    const up = V().crossVectors(d, right);
    const hits = new Map();
    for (let i = 0; i < (tyre ? 1 : spec.pellets); i++) {
      const ray = d.clone();
      if (!tyre) ray.addScaledVector(right, rnd(-spec.spread, spec.spread)).addScaledVector(up, rnd(-spec.spread, spec.spread)).normalize();
      const q = this.trace(o, ray, spec.range, by);
      const end = o.clone().addScaledVector(ray, q.t);
      G.fx?.tracer?.(o, end, id);
      if (q.part !== 'air') G.fx?.impact?.(end, q.part, ray);
      if (tyre && (q.car !== tyre || q.part !== 'tyre')) continue;
      const power = spec.power * (id === 'shotgun' ? clamp(1.1 - q.t / 35, .23, 1) : 1);
      if (q.car) this.hitCar(q, power, by, ray);
      if (q.ped) {
        const last = hits.get(q.ped);
        const amount = power * (q.part === 'head' && id === 'pistol' ? 1.55 : q.part === 'legs' ? .65 : 1);
        hits.set(q.ped, { amount: (last?.amount ?? 0) + amount, part: last?.part === 'head' ? 'head' : q.part });
      }
    }
    for (const [ped, h] of hits) this.impact(ped, h.amount, by, h.part, d, false, h.part === 'legs' && h.amount >= 27);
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
    const sound = id === 'bottle' ? 'glass' : id !== 'fists' ? 'bat_hit' : index === 2 ? 'punch_heavy' : 'punch';
    G.audio?.play?.(sound, { at: victim.pos });
    this.impact(victim, spec.power ?? moves[index][1], by, index === 2 ? 'head' : 'torso', eye(victim, 1.14).sub(o).normalize(), true,
      id === 'bat' || (id === 'fists' && index === 2 && victim.health < 46));
    if (id === 'bottle' && by === G.player) this.take('bottle');
    return true;
  }

  update(dt) {
    this.sync();
    for (const [p, f] of this.fights) {
      if (!active(p) || !active(f.target)) { this.fights.delete(p); continue; }
      if (fallen(p) || p.vehicle) continue;
      if (p.ambient && p.health < 40 && f.target === G.player) {
        this.fights.delete(p);
        p.flee?.(G.player);
        continue;
      }
      f.wait -= dt;
      if (f.wait > 0) continue;
      const spec = gear[f.weapon];
      const d = meters(p.pos, f.target.pos);
      if (d > (spec.size ? 22 : spec.range)) {
        p.walkTo?.(f.target.pos.x, f.target.pos.z, { run: true, stop: spec.size ? 3 : spec.range * .6 });
        f.wait = .65;
        continue;
      }
      p.lookAt?.(f.target);
      if (spec.size) {
        const o = eye(p);
        this.fire(p, f.weapon, { o, d: eye(f.target, 1.19).sub(o).normalize() });
      } else if (f.weapon === 'fists' || !courtyard(p.pos)) {
        const index = f.move++ % 3;
        p.play?.(spec.clip ?? moves[index][0], { loop: false });
        if (this.melee(p, f.weapon, index, f.target) && f.weapon === 'bottle') f.weapon = 'fists';
      }
      f.wait = spec.delay + rnd(.24, .7);
    }
    const p = G.player, input = G.input;
    this.cool = Math.max(0, this.cool - dt);
    this.chain -= dt;
    this.dodge = Math.max(0, this.dodge - dt);
    if (!active(p) || !input || p.vehicle || fallen(p) || G.police?.booking || p.free === false || ['cutscene', 'minigame', 'menu'].includes(G.mode)) {
      if (p) this.guards.delete(p);
      this.strike = this.reload = null;
      return;
    }
    const id = this.weapon, spec = gear[id];
    const aim = input.down('aim'), block = input.down('block');
    const blocking = block && !spec.size;
    // Hands go up once the last blow is over.
    const guard = blocking && (!this.cool || !!this.guards.get(p));
    if (guard && !this.guards.get(p)) p.play?.('block', { loop: false });
    this.guards.set(p, guard);
    if ((block || aim) && input.hit('jump') && !this.cool) {
      const x = input.axis('moveX');
      const dir = Math.abs(x) > .3 ? Math.sign(x) : 0;
      const heading = p.heading - (dir ? dir * Math.PI / 2 : Math.PI);
      if (!p.dash?.(heading)) return;
      this.dodge = .42;
      this.cool = .58;
      return;
    }
    if (this.strike && (this.strike.wait -= dt) <= 0) {
      const { index } = this.strike;
      this.strike = null;
      if (id === 'fists' || !courtyard(p.pos)) this.melee(p, id, index);
    }
    if (this.reload) {
      if ((this.reload.wait -= dt) <= 0) {
        const slot = this.weapons[id];
        if (slot && spec.size) slot.loaded = Math.min(spec.size, slot.ammo);
        this.reload = null;
      }
      return;
    }
    const attack = input.hit('attack');
    if (blocking || this.cool > 0) return;
    const slot = this.weapons[id];
    if (spec.size && (input.hit('reload') || (attack && !(slot.loaded ?? Math.min(spec.size, slot.ammo))))) {
      if ((slot.loaded ?? 0) < Math.min(spec.size, slot.ammo ?? 0)) {
        this.reload = { wait: spec.reload };
        G.audio?.play?.('reload', { at: p.pos });
      } else if (attack) {
        G.audio?.play?.('empty', { at: p.pos });
        G.ui?.help?.('Out of ammunition.', 1.6);
      }
      return;
    }
    if (!attack) return;
    if (id !== 'fists' && courtyard(p.pos)) {
      G.ui?.help?.('Put it away. This is a mosque courtyard.', 3);
      this.cool = .45;
      return;
    }
    if (spec.size) {
      if (this.fire(p, id, this.aim(p, aim && ['pad', 'touch'].includes(input.device)))) {
        slot.loaded = (slot.loaded ?? Math.min(spec.size, slot.ammo)) - 1;
        slot.ammo--;
      }
    } else {
      this.combo = id === 'fists' && this.chain > 0 ? (this.combo + 1) % 3 : 0;
      this.chain = .85;
      p.play?.(spec.clip ?? moves[this.combo][0], { loop: false });
      this.strike = { index: this.combo, wait: id === 'fists' ? .12 : .21 };
    }
    this.cool = spec.delay;
  }
}
