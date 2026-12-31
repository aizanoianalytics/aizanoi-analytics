/**
 * The dog that stays. Stroke a street dog, stroke him again while he is still at your heels, and he comes along from then on:
 * behind you on your own way round the corners, on the back seat of a car, beside a motorcycle for as long as his legs last.
 * Now and then he smells a blue bead or digs a coin out of a flower bed. Stroked with him at your side, you may also part.
 *
 * That a dog follows in the steps one has just made, and how far he may fall behind, is an idea of
 * VazgenBadalyan/barev-yerevan-game (MIT, src/animalFollow.js); the code is our own.
 */
import { G, clamp, damp, pick, rnd } from '../core/g.js';
import { Animal } from './encounters/animals.js';
import { dogName, paceOf, wants } from './companionrules.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** So long after a stroke one may say goodbye instead of stroking him again (s). */
const PART = 7;

export class Companion {
  constructor() {
    this.a = null;
    this.trail = [];
    this.sniff = 0;
    for (const type of ['load', 'newGame']) G.on(type, () => {
      this.away();
      this.sniff = G.time + rnd(60, 120);
      this.called = this.stroked = 0;
    });
    G.on('hurt', ({ by }) => this.defend(by));
    G.on('gesture', ({ id }) => id === 'whistle' && this.call());
    G.on('bead', () => (this.nose = null));
  }
  /** What the save knows of him: { name, c } or nothing. */
  get data() {
    const d = G.state?.flags?.dog;
    return typeof d?.name === 'string' && Array.isArray(d.c) && d.c.length === 3 && d.c.every(Number.isFinite) ? d : null;
  }

  // ---- coming and going ---------------------------------------------------------------------------------------------
  /** What the interact key would do with a dog that is not part of the scenery; null for nothing. */
  offer(p) {
    const { data, a } = this;
    if (data) {
      if (!a || this.car || flat(a.pos, p.pos) > 1.75 || a.speed > 1.6 || this.nose) return null;
      return G.time - (this.stroked ?? -99) < PART && this.stroked > 0 ? { text: `Say goodbye to ${data.name}`, act: () => this.part() } : { text: `Stroke ${data.name}`, act: () => this.stroke() };
    }
    const o = G.leisure.pets.find((q) => !q.a.cat && G.time > q.follow && G.time < q.until && flat(q.a.pos, p.pos) < 2);
    return o ? { text: 'Take him along', act: () => this.adopt(o) } : null;
  }
  adopt(o) {
    const { a } = o;
    const { pets } = G.leisure;
    pets.splice(pets.indexOf(o), 1);
    const c = new G.THREE.Color();
    a.mesh.getColorAt(0, c);
    const rgb = [c.r, c.g, c.b].map((v) => Math.round(v * 1000) / 1000);
    const name = dogName(rgb, Math.random());
    G.state.flags.dog = { name, c: rgb };
    this.take(a);
    this.sniff = G.time + rnd(45, 80);
    a.voice(0.8);
    G.audio?.ui?.('ok');
    G.ui.help(`${name} comes along now, in the car too. Stroke him first if you want to say goodbye.`, 7);
  }
  take(a) {
    this.a = a;
    a.sort = { ...a.sort };
    a.glad = true;
    a.mesh.name = 'companion';
    this.trail.length = 0;
  }
  async stroke() {
    const p = G.player;
    const { a } = this;
    p.busy = true;
    p.heading = Math.atan2(a.pos.x - p.pos.x, a.pos.z - p.pos.z);
    a.goal = null;
    this.still = G.time + 2;
    void p.play('pick_up', { loop: false, full: true, rate: 0.7, to: 0.62 });
    await p.wait(1);
    if (Math.random() < 0.5) a.voice(0.5);
    await p.wait(0.6);
    p.busy = false;
    this.stroked = G.time;
  }
  part() {
    const { a, data } = this;
    delete G.state.flags.dog;
    this.a = this.nose = null;
    this.stroked = 0;
    a.voice(0.6);
    G.ui.help(`${data.name} looks back once, then he has things to do.`, 5);
    // He trots off along the street and is gone behind the next corner.
    const to = { x: a.pos.x - Math.sin(G.player.heading) * 40, z: a.pos.z - Math.cos(G.player.heading) * 40 };
    (this.gone ??= []).push({ a, until: G.time + 40 });
    a.go(to.x, to.z);
  }
  away() {
    if (this.a && !this.a.gone) this.a.remove();
    for (const o of this.gone?.splice(0) ?? []) o.a.remove();
    this.a = this.car = this.nose = null;
  }
  call() {
    this.called = G.time + 6;
    this.nose = null;
  }

