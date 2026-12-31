/**
 * Work that comes with the wheel, at one key: the night shift in a police car, the ambulance, the kebab round on a courier
 * scooter where the parcels are thrown in passing. Rules in roamrules.js.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, money, pick, rnd } from '../core/g.js';
import { Mesher } from '../gfx/mesher.js';
import { M, propMaterial } from '../gfx/props.js';
import { REACH, SHIFTS, rideTime, tipOf } from './roamrules.js';
import { hands } from './driveby.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** Machines that stand ready with the key in: what, beside which place. */
const READY = [
  { id: 'police', place: 'police', label: 'Patrol car' }, { id: 'ambulans', place: 'hospital', label: 'Ambulance' }, { id: 'ambulans', place: 'doruk_hospital', label: 'Ambulance' },
  { id: 'courier', place: 'teahouse', label: 'Courier scooter' }, { id: 'courier', place: 'ihsaniye_kebab', label: 'Courier scooter' }, { id: 'taxi', place: 'taxi_nilufer', label: 'Taxi' },
];
const TITLE = { patrol: ['Patrol', 'Stop them: ram, box in, shoot the tyres.'], ambulance: ['Emergency', 'Fast, but not over every kerb.'], courier: ['Hot and fresh', 'Drive past and throw: they will catch it.'] };
const ASK = { patrol: 'Go on patrol', ambulance: 'Answer the emergency calls', courier: 'Ride the kebab round' };
const CRIME = ['stole a tray of baklava', 'left without paying the parking man', 'sold a clock tower twice', 'took the referee’s whistle', 'ran off with the wedding gold', 'emptied the tea house till', 'took a Shaheen that was not theirs'];
const GIVE = ['All right, all right! I have a bad back!', 'It was my cousin’s idea!', 'You drive like my mother!', 'Fine. But I want tea.'];
const HURT = ['I only wanted to change a bulb.', 'It was the third plate of köfte.', 'The goalpost came out of nowhere.', 'My heart jumps like a Shaheen in second.', 'I told her I could still do a cartwheel.'];
const OUCH = ['Aman! My other leg!', 'Is that the brake? USE it!', 'I felt better on the pavement!'];
const EAT = ['Still hot! Bravo!', 'Caught it! Did you see that?', 'Keep the change!', 'With extra onions? Hero.', 'My lunch can fly!'];
const FOLK = ['f_adult', 'm_adult', 'm_suit', 'f_suit', 'f_scarf', 'm_old', 'f_old', 'm_young', 'f_young', 'm_worker'];
const GETAWAY = ['shaheen', 'civik', 'fyesta', 'kestrel', 'bavyer', 'clio2', 'dobla'];
let box = null, boxMat = null;

export class Duty {
  constructor() {
    this.on = null;
    this.asked = 0;
    this.stands = READY.map((r) => ({ ...r, spot: null, car: null }));
    this.parcels = [];
    for (const type of ['load', 'newGame', 'death', 'arrested', 'missionStart', 'jobStart', 'switchChar']) G.on(type, () => this.stop());
    G.on('exitVehicle', (e) => { if (e.by === G.player && this.on) this.left = G.time; });
    G.on('crash', (e) => {
      const r = this.on;
      if (r?.kind !== 'ambulance' || r.phase !== 'ride' || e.vehicle !== r.v || e.landing || !((e.dv ?? 0) > 2.2)) return;
      r.left -= 4;
      if (G.time > (r.word ?? 0)) {
        r.word = G.time + 5;
        G.ui.subtitle(r.sick?.name ?? 'Patient', pick(OUCH), 3);
      }
    });
  }
  kind(v) {
    return v?.police ? 'patrol' : v?.id === 'ambulans' ? 'ambulance' : v?.id === 'courier' ? 'courier' : null;
  }
  get hint() {
    return !!this.prompting;
  }
  /** On duty some things are part of the job. */
  excuses(kind) {
    return this.on?.kind === 'patrol' && ['collision', 'speed', 'red', 'assault', 'shot', 'explosion', 'weapon'].includes(kind) || this.on?.kind === 'ambulance' && ['speed', 'red'].includes(kind);
  }

