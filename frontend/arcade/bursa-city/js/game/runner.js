import { G, clamp, money } from '../core/g.js';
import { CAST } from '../data/cast.js';
import { SURF } from '../world/data.js';
import { inCity } from '../world/bounds.js';
import { climb } from './climb.js';
import { MISSIONS } from './missions/index.js';

class Cancel extends Error {}
const CANCEL = new Cancel('Mission interrupted');
const WAIT = Symbol('waiting');
const GOLD = '#e5bf65';
const SIDE = '#2d7d8a';
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const dead = (e) => !e || e.health <= 0;
const point = (p) => ({ ...(typeof p === 'string' ? G.places[p] : p) });
const ceil = (p) => p.y ?? G.world.height(p.x, p.z);
const close = (a, b, r) => dist(a, b) <= r && Math.abs(ceil(a) - ceil(b)) < 6;
const xyz = (p, y) => [p.x, ceil(p) + y, p.z];
/** Seconds of holding the key that end a whole talk. */
const HOLD = 0.7;
const skipLine = () => G.input.hit('interact') || G.input.hit('attack');
const inBounds = (x, z) => inCity(x, z);
const surfaceIs = (s, name) => s === name || s === SURF[name];
const loads = {
  tavla: () => import('../minigames/tavla.js'),
  penalties: () => import('../minigames/penalties.js'),
  arcade: () => import('../minigames/arcade.js'),
  okey: () => import('../minigames/okey.js'),
  wrestling: () => import('./activities/wrestling.js'),
};
const layerHooks = new WeakMap();

function safe(fn) {
  try { fn(); } catch (e) { console.error('Mission cleanup', e); }
}

class Scope {
  jobs = new Set();
  cleanups = new Set();
  abort = new AbortController();

  guard() {
    if (this.abort.signal.aborted) throw CANCEL;
  }

  own(fn) {
    this.guard();
    const dispose = () => {
      if (this.cleanups.delete(dispose)) safe(fn);
    };
    this.cleanups.add(dispose);
    return dispose;
  }

  poll(fn) {
    this.guard();
    const p = new Promise((resolve, reject) => this.jobs.add({ fn, resolve, reject }));
    // A mission may start multiple actions before awaiting them together.
    p.catch(() => {});
    return p;
  }

  wait(s, skip = () => false) {
    return this.poll((dt) => (s -= dt) <= 0 || skip() ? undefined : WAIT);
  }

  watch(value, skip = () => false) {
    let ready = false;
    let error = false;
    let result;
    Promise.resolve(value).then((v) => { result = v; ready = true; }, (e) => {
      result = e;
      error = ready = true;
    });
    return this.poll((dt) => {
      if (ready) {
        if (error) throw result;
        return result;
      }
      return skip(dt) ? undefined : WAIT;
    });
  }

  tick(dt) {
    for (const job of [...this.jobs]) {
      if (!this.jobs.has(job)) continue;
      try {
        const value = job.fn(dt);
        if (value !== WAIT && this.jobs.delete(job)) job.resolve(value);
      } catch (e) {
        if (this.jobs.delete(job)) job.reject(e);
      }
    }
  }

  close() {
    if (this.abort.signal.aborted) return;
    this.abort.abort(CANCEL);
    for (const job of this.jobs) job.reject(CANCEL);
    this.jobs.clear();
    for (const dispose of [...this.cleanups].reverse()) dispose();
  }
}

function walkable(x, z) {
  if (!inBounds(x, z)) return false;
  const s = G.world.surface(x, z);
  if (['asphalt', 'building', 'rail'].some((name) => surfaceIs(s, name))) return false;
  const n = G.world.nearestRoad(x, z);
  const gap = n ? (n.d ?? Math.hypot(x - n.x, z - n.z)) : Infinity;
  return gap >= Math.min(3, (n.road?.width ?? 6) / 2) && roomy(x, z);
}

/** No wall, post or tree within an arm's length. */
function roomy(x, z, r = 0.75) {
  let ok = true;
  G.world.solid?.near?.(x, z, r, (s) => {
    const t = clamp((x - s.ax) * s.tx + (z - s.az) * s.tz, 0, s.L);
    if (Math.hypot(x - s.ax - s.tx * t, z - s.az - s.tz * t) < r) ok = false;
  }, (p) => { if (Math.hypot(x - p.x, z - p.z) < p.r + r) ok = false; });
  return ok;
}

function near(where, dx = 0, dz = 0) {
  const p = point(where);
  const x = p.x + dx;
  const z = p.z + dz;
  if (walkable(x, z)) return { x, z, heading: p.heading ?? 0 };
  for (let r = 1; r <= 64; r *= 2) {
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      const nx = x + Math.cos(a) * r;
      const nz = z + Math.sin(a) * r;
      if (walkable(nx, nz)) return { x: nx, z: nz, heading: p.heading ?? 0 };
    }
  }
  if (walkable(p.x, p.z)) return { ...p };
  throw new Error('No walkable spot near mission location');
}

/** A place in a lane; with `to`, in the lane from which the way there is shorter. */
function road(where, to) {
  const p = point(where);
  const n = G.world.nearestRoad(p.x, p.z);
  if (!n) return near(p);
  const offset = clamp((n.road?.width ?? 7) / 4, 0.8, 3.5);
  const lanes = [];
  const end = to && point(to);
  for (const side of [1, -1]) {
    const x = n.x + n.tz * offset * side;
    const z = n.z - n.tx * offset * side;
    if (!inBounds(x, z) || surfaceIs(G.world.surface(x, z), 'building')) continue;
    const dir = side === -1 && !n.road?.oneway ? -1 : 1;
    const lane = { x, z, heading: Math.atan2(n.tx * dir, n.tz * dir) };
    if (!end) return lane;
    lanes.push([G.world.route(x, z, end.x, end.z, { heading: lane.heading })?.cost ?? 1e9, lane]);
  }
  return lanes.sort((a, b) => a[0] - b[0])[0]?.[1] ?? near(p);
}

function spawnPed(id, where, opts = {}) {
  const cast = CAST[id];
  const p = point(where);
  const { name = cast?.name, heading = p.heading ?? 0, clip = 'idle', ...rest } = opts;
  const ped = G.peds.spawn(cast?.model ?? id, { ...rest, x: p.x, z: p.z, heading, name });
  if (p.y !== undefined) ped.pos.y = p.y;
  try { ped.play(clip, { loop: true }); } catch (e) { safe(() => ped.remove()); throw e; }
  return ped;
}

// A scope only intercepts the engine layers it is responsible for.
function captureLayers(scope, matches, use = () => {}) {
  const ui = G.ui;
  let hooks = layerHooks.get(ui);
  if (!hooks) {
    const layer = ui.layer;
    const listeners = new Set();
    const open = function (name, ...args) {
      const el = layer.call(this, name, ...args);
      for (const listen of listeners) listen(name, el);
      return el;
    };
    hooks = { listeners, restore() { if (ui.layer === open) ui.layer = layer; } };
    layerHooks.set(ui, hooks);
    ui.layer = open;
  }
  const listen = (name, el) => {
    if (!matches(name)) return;
    const remove = el.remove.bind(el);
    let disposed = false;
    let release;
    el.remove = () => {
      if (!disposed) { disposed = true; remove(); }
      release?.();
    };
    const clear = () => {
      try { if (!disposed) use(el); } finally { el.remove(); }
    };
    if (scope.abort.signal.aborted) queueMicrotask(() => safe(clear));
    else release = scope.own(clear);
  };
  hooks.listeners.add(listen);
  return () => {
    if (hooks.listeners.delete(listen) && !hooks.listeners.size) {
      hooks.restore();
      layerHooks.delete(ui);
    }
  };
}

