/**
 * What the player says with his hands: a greeting, a hand on the heart, clapping, a halay that whoever passes by may join,
 * pointing, whistling, a squat at the kerb, "what is it to you". One key: a tap does the last one again, held it opens a
 * dial. People answer by their temper and by what they think of him (char/temper.js).
 *
 * That a tap repeats the last one is an idea of kutluhangok/sureal (MIT, src/game/teker.js), the street that joins the dance
 * one of anikchand461/vibe-city (Apache-2.0, src/peds.js); the code is our own.
 */
import { G, clamp, damp, pick, rnd, wrap } from '../core/g.js';
import { GESTURES, answer, inLine, temperOf } from '../char/temper.js';
import { GESTURE, address } from '../data/street-lines.js';
import { poses } from './encounters/poses.js';
import { tune } from './encounters/street-music.js';

const HOLD = 0.28;
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const LEAVES = new Set(['jump', 'attack', 'enter', 'interact', 'kick', 'crouch', 'aim']);

export class Gestures {
  constructor() {
    this.last = 'greet';
    this.held = 0;
    this.on = null;
    this.rested = new WeakMap();
    for (const type of ['load', 'newGame', 'death', 'arrested', 'missionStart', 'jobStart', 'switchChar', 'hurt', 'pause']) G.on(type, () => type !== 'pause' && this.stop(true));
    G.on('explosion', () => this.stop(true));
    G.on('shot', ({ at }) => at && G.player && flat(at, G.player.pos) < 50 && this.stop(true));
  }
  get may() {
    const p = G.player;
    return G.mode === 'play' && p.free && p.state === 'foot' && !p.vehicle && !p.boarding && !p.busy && !p.over && !p.load && p.onGround && !G.shops.active && !G.cam.still && !G.transit.ride && !G.activities.active &&
      ![...G.combat.fights.values()].some((f) => f.target === p);
  }
  /** How far the camera steps back for it, metres. */
  get wide() {
    return this.on?.id === 'halay' ? 4 + Math.min(2, this.on.line.length * 0.35) : 0;
  }
  /** Is he in the middle of a dance with others? */
  get dancers() {
    return this.on?.id === 'halay' ? this.on.line.length : 0;
  }

  // ---- the key --------------------------------------------------------------------------------------------------------
  keys(dt) {
    const i = G.input;
    if (i.hit('gesture') && this.may) {
      if (i.device === 'touch') return void this.dial(true);
      this.held = 1e-6;
    }
    if (!this.held) return;
    if (!this.may) this.held = 0;
    else if (!i.holds('gesture')) {
      this.held = 0;
      this.perform(this.last);
    } else if ((this.held += dt) > HOLD) {
      this.held = 0;
      void this.dial(false);
    }
  }
  async dial(touch) {
    G.pause(true);
    const at = await G.menu.wheel(GESTURES.map((g) => ({ label: g.name })), { heading: 'Gestures', first: GESTURES.findIndex((g) => g.id === this.last), until: touch ? null : () => !G.input.holds('gesture') });
    G.pause(false);
    G.input.clear();
    if (at !== null && this.may) this.perform(GESTURES[at].id);
  }

