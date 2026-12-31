/** What one does with an afternoon: sit down on any bench, drink tea and let time go by, stroke the cats and dogs, kick a bin. */
import { G, pick } from '../core/g.js';
import { KNOCK } from '../veh/arcade.js';
import { Animal } from './encounters/animals.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const TEA = 15;
const CELL = 8;
/** How fast the clock runs for somebody who sits and holds the key. */
const LAZY = 24;
/** Too heavy for a foot. */
const HEAVY = 0.55;
const OLD = ['An old man nods at you. You nod back. That was a whole conversation.', 'Two sparrows argue over a crumb. The smaller one wins.', 'Somebody hangs out washing. Somebody else has an opinion about it.', 'The minibus goes by. The minibus goes by again.', 'It smells of bread, diesel and lime trees.'];

export class Leisure {
  constructor() {
    this.sat = null;
    this.pets = [];
    this.want = '';
    this.kickAt = 0;
    for (const type of ['load', 'newGame', 'death', 'arrested', 'missionStart', 'jobStart', 'switchChar']) G.on(type, () => {
      this.rise(true);
      for (const o of this.pets.splice(0)) this.home(o);
    });
    // Nobody stays seated when it hurts.
    G.on('hurt', () => this.rise(true));
  }
  get hint() {
    return !!this.said;
  }
  /** Right at a chair: that comes before the counter of the tea house behind it. */
  get close() {
    return !!this.sat || (!!this.place && flat(this.place, G.player.pos) < 1.1);
  }