function choice(scope, title, options) {
  scope.guard();
  const restore = scope.own(captureLayers(scope, (name) => typeof name === 'string' && name.includes('choice')));
  let settled = false;
  // The HUD dismisses its current menu when called with no options.
  const close = scope.own(() => {
    if (!settled) Promise.resolve(G.ui.choice('', [])).catch(() => {});
  });
  const done = () => { settled = true; close(); restore(); };
  try {
    const result = Promise.resolve(G.ui.choice(title, options, { signal: scope.abort.signal }));
    result.then(done, done);
    return scope.watch(result);
  } catch (e) { done(); throw e; }
}

function fade(scope, black, s) {
  return scope.watch(G.ui.fade(black, s, { signal: scope.abort.signal }));
}

function clearFade() {
  Promise.resolve(G.ui.fade(false, 0)).catch(() => {});
}

function closeLegacyMini(id, layer) {
  const click = (sel) => layer.querySelector?.(sel)?.click();
  if (id === 'arcade') {
    click('[data-act="quit"]');
    click('[data-startmenu] [data-act="leave"]');
    click('[data-m-acts] button:last-child');
    return;
  }
  click('[data-act="done"]');
  click('[data-btn="leave"]');
  const leave = () => {
    click('[data-act="leave"]');
    click('[data-act="forfeit"]');
  };
  if (id !== 'penalties' || !layer.querySelector?.('[data-pause]')?.hidden) {
    leave();
    return;
  }
  // Penalties exposes its pause action only through the minigame's own frame.
  const input = G.input;
  const hit = input.hit;
  const cancel = (action) => action === 'pause' || hit.call(input, action);
  input.hit = cancel;
  requestAnimationFrame(() => {
    if (input.hit === cancel) input.hit = hit;
    click('[data-act="done"]');
    leave();
  });
}

class Run {
  scope = new Scope();
  scenes = new Set();
  checks = new Set();
  entities = new Map();
  removed = new WeakSet();
  drivers = new Map();
  leg = 0;
  locks = 0;
  talking = 0;
  payments = [];
  /** Where the giver stood before the player went out of sight. */
  away = null;

  constructor(runner, mission, from, saved, initial, giver) {
    this.runner = runner;
    this.mission = mission;
    this.from = from ?? null;
    this.initial = initial ?? this.snapshot(this.from);
    this.saved = saved ?? this.initial;
    this.giver = giver;
    if (giver) this.track(giver, mission.giver, 'ped');
    this.scope.own(captureLayers(this.scope, (name) => name === 'lodos-tile'));
    this.scope.own(() => G.ui.objective(''));
    this.scope.own(() => G.ui.help('', 0));
    this.scope.own(clearFade);
  }

  snapshot(name) {
    const { x, z } = G.player.pos;
    return {
      name, x, z, heading: G.player.heading, flags: structuredClone(G.state.flags),
      hour: G.sky.hour, date: new Date(G.sky.date), weather: G.sky.weather,
      payments: this.payments.length,
    };
  }

  checkpoint(name) {
    this.scope.guard();
    this.saved = this.snapshot(name);
    this.leg++;
    // The next leg reconstructs its cast and props on resume.
    for (const check of this.checks) if (check.protection) check.protection();
    G.emit('checkpoint', { mission: this.mission, name });
  }

  tick(dt) {
    if (this.giver && dist(G.player.pos, this.giver.pos) > 160) {
      const { pos: { x, y, z }, heading } = this.giver;
      this.away = { x, y, z, heading };
      this.giver.remove();
      this.giver = null;
    } else if (this.away && dist(G.player.pos, this.away) <= 120) {
      const id = this.mission.giver;
      if (!this.actor(id)) this.giver = this.track(spawnPed(id, this.away), id, 'ped');
      this.away = null;
    }
    for (const check of this.checks) {
      const reason = check(dt);
      if (reason) { this.runner.fail(reason); return; }
    }
    for (const drive of this.drivers.values()) drive.tick(dt);
    for (const [e, to] of this.facing ?? []) if (!e.gone && !to.gone) e.face(to.pos.x, to.pos.z, dt, 5);
    this.scope.tick(dt);
    for (const scene of this.scenes) scene.tick(dt);
  }

  lock(scope = this.scope) {
    scope.guard();
    if (!this.locks) G.player.control(false);
    this.locks++;
    return scope.own(() => { if (--this.locks === 0) G.player.control(true); });
  }

  mode(scope, value) {
    const before = G.mode;
    G.mode = value;
    scope.own(() => { if (G.mode === value) G.mode = before; });
  }

  track(e, id, kind) {
    const remove = e.remove.bind(e);
    e.remove = this.scope.own(() => {
      this.entities.delete(e);
      this.removed.add(e);
      this.drivers.delete(e);
      if (G.player.vehicle === e) {
        // Whoever steps out of a moving car is thrown; a car that vanishes is no reason for that.
        e.vx = e.vz = 0;
        safe(() => G.player.exit());
        safe(() => {
          const { x, z, y } = G.player.pos;
          const side = G.nav?.verge?.(x, z) && G.nav.pavement(x, z, 15);
          if (side && Math.abs(side.y - y) < 1.5) G.player.teleport(side.x, side.z, G.player.heading, side.y);
        });
      }
      if (kind === 'ped' && e.vehicle) safe(() => e.leave());
      remove();
    });
    this.entities.set(e, { id, kind, leg: this.leg });
    if (kind === 'ped') {
      for (const method of ['enter', 'walkTo']) {
        const call = e[method].bind(e);
        e[method] = (...args) => {
          this.scope.guard();
          if (method === 'walkTo' && dist(e.pos, G.player.pos) > 45) e.catchUp(G.player);
          if (method === 'enter') return this.scope.watch(call(...args));
          // Whoever cannot get to the very spot does not hold the others up for ever.
          const [x, z, opts] = typeof args[0] === 'object' ? [args[0].x, args[0].z, args[1]] : args;
          let left = 8 + dist(e.pos, { x, z }) / (opts?.run ? 2 : 0.8);
          return this.scope.watch(call(...args), (dt) => (left -= dt) <= 0);
        };
      }
    } else {
      const drive = e.drive.bind(e);
      const stop = e.stop.bind(e);
      e.drive = (opts) => {
        this.scope.guard();
        drive(opts);
        let x = e.pos.x;
        let z = e.pos.z;
        let still = 0;
        this.drivers.set(e, { tick: (dt) => {
          if (dead(e) || e.arrived === true || dist(e.pos, opts.to) <= 4) {
            this.drivers.delete(e);
            return;
          }
          if (Math.hypot(e.pos.x - x, e.pos.z - z) >= 0.7) {
            x = e.pos.x;
            z = e.pos.z;
            still = 0;
          } else if ((still += dt) >= 6) {
            this.nudge(e, opts.to);
            x = e.pos.x;
            z = e.pos.z;
            still = 0;
            drive(opts);
          }
        } });
      };
      e.stop = () => { this.drivers.delete(e); stop(); };
    }
    return e;
  }

