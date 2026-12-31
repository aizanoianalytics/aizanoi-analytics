/** Somebody else's till: point a gun over the counter, and it fills a bag. How long one stays is a question of nerve. Rules in roamrules.js. */
import { G, clamp, money, pick } from '../core/g.js';
import { EMPTYING, TILLS, alarmAt } from './roamrules.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const BEGIN = ['All right, all right! Not the glass, it is new!', 'Take it, take it! Just mind the simit!', 'Again? Fine. Hold the bag open.', 'My heart! Wait, wait, I am opening it!'];
const BANK = ['Everybody stay calm. Him too. Especially him.'];
const ALARM = ['The button! He pressed the button!', 'Somebody is on the phone out the back!'];
const HELLO = ['Welcome, abi. Come in, come in!', 'Buyurun! Everything is fresh today.', 'Looking is free, abi.', 'A tea? The kettle is on.', 'Hot one today. Come into the shade.', 'For you there is always a price.'];
/** Who stands before which shop, as they do in every street of the city. */
const KEEPER = { grocer: 'm_worker', bakery: 'm_worker', barber: 'm_adult2', clothes: 'f_adult', phone: 'm_young', tea: 'm_old', kebab: 'm_worker', fuel: 'm_worker', bank: 'm_suit' };
const DONE = ['That was everything. Even the coins.', 'Empty. Would you like a receipt?'];