  // ---- cars that stand ready ----------------------------------------------------------------------------------------
  ready() {
    const p = G.player.pos;
    for (const s of this.stands) {
      const at = G.places[s.place];
      const d = flat(at, p);
      if (s.car && (s.car.gone || s.car.driver || flat(s.car.pos, s.spot) > 6)) {
        s.car.keep = false;
        s.car = null;
        s.rest = G.time + 120;
      }
      if (s.car && d > 300) {
        s.car.remove();
        s.car = null;
      }
      if (s.car || d > 210 || d < 45 && s.seen || G.time < (s.rest ?? 0)) continue;
      s.seen = true;
      s.spot ??= this.bay(at, s.id);
      if (!s.spot || G.vehicles.list.some((v) => flat(v.pos, s.spot) < 4)) continue;
      G.vehicles.clear(s.spot.x, s.spot.z, 3.4, s.id === 'police' || s.id === 'taxi' ? 'lineo' : s.id, s.spot.heading);
      const v = (s.car = G.vehicles.spawn(s.id, { x: s.spot.x, z: s.spot.z, heading: s.spot.heading }));
      Object.assign(v, { parked: true, keep: true, authorized: true });
      v.lock(false);
      s.blip ??= G.map.blip({ x: s.spot.x, z: s.spot.z, category: 'jobs', label: s.label, color: '#5f4281' });
    }
  }
  /** Along the kerb of the nearest street, off the lane. */
  bay(at, id) {
    const w = G.world;
    const { width = 1.8 } = G.vehicles.spec(id) ?? {};
    const n = w.nearestRoad(at.x, at.z, (r) => !r.shut && !r.link && !r.tunnel && !r.bridge && !r.round && r.length > 30 && !/trunk|primary/.test(r.cls)) ?? w.nearestRoad(at.x, at.z);
    if (!n) return null;
    for (const d of [0, 7, -7, 14, -14, 21, -21, 30, -30]) {
      const s = n.s + d;
      if (s < 12 || s > n.road.length - 12) continue;
      const side = (at.x - n.x) * -n.tz + (at.z - n.z) * n.tx > 0 ? 1 : -1;
      const off = n.road.width / 2 - width / 2 - 0.1;
      const x = n.x + n.tx * d - n.tz * side * off, z = n.z + n.tz * d + n.tx * side * off;
      const near = w.nearestRoad(x, z);
      if (!near || near.road !== n.road || Math.abs(near.d - off) > 0.5) continue;
      const q = { x, z };
      if (w.solid.push(q, width / 2 + 0.1, w.height(x, z))) continue;
      return { x, z, heading: Math.atan2(n.tx, n.tz) + (side > 0 ? Math.PI : 0) };
    }
    return null;
  }

  // ---- shifts -------------------------------------------------------------------------------------------------------
  begin(v) {
    const kind = this.kind(v);
    this.on = { kind, v, n: 0, earned: 0, left: SHIFTS[kind].start, wait: 1.2, phase: 'wait' };
    G.audio?.ui?.('ok');
    G.ui.banner(...TITLE[kind], { color: { patrol: '#4f8df0', ambulance: '#e0564a', courier: '#e8a13c' }[kind] });
    G.ui.help(`${G.input.label('interact')} ends the shift whenever you like.`, 6);
    if (kind !== 'courier') v.siren = true;
    if (kind === 'courier') this.round();
  }
  stop(text) {
    const r = this.on;
    if (!r) return;
    this.on = null;
    this.clean(r);
    if (r.v && !r.v.gone && !r.v.wrecked) r.v.siren = false;
    if (r.thief) this.letGo(r);
    if (r.sick) this.release(r.sick);
    for (const c of r.folk ?? []) this.release(c.ped, c);
    G.ui.objective('');
    if (text) G.ui.notify(`${text}${r.n ? ` ${r.n} ${{ patrol: 'stopped', ambulance: 'brought in', courier: 'fed' }[r.kind]}, ${money(r.earned)}.` : ''}`, { title: TITLE[r.kind][0], seconds: 5 });
    if (r.n) G.emit('shift', { kind: r.kind, n: r.n, earned: r.earned });
  }
  clean(r) {
    for (const k of ['mark', 'arrow', 'blip', 'bar']) {
      r[k]?.remove?.();
      r[k] = null;
    }
    const now = G.state?.waypoint;
    if (now && r.pin && now.x === r.pin.x && now.z === r.pin.z) G.map.clearRoute();
    r.pin = null;
  }
  release(q, c) {
    c?.arrow?.remove();
    c?.blip?.remove();
    if (!q || q.gone) return;
    const go = () => {
      if (q.gone) return;
      q.scene = null;
      G.peds.join(q);
    };
    if (q.vehicle) void q.leave().then(go, go);
    else go();
  }
  pay(sum, what, title) {
    const r = this.on;
    r.n++;
    r.earned += sum;
    G.econ.add(sum, what);
    G.audio?.ui?.('cash');
    if (title) G.ui.banner(title, `+${money(sum)} · ${r.n} this shift`);
    G.book?.add('duty');
  }

