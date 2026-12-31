import { G, money } from '../../core/g.js';
import { climb } from '../climb.js';
import { courseOf } from '../ghostrules.js';
import { gap, legal, length, offsetPoints, point, resolve } from './locations.js';

const WAIT = Symbol('wait');
const miniLoads = {
  arcade: () => import('../../minigames/arcade.js'),
  okey: () => import('../../minigames/okey.js'),
  penalties: () => import('../../minigames/penalties.js'),
  tavla: () => import('../../minigames/tavla.js'),
};

export class JobEnd extends Error {}

export class JobRun {
  constructor(job) {
    this.job = job;
    this.abort = new AbortController();
    this.clean = new Set();
    this.ticks = new Set();
    this.cars = new Map();
    this.elapsed = 0;
    this.metres = 0;
    this.par = 0;
    this.timed = 0;
    this.step = null;
  }

  get signal() { return this.abort.signal; }
  get pending() { return WAIT; }

  guard() { if (this.signal.aborted) throw this.signal.reason; }

  close(reason = new JobEnd('Shift ended.')) {
    if (this.signal.aborted) return;
    this.abort.abort(reason);
    for (const fn of [...this.clean].reverse()) fn();
    this.ticks.clear();
    this.step = null;
  }

  own(clean) {
    const drop = () => {
      if (!this.clean.delete(drop)) return;
      try { clean(); } catch (err) { console.error('Job cleanup failed', err); }
    };
    this.clean.add(drop);
    if (this.signal.aborted) drop();
    return drop;
  }

  tick(fn) {
    this.ticks.add(fn);
    return this.own(() => this.ticks.delete(fn));
  }

  update(dt) {
    if (this.signal.aborted) return;
    this.elapsed += dt;
    try { for (const fn of [...this.ticks]) fn(dt); }
    catch (err) { this.close(err); }
  }

  fail(text) { throw new JobEnd(text); }
  help(text) { G.ui?.help?.(text, 3); }
  objective(text) {
    this.text = text;
    G.ui?.objective?.(text);
  }

  place(id, drive = false) {
    const p = resolve(id, drive);
    if (!p) this.fail('This stop is not available.');
    if (drive && G.world?.nearestRoad) {
      const road = G.world.nearestRoad(p.x, p.z);
      if (road && road.d > 10) {
        const kerb = { ...p, x: road.x, z: road.z, heading: Math.atan2(road.tx, road.tz) };
        if (legal(kerb, true)) return kerb;
      }
    }
    return p;
  }

  p(value, drive = false) {
    const p = typeof value === 'string' ? this.place(value, drive) : Array.isArray(value) ? point(value) : value;
    if (!legal(p, drive)) this.fail('This stop is not accessible.');
    return p;
  }

  near(p, min = 2, max = 14) {
    for (const q of offsetPoints(p, max, min)) if (legal(q)) return q;
    return p;
  }

  watch(kind, data, start) {
    this.guard();
    const step = { kind, ...data };
    this.step = step;
    return new Promise((resolve, reject) => {
      let cleanup;
      let ended = false;
      const end = (fn, value) => {
        if (ended) return;
        ended = true;
        this.signal.removeEventListener('abort', abort);
        cleanup?.();
        if (this.step === step) this.step = null;
        fn(value);
      };
      const ok = (value) => end(resolve, value);
      const no = (err) => end(reject, err);
      const abort = () => no(this.signal.reason);
      this.signal.addEventListener('abort', abort, { once: true });
      try { cleanup = start(ok, no); } catch (err) { no(err); }
      if (ended) cleanup?.();
    });
  }

  until(kind, data, poll) {
    return this.watch(kind, data, (done, fail) => this.tick((dt) => {
      try {
        const v = poll(dt);
        if (v !== WAIT) done(v);
      } catch (err) { fail(err); }
    }));
  }

  effect(kind, data, work) {
    return this.watch(kind, data, (done, fail) => {
      Promise.resolve(work()).then(done, fail);
    });
  }

  wait(seconds, kind = 'wait') {
    let left = seconds;
    return this.until(kind, { seconds }, (dt) => (left -= dt) <= 0 ? undefined : WAIT);
  }

  async say(who, line) {
    const seconds = Math.min(6, 1.4 + line.length / 24);
    G.ui?.subtitle?.(who?.name ?? who, line, seconds);
    await this.wait(seconds, 'say');
  }

