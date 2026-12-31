/**
 * What cars and their people do about the player, and what a car needs: drivers who take fright, alarms, room made for
 * the horn, a pot of paint against the stars, a wash, and the bays at home. Rules in stuntrules.js.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, money, rnd } from '../core/g.js';
import { M, propMaterial } from '../gfx/props.js';
import { Mesher } from '../gfx/mesher.js';
import { pickPaint } from '../veh/specs.js';
import { signs } from '../veh/signs.js';
import { temperOf } from '../veh/flow.js';
import { BAYS, SPRAY, WATCHED, keepCar, yard } from './stuntrules.js';

const OLD = /shaheen|kestrel|taurus|kamyon|tractor|w123|bicycle|courier|scooter|motor/;
const armed = () => /pistol|shotgun/.test(G.combat?.weapon ?? '');
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const HOMES = { kerem: 'kerem_home', defne: 'defne_office' };

export class CarLife {
  constructor() {
    this.alarms = [];
    this.wheelAt = 0;
    this.busy = false;
    G.on('boarding', (e) => this.approached(e.vehicle));
    G.on('crash', (e) => this.bumped(e));
    G.on('explosion', ({ at }) => {
      for (const v of G.vehicles.list) if (v.parked && !v.wrecked && flat(v.pos, at) < 34) this.alarm(v, 7);
    });
    G.on('horn', ({ vehicle }) => vehicle && vehicle === G.player?.vehicle && this.honked(vehicle));
    this.yards = {};
    for (const [who, place] of Object.entries(HOMES)) this.yards[who] = this.lay(G.places[place]);
    this.paintBays();
    for (const type of ['load', 'newGame', 'switchChar']) G.on(type, () => (this.fetched = null));
  }

  // ---- people at the wheel ------------------------------------------------------------------------------------------
  /** Somebody comes for his car. A gun gets him out by himself; now and then he puts his foot down instead. */
  approached(v) {
    const a = v.ambient;
    const d = v.driver;
    if (!a || !d?.climbOut || d === G.player || v.bike || v.police || v.siren) return;
    if (armed() && G.cam.aiming) return this.surrender(v, d);
    const ahead = v.pilot?.hold;
    const boxed = ahead && flat(ahead.pos ?? ahead, v.pos) < (v.length + (ahead.length ?? 4)) / 2 + 2.2;
    if (boxed || flat(G.player.pos, v.pos) < 1.9 || Math.random() > (armed() ? 0.45 : 0.22)) return;
    a.incident = null;
    a.park = false;
    d.lookAt?.(G.player);
    d.wait(0.35).then(() => {
      if (v.gone || v.driver !== d || !v.ambient || G.player.vehicle === v) return;
      G.player.boarding = null;
      d.say?.(['Oh no you don’t!', 'Not today, abi!', 'Help! Thief!'][Math.floor(rnd(0, 3))]);
      a.panicUntil = G.time + rnd(9, 14);
      v.drive({ roam: true, style: 'fast', start: G.world.nearestRoad(v.pos.x, v.pos.z), speed: 15 });
      v.pilot.why = '';
      v.slip = 0.6;
      v.honk(0.6);
    });
  }
  surrender(v, d) {
    v.stop();
    d.leave().then(() => {
      if (d.gone || d.health <= 0) return;
      v.lock(false);
      d.play?.('hands_up', { loop: true });
      d.bark?.('carjacked', 0);
      d.wait(1.3).then(() => !d.gone && d.health > 0 && d.flee?.(G.player, 14));
    });
  }

  /** Whoever is honked at from behind makes room if he can, and says what he thinks of it. */
  honked(v) {
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    // How often lately: once is a word, five times is an insult.
    this.horns = G.time - (this.hornAt ?? -9) < 4 ? (this.horns ?? 0) + 1 : 1;
    this.hornAt = G.time;
    let greeted = false;
    for (const o of G.traffic.cars) {
      const [left, ahead] = v.local(o.pos.x, o.pos.z);
      const same = Math.sin(o.heading) * s + Math.cos(o.heading) * c;
      // Who comes the other way greets back with the lights, some with the horn.
      if (!greeted && same < -0.7 && ahead > 4 && ahead < 38 && Math.abs(left) < 9 && o.pilot && !o.siren && o.speed > 2 && Math.random() < 0.6) {
        greeted = true;
        this.blinkBack(o, Math.random() < 0.4);
        continue;
      }
      if (ahead < 0 || ahead > 26 || Math.abs(left) > 3.4 || o.siren || !o.pilot || Math.sin(o.heading) * s + Math.cos(o.heading) * c < 0.7) continue;
      if (o.pilot.why === 'signal') {
        if (this.horns > 2) this.answer(o, v);
        else if (Math.random() < 0.3) o.driver?.bark?.('horn', 8);
        continue;
      }
      const mind = temperOf(o.uid, o.ambient?.kind);
      // The hasty one answers in kind and stays where he is, at the first go.
      if (mind === 'hasty' && this.horns < 3) {
        if (G.time > (this.rude ?? 0)) {
          this.rude = G.time + 9;
          this.answer(o, v);
        }
        continue;
      }
      o.pilot.courtesy = G.time + (mind === 'timid' ? 5.5 : 3.5);
      if (this.horns > 3 && ahead < 14) this.answer(o, v);
      else if (Math.random() < 0.16) o.honk(0.25);
      (this.yielded ??= new Set()).add(o);
    }
  }
  /** The lights once, as thanks or a greeting, and perhaps two short notes. */
  blinkBack(o, loud) {
    const a = o.ambient;
    if (!a || a.flash) return;
    a.flashWasOn = o.lights;
    o.lights = o.lights ? 0 : true;
    a.flash = G.time + 0.25;
    if (loud) o.honk(0.14);
  }
  /** Honks back, and has something to say if somebody is seen at the wheel. */
  answer(o, v) {
    o.honk(rnd(0.45, 0.9));
    o.driver?.lookAt?.(G.player);
    if (flat(o.pos, v.pos) < 14 && Math.random() < 0.7) o.driver?.bark?.('horn', 6);
  }
  /** Whoever made room and has been passed gets a wave of the lights from the one who passed: he answers it. */
  thanks(v) {
    if (!this.yielded?.size) return;
    for (const o of this.yielded) {
      if (o.gone || !o.ambient || G.time - this.hornAt > 9) this.yielded.delete(o);
      else {
        const [left, ahead] = v.local(o.pos.x, o.pos.z);
        if (ahead > -o.length || Math.abs(left) > 6) continue;
        this.yielded.delete(o);
        if (Math.random() < 0.5) this.blinkBack(o, false);
      }
    }
  }

  /** Bumper against bumper: how long somebody has been shoved, and what he makes of it by his temper. */
  shoving(dt) {
    const v = G.player.vehicle;
    if (!v || v.driver !== G.player) return;
    for (const o of G.traffic.cars) {
      const a = o.ambient;
      if (!(G.time - (o.shoved ?? -9) < 0.12)) {
        if (a.shove) a.shove = Math.max(0, a.shove - dt * 0.25);
        continue;
      }
      if (a.task || a.incident || o.siren || o.bike || !o.pilot) continue;
      const before = a.shove ?? 0;
      const now = (a.shove = before + dt);
      const at = (t) => before < t && now >= t;
      const mind = temperOf(o.uid, a.kind);
      if (at(0.25)) {
        o.honk(0.5);
        o.driver?.lookAt?.(G.player);
      }
      if (at(0.8)) {
        o.driver?.bark?.('horn', 3);
        if (mind !== 'hasty') o.pilot.pushed = G.time + 4;
      }
      if (at(mind === 'hasty' ? 1.1 : 2.6) && !G.traffic.manners.crashed(o, null, G.player)) o.pilot.pushed = G.time + 6;
    }
  }

  // ---- alarms -------------------------------------------------------------------------------------------------------
  bumped({ vehicle: v, power = 0 }) {
    if (!v?.parked || v.driver || v.wrecked || power < 0.1 || v.mission || OLD.test(v.id) || v.owned || flat(v.pos, G.player.pos) > 60) return;
    if (((v.uid * 7) % 10) / 10 < 0.55) this.alarm(v, 9);
  }
  alarm(v, seconds = 9) {
    if (v.gone || v.wrecked || OLD.test(v.id) || this.alarms.some((a) => a.v === v)) return;
    this.alarms.push({ v, until: G.time + seconds, beat: 0, lamps: v.lights });
  }
  ring() {
    for (let i = this.alarms.length - 1; i >= 0; i--) {
      const a = this.alarms[i];
      const { v } = a;
      const over = v.gone || v.wrecked || G.time > a.until || v.owned || (v.driver === G.player && G.time > a.until - 4);
      if (over) {
        if (!v.gone) {
          v.lights = a.lamps;
          v.blink = 0;
        }
        this.alarms.splice(i, 1);
        continue;
      }
      if (G.time < a.beat) continue;
      a.beat = G.time + 0.62;
      v.blink = -2;
      if (flat(v.pos, G.camera.position) < 90) G.audio?.play?.('car_horn', { vehicle: v, at: v.pos, volume: 0.62 });
    }
  }

  // ---- paint and water ----------------------------------------------------------------------------------------------
  /** Into the garage with the police behind: another colour, other plates, and nobody knows the car any more. */
  async spray(shop) {
    const p = G.player, v = p.vehicle;
    const { level } = G.police;
    if (this.busy || !level) return false;
    const say = (text) => (G.ui.notify(text, { title: shop.name, seconds: 4 }), G.audio?.ui?.('error'), false);
    if (!v || v.driver !== p || v.bike) return say('Bring a car in and they will not know it again.');
    if (v.police || v.mission) return say('Not this one. Everybody knows whose it is.');
    if (Math.abs(v.speed) > 1) return say('Stop the vehicle first.');
    const cost = SPRAY[level] ?? 3000;
    const here = { x: v.pos.x, z: v.pos.z };
    const watched = [...G.police.cars.map((u) => u.car), ...G.police.officers].some((q) => q?.pos && flat(q.pos, here) < WATCHED) && G.police.seen(here);
    if (watched) return say('They are looking right at you. Shake them off first.');
    if (G.econ.balance < cost) return say(`Zafer wants ${money(cost)} for this one.`);
    this.busy = true;
    try {
      p.control(false);
      G.audio?.play?.('bus_doors', { at: v.pos });
      await G.ui.fade(true, 0.45);
      if (p.vehicle !== v || G.police.booking) return false;
      G.econ.spend(cost, 'Respray');
      G.police.clear();
      v.repair();
      const old = v.color;
      for (let i = 0; i < 8 && (i === 0 || v.color === old); i++) v.setColor(pickPaint(v.id));
      v.taxi = false;
      v.livery = 0;
      v.look.show('taxisign', false);
      v.plate = signs().text[signs().random()];
      v.stolen = false;
      v.wash = G.time;
      v.dirt = 0.02;
      for (let i = 0; i < 3; i++) {
        await p.wait(0.34);
        G.audio?.play?.('reload', { volume: 0.35 });
      }
      G.audio?.play?.('bus_doors', { at: v.pos });
      await G.ui.fade(false, 0.5);
      G.ui.notify('New colour, new plates. They are looking for another car.', { title: shop.name, seconds: 5 });
      G.emit('spray', { vehicle: v, level });
    } finally {
      G.ui.fade(false, 0.2);
      p.control(true);
      this.busy = false;
    }
    return true;
  }
  /** What the counter says about it, or null. */
  sprayText() {
    const level = G.police?.level;
    return level && G.player?.vehicle ? `respray and lose the police · ${money(SPRAY[level] ?? 3000)}` : null;
  }

  /** Brushes, water and foam round the standing car. */
  async washCar(v) {
    if (this.busy) return;
    this.busy = true;
    const p = G.player;
    try {
      p.control(false);
      G.audio?.play?.('rain_roof', { volume: 0.8 });
      const dirt = v.dirt;
      const at = new THREE.Vector3();
      for (let t = 0; t < 3.4; t += 0.1) {
        const z = (Math.sin(t * 1.9) * v.length) / 2;
        for (const side of [-1, 1]) {
          v.point((side * v.width) / 2, v.height * rnd(0.4, 1.05), z, at);
          G.fx?.splash?.(at, 0.55);
        }
        v.dirt = dirt * clamp(1 - t / 3, 0.02, 1);
        await p.wait(0.1);
        if (p.vehicle !== v) return;
      }
      v.dirt = 0.02;
      G.ui.notify('Clean as on the first day.', { title: 'Car wash', seconds: 3 });
      G.audio?.ui?.('ok');
    } finally {
      p.control(true);
      this.busy = false;
    }
  }

  // ---- the bays at home ---------------------------------------------------------------------------------------------
  /** Three free places in a row near the door: paved or bare ground beside a road, nothing in the way. */
  lay(home) {
    const w = G.world;
    if (!home) return [];
    const clear = (x, z, h) => {
      const s = Math.sin(h), c = Math.cos(h);
      const y = w.height(x, z);
      for (const a of [-2.5, -1.2, 0, 1.2, 2.5]) for (const b of [-1.1, 0, 1.1]) {
        const [px, pz] = [x + s * a + c * b, z + c * a - s * b];
        if (![2, 3, 6, 7, 8, 9].includes(w.surface(px, pz)) || Math.abs(w.height(px, pz) - y) > 0.28) return false;
        const q = { x: px, z: pz };
        w.solid.push(q, 0.45, y, 1.6, 0.25);
        if (Math.hypot(q.x - px, q.z - pz) > 0.02) return false;
      }
      return true;
    };
    let best = null;
    for (let r = 11; r < 70; r += 2.5)
      for (let a = 0; a < 24; a++) {
        const t = (a / 24) * Math.PI * 2;
        const x = home.x + Math.sin(t) * r, z = home.z + Math.cos(t) * r;
        const n = w.nearestRoad(x, z);
        if (!n || n.road.shut || n.d < n.road.width / 2 + 3.4 || n.d > n.road.width / 2 + 11) continue;
        const h = Math.atan2(n.x - x, n.z - z);
        const s = Math.sin(h), c = Math.cos(h);
        const row = [-2.9, 0, 2.9].map((o) => ({ x: x + c * o, z: z - s * o, h }));
        if (!row.every((b) => clear(b.x, b.z, h))) continue;
        // A way out onto the road that no wall or fence crosses.
        if (row.some((b) => w.solid.between(b.x, b.z, b.x + s * (n.d + 0.5), b.z + c * (n.d + 0.5), w.height(b.x, b.z) + 0.6))) continue;
        const cost = r + n.d * 0.5;
        if (!best || cost < best.cost) best = { cost, row };
      }
    return best?.row ?? [];
  }
  paintBays() {
    const m = new Mesher({ extra: true });
    m.data = M.plain;
    // Concrete slab with painted lines and a low wooden sign.
    m.tint('#8f8d87').box(0, 0.0, 0, 2.84, 0.1, 5.3, '-y');
    m.tint('#efece2').box(-1.36, 0.055, 0, 0.09, 0.012, 5.1, '-y').box(1.36, 0.055, 0, 0.09, 0.012, 5.1, '-y').box(0, 0.055, -2.5, 2.7, 0.012, 0.09, '-y');
    m.tint('#4a4d50').box(0, 0.1, -2.15, 1.7, 0.12, 0.18);
    G.field.define('home_bay', [{ geometry: m.build(), material: propMaterial({ key: 'bay' }), far: 190, cast: false }]);
    for (const row of Object.values(this.yards)) {
      for (const b of row) {
        G.vehicles.clear(b.x, b.z, 3.2);
        b.y = G.world.height(b.x, b.z);
        G.field.add('home_bay', b.x, b.y, b.z, b.h);
      }
      const mid = row[1];
      if (mid) G.map?.blip?.({ x: mid.x, z: mid.z, category: 'homes', label: 'Your parking · cars left here are kept', color: '#7fb0c8' });
    }
  }
  /** The bay a car stands in, if it does. */
  bayOf(v, who = G.state?.char) {
    return (this.yards[who] ?? []).findIndex((b) => Math.hypot(v.pos.x - b.x, v.pos.z - b.z) < 1.9 && Math.abs(v.pos.y - b.y) < 1);
  }
  get kept() {
    const { flags } = G.state;
    if (!flags.yard || typeof flags.yard !== 'object' || Array.isArray(flags.yard)) flags.yard = {};
    const all = flags.yard;
    return (all[G.state.char] = yard(all[G.state.char], (id) => !!G.vehicles.spec(id)));
  }
  /** Puts the kept cars back in their places once somebody comes near. */
  fetch() {
    const key = G.state.char;
    if (this.fetched === G.state && this.owner === key) return;
    const row = this.yards[key];
    if (!row?.length || Math.hypot(row[0].x - G.player.pos.x, row[0].z - G.player.pos.z) > 160) return;
    this.fetched = G.state;
    this.owner = key;
    for (const c of this.kept) {
      if (G.vehicles.list.some((v) => v.plate === c.plate)) continue;
      const v = G.vehicles.spawn(c.id, { x: c.x, z: c.z, heading: c.heading, plate: c.plate, ...(c.color ? { color: c.color } : {}) });
      if (!v) continue;
      Object.assign(v, { owned: true, parked: true, home: key });
      v.lock(false);
      v.health = clamp(c.health ?? 100, 20, 100);
      if (c.fuel >= 0) v.fuelLitres = Math.min(v.fuelCapacity, c.fuel);
      if (Number.isInteger(c.radio)) v.radioStation = c.radio;
      if (c.upgrades) G.shops.setVehicleOptions(v, { upgrades: c.upgrades });
    }
  }
  /** Every second or so: what stands in a bay with nobody in it is the player's from now on, what has been driven off is not kept twice. */
  watchYard() {
    const row = this.yards[G.state.char];
    if (!row?.length || Math.hypot(row[1].x - G.player.pos.x, row[1].z - G.player.pos.z) > 90) return;
    let list = this.kept;
    for (const v of G.vehicles.list) {
      if (v.gone || v.wrecked || v.mission || v.police || v.taxi || v.ambient || v.length > 6 || G.activities.run?.cars?.has?.(v)) continue;
      const inside = this.bayOf(v) >= 0 && Math.abs(v.speed) < 0.3;
      const known = list.find((c) => c.plate === v.plate);
      if (!inside) {
        if (known && v.driver === G.player) {
          list = list.filter((c) => c !== known);
          v.home = null;
        }
        continue;
      }
      if (v.driver) continue;
      const fresh = !known;
      list = keepCar(list, { id: v.id, plate: v.plate, color: v.color, x: v.pos.x, z: v.pos.z, heading: v.heading, health: Math.round(v.health), fuel: Math.round(v.fuelLitres * 10) / 10, radio: v.radioStation ?? 0, upgrades: { ...v.upgrades } });
      Object.assign(v, { owned: true, stolen: false, home: G.state.char, keep: false });
      if (fresh) G.ui.notify(`${v.name} is kept here. ${list.length} of ${BAYS} places taken.`, { title: 'Home', seconds: 4 });
    }
    G.state.flags.yard[G.state.char] = list;
  }

  // ---- every frame --------------------------------------------------------------------------------------------------
  update(dt = G.dt) {
    if (this.alarms.length) this.ring();
    const p = G.player;
    if (G.mode !== 'play' || !p) return;
    this.shoving(dt);
    if (p.vehicle && G.frame % 12 === 5) this.thanks(p.vehicle);
    if (G.frame % 40 === 7) {
      this.fetch();
      this.watchYard();
      const v = p.vehicle;
      // Mud and rain leave their mark on the car one drives.
      if (v?.driver === p && Math.abs(v.speed) > 5) v.dirt = Math.min(0.95, v.dirt + (v.surface === 6 || v.surface === 9 || v.surface >= 11 ? 0.012 : (G.sky?.wet ?? 0) > 0.3 ? 0.004 : 0.0007));
    }
    const v = p.vehicle;
    if (v && p.free && G.input.turn && v.id !== 'bicycle' && !v.aircraft && v.driver === p && G.time > this.wheelAt) {
      this.wheelAt = G.time + 0.14;
      G.audio?.radio?.cycle?.(G.input.turn > 0 ? 1 : -1, v);
    }
    if (this.busy || !G.input.hit('interact') || !G.police?.level) return;
    const shop = G.shops.closest();
    if (shop?.kind !== 'garage') return;
    G.input.eat('interact');
    void this.spray(shop);
  }
}
export const installCarLife = () => (G.carlife = new CarLife());