  // ---- patrol -------------------------------------------------------------------------------------------------------
  hunt() {
    const r = this.on;
    const at = G.police.spot(r.v.pos, 70, 190, Math.floor(rnd(0, 40)), null, true);
    if (!at) return void (r.wait = 1.5);
    const id = pick(GETAWAY);
    const car = G.vehicles.spawn(id, { x: at.x, z: at.z, heading: at.heading, locked: true });
    car.keep = true;
    const ped = G.peds.spawn(pick(['m_young', 'm_hoodie', 'm_adult2', 'm_adult']), { x: at.x, z: at.z, heading: at.heading, name: 'Suspect' });
    ped.attach(car, 0);
    ped.scene = this;
    car.drive({ roam: true, style: 'fast', speed: 14 + Math.min(8, r.n), start: { road: at.road, s: at.s, dir: at.dir } });
    Object.assign(r, { phase: 'chase', thief: car, ped, still: 0 });
    r.arrow = G.pointer(car, '#ff5a3c', 1.1);
    r.blip = G.map.blip({ x: at.x, z: at.z, follow: () => car.pos, color: '#e0452c', label: 'Suspect', category: 'missions' });
    G.ui.subtitle('Dispatch', `A ${car.name} near ${G.world.street(at.x, at.z) || G.world.district(at.x, at.z)}. The driver ${pick(CRIME)}.`, 5);
  }
  chase(dt) {
    const r = this.on;
    const { thief: c, ped } = r;
    const d = flat(c.pos, r.v.pos);
    if (c.gone || d > 420) {
      G.ui.notify('Lost him. There is always another one.', { title: 'Patrol', seconds: 3 });
      this.letGo(r);
      r.phase = 'wait';
      r.wait = 2;
      return;
    }
    const v = Math.abs(c.speed);
    r.still = d < 14 && v < 1.6 ? r.still + dt : Math.max(0, r.still - dt * 0.5);
    if (c.punctured?.size >= 2 && c.pilot) c.pilot.max = 6;
    // Rammed hard he sits dazed for a moment.
    if (c.wrecked || c.burning || c.health < 45 || r.still > 1.8 || ped.vehicle !== c || ped.health <= 0) return this.caught();
    if (G.frame % 12 === 0) G.ui.objective(`${Math.ceil(r.left)} s · suspect ${Math.round(d)} m away`);
  }
  caught() {
    const r = this.on;
    const { ped, thief } = r;
    const n = r.n + 1;
    this.clean(r);
    thief.stop?.();
    thief.keep = false;
    thief.parked = true;
    r.thief = r.ped = null;
    if (!ped.gone && ped.health > 0) {
      ped.leave().then(() => {
        if (ped.gone || ped.health <= 0) return;
        void ped.play('hands_up', { loop: true });
        ped.say(pick(GIVE));
        ped.wait(9).then(() => !ped.gone && this.release(ped));
      });
    }
    r.left += SHIFTS.patrol.more;
    this.pay(SHIFTS.patrol.pay(n), 'Patrol', 'Got him');
    r.phase = 'wait';
    r.wait = 3.5;
  }
  letGo(r) {
    this.clean(r);
    const { thief, ped } = r;
    if (thief && !thief.gone) {
      thief.keep = false;
      thief.parked = true;
      if (flat(thief.pos, G.player.pos) > 150) {
        thief.remove();
        ped?.remove?.();
      } else if (ped && ped.vehicle === thief) thief.stop(), this.release(ped);
    }
    r.thief = r.ped = null;
  }