  /** Resolves with the place, or with null as soon as `or` says that going there is no longer needed. */
  async goto(where, { r = 4, vehicle = null, stop = false, hidden = false, text = 'Head to the marked stop.', or = null } = {}) {
    const p = this.p(where, !!vehicle);
    this.objective(text);
    const mark = !hidden && G.marker?.({ x: p.x, z: p.z, r, color: '#efae63', kind: 'job' });
    const blip = !hidden && G.map?.blip?.({ x: p.x, z: p.z, color: '#efae63', label: text, icon: 'job' });
    const before = G.state?.waypoint;
    if (!hidden) G.map?.route?.(p.x, p.z);
    const ours = G.state?.waypoint;
    const clear = this.own(() => {
      mark?.remove?.();
      blip?.remove?.();
      const now = G.state?.waypoint;
      // A waypoint the player has set or cleared meanwhile stays as it is.
      if (hidden || now?.x !== ours?.x || now?.z !== ours?.z) return;
      if (before) G.map?.route?.(before.x, before.z, before.name);
      else G.map?.clearRoute?.();
    });
    try {
      const there = await this.until('goto', { p, r, vehicle, stop, hidden }, () => {
        if (or?.()) return null;
        const v = G.player.vehicle;
        const right = vehicle === null || (vehicle === true ? v : vehicle === false ? !v : v === vehicle);
        return right && gap(G.player.pos, p) <= r && (!stop || Math.abs(v?.speed ?? G.player.speed ?? 0) < 1.5) ? p : WAIT;
      });
      this.guard();
      return there;
    } finally { clear(); }
  }

  /** Whether the player or the camera looks towards a point. */
  facing(target, least = 0.5) {
    const { pos, heading } = G.player;
    const d = gap(target, pos) || 1;
    const dx = (target.x - pos.x) / d;
    const dz = (target.z - pos.z) / d;
    return [heading, G.cam?.yaw].some((h) => Number.isFinite(h) && Math.sin(h) * dx + Math.cos(h) * dz > least);
  }

  action(text, p = null, r = 5, action = 'interact') {
    this.objective(text);
    const camKey = G.input?.label?.('camera');
    this.help(action === 'camera' ? `Press Interact${camKey ? ` or ${camKey}` : ''} to take the photo.` : 'Press Interact.');
    return this.until('action', { p, r, action }, () => {
      const pressed = G.input?.hit?.(action) || (action === 'camera' && G.input?.hit?.('interact'));
      if ((!p || gap(G.player.pos, p) <= r) && pressed) {
        G.input?.eat?.(action);
        if (action === 'camera') G.input?.eat?.('interact');
        return true;
      }
      return WAIT;
    });
  }

  car(id, where, opts = {}) {
    this.guard();
    const p = this.p(where, true);
    const road = G.world.nearestRoad(p.x, p.z);
    const heading = opts.heading ?? (road ? Math.atan2(road.tx, road.tz) : (p.heading ?? 0));
    let at = road && road.d > 2 && road.d < 14 && legal(road, true) ? { x: road.x, z: road.z } : p;
    at = G.vehicles?.behind?.(id, at, heading) ?? at;
    G.vehicles?.clear?.(at.x, at.z, 5, id, heading);
    if (G.player && !G.player.vehicle && gap(G.player.pos, at) < 4.5) {
      const side = { x: at.x - Math.cos(heading) * 3.4, z: at.z + Math.sin(heading) * 3.4 };
      const safe = legal(side) ? side : this.near(at, 3.6, 8);
      G.player.teleport?.(safe.x, safe.z, Math.atan2(at.x - safe.x, at.z - safe.z));
    }
    const v = G.vehicles?.spawn?.(id, { ...at, heading, ...opts });
    if (!v) this.fail('The shift vehicle is not ready.');
    v.mission = true;
    const remove = this.own(() => {
      this.cars.delete(v);
      try {
        if (G.player.vehicle === v) {
          // Whoever steps out of a moving car is thrown; the end of a shift is no reason for that.
          v.vx = v.vz = 0;
          G.player.exit();
        }
      }
      finally { v.remove(); }
    });
    this.cars.set(v, remove);
    return v;
  }

  releaseCar(v) { this.cars.get(v)?.(); }