export class Heist {
  constructor() {
    this.run = null;
    this.eye = 0;
    this.keeper = null;
    this.rest = {};
    for (const type of ['load', 'newGame', 'death', 'arrested', 'missionStart']) G.on(type, () => this.stop(false));
  }
  get log() {
    const flags = (G.state.flags ??= {});
    if (!flags.robbed || typeof flags.robbed !== 'object') flags.robbed = {};
    return flags.robbed;
  }
  get today() {
    return Math.floor(G.sky.date / 864e5);
  }
  /** Shut after a visit of this kind until the next day. */
  shut(id) {
    return this.log[id] === this.today;
  }
  get threat() {
    const p = G.player;
    return p.state === 'foot' && !p.vehicle && p.free && G.combat.gun && G.cam.aiming;
  }
  /** Outside the nearest shop somebody stands and waits for customers. */
  keep() {
    const p = G.player.pos;
    const k = this.keeper;
    if (k) {
      const d = flat(k.ped.pos, p);
      if (k.ped.gone || d > 95) {
        if (!k.ped.gone) k.ped.remove();
        this.keeper = null;
      } else if (k.ped.health <= 0 || k.ped.fear || k.ped.state === 'ragdoll' || k.ped.vehicle || !G.shops.isOpen(k.shop) || G.missions.active) this.send(k);
      else if (!this.run && !k.greeted && d < 4.5 && G.player.state === 'foot' && !this.threat && !G.ui.asking) {
        k.greeted = true;
        k.ped.lookAt(G.player);
        k.ped.say(pick(HELLO));
        void k.ped.play('wave', { loop: false, full: false });
      }
      return;
    }
    if (G.missions.active) return;
    let best = null, least = 70;
    for (const id of Object.keys(G.shops.list)) {
      const shop = G.shops.list[id], at = G.places[id];
      if (!at || !KEEPER[shop.kind] || G.time < (this.rest[id] ?? 0) || !G.shops.isOpen(shop)) continue;
      const d = flat(at, p);
      if (d > 24 && d < least) [best, least] = [{ id, shop, at }, d];
    }
    if (!best) return;
    const at = this.doorstep(best.at);
    if (!at) return void (this.rest[best.id] = Infinity);
    const model = KEEPER[best.shop.kind];
    const ped = G.peds.spawn(model, { ...at, name: best.shop.name, variant: best.id.length % 3 });
    ped.life = null;
    ped.scene = this;
    this.keeper = { ...best, ped, greeted: false };
  }
  /** Beside the door with the back to the house. */
  doorstep(p) {
    const w = G.world;
    for (const side of [1.9, -1.9, 2.6, -2.6, 3.4, -3.4]) for (const out of [0, 0.7, -0.7, 1.4]) {
      const x = p.x + Math.cos(p.heading) * side + Math.sin(p.heading) * out, z = p.z - Math.sin(p.heading) * side + Math.cos(p.heading) * out;
      const y = w.height(x, z, w.height(p.x, p.z) + 1);
      if (G.nav.blocked(x, z, y, 0.4) || w.nearestRoad(x, z)?.d < 2.5 || w.solid.between(p.x, p.z, x, z, y + 0.8)) continue;
      return { x, z, y, heading: p.heading };
    }
    return null;
  }
  send(k) {
    this.keeper = null;
    this.rest[k.id] = G.time + 300;
    if (k.ped.gone) return;
    k.ped.scene = null;
    G.peds.join(k.ped);
  }
  target() {
    const s = G.shops.closest();
    if (!s?.point || !TILLS[s.kind] || !G.shops.isOpen(s) || this.shut(s.id) || (s.radius ?? 5) > 8 && flat(s.point, G.player.pos) > 7) return null;
    return s;
  }
  begin(s) {
    const bank = s.kind === 'bank';
    this.run = { s, sum: TILLS[s.kind], time: bank ? EMPTYING.bank : EMPTYING.shop, t: 0, got: 0, alarm: alarmAt(s.kind, Math.random()), bar: G.ui.bar(bank ? 'The vault' : 'The till') };
    this.log[s.id] = this.today;
    const k = this.keeper;
    if (k?.id === s.id && flat(k.ped.pos, G.player.pos) < 9) {
      k.ped.lookAt(G.player);
      void k.ped.play('hands_up', { loop: true });
    }
    G.ui.subtitle(s.name, pick(bank ? BANK : BEGIN), 3);
    G.ui.help('Keep the gun up and the bag fills. Leave whenever you like.', 5);
    G.peds.scare(G.player.pos, 20, G.player);
    G.audio?.play?.('cash', { at: G.player.pos });
  }
  stop(pay = true) {
    const r = this.run;
    if (!r) return;
    this.run = null;
    r.bar.remove();
    this.bell?.stop?.(0.2);
    const k = this.keeper;
    if (k?.id === r.s.id && !k.ped.gone && k.ped.health > 0 && k.ped.state === 'foot') {
      void k.ped.play('idle', { loop: true });
      k.ped.wait(2.5).then(() => !k.ped.gone && k.ped.health > 0 && k.ped.play('phone', { loop: true }));
    }
    if (!pay) return;
    const got = Math.floor(r.got / 5) * 5;
    if (got) {
      G.econ.add(got, 'Out of the till');
      G.ui.notify(`${money(got)} in the bag.`, { title: r.s.name, seconds: 4 });
      G.emit('heist', { id: r.s.id, got, whole: r.t >= r.time });
    }
    // Whoever got away before the button still has a shopkeeper who telephones.
    if (!r.rung) G.player.wait(9).then(() => !G.police.level && G.police.report('robbery', { at: r.s.point }));
  }
  update(dt) {
    if (G.mode !== 'play') return;
    const r = this.run;
    const p = G.player;
    if (G.frame % 30 === 9) this.keep();
    if (!r) {
      const s = this.threat && G.frame % 6 === 0 && !G.missions.active && !G.activities.active ? this.target() : this.threat ? this.last : null;
      this.last = s;
      this.eye = s ? this.eye + dt : 0;
      if (s && this.eye > 0.7) {
        this.last = null;
        this.eye = 0;
        this.begin(s);
      }
      return;
    }
    const near = flat(r.s.point, p.pos) < (r.s.radius > 8 ? 9 : 6);
    if (!near || p.vehicle || p.health <= 0 || p.state === 'ragdoll') return this.stop();
    if (this.threat || p.state !== 'foot') {
      r.t += dt;
      r.got = r.sum * clamp(r.t / r.time, 0, 1);
      r.bar.set(r.t / r.time, money(Math.floor(r.got / 5) * 5));
      if (G.frame % 40 === 0) G.audio?.ui?.('move');
    }
    if (!r.rung && r.t / r.time >= r.alarm) {
      r.rung = true;
      G.ui.subtitle(r.s.name, pick(ALARM), 3);
      this.bell = G.audio?.play?.('school_bell', { at: r.s.point, loop: false, volume: 0.8 });
      G.police.rob(r.s.point, r.s.kind === 'bank' ? 3 : 2);
    }
    if (r.t >= r.time) {
      G.ui.subtitle(r.s.name, pick(DONE), 3);
      this.stop();
    }
  }
}
export const installHeist = () => (G.heist = new Heist());