  // ---- ambulance ----------------------------------------------------------------------------------------------------
  /** Somebody on a pavement some streets away. */
  corner(from, min, max) {
    for (let i = 0; i < 24; i++) {
      const a = rnd(-3.14, 3.14), d = rnd(min, max);
      const n = G.world.nearestRoad(from.x + Math.sin(a) * d, from.z + Math.cos(a) * d, (q) => !q.shut && !q.link && !q.tunnel && !q.bridge && q.width > 5 && /secondary|tertiary|residential|unclassified/.test(q.cls));
      if (!n || flat(n, from) < min * 0.7) continue;
      const side = i % 2 ? 1 : -1;
      const off = n.road.width / 2 + 1.1;
      const at = G.nav.pavement(n.x - n.tz * side * off, n.z + n.tx * side * off, 4);
      if (!at || G.world.nearestRoad(at.x, at.z)?.d > n.road.width / 2 + 5 || G.nav.blocked(at.x, at.z, at.y, 0.4)) continue;
      return { ...at, road: n, heading: Math.atan2(n.x - at.x, n.z - at.z) };
    }
    return null;
  }
  call() {
    const r = this.on;
    const at = this.corner(r.v.pos, 160, 420);
    if (!at) return void (r.wait = 1);
    const model = pick(FOLK);
    const q = G.peds.spawn(model, { x: at.x, z: at.z, y: at.y, heading: at.heading, variant: Math.floor(rnd(0, 3)), name: pick(model[0] === 'f' ? ['Nuray', 'Emine', 'Seda', 'Gülten'] : ['Suat', 'Orhan', 'Bora', 'Selim']) });
    q.life = null;
    q.scene = this;
    q.waiting = Infinity;
    void q.play('wave', { loop: true });
    Object.assign(r, { phase: 'pick', sick: q });
    r.mark = G.marker({ x: at.road.x, z: at.road.z, r: 5, color: '#ff6a5a' });
    r.arrow = G.pointer(q, '#ff6a5a', 0.9);
    this.route(at.road.x, at.road.z, q.name);
    G.ui.objective(`Fetch ${q.name}`);
    r.goal = at.road;
  }
  route(x, z, name) {
    const r = this.on;
    G.map.route(x, z, name);
    r.pin = G.state.waypoint;
  }
  async load() {
    const r = this.on;
    const q = r.sick;
    r.phase = 'board';
    r.arrow?.remove();
    r.mark?.remove();
    G.ui.objective('Doors open…');
    q.say(pick(HURT));
    await Promise.race([q.enter(r.v, 1).catch(() => false), q.wait(7)]);
    if (this.on !== r) return;
    if (q.gone || q.health <= 0) return void Object.assign(r, { sick: null, phase: 'wait', wait: 1 });
    if (q.vehicle !== r.v) q.attach(r.v, 1);
    const to = [G.places.hospital, G.places.doruk_hospital].sort((a, b) => flat(a, r.v.pos) - flat(b, r.v.pos))[0];
    const n = G.world.nearestRoad(to.x, to.z, (k) => !k.shut) ?? to;
    const goal = flat(n, to) < 26 ? n : to;
    const way = G.world.routePoints(r.v.pos.x, r.v.pos.z, goal.x, goal.z, { heading: r.v.heading }) ?? [[r.v.pos.x, r.v.pos.z], [goal.x, goal.z]];
    let metres = 0;
    for (let k = 1; k < way.length; k++) metres += Math.hypot(way[k][0] - way[k - 1][0], way[k][1] - way[k - 1][1]);
    this.clean(r);
    Object.assign(r, { phase: 'ride', goal, time: rideTime(metres, r.n) });
    r.left = r.time;
    r.mark = G.marker({ x: goal.x, z: goal.z, r: 7, color: '#ff6a5a' });
    r.bar = G.ui.bar('Patient');
    this.route(goal.x, goal.z, to.name);
    G.ui.objective(`Take ${q.name} to ${to.name}`);
  }
  arrive() {
    const r = this.on;
    const q = r.sick;
    r.sick = null;
    this.clean(r);
    this.release(q);
    q.say?.('You are an angel. A fast one.');
    this.pay(SHIFTS.ambulance.pay(r.n + 1, Math.max(0, r.left)), 'Ambulance', 'Just in time');
    r.phase = 'wait';
    r.wait = 3;
    G.ui.objective('');
  }