  // ---- doing it ---------------------------------------------------------------------------------------------------------
  perform(id) {
    const g = GESTURES.find((q) => q.id === id);
    const p = G.player;
    if (!g || !this.may) return false;
    this.last = id;
    // The same again ends what goes on.
    if (this.on?.id === id) return void this.stop();
    this.stop();
    if (G.combat.weapon !== 'fists') G.combat.select('fists');
    G.leisure?.rise(true);
    p.crouching = false;
    G.state.flags.gestured = true;
    const to = id === 'greet' || id === 'heart' || id === 'temper' ? this.meant(g.near) : null;
    if (to) p.heading = Math.atan2(to.pos.x - p.pos.x, to.pos.z - p.pos.z);
    else if (id === 'point') p.heading = G.cam.yaw;
    if (g.clip) {
      void p.play(g.clip, { loop: false, full: false });
      if (id === 'whistle') this.whistle();
    } else {
      poses();
      void p.play(g.loop, { loop: true, fade: 0.3 });
      this.on = { id, since: G.time, near: g.near, line: [], shut: {}, n: 0, at: p.pos.clone(), call: G.time + 2.6, view: 0.9 };
      if (id === 'halay') {
        this.on.tune = tune('dance', p.pos, 0.55);
        if (!G.state.flags.halay) G.ui.help('Walk on to leave the line.', 4);
      }
    }
    G.emit('gesture', { id });
    void p.wait(id === 'point' ? 0.9 : 0.55).then(() => this.ask(g, to));
    return true;
  }
  whistle() {
    const p = G.player;
    void p.wait(0.42).then(() => {
      if (G.player.vehicle) return;
      G.audio?.play?.('whistle', { at: { x: p.pos.x, y: p.pos.y + 1.5, z: p.pos.z }, rate: rnd(0.96, 1.05) });
      G.strays?.fright(p.pos, 13);
      G.emit('whistle', { at: p.pos });
    });
  }
  /** Whom he turns to: the nearest one before him or in the middle of the picture. */
  meant(r) {
    const p = G.player;
    let best = null, least = r;
    for (const q of G.peds.list) {
      if (!this.hears(q, r)) continue;
      const h = Math.atan2(q.pos.x - p.pos.x, q.pos.z - p.pos.z);
      const off = Math.min(Math.abs(wrap(h - p.heading)), Math.abs(wrap(h - G.cam.yaw)));
      const cost = flat(q.pos, p.pos) + off * 2;
      if (off < 1.3 && cost < least + 2) [best, least] = [q, cost];
    }
    return best;
  }
  hears(q, r) {
    const p = G.player;
    return !q.gone && !q.vehicle && !q.fear && q.health > 0 && q.state === 'foot' && !G.combat.fights.has(q) && Math.abs(q.pos.y - p.pos.y) < 2.5 && flat(q.pos, p.pos) < r;
  }