  gone(e) { return dead(e) || this.removed.has(e); }

  makeRoom(kind, id, p) {
    for (const [e, meta] of this.entities) {
      if (meta.leg < this.leg && meta.kind === kind && meta.id === id &&
          e !== G.player.vehicle && close(e.pos, p, 1.2)) e.remove();
    }
  }

  /** The next free spot on its path, or else a few metres along the road. */
  nudge(car, to) {
    const { pts, at = 0, s = 0 } = car.pilot ?? {};
    const long = (car.length ?? 4.4) / 2;
    const free = (x, z) => {
      if (dist({ x, z }, G.player.pos) < long + 2) return false;
      if (G.vehicles.list?.some((o) => o !== car && dist(o.pos, { x, z }) < long + (o.length ?? 4.4) / 2 + 0.5)) return false;
      let ok = true;
      G.vehicles.around?.(x, z, long + 3, (o) => {
        const dx = x - o.x, dz = z - o.z;
        if (Math.abs(dx * Math.cos(o.h) - dz * Math.sin(o.h)) < o.hw + (car.width ?? 1.8) / 2 + 0.2 &&
            Math.abs(dx * Math.sin(o.h) + dz * Math.cos(o.h)) < o.hl + long) ok = false;
      });
      return ok;
    };
    for (let i = at; i < (pts?.length ?? 0) && pts[i].s < s + 60; i++) {
      const p = pts[i];
      if (p.s < s + 4 || !free(p.x, p.z)) continue;
      Object.assign(car.pos, { x: p.x, z: p.z, y: ceil(p) });
      car.heading = Math.atan2(p.tx, p.tz);
      return;
    }
    const n = G.world.nearestRoad(car.pos.x, car.pos.z);
    if (!n) return;
    const dot = (to.x - car.pos.x) * n.tx + (to.z - car.pos.z) * n.tz;
    const dir = n.road?.oneway || dot >= 0 ? 1 : -1;
    const step = Math.min(dist(car.pos, to), 4) * dir;
    let p;
    // Nowhere to go from here: it tries again in a while.
    try { p = road({ x: car.pos.x + n.tx * step, z: car.pos.z + n.tz * step }); } catch { return; }
    Object.assign(car.pos, { x: p.x, z: p.z, y: ceil(p) });
    car.heading = Math.atan2(n.tx * dir, n.tz * dir);
  }

  ped(id, where, opts) {
    this.scope.guard();
    if (id === this.mission.giver) this.away = null;
    if (this.entities.has(this.giver) && id === this.mission.giver &&
        close(this.giver.pos, point(where), 4) && !dead(this.giver)) {
      const ped = this.giver;
      this.giver = null;
      if (opts?.name) ped.name = opts.name;
      if (opts?.heading != null) ped.heading = opts.heading;
      ped.play(opts?.clip ?? 'idle', { loop: true });
      return ped;
    }
    this.makeRoom('ped', id, point(where));
    return this.track(spawnPed(id, where, opts), id, 'ped');
  }

  car(id, where, opts = {}) {
    this.scope.guard();
    let p = point(where);
    this.makeRoom('car', id, p);
    const h = opts.heading ?? p.heading ?? 0;
    p = G.vehicles.behind?.(id, p, h) ?? p;
    G.vehicles.clear?.(p.x, p.z, 4.2, id, h);
    const v = G.vehicles.spawn(id, { x: p.x, z: p.z, heading: p.heading ?? 0, ...opts });
    v.mission = true;
    return this.track(v, id, 'car');
  }

  actor(who) {
    if (typeof who !== 'string') return who;
    if (who === G.state.char || who === G.player.id) return G.player;
    let best;
    let min = Infinity;
    for (const [e, meta] of this.entities) {
      if (meta.id !== who || meta.kind !== 'ped' || dead(e)) continue;
      const d = dist(e.pos, G.player.pos);
      if (d < min) { min = d; best = e; }
    }
    return best;
  }

  async line(who, text, scope = this.scope, phone = false, skip = skipLine, shot, hint) {
    scope.guard();
    const name = typeof who === 'string' ? CAST[who]?.name ?? who : who.name;
    const time = Math.max(1.6, [...text].length / 14 + 0.7);
    const clear = scope.own(() => G.ui.subtitle('', '', 0));
    try {
      G.ui.subtitle(phone ? `${name} (phone)` : name, text, time, hint);
      const wait = scope.wait(time, skip);
      if (shot) {
        const camera = scope.watch(G.cam.shot(shot), skip);
        await Promise.all([wait, camera]);
      } else await wait;
    } finally { clear(); }
  }