  // ---- kebab round --------------------------------------------------------------------------------------------------
  round() {
    const r = this.on;
    r.phase = 'throw';
    r.folk ??= [];
    r.level = (r.level ?? 0) + 1;
    const n = Math.min(8, 3 + r.level);
    let from = r.v.pos;
    for (let i = 0; i < n; i++) {
      const at = this.corner(from, 70, 190);
      if (!at) continue;
      from = at;
      const q = G.peds.spawn(pick(FOLK), { x: at.x, z: at.z, y: at.y, heading: at.heading, variant: Math.floor(rnd(0, 3)), name: 'Customer' });
      q.life = null;
      q.scene = this;
      q.waiting = Infinity;
      void q.play('wave', { loop: true });
      r.folk.push({ ped: q, arrow: G.pointer(q, '#ffb84a', 0.9), blip: G.map.blip({ x: at.x, z: at.z, color: '#e8a13c', label: 'Hungry customer', category: 'jobs' }) });
    }
    G.ui.help(`${G.input.device === 'pad' ? 'RB' : G.input.device === 'touch' ? 'Horn' : G.input.label('attack')} throws to whoever waves nearest. ${r.folk.length} of them are hungry.`, 7);
  }
  throw_() {
    const r = this.on;
    const { v } = r;
    let best = null, least = REACH;
    for (const c of r.folk) {
      const [, ahead] = v.local(c.ped.pos.x, c.ped.pos.z);
      const d = flat(c.ped.pos, v.pos);
      if (d < least && ahead > -3.5 && !c.flying) [best, least] = [c, d];
    }
    const from = v.point(0, 1.25, 0.1);
    const to = best ? best.ped.pos.clone().setY(best.ped.pos.y + 1.1) : v.point(-6, 0.2, 7);
    if (!box) {
      const m = new Mesher({ extra: true });
      m.data = M.plain;
      m.tint('#d9b98a').box(0, 0, 0, 0.24, 0.11, 0.2);
      m.tint('#a5362c').box(0, 0.056, 0, 0.245, 0.004, 0.06);
      box = m.build();
      boxMat = propMaterial({ key: 'parcel', solid: true });
    }
    const mesh = new THREE.Mesh(box, boxMat);
    mesh.castShadow = true;
    G.scene.add(mesh);
    if (best) best.flying = true;
    this.parcels.push({ mesh, from, to, c: best, t: 0, time: 0.28 + least * 0.028, d: least, speed: Math.abs(v.speed) });
    void G.player.play('throw', { loop: false, from: 0.35, rate: 2.2, fade: 0.06 });
    r.pause = 0.35;
  }
  fly(dt) {
    for (let i = this.parcels.length - 1; i >= 0; i--) {
      const b = this.parcels[i];
      b.t += dt / b.time;
      const k = Math.min(1, b.t);
      if (b.c && !b.c.ped.gone) b.to.copy(b.c.ped.pos).setY(b.c.ped.pos.y + 1.1);
      b.mesh.position.lerpVectors(b.from, b.to, k);
      b.mesh.position.y += Math.sin(k * Math.PI) * (0.5 + b.d * 0.09);
      b.mesh.rotation.set(k * 6, k * 9, 0);
      if (k < 1) continue;
      const r = this.on;
      if (b.c && r?.folk?.includes(b.c)) {
        b.mesh.removeFromParent();
        this.parcels.splice(i, 1);
        r.folk.splice(r.folk.indexOf(b.c), 1);
        const { ped } = b.c;
        r.left += SHIFTS.courier.more;
        const tip = tipOf(b.d, b.speed);
        this.pay(SHIFTS.courier.pay(r.n + 1) + tip, 'Kebab delivered');
        G.ui.notify(`${r.folk.length ? `${r.folk.length} to go` : 'All fed'} · tip ${tip} TL`, { title: 'Caught', seconds: 2 });
        void ped.play('consume', { loop: false });
        if (Math.random() < 0.6) ped.say(pick(EAT));
        this.release(null, b.c);
        ped.wait(4).then(() => this.release(ped));
        if (!r.folk.length) {
          const bonus = 150 * r.level;
          G.econ.add(bonus, 'Round finished');
          r.earned += bonus;
          G.audio?.ui?.('win');
          r.left += 20;
          this.round();
        }
      } else if (b.t > 5) {
        b.mesh.removeFromParent();
        this.parcels.splice(i, 1);
      } else if (!b.down) {
        b.down = true;
        b.to.y = G.world.height(b.to.x, b.to.z, b.to.y + 1) + 0.06;
      }
    }
  }