  ped(model, where, name) {
    this.guard();
    const p = this.p(where);
    const ped = G.peds?.spawn?.(model, { ...p, name });
    if (!ped) this.fail('The person you are meeting is not here.');
    const remove = this.own(() => ped.remove());
    return { ped, remove };
  }

  enter(vehicle, text = 'Get into the vehicle under the arrow.') {
    this.objective(text);
    const mark = G.map?.blip?.({ ...vehicle.pos, icon: 'car', label: text, follow: vehicle });
    const arrow = G.pointer?.(vehicle, '#efae63');
    const clear = this.own(() => {
      mark?.remove?.();
      arrow?.remove();
    });
    return this.until('enter', { vehicle }, () => {
      if (vehicle.gone || vehicle.wrecked || vehicle.health <= 0) this.fail('The vehicle was wrecked before you got in.');
      return G.player.vehicle === vehicle ? vehicle : WAIT;
    }).finally(clear);
  }

  /** Brings the vehicle to a stand after the finishing line. */
  halt(vehicle) {
    let left = 3;
    return this.until('halt', { vehicle }, (dt) => {
      const k = Math.exp(-2.4 * dt);
      vehicle.vx *= k;
      vehicle.vz *= k;
      return (left -= dt) > 0 && Math.hypot(vehicle.vx, vehicle.vz) > 1.5 ? WAIT : undefined;
    });
  }

  leave(vehicle, text) {
    this.objective(text);
    return this.until('leave', { vehicle }, () => !G.player.vehicle ? true : WAIT);
  }

  passenger(ped, v, seat = 1) {
    return this.effect('board', { ped, vehicle: v, seat }, async () => {
      const seated = await ped.enter(v, seat);
      if (seated === false) this.fail(`${ped.name ?? 'Your passenger'} could not get in.`);
      return seated;
    });
  }

  protect(entity, text = 'The shift vehicle is out of service.') {
    return this.tick(() => { if (entity.health <= 0) this.fail(text); });
  }

  fight(p, foes, seconds) {
    for (const ped of foes) ped.attack(G.player, { weapon: 'fists' });
    const began = this.elapsed;
    this.objective('Win the round without leaving the yard or drawing a weapon.');
    return this.until('fight', { foes }, () => {
      if (gap(p, G.player.pos) > 25 || G.player.vehicle) this.fail('You left the ring.');
      if (G.combat?.weapon && G.combat.weapon !== 'fists') this.fail('Fists only.');
      if (this.elapsed - began > seconds) this.fail('Time. The referee calls the round.');
      return foes.every((ped) => ped.health <= 0) ? undefined : WAIT;
    });
  }

  recordCourse(points, speed, dwell, since) {
    const metres = length(points);
    this.metres += metres;
    this.par += metres / speed + dwell * (points.length - 1);
    this.timed += this.elapsed - since;
  }

  async trip(from, stops, opts, serve = async () => {}) {
    const { vehicle = null, speed = 4, dwell = 0, street = true, timed = true, chime = false, ghost = null } = opts;
    const list = stops.map((entry) => ({ ...entry, p: this.p(entry.at, !!vehicle) }));
    const metres = length([this.p(from, !!vehicle), ...list.map(({ p }) => p)], street);
    const par = metres / speed + dwell * list.length;
    this.metres += metres;
    const since = this.elapsed;
    let serving = false;
    const keep = vehicle && vehicle !== true ? this.tick(() => {
      if (!serving && this.elapsed - since > 1 && G.player.vehicle !== vehicle) this.fail('Stay with the vehicle.');
    }) : () => {};
    // One's best run goes along (game/ghost.js).
    const run = ghost ? G.ghostRun?.(courseOf(ghost, list.map(({ p }) => p)), vehicle?.id ?? 'run') : null;
    const shade = run ? this.own(() => run.stop()) : () => {};
    const beside = run ? this.tick((dt) => run.tick(dt, vehicle ?? G.player)) : () => {};
    const timeout = timed ? this.tick(() => {
      if (this.elapsed - since > par * 2.6 + 8) this.fail('The shift ran out of time.');
    }) : () => {};
    try {
      for (const entry of list) {
        await this.goto(entry.p, { vehicle, r: entry.r ?? (vehicle ? 7 : 3.5), stop: entry.stop, text: entry.text });
        if (chime) G.audio?.ui?.('ok');
        run?.gate();
        serving = true;
        try { await serve(entry, this.elapsed - since); } finally { serving = false; }
        this.guard();
      }
      if (run?.finish()) G.ui?.notify?.('Your best run so far. Its ghost waits for you.', { title: ghost, seconds: 5 });
    } finally { timeout(); keep(); beside(); shade(); }
    if (timed) {
      this.par += par;
      this.timed += this.elapsed - since;
    }
    return metres;
  }