  /** Whoever stands about turns to the other in a talk; nobody talks from inside somebody else. */
  meet(a, b) {
    const standing = (e) => e.body && e.state === 'foot' && !e.seated && !(e.speed > 0.1) &&
      (!e.body.loop || /^(idle_fold|talk|nod|wave|phone|tea)$/.test(e.body.loop));
    const [still, other] = b === G.player || !standing(a) ? [b, a] : [a, b];
    const d = dist(a.pos, b.pos);
    if (d < 0.9 && other !== G.player && standing(other) && standing(still)) {
      const p = still.pos;
      const away = d > 0.1 ? Math.atan2(other.pos.x - p.x, other.pos.z - p.z) : still.heading;
      for (const turn of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, Math.PI]) {
        const x = p.x + Math.sin(away + turn) * 1.25;
        const z = p.z + Math.cos(away + turn) * 1.25;
        const y = G.world.height(x, z, ceil(p) + 0.6);
        if (Math.abs(y - ceil(p)) > 0.5 || !roomy(x, z, 0.35) ||
            G.world.solid.between(p.x, p.z, x, z, ceil(p) + 0.5)) continue;
        other.pos.x = x; other.pos.y = y; other.pos.z = z;
        break;
      }
    }
    this.facing = [[a, b], [b, a]].filter(([e]) => standing(e));
  }

  async talk(lines) {
    const scope = this.scope;
    G.ui.help('', 0);
    const unlock = this.lock();
    this.talking++;
    // One press is the next line; held, it ends the talk.
    let since = null;
    let hurry = false;
    const skip = () => {
      if (!G.input.down('interact')) since = null;
      else if (G.time - (since ??= G.time) > HOLD) hurry = true;
      return hurry || skipLine();
    };
    let release;
    try {
      let listener = G.player;
      for (const [who, text] of lines) {
        scope.guard();
        if (hurry) break;
        const speaker = this.actor(who);
        const other = speaker === G.player
          ? (listener !== G.player ? listener : lines.map(([w]) => this.actor(w)).find((a) => a && a !== G.player))
          : (listener && listener !== speaker ? listener : G.player);
        let shot;
        if (speaker && other && speaker !== other && close(speaker.pos, other.pos, 12) && close(speaker.pos, G.player.pos, 18)) {
          this.meet(speaker, other);
          const a = speaker.pos;
          const b = other.pos;
          const d = dist(a, b);
          const dx = d > 0.1 ? (a.x - b.x) / d : Math.sin(speaker.heading ?? 0);
          const dz = d > 0.1 ? (a.z - b.z) / d : Math.cos(speaker.heading ?? 0);
          const from = [b.x - dx * 0.85 + dz * 0.48, ceil(b) + 1.65, b.z - dz * 0.85 - dx * 0.48];
          shot = { from, to: from, look: xyz(a, 1.52), fov: 48, seconds: 0.22, ease: 'smooth' };
          release ??= scope.own(() => G.cam.release());
        } else {
          release?.();
          release = null;
          this.facing = null;
        }
        const phone = !shot && (speaker !== G.player || !other || !close(other.pos, G.player.pos, 18));
        if (speaker && speaker !== G.player) speaker.talking = G.time + clamp(text.length * 0.055, 1.6, 5);
        await this.line(who, text, scope, phone, skip, shot, `${this.key('interact')} next · hold to skip`);
        listener = speaker && close(speaker.pos, G.player.pos, 12) ? speaker : G.player;
      }
    } finally {
      release?.();
      this.facing = null;
      this.talking--;
      unlock();
    }
  }

  goal(p, r, label, marker = true, color = GOLD) {
    if (!marker) return () => {};
    const blip = G.map.blip({ x: p.x, z: p.z, icon: 'objective', color, label });
    const unblip = this.scope.own(() => blip.remove());
    const mark = G.marker?.({ x: p.x, z: p.z, r, color });
    const unmark = this.scope.own(() => mark?.remove());
    return () => { unmark(); unblip(); };
  }

  /** The way to p on the map, and afterwards the one the player had marked. */
  way(p) {
    const before = G.state.waypoint;
    G.map.route(p.x, p.z);
    return this.scope.own(() => {
      const now = G.state.waypoint;
      if (now && (now.x !== p.x || now.z !== p.z)) return;
      if (before) G.map.route(before.x, before.z, before.name);
      else G.map.clearRoute();
    });
  }

  follow(e, label, arrow = true) {
    const blip = G.map.blip({ x: e.pos.x, z: e.pos.z, icon: 'target', color: GOLD, label, follow: e });
    const mark = arrow ? G.pointer?.(e, GOLD) : null;
    return this.scope.own(() => {
      blip.remove();
      mark?.remove();
    });
  }

  bar(label) {
    const bar = G.ui.bar(label);
    return { set: (v, text) => bar.set(clamp(v, 0, 1), text), remove: this.scope.own(() => bar.remove()) };
  }

  objective(text) { this.scope.guard(); G.ui.help('', 0); G.ui.objective(text); }
  help(text) { this.scope.guard(); G.ui.help(text, 2); }
  // What a mission author says to do stays up until the step ends: the next objective, move or conversation clears it.
  hint(text) { this.scope.guard(); G.ui.help(text, 60); }
  /** Name of the key for an action, for texts that cannot use the Interact wording: "V", "C", "Space". */
  key(action) {
    return (G.input?.label?.(action)) || action[0].toUpperCase() + action.slice(1);
  }

  async goto(where, { r = 3, vehicle = null, marker = true, text } = {}) {
    this.scope.guard();
    G.ui.help('', 0);
    const p = point(where);
    if (text) this.objective(text);
    const clear = this.goal(p, r, text ?? p.name ?? 'Destination', marker);
    let unroute = null;
    try {
      await this.scope.poll(() => {
        const own = G.player.vehicle;
        if (vehicle && vehicle !== true && this.gone(vehicle)) this.runner.failNow('The required vehicle was wrecked.');
        const here = G.player.pos;
        const far = dist(here, p) > 60;
        if (far) unroute ??= this.way(p);
        else {
          unroute?.();
          unroute = null;
        }
        if (!close(here, p, r)) return WAIT;
        const ok = vehicle === null || (vehicle === true ? !this.gone(own) : vehicle === false ? !own : own === vehicle);
        if (ok) return;
        this.help(vehicle === false ? 'Get out and approach on foot.' : 'Reach the marker in the required vehicle.');
        return WAIT;
      });
    } finally { unroute?.(); clear(); }
  }

  async enter(car) {
    this.scope.guard();
    if (G.player.vehicle === car && !this.gone(car)) return;
    const clear = this.follow(car, 'Required vehicle');
    try {
      await this.scope.poll(() => {
        if (this.gone(car)) this.runner.failNow('The required vehicle was wrecked.');
        if (G.player.vehicle === car) return;
        this.help(`Get into the vehicle under the arrow. ${this.key('enter')}: get in.`);
        return WAIT;
      });
    } finally { clear(); }
  }

  until(fn) {
    let pending = false;
    let done = false;
    let error;
    return this.scope.poll(() => {
      if (error) throw error.reason;
      if (done) return;
      if (pending) return WAIT;
      const result = fn();
      if (!result?.then) return result ? undefined : WAIT;
      pending = true;
      Promise.resolve(result).then((v) => { pending = false; done = !!v; }, (reason) => { error = { reason }; });
      return WAIT;
    });
  }

  timer(seconds, text) {
    this.scope.guard();
    const bar = this.bar('Time remaining');
    let left = seconds;
    let paused = false;
    const check = (dt) => {
      // While a conversation holds the player still, the clock waits as well.
      if (!paused && !this.talking) left -= dt;
      const s = Math.max(0, Math.ceil(left));
      bar.set(left / seconds, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
      if (left <= 0) return text;
    };
    this.checks.add(check);
    return { stop: () => { this.checks.delete(check); bar.remove(); }, pause: (on = true) => { paused = on; } };
  }

  protect(e, reason, limit = 250, grace = 7, seen = false) {
    this.scope.guard();
    let away = 0;
    const name = e.name ?? G.vehicles.spec?.(e.id)?.name ?? 'Protected vehicle';
    const bar = this.bar(seen ? `Distance to ${name}` : `${name} condition`);
    const check = (dt) => {
      if (this.gone(e)) return reason;
      const d = dist(G.player.pos, e.pos);
      bar.set(distance ? d / limit : (e.health ?? 100) / 100);
      if (d <= limit) { seen = true; away = 0; }
      else if (seen) {
        if ((away += dt) >= grace) return reason;
        // With several to look after, the first one keeps the line.
        if (!(this.calling?.until > G.time) || this.calling.e === e) {
          this.calling = { e, until: G.time + 1 };
          this.help(`Get back to ${name}.`);
        }
      }
    };
    const distance = seen;
    check.protection = () => { this.checks.delete(check); bar.remove(); };
    this.checks.add(check);
    return check.protection;
  }

  async fight(peds, { weapon } = {}) {
    this.scope.guard();
    const bar = this.bar('Opponents remaining');
    const marks = new Map(peds.filter((p) => !this.gone(p)).map((p) => [p, this.follow(p, p.name)]));
    try {
      for (const ped of peds) if (!this.gone(ped)) ped.attack(G.player, { weapon });
      await this.scope.poll(() => {
        const left = peds.filter((p) => !this.gone(p)).length;
        for (const [p, clear] of marks) if (this.gone(p)) { clear(); marks.delete(p); }
        bar.set(left / Math.max(1, peds.length));
        if (left) {
          if (G.player.vehicle) this.help('Get out to defend yourself.');
          return WAIT;
        }
      });
    } finally { bar.remove(); marks.forEach((clear) => clear()); }
  }

  async beat(car, text) {
    this.scope.guard();
    if (text) this.objective(text);
    const clear = this.follow(car, 'Vehicle to stop');
    const bar = this.bar('Target condition');
    try {
      await this.scope.poll(() => {
        bar.set(car.health / 100);
        return this.gone(car) ? undefined : WAIT;
      });
    } finally { bar.remove(); clear(); }
  }

  async pursuit(target, route, { catch: catchUp = true, dist: radius = 8, giveUp = 220, min = 18, max = 75 } = {}, tail = false) {
    this.scope.guard();
    const car = typeof target.drive === 'function';
    const stops = route.map((p) => car ? road(p) : point(p));
    const clear = this.follow(target, tail ? 'Follow discreetly' : 'Pursuit target');
    const gap = this.bar('Distance to target');
    const bar = tail ? this.bar('Suspicion') : null;
    let at = 0;
    let ordered = -1;
    let suspicion = 0;
    let lost = 0;
    let finish = 0;
    let stopping = false;
    let nearest = Infinity;
    let begun = 0; // seconds since the target set off
    let stalls = 0;
    let idle = 0; // seconds a walking target has got no nearer to its stop
    const own = G.player.vehicle;
    const stop = this.scope.own(() => { if (!this.removed.has(target)) target.stop?.(); });
    try {
      await this.scope.poll((dt) => {
        if (this.gone(target) || (target.driver && this.gone(target.driver))) this.runner.failNow('The target was lost.');
        if (own && this.gone(own)) this.runner.failNow('Your pursuit vehicle was wrecked.');
        const d = dist(G.player.pos, target.pos);
        const limit = tail ? max : giveUp;
        gap.set(d / limit);
        lost = d > limit ? lost + dt : Math.max(0, lost - 2 * dt);
        if (lost >= 20) this.runner.failNow('You lost the target.');
        if (tail) {
          // Just too close takes a while to be noticed, on the heels a moment; the first seconds are free.
          begun += dt;
          suspicion = clamp(suspicion + dt * (d >= min ? -0.22 : begun < 6 ? 0 : 0.1 + 0.26 * (1 - d / min)), 0, 1);
          bar.set(suspicion);
          if (suspicion >= 1) this.runner.failNow('The target noticed you.');
          if (d < min) this.help('Back off before the target spots you.');
          else if (d > max) this.help('Close the gap. You are losing the target.');
        } else if (!G.player.vehicle && car) this.help('Get into a vehicle to keep up.');
        const left = stops[at] ? dist(target.pos, stops[at]) : 0;
        idle = car || left < nearest - 0.5 ? 0 : idle + dt;
        if (!car && idle > 6 && ordered === at) { idle = 0; nearest = left; ordered = -1; stalls++; }
        if (stalls >= 3 && at < stops.length) { at++; nearest = Infinity; stalls = 0; }
        if (car || left < nearest - 0.5) nearest = Math.min(nearest, left);
        // A stop on the other carriageway is passed, not driven round to.
        if (stops[at] && (left <= (car ? 7 : 2) || (car && ordered === at &&
            (target.arrived === true || (nearest < 45 && left > nearest + 4))))) { at++; nearest = Infinity; idle = stalls = 0; }
        if (at === stops.length) {
          if ((tail && d >= min && d <= max) || (!tail && !catchUp)) return;
          if (!tail && (finish += dt) >= 8) this.runner.failNow('The target reached the handoff.');
          if (!tail && !stopping) { stopping = true; target.stop?.(); }
        }
        if (!tail && catchUp && d <= radius && (!car || G.player.vehicle)) return;
        if (at >= stops.length) return WAIT;
        const p = stops[at];
        const onFoot = !G.player.vehicle;
        // It eases off while the one behind has fallen back, so that a corner taken badly is not the end.
        const slack = tail ? max * 0.55 : 45;
        const pace = (tail ? (onFoot ? 4.2 : 13) : 21) * clamp(1 - (d - slack) / (2 * slack), 0.2, 1);
        if (ordered !== at) {
          ordered = at;
          if (car) target.drive({ to: p, speed: pace, style: tail ? 'calm' : 'chase' });
          else target.walkTo(p.x, p.z, { run: !tail }).catch(() => {});
        }
        if (car && target.pilot) target.pilot.max = pace;
        return WAIT;
      });
    } finally {
      stop();
      bar?.remove();
      gap.remove();
      clear();
    }
  }

  async race(route, { rivals = [], laps = 1 } = {}) {
    this.scope.guard();
    const own = G.player.vehicle;
    if (this.gone(own)) this.runner.failNow('Enter a working vehicle to race.');
    const stops = route.map((p) => road(p));
    if (!stops.length) throw new Error('A race needs checkpoints');
    const head = own.heading ?? 0;
    const origin = { ...own.pos };
    const grid = rivals.map(({ car, name }, i) => {
      const back = 5 + 6 * i;
      const side = i % 2 === 0 ? 2.4 : -2.4;
      const e = this.car(car, road({ x: origin.x - Math.sin(head) * back + Math.cos(head) * side,
        z: origin.z - Math.cos(head) * back - Math.sin(head) * side }), { locked: true });
      const top = G.vehicles.spec?.(car)?.top ?? 22;
      // The second one is no match for anybody.
      return { e, name, score: 0, top, pace: 0.72 - 0.22 * i, order: -1 };
    });
    const off = grid.map(({ e, name }) => this.follow(e, name, false));
    let score = 0;
    let target = () => {};
    let lost = null;
    let unlock = this.lock();
    let last = '';
    let elapsed = 0;
    let count;
    const total = stops.length * laps;
    const label = (text) => { if (text !== last) { last = text; this.objective(text); } };
    const change = () => {
      target();
      const p = stops[score % stops.length];
      const off = [this.goal(p, 12, 'Race checkpoint'), this.way(p)];
      target = () => off.forEach((fn) => fn());
      way = Infinity;
      longer = 0;
    };
    // Streets bend, and a checkpoint may lie behind: wrong is only the way that keeps getting longer.
    let way = Infinity;
    let longer = 0;
    let look = 0;
    // What is left to the next checkpoint by road: on a dual carriageway the straight line lies.
    const rests = new Map();
    let clock = 0;
    const rest = (e, p) => {
      const old = rests.get(e);
      if (old && old.p === p && clock < old.until) return old.left;
      const heading = e.heading + (e.speed < 0 ? Math.PI : 0);
      const line = G.world.routePoints?.(e.pos.x, e.pos.z, p.x, p.z, { heading });
      const left = line?.length > 1
        ? line.reduce((s, q, i) => s + (i ? Math.hypot(q[0] - line[i - 1][0], q[1] - line[i - 1][1]) : 0), 0) : dist(e.pos, p);
      rests.set(e, { p, left, until: clock + 1.1 + 0.1 * Math.min(3, rests.size) });
      return left;
    };
    const astray = (dt, p) => {
      if ((look -= dt) > 0) return longer > 1;
      look = 1.5;
      const left = rest(own, p);
      longer = left > way + 5 ? longer + 1 : 0;
      way = left;
      return longer > 1;
    };
    const rank = () => 1 + grid.filter(({ e, score: n }) => (n === total || !this.gone(e)) && (n > score || (n === score &&
      rest(e, stops[score % stops.length]) < rest(own, stops[score % stops.length])))).length;
    const { traffic } = G;
    const crowd = traffic?.density;
    if (traffic) traffic.density = 0.35;
    try {
      change();
      label('Race starts in 3');
      count = 3;
      await this.scope.poll((dt) => {
        if (this.gone(own)) this.runner.failNow('Your race vehicle was wrecked.');
        elapsed += dt;
        if (elapsed >= 3) return;
        const n = Math.ceil(3 - elapsed);
        if (n !== count) { count = n; label(`Race starts in ${n}`); }
        return WAIT;
      });
      this.scope.guard();
      unlock();
      unlock = () => {};
      this.help('GO!');
      return await this.scope.poll((dt) => {
        if (this.gone(own)) this.runner.failNow('Your race vehicle was wrecked.');
        // Nobody looks at the speed and the signals during a race; crashes still bring the police.
        for (const kind of ['speed', 'red']) G.police?.recent?.set(kind, (G.police.clock ?? 0) + 1);
        clock += dt;
        for (const rival of grid) {
          const { e } = rival;
          if (this.gone(e) || rival.score === total) continue;
          const p = stops[rival.score % stops.length];
          if (close(e.pos, p, 8) || (rival.order === rival.score && e.arrived === true)) rival.score++;
          // Through the line and on: nobody parks in the finish straight.
          if (rival.score === total) { e.drive({ to: stops[0], speed: 9, style: 'calm' }); continue; }
          // They wait a little for whoever fell off, and hurry after whoever leads.
          const lead = rival.score - score || (rest(own, p) - rest(e, p)) / 90;
          const adjust = lead <= -1 ? 0.05 : lead < 0.2 ? 0 : G.player.vehicle !== own ? -0.5 : lead < 1 ? -0.1 : -0.25;
          if (rival.order !== rival.score || rival.adjust !== adjust) {
            rival.order = rival.score;
            rival.adjust = adjust;
            e.drive({ to: stops[rival.score % stops.length], speed: Math.max(4, rival.top * (rival.pace + adjust)), style: 'fast' });
          }
        }
        const p = stops[score % stops.length];
        if (G.player.vehicle === own && close(G.player.pos, p, 12)) {
          if (++score === total) return 1 + grid.filter((r) => r.score === total).length;
          change();
        }
        const next = stops[score % stops.length];
        label(`Position ${rank()}/${grid.length + 1} · Lap ${Math.floor(score / stops.length) + 1}/${laps} · Checkpoint ${score % stops.length + 1}/${stops.length}`);
        // Thrown off or climbed out: the map shows where it stands.
        if (G.player.vehicle === own) { lost?.(); lost = null; } else lost ??= this.follow(own, 'Your race vehicle');
        if (lost) this.help('Return to your race vehicle.');
        else if (Math.abs(own.speed) > 4 && astray(dt, next)) this.help('Wrong way — head for the next checkpoint.');
        return WAIT;
      });
    } finally {
      unlock();
      target();
      lost?.();
      off.forEach((fn) => fn());
      grid.forEach(({ e }) => e.remove());
      if (traffic) traffic.density = crowd;
    }
  }

  async escape(stars) {
    this.scope.guard();
    const bar = this.bar('Wanted level');
    const clear = this.scope.own(() => { if (G.police.level) G.police.clear(); });
    G.police.set(stars);
    try {
      await this.scope.poll(() => {
        bar.set(G.police.level / 5);
        return G.police.level === 0 ? undefined : WAIT;
      });
    } finally { bar.remove(); clear(); }
  }

  async carry(count, from, to, text) {
    this.scope.guard();
    const reset = this.scope.own(() => {
      G.player.load = null;
      G.player.play('idle', { loop: true });
    });
    const onFoot = () => {
      if (G.player.vehicle) {
        G.player.exit();
        G.player.play('walk_carry', { loop: true });
        this.help('Put the load down before getting into a vehicle.');
      }
    };
    try {
      for (let i = 0; i < count; i++) {
        const label = (text ?? 'Carry the load.') + (count > 1 ? ` (${i}/${count})` : '');
        await this.goto(from, { vehicle: false, text: label });
        this.hint('Interact  Pick up');
        await this.scope.poll(() => !G.player.vehicle && close(G.player.pos, point(from), 3) && G.input.hit('interact') ? undefined : WAIT);
        this.scope.guard();
        G.player.play('pick_up', { loop: false });
        await this.scope.wait(0.35);
        this.scope.guard();
        G.player.load = 'box';
        G.player.play('walk_carry', { loop: true });
        this.checks.add(onFoot);
        await this.goto(to, { vehicle: false, text: label });
        this.hint('Interact  Put down');
        await this.scope.poll(() => !G.player.vehicle && close(G.player.pos, point(to), 3) && G.input.hit('interact') ? undefined : WAIT);
        this.scope.guard();
        this.checks.delete(onFoot);
        this.help('');
        G.player.load = null;
        G.player.play('idle', { loop: true });
      }
    } finally { this.checks.delete(onFoot); reset(); }
  }

  /**
   * The stairs inside the house at `where`. `climb(i)` waits until the player stands on the floor, `leave()` goes back
   * to the front door; `load` is what the player carries up.
   */
  stairs(where, opts) {
    const { scope } = this;
    return climb({
      own: (fn) => scope.own(fn),
      tick: (fn) => {
        this.checks.add(fn);
        return () => this.checks.delete(fn);
      },
      until: (test) => this.until(test),
      load: (work) => scope.watch(work),
      fade: (black) => fade(scope, black, 0.35),
      lock: () => this.lock(),
      objective: (text) => this.objective(text),
    }, point(where), opts);
  }

  async minigame(id, opts) {
    this.scope.guard();
    const scope = new Scope();
    const close = this.scope.own(() => scope.close());
    const tick = { tick: (dt) => scope.tick(dt) };
    this.scenes.add(tick);
    const unlock = this.lock(scope);
    try {
      const supplied = G.minigames?.[id];
      const loader = loads[id];
      if (!supplied && !loader) throw new Error(`Minigame unavailable: ${id}`);
      if (id === 'wrestling' && !supplied) return await this.#wrestle(scope, opts);
      const restore = scope.own(captureLayers(scope, (name) => name === `mini mini-${id}`,
        (layer) => { if (!supplied) closeLegacyMini(id, layer); }));
      const game = supplied ?? (await scope.watch(loader())).default;
      scope.guard();
      this.mode(scope, 'minigame');
      globalThis.document?.exitPointerLock?.();
      if (supplied) scope.own(restore);
      let result;
      try { result = Promise.resolve(game.play({ ...opts, signal: scope.abort.signal })); }
      catch (e) { restore(); throw e; }
      result.then(restore, restore);
      return await scope.watch(result);
    } finally {
      this.scenes.delete(tick);
      unlock();
      close();
    }
  }

  async #wrestle(scope, opts = {}) {
    class BoutLost extends Error {}
    const mod = await scope.watch(loads.wrestling());
    scope.guard();
    const who = opts.opponent;
    const a = {
      pending: WAIT,
      own: (fn) => scope.own(fn),
      place: (p) => point(p),
      near: (p) => near(p),
      help: (text) => G.ui.help(text, 2),
      objective: (text) => G.ui.objective(text),
      bar: (label) => {
        const b = G.ui.bar(label);
        return { set: (v, text) => b.set(clamp(v, 0, 1), text), remove: scope.own(() => b.remove()) };
      },
      wait: (s) => scope.wait(s),
      until: (_kind, _data, fn) => scope.poll(fn),
      choose: async () => opts.tier ?? 0,
      say: (speaker, text) => this.line(
        who && speaker !== 'Cazgır' ? who : speaker,
        who ? text.replace('İlyas from Demirci', who) : text,
        scope,
      ),
      ped: (model, where, name) => {
        const ped = spawnPed(model, where, { name: who ?? name });
        const remove = scope.own(() => ped.remove());
        return { ped, remove };
      },
      fail: (reason) => { throw new BoutLost(reason); },
    };
    try {
      const res = await mod.default.run(a);
      scope.guard();
      return { won: true, score: res?.score ?? 10 };
    } catch (e) {
      if (e instanceof BoutLost) return { won: false, score: 0, reason: e.message };
      throw e;
    }
  }

  async scene(play) {
    this.scope.guard();
    const scope = new Scope();
    const done = this.scope.own(() => scope.close());
    this.lock(scope);
    this.mode(scope, 'cutscene');
    scope.own(() => G.ui.letterbox?.(false));
    scope.own(() => G.cam.release());
    scope.own(clearFade);
    scope.own(() => G.ui.help('', 0));
    let held = 0;
    let skipped = false;
    const tick = { tick: (dt) => {
      held = G.input.down('interact') ? held + dt : 0;
      if (held >= 0.6) { skipped = true; scope.close(); }
      else {
        G.ui.help('Hold Interact to skip.', 0.25);
        scope.tick(dt);
      }
    } };
    this.scenes.add(tick);
    try {
      G.ui.letterbox?.(true);
      G.ui.help('Hold Interact to skip.', 0.25);
      const result = play({
        shot: (opts) => { scope.guard(); return scope.watch(G.cam.shot(opts)); },
        say: (who, text) => this.line(who, text, scope, false, () => false),
        fade: (b, s) => { scope.guard(); return fade(scope, b, s); },
        put: (ped, where) => {
          scope.guard();
          const p = point(where);
          Object.assign(ped.pos, { x: p.x, y: ceil(p), z: p.z });
          if (p.heading !== undefined) ped.heading = p.heading;
        },
      });
      await scope.watch(result);
    } catch (e) {
      if (e !== CANCEL || !skipped) throw e;
    } finally { this.scenes.delete(tick); done(); }
  }

  time(hour, date) {
    this.scope.guard();
    G.sky.setTime(hour ?? G.sky.hour, date == null ? undefined : new Date(date));
  }

  api() {
    const live = (fn) => (...args) => { this.scope.guard(); return fn(...args); };
    const bind = (name) => this[name].bind(this);
    return {
      from: this.from, place: point, near, road,
      say: bind('line'), talk: bind('talk'), objective: bind('objective'), help: bind('hint'), key: bind('key'),
      goto: bind('goto'), ped: bind('ped'), car: bind('car'), enter: bind('enter'),
      lose: (e, d) => this.protect(e, 'You lost the target.', d, 3, true),
      until: bind('until'), wait: this.scope.wait.bind(this.scope), fight: bind('fight'), beat: bind('beat'),
      chase: bind('pursuit'), tail: (e, route, opts) => this.pursuit(e, route, opts, true),
      race: bind('race'), escape: bind('escape'), carry: bind('carry'), stairs: bind('stairs'), minigame: bind('minigame'),
      timer: bind('timer'), fail: live((reason) => this.runner.failNow(reason)), protect: bind('protect'),
      choice: live((title, options) => choice(this.scope, title, options)), checkpoint: bind('checkpoint'),
      flag: live((name, value) => { G.state.flags[name] = value; }), scene: bind('scene'), time: bind('time'),
      weather: live((name) => G.sky.setWeather(name, true)),
      pay: live((amount, why) => { G.econ.add(amount, why); this.payments.push([amount, why]); }),
    };
  }
}