  // ---- where he comes from ------------------------------------------------------------------------------------------
  /** Round the corner, never out of thin air. `near`: right beside him, for the first picture of a game. */
  arrive(p, near = false) {
    const cam = G.camera.position;
    const look = G.camera.getWorldDirection(this.dir ??= new G.THREE.Vector3());
    const back = Math.atan2(-look.x, -look.z);
    for (const [turn, r] of near ? [[0.4, 2.5], [-0.4, 2.5]] : [[0, 13], [0.7, 14], [-0.7, 14], [0.3, 20], [-0.3, 20]]) {
      const q = G.nav?.pavement(p.pos.x + Math.sin(back + turn) * r, p.pos.z + Math.cos(back + turn) * r, 8);
      if (!q || Math.abs(G.world.height(q.x, q.z, p.pos.y + 1) - p.pos.y) > 2.5) continue;
      if (!near && (q.x - cam.x) * look.x + (q.z - cam.z) * look.z > -2 && G.peds.sees({ x: q.x, y: p.pos.y, z: q.z })) continue;
      if (!this.a) {
        const a = new Animal('dog', q.x, q.z, p.heading);
        a.mesh.setColorAt(0, new G.THREE.Color(...this.data.c));
        this.take(a);
      }
      this.a.pos.set(q.x, G.world.height(q.x, q.z, p.pos.y + 1), q.z);
      this.a.goal = null;
      this.a.stuck = 0;
      this.trail.length = 0;
      return true;
    }
    return false;
  }
  /** Nothing he may take part in: a job of the story, the metro, the sky. */
  get out() {
    const p = G.player;
    return G.mode !== 'play' || !!G.missions.active || !!G.transit.ride || p.invisible || p.health <= 0 || !!p.vehicle?.aircraft || p.state === 'fly' || G.air?.flying || !!G.police.booking;
  }