  // ---- seats --------------------------------------------------------------------------------------------------------
  /** Every place one can sit on, by squares of eight metres; worked out once. */
  get seats() {
    const list = G.peds.seats();
    if (this.from === list) return this.grid;
    this.from = list;
    this.grid = new Map();
    for (const s of list) {
      if (s.stands || s.hours) continue;
      const key = Math.floor(s.x / CELL) * 4096 + Math.floor(s.z / CELL);
      (this.grid.get(key) ?? this.grid.set(key, []).get(key)).push(s);
    }
    return this.grid;
  }
  seat(p) {
    const { seats } = this;
    const [i, j] = [Math.floor(p.x / CELL), Math.floor(p.z / CELL)];
    let best = null, least = 1.45;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const s of seats.get(a * 4096 + b) ?? []) {
      const d = flat(s, p);
      if (d < least && !s.taken && Math.abs((s.y ?? p.y) - p.y) < 0.9) [best, least] = [s, d];
    }
    return best;
  }
  sit(seat) {
    const p = G.player;
    this.sat = { seat, at: { x: p.pos.x, y: p.pos.y, z: p.pos.z }, since: G.time, tea: !!seat.table, line: G.time + 9, speed: G.sky.speed };
    seat.taken = p;
    p.resting = seat;
    p.crouching = false;
    p.going = p.speed = 0;
    p.pos.set(seat.x, seat.y ?? p.pos.y, seat.z);
    p.heading = seat.heading;
    p.body.held = p.holding = p.pose = null;
    p.body.overlay(null);
    void p.play('sit', { loop: true, fade: 0.35 });
    G.cam.yaw = seat.heading + 2.25;
    G.cam.pitch = -0.16;
    G.audio?.play?.('step_dirt', { at: p.pos, volume: 0.25 });
  }
  rise(hard = false) {
    const s = this.sat;
    if (!s) return;
    this.sat = null;
    const p = G.player;
    if (s.seat.taken === p) s.seat.taken = null;
    p.resting = null;
    G.sky.speed = s.speed;
    p.body.held = null;
    p.body.overlay(null);
    if (p.state === 'foot' && !p.vehicle && p.health > 0) {
      if (flat(p.pos, s.seat) < 0.6) p.pos.set(s.at.x, s.at.y, s.at.z);
      if (hard) p.play('idle', { loop: true });
      else void p.play('stand_up', { loop: false, rate: 1.6 });
    }
    this.show('');
  }
  drink() {
    const p = G.player;
    if (!G.econ.spend(TEA, 'A glass of tea')) return void G.ui.help('Not even fifteen lira? The waiter looks away politely.', 3);
    this.sat.tea = false;
    this.sat.glass = G.time + 24;
    p.body.held = { kind: 'tea', hand: 'right' };
    void p.play('tea', { loop: true, fade: 0.3 });
    p.health = Math.min(100, p.health + 20);
    G.audio?.play?.('tea', { at: p.pos, volume: 0.6 });
    G.audio?.ui?.('cash');
    G.book?.add('teas');
  }
  sitting() {
    const s = this.sat;
    const i = G.input;
    const p = G.player;
    if (p.state !== 'foot' || p.vehicle) return this.rise(true);
    const wait = i.down('jump');
    G.sky.speed = wait ? LAZY : s.speed;
    if (s.glass && G.time > s.glass) {
      s.glass = 0;
      s.tea = true;
      p.body.held = null;
      void p.play('sit', { loop: true, fade: 0.4 });
    }
    const name = (a) => i.label(a);
    this.show(s.tea ? `Tea · ${TEA} TL` : 'Stand up');
    if (G.time > (s.told ?? 0) && !G.ui.helping) {
      s.told = G.time + 20;
      G.ui.help(`${s.tea ? `${name('forward')} gets you up. ` : ''}Hold ${name('jump')} and the day goes by faster.`, 6);
    }
    if (G.time > s.line && !G.ui.speaking && !wait) {
      s.line = G.time + 26;
      G.ui.subtitle('', pick(OLD), 5);
    }
    if (i.hit('interact')) {
      i.eat('interact');
      if (s.tea) this.drink();
      else this.rise();
    } else if (G.time - s.since > 0.6 && (Math.abs(i.axis('moveX')) > 0.5 || Math.abs(i.axis('moveY')) > 0.5 || i.hit('attack') || i.hit('enter'))) this.rise();
  }

  // ---- animals ------------------------------------------------------------------------------------------------------
  /** A cat or dog of the scenery within reach: its place in the field. */
  beast(p) {
    let best = null, least = 1.9;
    for (const [kind, sort] of [['scenery_cat_tabby', 'cat'], ['scenery_dog_street', 'dog']]) {
      const k = G.field.kinds.get(kind);
      if (!k) continue;
      for (const t of k.tiles.values()) {
        if (Math.abs(t.x - p.x) > 180 || Math.abs(t.z - p.z) > 180) continue;
        for (let i = 0; i < t.n; i++) {
          const o = i * 16;
          if (!t.m[o + 5] || Math.abs(t.m[o + 13] - p.y) > 1.3) continue;
          const d = Math.hypot(t.m[o + 12] - p.x, t.m[o + 14] - p.z);
          if (d < least) [best, least] = [{ t, i, sort, x: t.m[o + 12], z: t.m[o + 14] }, d];
        }
      }
    }
    return best;
  }
  async stroke(b) {
    const p = G.player;
    const { t, i, sort } = b;
    const m = t.m.slice(i * 16, i * 16 + 16);
    G.field.hide({ t, i });
    const a = new Animal(sort, b.x, b.z, Math.atan2(m[8], m[10]));
    a.pos.y = m[13];
    a.mesh.setColorAt(0, new G.THREE.Color(t.c[i * 3], t.c[i * 3 + 1], t.c[i * 3 + 2]));
    const pet = { a, t, i, m, until: G.time + 14 + Math.random() * 12, follow: G.time + 3 };
    this.pets.push(pet);
    p.busy = true;
    p.heading = Math.atan2(b.x - p.pos.x, b.z - p.pos.z);
    a.glad = true;
    // From the side, or one would only see one's own back.
    G.cam.yaw = p.heading + 1.25;
    G.cam.pitch = -0.32;
    G.cam.free = 4;
    void p.play('pick_up', { loop: false, full: true, rate: 0.7, to: 0.62 });
    await p.wait(1);
    a.voice(0.6);
    G.book?.add('animals');
    G.audio?.ui?.('ok');
    G.ui.help(pick(sort === 'cat' ? ['It purrs like an old Shaheen on a cold morning.', 'It allows it. For now.', 'Now your sleeve is hers as well.'] : ['The whole dog wags, not only the tail.', 'You have been checked and found good.', 'He leans on you with all his weight.']), 4);
    await p.wait(0.7);
    p.busy = false;
  }
  tend(dt) {
    for (let k = this.pets.length - 1; k >= 0; k--) {
      const o = this.pets[k];
      const p = G.player;
      if (G.time < o.until && !p.vehicle) {
        if (G.time > o.follow) o.a.follow(p, dt);
        else o.a.update(dt);
        continue;
      }
      o.a.glad = false;
      if (!o.a.goal && flat(o.a.pos, { x: o.m[12], z: o.m[14] }) > 1.2) o.a.go(o.m[12], o.m[14]);
      o.a.update(dt);
      if (flat(o.a.pos, p.pos) > 14 && !G.peds.sees(o.a.pos) || flat(o.a.pos, p.pos) > 90) {
        this.pets.splice(k, 1);
        this.home(o);
      }
    }
  }
  /** Back among the things that lie about, as before. */
  home({ a, t, i, m }) {
    a.remove();
    t.m.set(m, i * 16);
    G.field.at.x = 1e9;
    G.field.dirty = true;
  }

  // ---- the foot -----------------------------------------------------------------------------------------------------
  kick() {
    const p = G.player;
    this.kickAt = G.time + 0.75;
    void p.play('kick', { loop: false, rate: 1.9, from: 0.12, to: 0.72, fade: 0.06, full: true });
    void p.wait(0.2).then(() => {
      if (p.state !== 'foot' || p.vehicle || p.health <= 0) return;
      const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
      const before = (q) => {
        const [x, z] = [q.x - p.pos.x, q.z - p.pos.z];
        const d = Math.hypot(x, z);
        return d < 0.3 || (x * s + z * c) / d > 0.45 ? d : Infinity;
      };
      const foe = G.peds.nearest(p.pos.x, p.pos.z, 1.7, (q) => !q.kid && !q.seated && !q.vehicle && q.health > 0 && q.state === 'foot' && before(q.pos) < 1.7);
      if (foe) {
        G.audio?.play?.('punch_heavy', { at: foe.pos });
        G.cam.shake(0.12, 0.15);
        G.combat.impact(foe, 14, p, 'legs', { x: s, y: 0, z: c }, true, true);
        return;
      }
      let hit = null;
      G.world.solid.near(p.pos.x + s * 0.8, p.pos.z + c * 0.8, 0.9, null, (q) => {
        if (!hit && !q.gone && q.handle && KNOCK[q.ref]?.[2] < HEAVY && Math.abs(q.y0 + 1 - p.pos.y) < 1.4 && before(q) < 1.5 + q.r) hit = q;
      });
      if (hit) {
        hit.gone = true;
        G.vehicles.fell(hit);
        G.emit('smash', { ref: hit.ref, at: { x: hit.x, y: p.pos.y, z: hit.z }, vx: s * 7, vz: c * 7, vehicle: null, handle: hit.handle });
        G.audio?.play?.('bat_hit', { at: hit, volume: 0.7 });
        return;
      }
      const car = G.vehicles.reach(p.pos.x + s * 0.5, p.pos.z + c * 0.5, p.pos.y, 0.6);
      if (car) {
        const v = G.vehicles.wake(car);
        G.audio?.play?.('punch_heavy', { at: p.pos, rate: 0.8 });
        if (v && v.sp) v.sp.rv += 0.7;
        if (v?.parked && Math.random() < 0.6) G.carlife?.alarm(v);
      }
    });
  }

  // ---- every frame --------------------------------------------------------------------------------------------------
  show(text) {
    if (text === this.said && (!text || G.time < this.again)) return;
    if (text || this.said) G.ui.prompt(text ? G.input.label('interact') : null, text, 'interact');
    this.said = text;
    this.again = G.time + 0.5;
  }
  update(dt) {
    if (this.pets.length) this.tend(dt);
    if (this.sat) return this.sitting();
    const p = G.player;
    const free = G.mode === 'play' && p.free && p.state === 'foot' && !p.vehicle && !p.boarding && !p.busy && !p.over && p.onGround;
    if (free && G.input.hit('kick') && G.time > this.kickAt && !p.load) this.kick();
    const calm = free && p.speed < 2 && !p.load && !G.missions.active && !G.activities.active && (!G.police.level || G.police.searching) && !G.shops.active && !G.transit.ride && !G.dares.on;
    if (G.frame % 8 === 0 || !calm) {
      const near = calm && !this.pet && this.seat(p.pos);
      const busy = !calm || (G.ui.asking && !(near && flat(near, p.pos) < 1.1)) || G.encounters.hint || G.dares.hint || G.combat.fights.size > 0;
      this.pet = busy ? null : this.beast(p.pos);
      this.mate = busy ? null : G.mate.offer(p);
      if (this.mate) this.pet = null;
      this.place = busy || this.pet || this.mate ? null : near || null;
      if (this.place && G.transit.hint) this.place = null;
    }
    this.show(this.mate ? this.mate.text : this.pet ? `Stroke the ${this.pet.sort}` : this.place ? (this.place.table ? 'Sit down for a tea' : 'Sit down') : '');
    if (!this.said || !G.input.hit('interact')) return;
    G.input.eat('interact');
    const { pet, place, mate } = this;
    this.pet = this.place = this.mate = null;
    this.show('');
    if (mate) void mate.act();
    else if (pet) void this.stroke(pet);
    else this.sit(place);
  }
}
export const installLeisure = () => (G.leisure = new Leisure());