  // ---- what they make of it -----------------------------------------------------------------------------------------------
  ask(g, to) {
    const p = G.player;
    if (p.vehicle || p.health <= 0 || G.mode !== 'play') return;
    const officers = G.police.officers.filter((q) => this.hears(q, 9));
    if (officers.length && !G.police.level && /^(greet|heart|temper)$/.test(g.id)) {
      officers[0].lookAt(p);
      officers[0].say(pick(GESTURE[g.id === 'temper' ? 'officer' : 'salute']));
      if (g.id !== 'temper') void officers[0].play('yes', { loop: false, full: false });
      return;
    }
    const whole = g.id === 'halay' || g.id === 'clap' || g.id === 'whistle';
    const list = G.peds.crowd.filter((q) => this.hears(q, g.near) && !q.scene && !q.boards && (whole || q === to || flat(q.pos, p.pos) < 3 || Math.cos(Math.atan2(p.pos.x - q.pos.x, p.pos.z - q.pos.z) - q.heading) > 0.1))
      .sort((a, b) => (a === to ? -1 : b === to ? 1 : flat(a.pos, p.pos) - flat(b.pos, p.pos)));
    let said = false, n = 0;
    for (const q of list) {
      if (n >= (whole ? 14 : g.id === 'point' ? 5 : g.id === 'temper' ? 1 : 3)) break;
      if ((this.rested.get(q) ?? -9) > G.time) continue;
      this.rested.set(q, G.time + (g.id === 'halay' ? 14 : 6));
      n++;
      said = this.answer(g.id, q, said, n - 1) || said;
    }
  }
  /** True if he said something. */
  answer(id, q, said, nth) {
    const p = G.player;
    const street = G.peds.street;
    const temper = temperOf(q.uid, q.who ?? q.model);
    const a = answer(id, temper, street.opinion(q), Math.random());
    // Hands up to somebody a second time is an invitation; only then a hot head comes.
    const fight = a.fight && (q.teased ?? -99) > G.time - 30;
    if (id === 'temper') q.teased = G.time;
    q.lookAt(id === 'point' ? this.far() : p);
    q.watchUntil = G.time + rnd(2, 4);
    if (a.mood) street.feel(q, a.mood);
    const busy = q.seated || q.body.over === 'phone' || q.body.held;
    void q.wait(0.15 + nth * 0.3 + rnd(0, 0.35)).then(() => {
      if (q.gone || q.fear || q.health <= 0 || q.vehicle) return;
      if (fight) {
        q.pause = 0;
        return void q.attack(p);
      }
      if (a.join) this.join(id, q);
      else if (a.leave) street.backAway(q, p);
      else if (a.clip === 'idle_clap') this.claps(q, rnd(4, 8));
      else if (a.clip && !busy) void q.play(a.clip, { loop: false, full: false });
    });
    const kind = a.fight && !fight ? 'what' : a.line;
    if (!kind || said || G.ui.speaking || q.kid) return false;
    void q.wait(0.5 + nth * 0.2).then(() => !q.gone && !q.fear && q.say(address(pick(GESTURE[kind]), p.id === 'defne')));
    q.nextWord = G.time + 8;
    return true;
  }
  /** Where he points. */
  far() {
    const p = G.player;
    return { x: p.pos.x + Math.sin(p.heading) * 60, y: p.pos.y + 9, z: p.pos.z + Math.cos(p.heading) * 60 };
  }
  /** Out of whatever he was about to do, and free for this. */
  free(q) {
    if (q.seated) return false;
    if (q.lead || q.talks !== undefined || q.mates?.length) {
      q.lead = null;
      q.talks = undefined;
      if (!q.trip) G.peds.street.give(q, 'stroll');
      G.peds.stroll(q);
    }
    q.set_(null);
    q.body.overlay(null);
    if (q.body.held?.kind === 'phone') q.body.held = null;
    return true;
  }
  claps(q, seconds) {
    if (!q.speed && !q.order) q.pause = Math.max(q.pause ?? 0, G.time + seconds);
    q.body.overlay('idle_clap');
    void q.wait(seconds).then(() => !q.gone && q.body.over === 'idle_clap' && q.body.overlay(null));
  }
  join(id, q) {
    const o = this.on;
    if (!o || o.id !== id) return;
    if (id === 'clap') {
      if (!this.free(q)) return void this.claps(q, 6);
      q.pause = G.time + rnd(5, 9);
      q.lookAt(G.player);
      q.watchUntil = q.pause;
      return this.claps(q, q.pause - G.time);
    }
    if (q.seated || o.line.length >= 14) return void this.claps(q, rnd(6, 10));
    const at = this.place(o);
    if (!at || !this.free(q)) return void this.claps(q, rnd(6, 10));
    const one = { q, at, there: false };
    o.line.push(one);
    q.pause = 0;
    const run = flat(q.pos, at) > 6;
    void q.walkTo(at.x, at.z, { y: at.y, stop: 0.3, straight: 16, run, ...(run ? {} : { speed: 1.9 }) }).then((ok) => {
      if (this.on !== o || !ok || q.gone || q.fear) return void this.lose(o, one);
      one.there = true;
      q.pause = G.time + 3;
      q.watch = null;
      void q.play('halay', { loop: true, fade: 0.35 });
      this.count(o);
    });
  }
  /** The next free place of the line; a side ends where a wall, a step or the carriageway is. */
  place(o) {
    const p = G.player;
    const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
    const road = G.world.surface(p.pos.x, p.pos.z) === 0;
    for (; o.n < 40; o.n++) {
      const d = inLine(o.n);
      const side = Math.sign(d);
      if (o.shut[side]) continue;
      const x = p.pos.x + c * d, z = p.pos.z - s * d;
      const y = G.world.height(x, z, p.pos.y + 0.6);
      if (Math.abs(y - p.pos.y) > 0.35 + Math.abs(d) * 0.06 || G.nav.blocked(x, z, y, 0.3) || (!road && G.world.surface(x, z) === 0)) {
        o.shut[side] = true;
        if (o.shut[-side]) return null;
        continue;
      }
      o.n++;
      return { x, y, z, h: p.heading };
    }
    return null;
  }
  lose(o, one) {
    const k = o.line.indexOf(one);
    if (k >= 0) o.line.splice(k, 1);
  }
  count(o) {
    const n = o.line.filter((q) => q.there).length;
    o.best = Math.max(o.best ?? 0, n);
    o.tune?.set({ volume: clamp(0.5 + n * 0.09, 0.5, 1.15) });
  }