  // ---- every frame --------------------------------------------------------------------------------------------------
  update(dt) {
    for (let i = (this.gone?.length ?? 0) - 1; i >= 0; i--) {
      const { a, until } = this.gone[i];
      a.update(dt);
      if (G.time < until && (G.peds.sees(a.pos) || flat(a.pos, G.player.pos) < 25)) continue;
      a.remove();
      this.gone.splice(i, 1);
    }
    if (!this.data) return void (this.a && this.away());
    const p = G.player;
    if (this.out) {
      if (this.a) this.away();
      this.look = G.time + 2;
      return;
    }
    if (!this.a) {
      if (G.time < (this.look ?? 0) || (p.vehicle && !this.fits(p.vehicle))) return;
      this.look = G.time + 1.5;
      if (p.vehicle) {
        if (!this.arrive(p, true)) return;
        this.board(p.vehicle);
      } else if (!this.arrive(p, G.time < 8)) return;
    }
    if (this.car) return this.riding(p, dt);
    const v = p.vehicle;
    if (v && this.fits(v)) return this.toCar(v, dt);
    this.since = 0;
    this.walk(p, v, dt);
  }
  fits(v) {
    return !v.bike && !v.aircraft && v.length < 7 && !/tractor/.test(v.spec?.class ?? '');
  }
  toCar(v, dt) {
    const { a } = this;
    this.since ||= G.time;
    this.nose = null;
    const [left] = v.local(a.pos.x, a.pos.z);
    const door = v.point((left >= 0 ? 1 : -1) * (v.width / 2 + 0.35), 0, -0.6, this.spot ??= new G.THREE.Vector3());
    a.sort.run = 7.5;
    a.go(door.x, door.z, true, 0.5);
    a.update(dt);
    // In, before the driver loses patience.
    if (flat(a.pos, door) < 0.9 || G.time - this.since > 4 || (Math.abs(v.speed) > 5 && flat(a.pos, v.pos) < 12)) this.board(v);
  }
  board(v) {
    this.car = v;
    this.since = 0;
    this.trail.length = 0;
    if (flat(v.pos, G.camera.position) < 25) G.audio?.play?.('door_close', { at: v.pos, volume: 0.5 });
  }
  /** On the back seat. */
  riding(p, dt) {
    const { a, car: v } = this;
    if (p.vehicle === v && !v.gone) {
      a.mesh.visible = !G.cam.close;
      this.side = damp(this.side ?? 0, clamp(-(v.w ?? 0) * 0.5, -0.25, 0.25), 2.5, dt);
      a.ride(v, this.side, dt);
      return;
    }
    this.car = null;
    a.mesh.visible = true;
    a.size.setScalar(1);
    if (p.vehicle || v.gone) return void this.arrive(p);
    const q = v.point(-(v.width / 2 + 0.6), 0, -0.7);
    const side = G.world.solid.push({ x: q.x, z: q.z }, 0.3, v.pos.y + 0.3) ? v.point(v.width / 2 + 0.6, 0, -0.9) : q;
    a.pos.set(side.x, G.world.height(side.x, side.z, v.pos.y + 1), side.z);
    a.heading = v.heading;
    a.goal = null;
  }
  walk(p, v, dt) {
    const { a, trail } = this;
    const at = v?.pos ?? p.pos;
    const d = flat(a.pos, at);
    const last = trail.at(-1);
    if (!last || flat(last, at) > 0.9) {
      trail.push({ x: at.x, z: at.z });
      if (trail.length > 70) trail.shift();
    }
    const speed = v ? Math.abs(v.speed) : p.speed;
    if (this.foe) this.bark(dt);
    else if (this.nose) this.lead(p, d, dt);
    else {
      if (d > 48 || (a.stuck > 2 && d > 6)) {
        // Too quick for him: he is there again when one stops.
        if (speed < 7 || d > 90) {
          if (speed < 7 && G.time > (this.look ?? 0)) {
            this.look = G.time + 1;
            if (this.arrive(p)) return;
          }
          if (d > 90) return void (a.mesh.visible = false);
        }
      }
      a.mesh.visible = true;
      if (G.time > (this.still ?? 0)) {
        // Whoever stands still has him sitting at his feet.
        this.quiet = speed < 0.3 ? (this.quiet ?? 0) + dt : 0;
        const heel = v ? 3.4 : this.quiet > 1.2 ? 1.15 : 2;
        if (d < heel) a.goal = null;
        else if (d > heel + 0.6 || a.goal) {
          // The way he has just gone, from the point nearest to the dog: straight at him one ends up at a wall.
          let k = 0;
          for (let i = 1; i < trail.length; i++) if (flat(trail[i], a.pos) < flat(trail[k], a.pos)) k = i;
          trail.splice(0, k);
          const next = d < 5 ? at : trail[Math.min(2, trail.length - 1)] ?? at;
          a.sort.run = paceOf(d, speed, G.time < (this.called ?? 0));
          a.go(next.x, next.z, true, d < 3 ? 0.3 : 0.6);
        }
      }
      if (G.frame % 30 === 7) this.idea(p, v, speed);
    }
    a.update(dt);
  }