  // ---- every frame --------------------------------------------------------------------------------------------------
  offer(v) {
    const p = G.player;
    const kind = v?.driver === p && !v.aircraft ? this.kind(v) : null;
    const free = kind && p.free && !v.mission && !v.wrecked && !G.missions.active && !G.activities.active && !G.police.level && !G.transit.ride && !G.shops.active && !G.race.offer && !G.race.race && !G.encounters.scene?.met && !G.dares.on && !G.fares.on;
    if (this.car !== v) {
      this.car = v;
      this.asked = 0;
    }
    if (free) this.asked += G.dt;
    const show = free && !G.ui.asking && !G.shops.hintId && !G.dares.hint && (this.asked < 9 || Math.abs(v.speed) < 1);
    if (show && G.frame % 8 === 0) G.ui.prompt(G.input.label('interact'), ASK[kind], 'interact');
    if (!show && this.prompting) G.ui.prompt(null);
    this.prompting = !!show;
    if (!show || !G.input.hit('interact')) return;
    G.input.eat('interact');
    G.ui.prompt(null);
    this.prompting = false;
    this.begin(v);
  }
  update(dt) {
    if (G.mode !== 'play') return;
    if (G.frame % 45 === 21) this.ready();
    if (this.parcels.length) this.fly(dt);
    const p = G.player;
    const r = this.on;
    if (!r) return this.offer(p.vehicle);
    const { v } = r;
    if (v.gone || v.wrecked || v.burning) return this.stop('That was its last trip.');
    if (p.vehicle !== v) {
      const away = r.kind === 'patrol' ? 25 : 12;
      if (G.time - (this.left ?? 0) > away || flat(p.pos, v.pos) > 60) this.stop('End of the shift.');
      else if (G.frame % 20 === 0) G.ui.objective('Back to the wheel, or the shift is over');
      return;
    }
    if (G.input.hit('interact') && !G.ui.asking && r.phase !== 'board') {
      G.input.eat('interact');
      return this.stop('End of the shift.');
    }
    if (r.kind === 'patrol') {
      if ((r.left -= dt) <= 0) return this.stop('Time is up.');
      if (r.phase === 'wait') {
        if (G.frame % 20 === 0) G.ui.objective(`${Math.ceil(r.left)} s · listening to the radio`);
        if ((r.wait -= dt) <= 0) this.hunt();
      } else this.chase(dt);
    } else if (r.kind === 'ambulance') {
      if (r.phase === 'wait') {
        if ((r.wait -= dt) <= 0) this.call();
      } else if (r.phase === 'pick') {
        if (r.sick.gone || r.sick.health <= 0) return this.stop('Too late.');
        if (flat(v.pos, r.goal) < 8 && Math.abs(v.speed) < 1.2) void this.load();
      } else if (r.phase === 'ride') {
        r.left -= dt;
        r.bar.set(clamp(r.left / r.time, 0, 1), `${Math.max(0, Math.ceil(r.left))} s`);
        if (r.left <= 0) return this.stop('Your patient took a taxi.');
        if (flat(v.pos, r.goal) < 9 && Math.abs(v.speed) < 2) this.arrive();
      }
    } else {
      if ((r.left -= dt) <= 0) return this.stop('Everything is cold.');
      r.pause = Math.max(0, (r.pause ?? 0) - dt);
      const go = G.input.device === 'touch' ? G.input.hit('horn') : hands(G.input).fire;
      if (go && !r.pause && !G.combat.driveby.on) this.throw_();
      if (G.frame % 12 === 0) G.ui.objective(`${Math.ceil(r.left)} s · ${r.folk.length} waiting`);
      if (!r.folk.length) this.round();
    }
  }
}
export const installDuty = () => (G.duty = new Duty());