  async choose(title, options) {
    this.guard();
    this.objective('');
    this.choosing = true;
    const layer = G.ui.layer('bursa-job-choice');
    const player = G.player;
    player.control?.(false);
    if (G.input?.unlock) G.input.unlock();
    else globalThis.document?.exitPointerLock?.();
    let onKey = null;
    const clear = this.own(() => {
      this.choosing = false;
      if (onKey) globalThis.window?.removeEventListener?.('keydown', onKey, true);
      layer.remove();
      player.control?.(true);
    });
    try {
      return await this.watch('choice', { title, options }, (done, fail) => {
        const doc = layer.ownerDocument;
        const panel = doc.createElement('section');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', title);
        const label = doc.createElement('h2');
        label.textContent = title;
        panel.append(label);
        let selected = 0;
        const buttons = options.map((option, i) => {
          const button = doc.createElement('button');
          button.type = 'button';
          button.className = 'bc-shops-row';
          button.textContent = option;
          button.addEventListener('click', () => { G.audio?.ui?.('click'); done(i); });
          button.addEventListener('focus', () => select(i));
          panel.append(button);
          return button;
        });
        const select = (next, focus = false) => {
          buttons[selected]?.classList?.remove?.('is-selected');
          selected = (next + buttons.length) % buttons.length;
          buttons[selected]?.classList?.add?.('is-selected');
          if (focus) buttons[selected]?.focus?.();
        };
        layer.append(panel);
        select(0, true);
        let keyHandled = false;
        onKey = (e) => {
          if (e.altKey || e.ctrlKey || e.metaKey) return;
          if (e.key === 'Escape' || e.key === 'Backspace') {
            e.preventDefault(); e.stopImmediatePropagation();
            keyHandled = true;
            G.audio?.ui?.('back');
            fail(new JobEnd('Shift cancelled.'));
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
            e.preventDefault(); e.stopImmediatePropagation();
            keyHandled = true;
            select(selected - 1, true); G.audio?.ui?.('move');
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'Tab') {
            e.preventDefault(); e.stopImmediatePropagation();
            keyHandled = true;
            select(selected + (e.shiftKey ? -1 : 1), true); G.audio?.ui?.('move');
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault(); e.stopImmediatePropagation();
            keyHandled = true;
            G.audio?.ui?.('click');
            done(selected);
          } else if (/^[1-9]$/.test(e.key) && Number(e.key) <= buttons.length) {
            e.preventDefault(); e.stopImmediatePropagation();
            keyHandled = true;
            G.audio?.ui?.('click');
            done(Number(e.key) - 1);
          }
        };
        globalThis.window?.addEventListener?.('keydown', onKey, true);
        return this.tick(() => {
          if (keyHandled) { keyHandled = false; return; }
          const hit = (key) => G.input?.hit?.(key);
          const dir = hit('up') || hit('left') ? -1 : hit('down') || hit('right') ? 1 : 0;
          if (dir) { select(selected + dir, true); G.audio?.ui?.('move'); }
          if (hit('ok')) { G.audio?.ui?.('click'); done(selected); }
          if (hit('cancel')) { G.audio?.ui?.('back'); fail(new JobEnd('Shift cancelled.')); }
        });
      });
    } finally { clear(); }
  }

  hold(text, seconds, clip) {
    this.objective(text);
    const player = G.player;
    player.play?.(clip, { loop: true });
    const clear = this.own(() => player.play?.('idle', { loop: true }));
    return this.wait(seconds, 'hold').finally(clear);
  }