  /** Until he walks on. `hard`: something happened, nobody says goodbye. */
  stop(hard = false) {
    const o = this.on;
    if (!o) return;
    this.on = null;
    o.tune?.stop(hard ? 0.2 : 1.4);
    const p = G.player;
    if (p.body.loop && p.state === 'foot' && !p.vehicle) void p.play('idle', { loop: true, fade: 0.25 });
    const there = o.line.filter((l) => l.there && !l.q.gone && !l.q.fear);
    for (const { q } of o.line) {
      if (q.gone || q.fear) continue;
      if (q.order?.kind === 'walk') q.set_(null);
      q.pause = G.time + rnd(0.6, 3.4);
    }
    const n = there.length;
    if (hard || !n) return;
    if (n >= 2) void there[0].q.wait(0.8).then(() => !there[0].q.gone && !there[0].q.fear && there[0].q.say(address(pick(GESTURE.halayend), p.id === 'defne')));
    for (const { q } of there) G.peds.street.feel(q, 0.5);
    const { flags } = G.state;
    if (n > (flags.halay ?? 0)) {
      flags.halay = n;
      if (n >= 3) G.ui.notify(`${n + 1} people in the line. Your longest halay.`, { title: 'Halay', icon: 'star', seconds: 4 });
    }
  }

  update(dt) {
    this.keys(dt);
    const o = this.on;
    if (!o) return;
    const p = G.player;
    const i = G.input;
    const moved = Math.abs(i.axis('moveX')) + Math.abs(i.axis('moveY')) > 0.35;
    if (!p.free || p.state !== 'foot' || p.vehicle || p.busy || flat(o.at, p.pos) > 1.5 || G.time - o.since > 0.35 && (moved || [...LEAVES].some((a) => i.hit(a)))) return this.stop();
    // The camera comes round to the front, unless the player looks where he likes.
    if (i.look.x || i.look.y) o.view = 0;
    if (o.view > 0) {
      o.view -= dt * 0.5;
      G.cam.free = 2;
      G.cam.yaw += wrap(p.heading + Math.PI - 0.5 - G.cam.yaw) * (1 - Math.exp(-3.2 * dt));
      G.cam.pitch = damp(G.cam.pitch, -0.16, 3, dt);
    }
    if (o.id === 'squat') return;
    o.tune?.tick();
    if (o.id === 'halay') {
      p.health = Math.min(100, p.health + dt);
      for (const one of [...o.line]) {
        const { q, at } = one;
        if (q.gone || q.fear || q.health <= 0 || (one.there && (q.order || q.state !== 'foot'))) {
          this.lose(o, one);
          continue;
        }
        if (!one.there) continue;
        q.pause = G.time + 2;
        q.pos.x = damp(q.pos.x, at.x, 5, dt);
        q.pos.z = damp(q.pos.z, at.z, 5, dt);
        q.heading += wrap(at.h - q.heading) * (1 - Math.exp(-6 * dt));
        // All in step with the one who began.
        q.body.loopTime = p.body.loopTime;
      }
    }
    // Whoever comes by later hears of it too.
    if (G.time > o.call) {
      o.call = G.time + 3.2;
      this.ask(GESTURES.find((g) => g.id === o.id), null);
    }
  }
}
export const installGestures = () => (G.gestures = new Gestures());