  // ---- what he does besides -----------------------------------------------------------------------------------------
  defend(by) {
    const { a } = this;
    if (!a || this.car || !by?.pos || by === G.player || by.vehicle || flat(by.pos, a.pos) > 20) return;
    this.nose = null;
    this.foe = by;
    this.foeUntil = G.time + 5;
  }
  bark(dt) {
    const { a, foe } = this;
    if (G.time > this.foeUntil || foe.gone || foe.health <= 0 || flat(foe.pos, a.pos) > 24) return void (this.foe = null);
    const d = flat(foe.pos, a.pos);
    a.sort.run = 6;
    if (d > 2) a.go(foe.pos.x, foe.pos.z, true, 1.5);
    else {
      a.goal = null;
      a.heading += Math.atan2(Math.sin(Math.atan2(foe.pos.x - a.pos.x, foe.pos.z - a.pos.z) - a.heading), Math.cos(Math.atan2(foe.pos.x - a.pos.x, foe.pos.z - a.pos.z) - a.heading)) * Math.min(1, dt * 8);
    }
    if (G.time < (this.voiced ?? 0)) return;
    this.voiced = G.time + rnd(0.7, 1.2);
    a.voice(0.9);
    if (d < 3) foe.lookAt?.({ pos: a.pos });
  }
  /** Now and then his nose has a thought of its own. */
  idea(p, v, speed) {
    if (G.time < this.sniff || !wants({ riding: !!v, speed, stars: G.police.level, busy: !!(G.activities.active || G.shops.active || G.combat.fights.size || G.ui.asking || p.busy || G.leisure.sat || G.gestures?.on) })) return;
    this.sniff = G.time + rnd(150, 260);
    const bead = G.beads.list.filter((b) => !b.roof && !G.state.collected[b.id] && flat(b, p.pos) < 120).sort((x, y) => flat(x, p.pos) - flat(y, p.pos))[0];
    const way = bead && G.nav?.path({ x: this.a.pos.x, z: this.a.pos.z }, { x: bead.x, z: bead.z });
    if (way?.length) this.nose = { way: [...way, bead], i: 0, to: bead, until: G.time + 110 };
    else {
      const q = G.nav?.pavement(p.pos.x + rnd(-7, 7), p.pos.z + rnd(-7, 7), 5);
      if (!q) return;
      this.nose = { way: [q], i: 0, to: q, dig: rnd(1.8, 2.6), until: G.time + 14 };
    }
    this.a.voice(0.8);
    if (G.state.flags.dogNose || this.nose.dig) return;
    G.state.flags.dogNose = true;
    G.ui.help(`${this.data.name} has smelled something. Go after him.`, 6);
  }
  /** Ahead of the player, but never out of his sight. */
  lead(p, d, dt) {
    const { a, nose } = this;
    if (G.time > nose.until || d > 60 || G.police.level || p.vehicle) return void (this.nose = null);
    const next = nose.way[nose.i];
    const there = flat(a.pos, nose.to) < 1.1;
    if (there) {
      a.goal = null;
      if (nose.dig > 0) {
        nose.dig -= dt;
        // Fore paws in the flower bed.
        a.phase += dt * 22;
        a.speed = 0;
        if (nose.dig <= 0) {
          const lira = pick([15, 20, 25, 40, 50]);
          G.econ.add(lira, 'Dug up by the dog');
          G.audio?.ui?.('cash');
          G.ui.notify(`${this.data.name} has dug up ${lira} TL.`, { seconds: 3 });
          this.nose = null;
        }
        return;
      }
    } else if (flat(a.pos, next) < 0.8 && nose.i < nose.way.length - 1) nose.i++;
    else if (d < 13 || nose.dig) {
      a.sort.run = clamp(p.speed + 1.2, 2.4, 6.8);
      a.go(next.x, next.z, true, 0.5);
    } else a.goal = null;
    if (a.goal || G.time < (this.voiced ?? 0)) return;
    this.voiced = G.time + rnd(2.5, 4);
    a.voice(0.7);
  }
}
export const installCompanion = () => (G.mate = new Companion());