export class Missions {
  list = [...MISSIONS];
  active = null;
  #run;
  #failed;
  #points = new Map();
  #prompt = '';
  #phone;

  constructor() {
    G.on('death', () => this.fail('You died.'));
    G.on('arrested', () => this.fail('You were arrested.'));
  }

  #eligible(m) {
    return (m.char === 'both' || m.char === G.state.char) && !G.state.done.includes(m.id) &&
      m.after.every((id) => G.state.done.includes(id));
  }

  #free() {
    return !G.activities?.active && !G.police.level && !dead(G.player) && Math.abs(G.player.vehicle?.speed ?? 0) <= 2;
  }

  /** The missions that could start now; for a list in a menu it doesn't matter what the player is doing. */
  available(listed = false) {
    if (this.active || this.#failed || this.#phone || !(listed || this.#free())) return [];
    return this.list.filter((m) => this.#eligible(m));
  }

  #clearPoints(keep) {
    for (const [id, p] of this.#points) {
      safe(() => p.blip.remove());
      safe(() => p.mark?.remove());
      if (id !== keep) safe(() => p.ped?.remove());
    }
    this.#points.clear();
    this.#hint('');
  }

  #hint(text) {
    if (text || this.#prompt) G.ui.help(text, text ? 0.25 : 0);
    this.#prompt = text;
  }

  #begin(m, from, saved, initial, paid = []) {
    const giver = this.#points.get(m.id)?.ped;
    this.#clearPoints(m.id);
    this.active = m;
    const run = new Run(this, m, from, saved, initial, giver);
    run.payments = paid;
    this.#run = run;
    return this.#play(run, saved);
  }

  start(id, from) {
    const m = this.available().find((item) => item.id === id);
    return m ? this.#begin(m, from) : Promise.resolve(false);
  }

  async #play(run, saved) {
    const { mission: m, scope } = run;
    try {
      const unlock = run.lock();
      try {
        await fade(scope, true, 0.35);
        scope.guard();
        if (!this.#free()) { this.cancel(); return false; }
        if (saved) {
          if (G.player.vehicle) G.player.exit();
          G.player.teleport(saved.x, saved.z, saved.heading);
          G.state.flags = structuredClone(saved.flags);
          run.time(saved.hour, saved.date);
          G.sky.setWeather(saved.weather, true);
        }
        if (!saved || !run.from) {
          if (m.hour !== undefined || m.date) run.time(m.hour, m.date);
          if (m.weather) G.sky.setWeather(m.weather, true);
        }
        if (!run.giver && !run.from && m.giver && dist(G.player.pos, point(m.start)) <= 120) {
          const p = near(m.start);
          if (dist(G.player.pos, p) <= 120) run.giver = run.ped(m.giver, p);
        }
        G.emit('missionStart', { mission: m, from: run.from });
        scope.guard();
        G.ui.banner(m.title, m.side ? `Side story · ${m.brief}` : m.brief, { color: m.side ? SIDE : GOLD });
        scope.own(() => G.ui.banner('', '', {}));
        await fade(scope, false, 0.35);
      } finally { unlock(); }
      scope.guard();
      await m.run(run.api());
      scope.guard();
    } catch (e) {
      if (e !== CANCEL && this.#run === run) {
        console.error(`Mission ${m.id}`, e);
        this.fail('The mission could not continue.');
      }
      return false;
    }
    this.#end(run);
    const state = G.state;
    state.done.push(m.id);
    if (!m.side) {
      const next = this.list.find((item) => !item.side && !state.done.includes(item.id));
      state.chapter = Math.max(state.chapter ?? 1, m.chapter, next?.chapter ?? m.chapter);
    }
    const unlocked = state.unlocked ??= [state.char];
    for (const item of this.list) {
      if (!item.side && item.char !== 'both' && !unlocked.includes(item.char) &&
          item.after.every((id) => state.done.includes(id))) unlocked.push(item.char);
    }
    const stats = state.stats ??= {};
    if (m.side) stats.sideMissionsPassed = (stats.sideMissionsPassed ?? 0) + 1;
    else stats.missionsPassed = (stats.missionsPassed ?? 0) + 1;
    G.econ.add(m.reward, m.title);
    G.ui.banner(m.side ? 'Side story passed' : 'Mission passed', m.reward ? `${m.title} · ${money(m.reward)}` : m.title, { color: '#81ca88' });
    G.save(0);
    G.emit('missionPass', { mission: m, reward: m.reward });
    return true;
  }

  #end(run) {
    this.#run = null;
    this.active = null;
    run.checks.clear();
    run.scope.close();
    run.scenes.clear();
  }

  #rewind(payments, saved) {
    G.state.flags = structuredClone(saved.flags);
    for (const [amount, why] of payments.splice(saved.payments)) G.econ.add(-amount, why);
  }

  /** Given up for good: the clock and the sky of the free world come back too. */
  #abandon(payments, saved) {
    this.#rewind(payments, saved);
    G.sky.setTime(saved.hour, saved.date);
    G.sky.setWeather(saved.weather, true);
  }

  cancel() {
    if (this.#run) {
      const run = this.#run;
      this.#end(run);
      this.#abandon(run.payments, run.initial);
    }
    if (this.#failed) {
      const failed = this.#failed;
      this.#failed = null;
      failed.scope.close();
      this.#abandon(failed.payments, failed.initial);
    }
    this.#phone?.close();
    this.#phone = null;
    this.#clearPoints();
  }

  /** A failed mission still waiting for the player's word. */
  get undecided() { return !!this.#failed; }
  /** Paid out by the mission under way, or by one that failed and may be tried again. */
  get unsettled() { return ((this.#run ?? this.#failed)?.payments ?? []).reduce((sum, [amount]) => sum + amount, 0); }

  retry() {
    const failed = this.#failed;
    if (!failed || !this.#free() || !this.#eligible(failed.mission)) return Promise.resolve(false);
    failed.scope.close();
    this.#failed = null;
    return this.#begin(failed.mission, failed.saved.name, failed.saved, failed.initial, failed.payments);
  }

  failNow(reason) {
    this.fail(reason);
    throw CANCEL;
  }

  fail(reason) {
    const run = this.#run;
    if (!run) return;
    this.#end(run);
    this.#rewind(run.payments, run.saved);
    const { mission, saved, initial, payments } = run;
    const scope = new Scope();
    const failed = { mission, saved, initial, payments, scope };
    this.#failed = failed;
    const stats = G.state.stats ??= {};
    stats.missionsFailed = (stats.missionsFailed ?? 0) + 1;
    G.ui.banner('Mission failed', reason, { color: '#df766d' });
    G.emit('missionFail', { mission, reason });
    if (this.#failed !== failed) return;
    this.#offer(failed).catch((e) => {
      console.error('Mission retry choice', e);
      if (this.#failed === failed) this.cancel();
    });
  }

  /** Back on their feet at the checkpoint; the hospital is for those who give up. */
  #rise() {
    G.player.revive?.(100);
    G.player.control?.(true);
  }

  async #offer(failed) {
    try {
      const i = await choice(failed.scope, 'Mission failed', [
        failed.saved.name ? 'Retry from checkpoint' : 'Retry from start', 'Give up',
      ]);
      if (this.#failed !== failed) return;
      if (i === 0) {
        if (dead(G.player)) this.#rise();
        if (!this.#eligible(failed.mission)) this.cancel();
        else if (this.#free()) await this.retry();
        else failed.retry = true;
      } else this.cancel();
    } catch (e) { if (e !== CANCEL) throw e; }
  }

  #call(m) {
    const scope = new Scope();
    this.#phone = scope;
    this.#hint('');
    const phone = G.phone;
    const call = async () => {
      try {
        const result = await scope.watch(phone.call(m.title, [m.brief], { signal: scope.abort.signal }));
        if (this.#phone !== scope) return;
        this.#phone = null;
        scope.close();
        if (result !== false) await this.start(m.id);
      } catch (e) {
        if (this.#phone === scope) this.#phone = null;
        if (e !== CANCEL && !scope.abort.signal.aborted) console.error('Mission phone call', e);
      }
    };
    void call();
  }

  #updatePoints() {
    const unlocked = this.list.filter((m) => this.#eligible(m));
    const ids = new Set(unlocked.map((m) => m.id));
    for (const [id, p] of this.#points) {
      if (ids.has(id)) continue;
      p.blip.remove();
      p.mark?.remove();
      p.ped?.remove();
      this.#points.delete(id);
    }
    let nearest;
    let min = Infinity;
    for (const m of unlocked) {
      let entry = this.#points.get(m.id);
      if (!entry) {
        const spot = m.giver ? near(m.start) : point(m.start);
        const color = m.side ? SIDE : (CAST[m.giver]?.color ?? GOLD);
        const label = m.side ? `Side story · ${m.title}` : m.title;
        const { x, z } = spot;
        entry = {
          spot, blip: G.map.blip({ x, z, icon: m.side ? 'side' : 'mission', color, label }),
          mark: G.marker?.({ x, z, r: 2.5, color }),
        };
        this.#points.set(m.id, entry);
      }
      const d = dist(G.player.pos, entry.spot);
      if (entry.ped && d > 160) { entry.ped.remove(); entry.ped = null; }
      if (m.giver && !entry.ped && d <= 120) entry.ped = spawnPed(m.giver, entry.spot);
      const p = entry.ped?.pos ?? entry.spot;
      const gap = dist(G.player.pos, p);
      if (gap < min && close(G.player.pos, p, 3)) { nearest = m; min = gap; }
    }
    if (!nearest || !this.#free() || G.phone?.shown) { this.#hint(''); return; }
    const isCall = !nearest.giver && typeof G.phone?.call === 'function';
    this.#hint(nearest.giver ? `Interact  Talk to ${CAST[nearest.giver]?.name ?? nearest.giver}`
      : isCall ? 'Interact  Answer call' : nearest.side ? 'Interact  Start side story' : 'Interact  Start mission');
    if (!G.input.hit('interact')) return;
    if (isCall) this.#call(nearest);
    else this.start(nearest.id).catch((e) => console.error('Mission start', e));
  }

  update(dt) {
    if (G.paused) return;
    if (this.#run) {
      try { this.#run.tick(dt); } catch (e) {
        console.error('Mission update', e);
        this.fail('The mission could not continue.');
      }
    } else if (this.#failed) {
      if (this.#failed.retry && dead(G.player)) this.#rise();
      if (this.#failed.retry && !this.#eligible(this.#failed.mission)) this.cancel();
      else if (this.#failed.retry && this.#free()) this.retry().catch((e) => console.error('Mission retry', e));
      else this.#failed.scope.tick(dt);
    } else if (this.#phone) this.#phone.tick(dt);
    else this.#updatePoints();
  }
}