  /** Into the stairwell of the house with this door; see `climb`. */
  stairs(door, opts) {
    let light = null;
    return climb({
      own: (fn) => this.own(fn),
      tick: (fn) => this.tick(fn),
      until: (test) => this.until('climb', {}, () => (test() ? undefined : WAIT)),
      load: (work) => this.effect('mini-load', {}, () => work),
      fade: async (black) => {
        if (black) light ??= this.own(() => G.ui.fade(false, 0));
        await this.effect('fade', { black }, () => G.ui.fade(black, 0.35, { signal: this.signal }));
        if (black) return;
        light?.();
        light = null;
      },
      lock: () => {
        G.player.control(false);
        return this.own(() => G.player.control(true));
      },
      objective: (text) => this.objective(text),
    }, this.p(door), opts);
  }

  photo(p) {
    return this.effect('photo', { p }, async () => {
      G.audio?.play?.('camera');
      const blob = await G.captureFrame?.(800, 450);
      this.guard();
      if (!blob?.size) this.fail('The camera did not save a picture.');
      return blob;
    });
  }

  bar(label) {
    const bar = G.ui?.bar?.(label);
    return { set: (n) => bar?.set(n), remove: this.own(() => bar?.remove()) };
  }

  // The job owns the stake until a real result settles it.
  stake(sum, title) {
    if (!G.econ?.spend(sum, title)) this.fail(`You need ${money(sum)} to enter.`);
    const state = G.state;
    this.staked = (this.staked ?? 0) + sum; // a game saved meanwhile still has it
    const refund = this.own(() => { if (G.state === state) G.econ?.add(sum, `${title} refund`); });
    return () => {
      this.staked -= sum;
      this.clean.delete(refund);
    };
  }

  async minigame(id, options) {
    const supplied = G.minigames?.[id];
    const game = supplied ?? (await this.effect('mini-load', { id }, miniLoads[id])).default;
    this.guard();
    const player = G.player;
    const mode = G.mode;
    G.mode = 'minigame';
    player.control?.(false);
    if (G.input?.unlock) G.input.unlock();
    else globalThis.document?.exitPointerLock?.();
    const ui = G.ui;
    const layer = ui.layer;
    let live;
    const capture = function (name, ...args) {
      const el = layer.call(this, name, ...args);
      if (name === `mini mini-${id}`) live = el;
      return el;
    };
    ui.layer = capture;
    const frame = globalThis.requestAnimationFrame ?? ((fn) => setTimeout(fn, 0));
    const click = (selector) => live?.querySelector?.(selector)?.click();
    const closeMini = () => {
      if (id === 'arcade') {
        click('[data-act="quit"]');
        click('[data-startmenu] [data-act="leave"]');
        click('[data-modal] button:last-child');
        return;
      }
      const leave = () => {
        click('[data-act="leave"]');
        click('[data-act="forfeit"]');
      };
      click('[data-act="done"]');
      click('[data-btn="leave"]');
      if (id !== 'penalties' || !live?.querySelector?.('[data-pause]')?.hidden) {
        leave();
        return;
      }
      const input = G.input;
      if (!input?.hit) return;
      const hit = input.hit;
      input.hit = (key) => key === 'pause' || hit.call(input, key);
      frame(() => {
        if (input.hit && input.hit !== hit) input.hit = hit;
        click('[data-act="done"]');
        leave();
      });
    };
    try {
      const result = await new Promise((resolve, reject) => {
        let over = false;
        let playing = Promise.resolve();
        let timer = 0;
        const finish = (fn, value) => {
          if (over) return;
          over = true;
          this.signal.removeEventListener('abort', abort);
          clearTimeout(timer);
          if (this.step?.kind === 'minigame') this.step = null;
          fn(value);
        };
        const abort = () => {
          if (over) return;
          over = true;
          this.signal.removeEventListener('abort', abort);
          if (this.step?.kind === 'minigame') this.step = null;
          closeMini();
          timer = setTimeout(() => reject(this.signal.reason), 900);
          Promise.resolve(playing).catch(() => {}).finally(() => {
            clearTimeout(timer);
            reject(this.signal.reason);
          });
        };
        this.signal.addEventListener('abort', abort, { once: true });
        this.step = { kind: 'minigame', id, options };
        playing = Promise.resolve().then(() => game.play({ ...options, signal: this.signal }));
        playing.then((value) => finish(resolve, value), (err) => finish(reject, err));
      });
      options?.onSettle?.(result);
      if (result?.left) this.fail('You left the match.');
      return result;
    } finally {
      if (ui.layer === capture) ui.layer = layer;
      live?.remove();
      player.control?.(true);
      if (G.mode === 'minigame') G.mode = mode;
    }
  }
}
