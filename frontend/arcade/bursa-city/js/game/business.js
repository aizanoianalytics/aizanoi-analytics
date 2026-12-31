/** Shares in what the city lives on: bought in the street, paying into a till one empties by walking past. Rules in roamrules.js. */
import { G, money } from '../core/g.js';
import { FIRMS, isFree, till } from './roamrules.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const GOLD = '#e8b93c';

export class Business {
  constructor() {
    this.spots = FIRMS.map((f) => ({ f, ...this.spot(G.places[f.place]) }));
    this.marks = new Map();
    this.asked = 0;
    for (const s of this.spots) s.blip = G.map.blip({ x: s.x, z: s.z, category: 'homes', label: s.f.name, color: '#a87a16' });
    for (const type of ['load', 'newGame']) G.on(type, () => this.bare());
    G.on('money', ({ amount, reason }) => {
      const share = reason === 'Taxi fare' || reason === 'Dolmuş fares' ? 'rank' : reason === 'Street challenge' ? 'arena' : null;
      if (!share || amount <= 0 || !this.owns(share)) return;
      setTimeout(() => G.econ.add(Math.round(amount / 2 / 5) * 5, FIRMS.find((f) => f.id === share).name), 900);
    });
  }
  /** Beside the door, clear of the counter's own reach. */
  spot(p) {
    const w = G.world;
    for (const d of [7, 8.5, 10, 6, 12, 15]) for (const a of [Math.PI / 2, -Math.PI / 2, 1.1, -1.1, 0.4, 2.2, -2.2, Math.PI]) {
      const x = p.x + Math.sin(p.heading + a) * d, z = p.z + Math.cos(p.heading + a) * d;
      const on = G.nav.pavement(x, z, 2);
      if (!on || flat(on, p) < 5.6 || G.nav.blocked(on.x, on.z, on.y, 0.9) || w.solid.between(p.x, p.z, on.x, on.z, on.y + 0.8)) continue;
      return { x: on.x, z: on.z, y: on.y };
    }
    return { x: p.x, z: p.z, y: w.height(p.x, p.z) };
  }
  bare() {
    for (const m of this.marks.values()) m.remove();
    this.marks.clear();
  }
  get book() {
    const flags = (G.state.flags ??= {});
    if (!flags.firms || typeof flags.firms !== 'object' || Array.isArray(flags.firms)) flags.firms = {};
    return flags.firms;
  }
  get owned() {
    return Object.keys(this.book);
  }
  owns(id) {
    return Number.isFinite(this.book[id]);
  }
  /** Hours of the game since the beginning of time. */
  get hours() {
    return Math.floor(G.sky.date / 864e5) * 24 + G.sky.hour;
  }
  cash(f) {
    return this.owns(f.id) ? till(f, this.hours - this.book[f.id]) : 0;
  }
  free(kind, title) {
    return isFree(this.owned, kind, title);
  }
  get hint() {
    return !!this.prompting;
  }
  get idle() {
    return !G.missions.active && !G.activities.active && !G.police.level && !G.shops.active && G.player.free && !G.dares.on;
  }
  buy(f) {
    if (!G.econ.spend(f.price, f.name)) {
      G.audio?.ui?.('error');
      return void G.ui.notify(`${money(f.price)} is what they ask.`, { title: f.name, seconds: 3 });
    }
    this.book[f.id] = this.hours;
    this.bare();
    G.audio?.ui?.('win');
    G.ui.banner(f.name, `Yours. About ${money(f.day)} a day in the till · ${f.perk}`, { color: GOLD });
    G.emit('firm', { id: f.id, n: this.owned.length });
  }
  empty(f) {
    const n = this.cash(f);
    if (n < 5) return;
    this.book[f.id] = this.hours;
    G.econ.add(n, f.name);
    G.audio?.ui?.('cash');
  }
  update() {
    if (G.mode !== 'play' || !G.state) return;
    const p = G.player;
    let near = null;
    for (const s of this.spots) {
      const d = flat(s, p.pos);
      const mine = this.owns(s.f.id);
      const want = d < 110 && this.idle && (!mine || this.cash(s.f) >= 50);
      if (want && !this.marks.has(s)) this.marks.set(s, G.marker({ x: s.x, z: s.z, y: s.y, r: 1.1, color: mine ? '#7fe08a' : GOLD }));
      else if (!want && this.marks.has(s)) {
        this.marks.get(s).remove();
        this.marks.delete(s);
      }
      if (d < 1.7 && Math.abs(p.pos.y - s.y) < 1.5 && !p.vehicle) near = s;
    }
    const show = near && this.idle && !this.owns(near.f.id) ? near : null;
    if (near && this.idle && this.owns(near.f.id) && this.cash(near.f) >= 50) this.empty(near.f);
    if (show && G.frame % 8 === 0) G.ui.prompt(G.input.label('interact'), `Buy ${show.f.name} · ${money(show.f.price)} · earns ${money(show.f.day)} a day`, 'interact');
    if (!show && this.prompting) G.ui.prompt(null);
    this.prompting = !!show;
    if (show && G.input.hit('interact')) {
      G.input.eat('interact');
      G.ui.prompt(null);
      this.prompting = false;
      this.buy(show.f);
    }
    this.friends();
  }
  /** The club stands by its patron: two of them come round the corner when it gets rough. */
  friends() {
    if (G.frame % 30 !== 17 || !this.owns('club') || G.time < this.asked || G.player.vehicle || G.activities.active || G.missions.active) return;
    const foes = [...G.combat.fights].filter(([q, f]) => f.target === G.player && q.health > 0 && !q.lawOfficer).map(([q]) => q);
    if (!foes.length || (foes.length < 2 && G.player.health > 65)) return;
    this.asked = G.time + 90;
    const back = G.cam.yaw + Math.PI;
    const p = G.player.pos;
    for (const a of [0.5, -0.5]) {
      const at = G.nav.pavement(p.x + Math.sin(back + a) * 14, p.z + Math.cos(back + a) * 14, 10);
      if (!at) continue;
      const q = G.peds.spawn('m_fan', { x: at.x, z: at.z, y: at.y, heading: back + Math.PI, name: 'Supporter' });
      q.friend = true;
      if (a > 0) q.say('Hands off our chairman!');
      const go = () => {
        if (q.gone || q.health <= 0) return;
        const foe = foes.find((f) => f.health > 0 && !f.gone && f.state !== 'ragdoll' && G.combat.fights.has(f)) ?? [...G.combat.fights].find(([, f]) => f.target === G.player)?.[0];
        if (foe) q.attack(foe);
        else if (q.idleSince && G.time - q.idleSince > 4) {
          q.friend = false;
          return void G.peds.join(q);
        } else q.idleSince ??= G.time;
        q.wait(1.2).then(go);
      };
      go();
    }
  }
}
export const installBusiness = () => (G.business = new Business());
