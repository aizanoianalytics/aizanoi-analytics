import { G, clamp, money, pick } from '../core/g.js';
import { policeOf } from '../core/comfort.js';
import { along, SURF } from '../world/data.js';
import { signalState } from '../world/dressing.js';
import { LIMIT } from '../veh/lanes.js';
import { inCity } from '../world/bounds.js';
import { CALL, CALLOUT, CRIMES, FORGET, HOT, LIGHT_BUMP, PATIENCE, SPAWN, STARS, TIP, TIPS, TRAFFIC, WARM, arrestSeconds, arrestTick, breath, carsFor, chaseSpeed, confiscated, dropAfter, fineFor, compass, hidingPace, hue, looksAt, officerPace, reinforce, report, searchSpeed, sightRange } from './law.js';
import { PARTS_FROM, PUSH, RAM_REST, TRUCE, share, station, turnsRound } from './tactics.js';
import { HeliLook } from '../veh/heli.js';

/** What comes of an offence that lights no star yet, in turn: only the first one is told how it works. */
const LET_OFF = ['Once more soon and the police will come.', 'A patrol has been told to look out.', 'Somebody wrote it down.', 'The officer sighs and turns a page.'];
const CALLERS = ['Police? I need to report something.', 'Hello, police? You have to see this.', 'Yes, police, please. He is still here!', 'Police? No, I will not hold the line.', 'Good day, I would like to complain about somebody.'];
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const live = (p) => p?.pos && !p.gone && (p.health ?? 100) > 0;
const point = (p) => p.vehicle?.pos ?? p.pos;
const inBox = (x, z, b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;

function removeCar(car) {
  if (!car || car.gone) return;
  if (G.player?.vehicle === car) G.player.exit?.();
  car.siren = false;
  car.remove();
}

function sight(a, b, ah, bh, limit) {
  const d = distance(a, b);
  if (d > limit || Math.abs((a.y ?? 0) + ah - (b.y ?? 0) - bh) > 9 && ah < 10) return false;
  if (d < .15) return true;
  const y = (a.y ?? 0) + ah;
  return (G.world?.solid?.ray(a.x, y, a.z, (b.x - a.x) / d, (b.z - a.z) / d, d,
    ((b.y ?? y) + bh - y) / d) ?? d) >= d - .25;
}

function officer(p) {
  return p?.lawOfficer || p?.model === 'm_police' || p?.model?.id === 'm_police' || p?.modelId === 'm_police';
}

/** Whoever comes at the player may be hit back, and will not be the one to ring the police. */
const defending = (ped) => ped?.outlaw || G.combat?.fights?.get(ped)?.target === G.player;

export class Police {
  constructor() {
    this.level = 0;
    /** Weight of what was reported so far, see law.js. */
    this.heat = 0;
    this.cars = [];
    this.officers = [];
    this.blocks = [];
    this.calls = [];
    this.recent = new Map();
    /** Traffic offences already let off with a word, and until when that is remembered. */
    this.told = new Map();
    /** Units called off that still drive away. */
    this.homeward = [];
    this.clock = this.scan = this.dispatch = this.comply = 0;
    this.epoch = 0;
    this.resetSearch();
    const fromPlayer = (by) => by && G.player && (by === G.player || by === G.player.vehicle || by.driver === G.player);
    this.off = [
      G.on('pedHit', ({ ped, by }) => {
        if (!fromPlayer(by) || G.activities?.active?.id === 'fight' || defending(ped)) return;
        this.report(officer(ped) ? 'officer' : 'assault', { at: ped?.pos, victim: ped });
      }),
      G.on('shot', ({ by, at }) => { if (fromPlayer(by)) this.report('shot', { at }); }),
      G.on('rammed', ({ by, vehicle, speed = 0 }) => {
        if (!fromPlayer(by)) return;
        if (this.touched(vehicle)) return;
        if (speed >= LIGHT_BUMP) this.report('collision', { at: vehicle.pos });
        else if (!this.level && this.witnesses(vehicle.pos, .65, 40).length) this.scold('Careful there! Mind the other cars.');
      }),
      G.on('explosion', ({ by, at, vehicle }) => {
        if (fromPlayer(by) || G.player?.vehicle === vehicle) this.report('explosion', { at });
      }),
      G.on('bang', ({ by, at }) => { if (fromPlayer(by)) this.report('bang', { at }); }),
      G.on('enterVehicle', (e) => this.enter(e)),
      G.on('vehicleTheft', ({ vehicle }) => this.report('theft', { at: vehicle?.pos })),
      G.on('trespass', ({ at } = {}) => this.report('trespass', { at })),
      G.on('vehicleService', ({ service, vehicle }) => {
        if (service === 'Respray' && vehicle === G.player?.vehicle) this.disguise('paint', 9);
      }),
      ...['death', 'load', 'newGame', 'switchChar'].map((type) => G.on(type, () => this.clear())),
    ];
  }

  /** One of the units and the player's car touched: whoever leaned on him has what he wanted, and all keep off for a while. */
  touched(car) {
    const u = this.cars.find((q) => q.car === car);
    const ride = G.player?.vehicle;
    if (!u || !ride || this.level < PARTS_FROM) return false;
    if (this.clock < (this.ramRest ?? 0) && !u.leans) return u.part != null;
    this.ramRest = this.clock + RAM_REST[this.level];
    if (u.leans && !ride.bike && ride.onGround) {
      // At the rear wheel: the tail goes away from the push. Steering into it catches the car.
      const [side] = ride.local(car.pos.x, car.pos.z);
      if (ride.arc) ride.arc.shove = Math.sign(side) * PUSH;
      G.cam?.shake?.(0.2, 0.25);
      u.leans = false;
      u.mind.lean = 0;
    }
    return u.part != null;
  }

  /** His car burns, or he has just jumped out of it: even the police step back. */
  peace(p) {
    const v = p.vehicle;
    if (v?.burning) {
      if (!(this.truce > this.clock)) {
        this.wordAt = this.clock + 9;
        G.ui?.subtitle?.('Dispatch', 'Get back, all of you! That car is going to blow!', 3);
      }
      this.truce = this.clock + TRUCE;
    }
    return this.truce > this.clock;
  }

  /** Who does what among the cars behind a player at the wheel, ten times a second. */
  parts(p, at, seen, dt) {
    if ((this.partsIn = (this.partsIn ?? 0) - dt) > 0) return;
    const step = 0.1 - this.partsIn;
    this.partsIn = 0.1;
    const ride = p.vehicle;
    const speed = ride ? Math.hypot(ride.vx, ride.vz) : 0;
    const on = !this.peace(p) && seen && ride && !ride.aircraft && speed > 5 && this.level >= PARTS_FROM;
    const out = this.cars.filter((u) => !u.foot && live(u.car));
    if (!on) {
      for (const u of out) if (u.part) this.unpart(u);
      return;
    }
    const [fx, fz] = [ride.vx / speed, ride.vz / speed];
    const look = out.map((u) => {
      const [dx, dz] = [u.car.pos.x - at.x, u.car.pos.z - at.z];
      return { u, d: Math.hypot(dx, dz), along: dx * fx + dz * fz, side: dx * fz - dz * fx, facing: Math.sin(u.car.heading) * fx + Math.cos(u.car.heading) * fz, role: u.part };
    });
    const list = share(look, this.level);
    const rest = this.clock < (this.ramRest ?? 0);
    const crowd = look.some((q) => q.d < 11 && Math.abs(q.along) < 6);
    const near = G.world.nearestRoad(at.x, at.z);
    const room = !!near && near.road.width > 6.5;
    look.forEach((q, i) => {
      const { u } = q;
      const { car } = u;
      const part = list[i];
      if (u.spin) return;
      if (!part || car.pilot?.reverse) {
        if (u.part) this.unpart(u);
        return;
      }
      const own = Math.abs(car.speed);
      if (turnsRound(q, own, { speed }) && this.clock > (u.spun ?? 0) && Math.abs(Math.abs(car.pos.y) - Math.abs(at.y ?? car.pos.y)) < 4 && this.swing(u)) return;
      const mind = (u.mind ??= {});
      mind.crowd = crowd;
      const want = station(part, q, { speed, length: ride.length }, mind, { now: this.clock, dt: step, level: this.level, rest, room });
      u.leans = !!want.lean || !!want.nudge;
      // Two bodies rubbing along each other are no blow the engine would report: the push is felt as soon as they touch.
      if (want.lean && q.along < 0.5 && q.along > -ride.length && Math.abs(q.side) < (car.width + ride.width) / 2 + 0.12) this.touched(car);
      if (!u.goal) {
        const goal = (u.goal = { station: true, id: 'station', length: 0, ride, pos: new G.THREE.Vector3(), get vx() { return this.ride.vx; }, get vz() { return this.ride.vz; } });
        goal.pos.copy(car.pos);
      }
      u.goal.ride = ride;
      u.goal.pos.set(at.x + fx * want.ahead + fz * want.side, at.y ?? car.pos.y, at.z + fz * want.ahead - fx * want.side);
      const top = chaseSpeed(this.level) + (part === 'flank' || part === 'lead' ? 3 : 1);
      if (u.part !== part || car.pilot?.target !== u.goal) {
        u.part = part;
        u.phase = 'part';
        car.drive({ target: u.goal, style: 'chase', speed: clamp(want.speed, 3, top) });
      }
      car.pilot.max = clamp(want.speed, 3, top);
    });
  }
  unpart(u) {
    u.part = null;
    u.leans = false;
    u.phase = '';
    u.next = 0;
  }
  /** Round on the handbrake, if there is room for it. */
  swing(u) {
    const { car } = u;
    u.spun = this.clock + 6;
    if (car.length > 5.2) return false;
    for (let a = 0; a < 6.2; a += 0.79) if (G.world.solid.ray(car.pos.x, car.pos.y + 0.6, car.pos.z, Math.sin(a), Math.cos(a), 3.1) < 3) return false;
    let free = true;
    G.vehicles.around?.(car.pos.x, car.pos.z, 7, (o) => { if (Math.hypot(o.x - car.pos.x, o.z - car.pos.z) < 4.6) free = false; });
    if (!free) return false;
    const at = point(G.player);
    const h = Math.atan2(at.x - car.pos.x, at.z - car.pos.z);
    u.spin = { left: 1.25, dir: Math.sin(h - car.heading) >= 0 ? 1 : -1, turned: 0 };
    u.part = null;
    car.pilot = null;
    G.audio?.play?.('handbrake', { at: car.pos });
    return true;
  }
  /** One frame of it. */
  swinging(u, dt) {
    const s = u.spin;
    const { car } = u;
    s.left -= dt;
    car.w = s.dir * 3 * Math.min(1, s.left * 4 + 0.3);
    s.turned += Math.abs(car.w) * dt;
    Object.assign(car.control, { throttle: 0, brake: 0.25, hand: true, steer: -s.dir });
    if (s.left > 0 && s.turned < 2.9) return;
    u.spin = null;
    car.w = 0;
    car.control.hand = false;
    u.phase = '';
    u.next = 0;
  }

  resetSearch() {
    this.searching = this.evading = false;
    this.losing = this.hidden = this.radius = this.bonus = 0;
    this.lastSeen = null;
    this.misled = false;
    this.used = new Set();
  }

  /** A word from the officer instead of a star. */
  scold(text) {
    if (this.clock < (this.scolded ?? 0)) return;
    this.scolded = this.clock + 12;
    G.ui?.subtitle?.('Police', text, 3);
  }

  offend(kind) {
    const old = this.level;
    const why = CRIMES[kind][0];
    const now = report(old, this.heat, kind, policeOf(G.settings).weight);
    if (now.level > old) this.set(now.level);
    this.heat = now.heat;
    if (!this.level) this.scold(`${why} reported. ${LET_OFF[(this.letOff = (this.letOff ?? -1) + 1) % LET_OFF.length]}`);
    if (this.level > old) G.ui?.notify?.(why, { title: 'Police dispatch', icon: '!', seconds: 3 });
  }

  set(n) {
    const next = clamp(Math.trunc(n) || 0, 0, 5);
    if (!next) { this.clear(); return; }
    if (next === this.level || this.booking) return;
    if (next > this.level && G.player?.pos) {
      const p = point(G.player);
      this.mark(p);
      // The first car needs a moment to get the call.
      this.dispatch = Math.max(this.dispatch, this.clock + CALLOUT[this.level ? 1 : 0]);
    }
    this.level = next;
    this.heat = STARS[next];
    if (next < 4) for (const u of this.cars) u.fire = 0;
    while (this.cars.length > carsFor(next)) this.sendHome(this.cars.pop());
    if (next < 3) this.dropBlocks();
    if (next < 3 || next < 5 && !G.player?.vehicle?.aircraft) this.dropAir();
    G.emit('stars', { level: next });
  }

  clear() {
    this.epoch++;
    if (this.booking) this.release(this.booking);
    this.clean();
  }

  clean() {
    const old = this.level;
    this.level = this.heat = 0;
    for (const unit of [...this.cars.splice(0), ...this.homeward.splice(0)]) this.dropUnit(unit);
    this.toldArrest?.remove();
    this.toldArrest = null;
    this.told.clear();
    for (const p of this.officers.splice(0)) p.remove?.();
    this.dropBlocks();
    this.dropAir();
    for (const call of this.calls.splice(0)) this.endCall(call);
    this.recent.clear();
    this.resetSearch();
    this.dispatch = this.clock;
    this.truce = this.ramRest = 0;
    this.scan = this.comply = this.warned = this.tries = this.tips = this.callAt = 0;
    this.traffic = null;
    this.outfit = null;
    this.lastCar = null;
    this.dropPatrol();
    this.patrolTime = this.clock + 20;
    if (old) G.emit('stars', { level: 0 });
  }

  dispose() {
    this.clear();
    for (const off of this.off.splice(0)) off();
  }

  mark(p) {
    this.lastSeen = { x: p.x, z: p.z };
    this.searching = this.evading = false;
    this.hidden = this.losing = this.bonus = 0;
    this.radius = 0;
    this.used.clear();
  }

  enter({ vehicle, stolen, owned, authorized, by } = {}) {
    if (!vehicle || !G.player || by && by !== G.player) return;
    if (stolen === true || (stolen !== false && !owned && !authorized && (vehicle.stolen || vehicle.police || vehicle.locked ||
        (vehicle.driver && vehicle.driver !== G.player)))) this.report('theft', { at: vehicle.pos });
    if (this.level && this.lastCar !== vehicle) this.disguise('car', 7);
    this.lastCar = vehicle;
  }

  disguise(kind, seconds) {
    if (!this.searching || this.hidden < 1.5 || this.used.has(kind) || !live(G.player) || this.seen(point(G.player))) return;
    this.used.add(kind);
    this.bonus += seconds;
    G.ui?.notify?.(kind === 'car' ? 'They’re still looking for the old car.' : 'Your description no longer matches.', { seconds: 3 });
  }

  witnesses(at, h, range, civilian = false) {
    const items = civilian ? [...(G.peds?.list ?? []), ...(G.peds?.crowd ?? [])] : [
      ...this.cars.filter((u) => !u.foot || !u.ped).map((u) => u.car), ...this.blocks, ...this.officers,
      ...(G.peds?.list ?? []).filter(officer), ...(G.vehicles?.list ?? []).filter((v) => v.police),
    ];
    if (!civilian && this.patrol?.car) items.push(this.patrol.car);
    return [...new Set(items)].filter((p) => p !== G.player && live(p) && p.driver !== G.player &&
      (!civilian || !officer(p) && !p.vehicle) && (!p.lawEmpty || p.driver) && sight(p.pos, at, p.police ? 1.05 : 1.58, h, range));
  }

  seen(at) {
    const player = G.player;
    const p = player.vehicle;
    // Whoever ducks is hidden by less, and is not made out from as far.
    const low = !p && player.crouching;
    // At a tea table one is a guest among guests.
    const range = player.resting && this.searching ? 6 : sightRange(this.level || 3, { fog: G.sky?.weather === 'fog', low, riding: !!p });
    const list = this.witnesses(at, low ? .65 : p ? .8 : 1.23, range);
    // Whoever still searches only sees what lies in front of him; the little map shows which way they look.
    const sighted = this.searching && this.level ? list.some((q) => looksAt(q.heading ?? 0, at.x - q.pos.x, at.z - q.pos.z, !q.police)) : list.length;
    if (sighted) return true;
    return !!(this.air?.at && distance(this.air.aim, at) < 14 && sight({ x: this.air.at.x, y: at.y, z: this.air.at.z }, at, 46, 1, 95));
  }

  /** For a few seconds after they lost him in a serious chase they go on the way he was going, not to where he was. */
  guess(p) {
    const v = p.vehicle;
    if (this.level < HOT || this.hidden > WARM || this.misled || !v || v.aircraft) return null;
    if (this.clock < (this.guessAt ?? 0) && this.guessed) return this.guessed;
    this.guessAt = this.clock + 1.2;
    const far = Math.min(this.hidden, 5);
    const n = G.world.nearestRoad(this.lastSeen.x + (this.lastWay?.x ?? 0) * far, this.lastSeen.z + (this.lastWay?.z ?? 0) * far);
    return (this.guessed = n ? { x: n.x, z: n.z } : null);
  }

  /** Whoever owes him a kindness has seen nothing. */
  likes(q) {
    return (G.peds?.street?.opinion(q) ?? 0) > .5;
  }
  /** Once in a search one of those sends them the wrong way. */
  mislead(at) {
    if (this.misled || this.hidden < 3 || G.frame % 30 || G.ui?.speaking) return;
    const friend = G.peds.crowd.find((q) => !q.gone && !q.fear && !q.vehicle && q.state === 'foot' && q.health > 0 && distance(q.pos, at) < 22 && this.likes(q));
    if (!friend) return;
    this.misled = true;
    const a = Math.atan2(this.lastSeen.x - at.x, this.lastSeen.z - at.z);
    this.lastSeen = { x: this.lastSeen.x + Math.sin(a) * 55, z: this.lastSeen.z + Math.cos(a) * 55 };
    friend.play?.('point', { loop: false, full: false });
    friend.say?.(['Him? He ran to the metro! The OTHER way!', 'Officer, over there! Over the wall! I saw everything!', 'Never seen him. But he went THAT way.'][Math.random() * 3 | 0]);
  }

  /** At high stars a car everybody has heard about is not lost for long: somebody at the kerb telephones. Another car, or walking away, ends that. */
  tip(p, at) {
    const v = p.vehicle;
    if (!v || v.aircraft || this.bonus || this.hidden < TIP[this.level] || (this.tips ?? 0) >= TIPS || Math.abs(v.speed) < 5 || G.frame % 20) return;
    const near = this.witnesses(at, .8, 45, true).filter((q) => !this.likes(q));
    if (!near.length) return;
    this.tips = (this.tips ?? 0) + 1;
    const { hidden } = this;
    this.lastSeen = { x: at.x, z: at.z };
    this.hidden = hidden * .35;
    this.dispatch = Math.min(this.dispatch, this.clock + 1);
    for (const u of this.cars) u.next = 0;
    // The third call in a minute is acted on, not read out.
    if (this.clock < (this.callAt ?? 0)) return;
    this.callAt = this.clock + 40;
    this.wordAt = this.clock + 9;
    G.ui?.subtitle?.('Dispatch', `A caller has just seen him ${G.world.street(at.x, at.z) ? `on ${G.world.street(at.x, at.z)}` : `in ${G.world.district(at.x, at.z)}`}. All cars there.`, 3.5);
  }

  /** The button under a counter: they know where, and that it is serious. */
  rob(at, stars) {
    if (G.cheats?.on.nolaw || !live(G.player) || this.booking) return;
    this.mark(at);
    if (this.level < stars) this.set(stars);
    G.ui?.notify?.(CRIMES.robbery[0], { title: 'Police dispatch', icon: '!', seconds: 3 });
  }

  /** A word over the radio now and then: where they think he is, and in what. */
  radio(p, at, seen) {
    if (G.ui?.speaking || G.missions?.active || this.clock < (this.wordAt ?? 0)) return;
    const w = G.world;
    const where = w.street(at.x, at.z) || w.district(at.x, at.z);
    const say = (text, rest) => {
      this.wordAt = this.clock + rest;
      G.ui?.subtitle?.('Dispatch', text, 3.5);
    };
    if (this.level > (this.wordLevel ?? 0) && this.level > 2) {
      this.wordLevel = this.level;
      return say({ 3: 'All cars: he is not stopping. Block the road ahead of him.', 4: 'Shots allowed at the tyres. Spike strips on the main roads.', 5: 'The helicopter is up. Nobody goes home tonight.' }[this.level], 9);
    }
    this.wordLevel = this.level;
    if (!seen) {
      if (this.told_ || this.hidden < 2) return;
      this.told_ = true;
      return say(`Lost him near ${where}. Search every side street.`, 14);
    }
    const again = this.told_;
    this.told_ = false;
    const v = p.vehicle;
    if (!v) return say(again ? `There he is again, on foot, ${where}.` : `Suspect on foot, ${where}.`, 26);
    if (v.aircraft) return say('He is in the air! Who gave him a helicopter?', 30);
    const kind = v.bike ? { bicycle: 'bicycle', motor: 'motorcycle' }[v.id] ?? 'scooter' : v.name;
    say(`${again ? 'Got him again: ' : ''}${hue(v.paint ?? [1, 1, 1])} ${kind}, ${Math.abs(v.speed) > 3 ? `going ${compass(v.heading)} on` : 'standing on'} ${where}.`.replace(/^./, (c) => c.toUpperCase()), 24);
  }

  report(kind, { at, victim } = {}) {
    const crime = CRIMES[kind];
    const p = G.player;
    if (G.duty?.excuses(kind) || G.dares?.excuses(kind) || G.cheats?.on.nolaw) return false;
    if (!crime || !live(p) || this.booking || this.clock < (this.recent.get(kind) ?? 0)) return false;
    at ??= point(p);
    const range = crime[2];
    const witness = this.witnesses(at, .65, kind === 'shot' || kind === 'explosion' ? 100 : 56).length;
    if (witness) {
      this.recent.set(kind, this.clock + (kind === 'weapon' ? 15 : 7));
      if (TRAFFIC.has(kind) && !this.level && !(this.told.get(kind) > this.clock)) {
        this.told.set(kind, this.clock + PATIENCE);
        this.scold(kind === 'speed' ? 'Slow down! Next time it is a ticket.' : 'That was red! Next time it is a ticket.');
        return false;
      }
      this.mark(point(p));
      this.offend(kind);
      return true;
    }
    if (!range || this.calls.some((c) => c.kind === kind)) return false;
    const caller = this.witnesses(at, .85, range, true).filter((q) => q !== victim && !defending(q) &&
      (q.play || q.say) && !this.likes(q) && !q.seated && (q.state ?? 'foot') === 'foot' && !this.calls.some((c) => c.caller === q)).sort((a, b) => distance(a.pos, at) - distance(b.pos, at))[0];
    if (!caller) return false;
    this.calls.push({ kind, caller, left: CALL, health: caller.health, at: { x: at.x, z: at.z } });
    caller.lookAt?.(p);
    caller.play?.('phone', { loop: true });
    this.words = ((this.words ?? CALLERS.length * Math.random() | 0) + 1) % CALLERS.length;
    caller.say?.(CALLERS[this.words]);
    // The words above the street say it as well: the box only now and then.
    if (this.clock > (this.boxed ?? 0)) {
      this.boxed = this.clock + 90;
      G.ui?.notify?.('A witness is calling the police.', { seconds: 3 });
    }
    return true;
  }

  endCall({ caller }) {
    if (live(caller)) caller.play?.('idle', { loop: true });
  }

  tickCalls(dt) {
    for (let i = this.calls.length - 1; i >= 0; i--) {
      const c = this.calls[i];
      const dead = !live(c.caller), stopped = dead || c.caller.health < c.health || c.caller.vehicle;
      if (!stopped && (c.left -= dt) > 0) continue;
      this.calls.splice(i, 1);
      if (!stopped) {
        this.endCall(c);
        this.recent.set(c.kind, this.clock + 8);
        const p = point(G.player);
        const visible = sight(c.caller.pos, p, 1.55, 1, CRIMES[c.kind][2]);
        const lost = this.searching, seen = this.lastSeen && { ...this.lastSeen };
        const old = this.level;
        this.offend(c.kind);
        if (!visible && this.level > old) {
          this.lastSeen = lost ? seen : c.at;
          this.searching = true;
        }
      }
    }
  }

  /** Got away: whoever was looking gives up and goes back to work. */
  shake() {
    const units = this.cars.splice(0);
    this.clean();
    for (const u of units) this.sendHome(u);
    G.ui?.notify?.('You lost the police.', { title: 'All clear', seconds: 4 });
  }

  /** A place on a road near `at`; with `unseen`, one the player's camera cannot see. */
  spot(at, min, max, slot, ahead = null, unseen = false) {
    const w = G.world;
    const near = w?.nearestRoad?.(at.x, at.z);
    if (!near) return null;
    const choices = [];
    const angle = slot * 2.39996;
    const carList = G.vehicles?.list ?? [];
    /** Room for a car along the road, with no parked one in the next few metres either. */
    const clear = (x, z, tx, tz) => {
      let free = true;
      G.vehicles?.around?.(x, z, 9, (c) => {
        const dx = c.x - x, dz = c.z - z;
        const turned = Math.abs(Math.sin(c.h) * tz - Math.cos(c.h) * tx);
        const half = c.hw + (c.hl - c.hw) * turned;
        if (Math.abs(dx * tx + dz * tz) < 8 && Math.abs(dx * tz - dz * tx) < half + 1) free = false;
      });
      return free;
    };
    for (let i = -4; i < 16; i++) {
      const a = angle + i * .79, r = min + (max - min) * .42;
      const n = i < 0 ? near : w.nearestRoad(at.x + Math.sin(a) * r, at.z + Math.cos(a) * r,
        (road) => !road.tunnel && !road.bridge && !road.round && road.cls !== 'service');
      if (!n || n.road.bridge || n.road.tunnel || n.road.round) continue;
      const s = n.s + (i < 0 ? (i % 2 ? -1 : 1) * (min + 4 + Math.floor((i + 4) / 2) * 9) : 0);
      if (s < 7 || s > n.road.length - 7) continue;
      const [cx, cz, tx, tz] = along(n.road, s);
      const dir = n.road.oneway ? 1 : (at.x - cx) * tx + (at.z - cz) * tz >= 0 ? 1 : -1;
      const lane = Math.min(1.6, n.road.width * .24) * dir;
      const shift = [lane, 0, -lane].find((v) => clear(cx - tz * v, cz + tx * v, tx, tz));
      if (shift === undefined) continue;
      const x = cx - tz * shift, z = cz + tx * shift;
      const d = distance({ x, z }, at);
      if (d < min || d > max || !inCity(x, z, 10)) continue;
      if ([SURF.building, SURF.rail].includes(w.surface(x, z))) continue;
      if (carList.some((v) => !v.gone && distance(v.pos, { x, z }) < 8)) continue;
      if (ahead && (x - at.x) * ahead.x + (z - at.z) * ahead.z < min * .55) continue;
      if (unseen && G.peds?.sees?.({ x, z })) continue;
      const score = (n.road === near.road ? 13 : 0) - Math.abs(d - (min + max) * .5) * .3 + Math.sin(a) * 3;
      choices.push({ x, z, y: w.height(x, z), heading: Math.atan2(tx * dir, tz * dir), score, s, road: n.road, dir });
    }
    choices.sort((a, b) => b.score - a.score);
    // The first from which the way there is not a tour of the town, as cars have to drive it; else the shortest.
    let best = null, least = Infinity;
    for (const q of choices.slice(0, 8)) {
      const legs = w.route(q.x, q.z, near.x, near.z, { heading: q.heading, oneway: true });
      if (!legs) continue;
      const way = legs.reduce((sum, l) => sum + Math.abs((l.end ?? (l.dir > 0 ? l.road.length : 0)) - (l.start ?? (l.dir > 0 ? 0 : l.road.length))), 0);
      if (way < distance(q, near) * 1.9) return q;
      if (way < least) [best, least] = [q, way];
    }
    return best;
  }

  spawnOfficer(p, road = false) {
    const ped = G.peds?.spawn?.('m_police', { x: p.x, z: p.z, heading: p.heading, name: 'Police officer' });
    if (!ped) return null;
    ped.lawOfficer = true;
    this.officers.push(ped);
    return ped;
  }

  dropPatrol() {
    if (!this.patrol) return;
    const { ped, car } = this.patrol;
    const i = this.officers.indexOf(ped);
    if (i >= 0) this.officers.splice(i, 1);
    if (ped && !ped.gone) ped.remove?.();
    removeCar(car);
    this.patrol = null;
  }

  patrolArea(at) {
    const dryDay = (G.sky?.night ?? 0) < .55 && !G.sky?.isRaining;
    const u = this.patrol;
    if (u && live(u.car ?? u.ped) && (!u.rider || dryDay && live(u.ped)) && distance((u.car ?? u.ped).pos, at) < 230) return;
    this.dropPatrol();
    if (!G.peds?.spawn || !G.vehicles?.spawn || this.clock < (this.patrolTime ?? 8)) return;
    this.patrolTime = this.clock + 35;
    const q = this.spot(at, 70, 150, 5, null, true);
    if (!q) return;
    const spec = (id) => G.vehicles.spec?.(id);
    const small = ['residential', 'living_street', 'unclassified', 'tertiary'].includes(q.road.cls);
    const rider = dryDay && (small && !q.road.link && spec('escooter') ? 'escooter' : spec('motor') ? 'motor' : null);
    if (!rider && q.road.width < 11) {
      const dx = Math.cos(q.heading) * (q.road.width * .5 - 1), dz = -Math.sin(q.heading) * (q.road.width * .5 - 1);
      const walk = { x: q.x - dx, z: q.z - dz, heading: q.heading };
      if (![SURF.building, SURF.rail, SURF.asphalt].includes(G.world.surface(walk.x, walk.z))) {
        const ped = this.spawnOfficer(walk);
        if (ped) {
          this.patrol = { ped };
          const dir = { x: Math.sin(q.heading), z: Math.cos(q.heading) };
          ped.walkTo?.(walk.x + dir.x * 20, walk.z + dir.z * 20, { run: false });
          return;
        }
      }
    }
    const car = G.vehicles.spawn(rider || 'lineo', { x: q.x, z: q.z, heading: q.heading, locked: true });
    car.asPolice();
    const ped = rider ? this.spawnOfficer(q, true) : null;
    const patrol = this.patrol = { car, ped, rider };
    if (!rider) return car.drive({ roam: true, speed: 10 });
    if (!ped?.enter) return this.dropPatrol();
    car.lawEmpty = true;
    const fail = () => { if (this.patrol === patrol) this.dropPatrol(); };
    Promise.resolve(ped.enter(car, 0)).then((entered) => {
      if (this.patrol !== patrol) return;
      if (entered === false || car.driver !== ped) return fail();
      car.lawEmpty = false;
      car.drive({ roam: true, speed: rider === 'escooter' ? 6 : 11 });
    }, fail);
  }

  dropUnit(u) {
    if (u.ped) {
      const i = this.officers.indexOf(u.ped);
      if (i >= 0) this.officers.splice(i, 1);
      u.ped.remove?.();
    }
    u.marker?.remove?.();
    removeCar(u.car);
  }

  /** Called off: the officer gets back in and the car drives away as traffic, until nobody looks. */
  sendHome(u) {
    if (!live(u.car)) return this.dropUnit(u);
    u.marker?.remove?.();
    u.marker = null;
    u.since = this.clock;
    u.car.siren = false;
    delete u.fire;
    this.homeward.push(u);
    const off = () => {
      if (!this.homeward.includes(u) || !live(u.car)) return;
      const i = this.officers.indexOf(u.ped);
      if (i >= 0) this.officers.splice(i, 1);
      u.ped?.remove?.();
      u.ped = null;
      u.car.lawEmpty = false;
      u.car.door?.('fl', false);
      u.car.drive({ roam: true, speed: 11 });
    };
    if (u.foot && live(u.ped)) Promise.resolve(u.ped.enter?.(u.car, 0)).then(off, off);
    else off();
  }

  tickHome() {
    for (let i = this.homeward.length - 1; i >= 0; i--) {
      const u = this.homeward[i];
      const away = this.clock - u.since;
      const d = distance(u.car.pos, G.player.pos);
      const shown = d < 220 && (G.peds?.sees?.(u.car.pos) ?? false) || u.ped && G.peds?.sees?.(u.ped.pos);
      if (live(u.car) && (away < 3 || shown && away < 60)) continue;
      this.homeward.splice(i, 1);
      this.dropUnit(u);
    }
  }

  unit(at) {
    let slot = 0;
    while (this.cars.some((u) => u.index === slot)) slot++;
    // Far off and never in the picture. If no road offers that now, the next try is a second away.
    const [min, max] = SPAWN;
    // A serious chase has cars before it, not only behind: they come from where he is heading for.
    const ride = G.player.vehicle;
    const fresh = this.level >= HOT && ride && !ride.aircraft && this.hidden < WARM && Math.abs(ride.speed) > 6;
    const way = fresh && { x: ride.vx / Math.abs(ride.speed), z: ride.vz / Math.abs(ride.speed) };
    const p = way && this.spot(ride.pos, min, max, slot + this.tries, way, true) || this.spot(at, min, max, slot + this.tries, null, true);
    this.tries = p ? 0 : this.tries + 1;
    if (!p || !G.vehicles?.spawn) return;
    const van = this.level >= 4 && !this.cars.some((u) => u.car.id === 'dobla');
    const car = G.vehicles.spawn(van ? 'dobla' : 'lineo', { ...p, locked: true });
    car.asPolice();
    // One of them comes without the paint: a dark saloon with a lamp on the roof.
    if (this.level >= 2 && slot % 3 === 1 && !van) {
      car.livery = 0;
      car.setColor('#15171a');
      car.plain = true;
    }
    car.siren = true;
    const unit = { car, ped: null, foot: false, phase: '', next: 0, index: slot };
    unit.marker = G.map?.blip?.({ x: p.x, z: p.z, follow: () => unit.foot && live(unit.ped) ? unit.ped.pos : car.pos,
      label: 'Police response', icon: 'police', color: '#2c64b1' });
    this.cars.push(unit);
  }

  dropBlocks() {
    for (const car of this.blocks.splice(0)) removeCar(car);
    this.strip?.mesh.removeFromParent();
    this.strip = null;
    this.blockTime = 0;
  }

  blockade(at, p) {
    const ride = p.vehicle;
    if (!ride || this.blocks.length || this.clock < this.blockTime) return;
    this.blockTime = this.clock + 12;
    const h = ride.heading + (ride.speed < -1 ? Math.PI : 0);
    const ahead = { x: Math.sin(h), z: Math.cos(h) };
    const q = this.spot(at, 90, 200, 4, ahead, true);
    if (!q || q.road.width < 4.5) return;
    const [x, z, tx, tz] = along(q.road, q.s);
    const heavy = this.level === 5;
    const count = heavy && q.road.width > 7 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const shift = count > 1 ? (i ? 1 : -1) * Math.min(2.9, q.road.width * .26) : 0;
      const car = G.vehicles.spawn(heavy ? 'dobla' : 'lineo', { x: x - tz * shift, z: z + tx * shift,
        heading: Math.atan2(tx, tz) + Math.PI / 2, locked: true });
      car.asPolice();
      car.siren = true;
      car.stop();
      this.blocks.push(car);
    }
    if (this.level >= 4) this.spikes(q, tx, tz, (at.x - x) * tx + (at.z - z) * tz > 0 ? 1 : -1);
  }
  /** A strip of nails across the lane, a car's length before the block. */
  spikes(q, tx, tz, dir) {
    const [x, z] = along(q.road, clamp(q.s + dir * 9, 3, q.road.length - 3));
    const T = G.THREE;
    const g = this.nailShape ??= new T.BoxGeometry(1, 0.05, 0.42);
    const m = this.nailPaint ??= new T.MeshStandardMaterial({ color: '#c9a227', roughness: 0.7 });
    const mesh = new T.Mesh(g, m);
    const wide = Math.min(6.5, q.road.width * 0.8);
    mesh.scale.x = wide;
    mesh.position.set(x, G.world.height(x, z) + 0.03, z);
    mesh.rotation.y = Math.atan2(tx, tz);
    G.scene?.add(mesh);
    this.strip = { mesh, x, z, tx, tz, wide };
  }
  tickStrip(v) {
    const s = this.strip;
    if (!s || !v || v.aircraft || !v.onGround || Math.abs(v.speed) < 3) return;
    const dx = v.pos.x - s.x, dz = v.pos.z - s.z;
    if (Math.abs(dx * s.tx + dz * s.tz) > v.length / 2 + 0.4 || Math.abs(dx * s.tz - dz * s.tx) > (s.wide + v.width) / 2 || Math.abs(v.pos.y - s.mesh.position.y) > 1) return;
    v.punctured ??= new Set();
    for (const w of v.wheels) if (w.front || v.bike) {
      if (v.punctured.has(w.name)) continue;
      v.punctured.add(w.name);
      G.emit('tyrePunctured', { vehicle: v, wheel: w.name });
    }
    G.audio?.play?.('empty', { at: v.pos });
    G.cam?.shake?.(.25, .3);
    s.mesh.removeFromParent();
    this.strip = null;
  }

  dropAir() {
    if (!this.air) return;
    const { light, cone, sound, look } = this.air;
    look?.dispose();
    light?.removeFromParent();
    light?.target.removeFromParent();
    cone?.removeFromParent();
    cone?.geometry.dispose();
    cone?.material.dispose();
    sound?.stop?.();
    this.air = null;
  }

  airSupport(at, dt) {
    const T = G.THREE;
    if (!this.air) {
      const aim = new T.Vector3(at.x, at.y ?? G.world.height(at.x, at.z), at.z);
      const above = aim.clone().add(new T.Vector3(8, 45, 0));
      this.air = { aim, at: above };
      if (G.scene) {
        const light = new T.SpotLight(0xfff5d4, 3600, 95, .21, .42, 1.5);
        const cone = new T.Mesh(new T.ConeGeometry(1, 1, 40, 1, true), new T.ShaderMaterial({
          uniforms: { strength: { value: .08 } },
          vertexShader: `
            varying vec3 n;
            varying vec3 eye;
            varying float h;
            void main() {
              vec4 p = modelViewMatrix * vec4(position, 1.0);
              n = normalMatrix * normal;
              eye = -p.xyz;
              h = position.y + 0.5;
              gl_Position = projectionMatrix * p;
            }`,
          fragmentShader: `
            uniform float strength;
            varying vec3 n;
            varying vec3 eye;
            varying float h;
            void main() {
              float facing = abs(dot(normalize(n), normalize(eye)));
              float axial = smoothstep(0.0, 0.22, h) * (1.0 - 0.55 * smoothstep(0.7, 1.0, h));
              float alpha = smoothstep(0.03, 0.83, facing) * axial * strength;
              gl_FragColor = vec4(1.0, 0.94, 0.79, alpha);
            }`,
          transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
        }));
        this.air.light = light;
        this.air.look = new HeliLook('police');
        this.air.cone = cone;
        G.scene.add(light, light.target, cone);
      }
      this.air.sound = G.audio?.play?.('helicopter', { at: above, loop: true, volume: .65 });
    }
    const { aim, at: above, light, cone } = this.air;
    const t = this.clock;
    const scan = this.searching ? Math.min(32, this.radius * .47) : 6;
    const x = at.x + Math.sin(t * .58) * scan, z = at.z + Math.cos(t * .42) * scan;
    aim.lerp(new T.Vector3(x, G.world.height(x, z) + .18, z), 1 - Math.exp(-1.6 * dt));
    const { x: ox, z: oz } = above;
    above.set(aim.x + Math.sin(t * .35) * 18, aim.y + 46, aim.z + Math.cos(t * .35) * 18);
    this.flyAir(ox, oz, dt);
    if (light) {
      light.position.copy(above);
      light.target.position.copy(aim);
      cone.position.copy(above).lerp(aim, .5);
      const len = above.distanceTo(aim);
      cone.scale.set(len * .205, len, len * .205);
      cone.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), above.clone().sub(aim).normalize());
      // From within the beam is no veil over the whole picture.
      const eye = G.camera.position.clone().sub(above);
      const way = aim.clone().sub(above).normalize();
      const deep = eye.dot(way);
      const out = clamp((eye.addScaledVector(way, -deep).length() - deep * .14) / 5, .12, 1);
      cone.material.uniforms.strength.value = (.03 + .085 * (G.sky?.night ?? 0)) * out;
    }
  }

  /** The machine itself, nose along its way, leaning into the turn. */
  flyAir(ox, oz, dt) {
    const { look, at } = this.air;
    if (!look) return;
    const a = this.air;
    const vx = (at.x - ox) / Math.max(dt, 1e-3), vz = (at.z - oz) / Math.max(dt, 1e-3);
    const speed = Math.hypot(vx, vz);
    if (speed > 1) a.h = (a.h ?? Math.atan2(vx, vz)) + Math.atan2(Math.sin(Math.atan2(vx, vz) - (a.h ?? 0)), Math.cos(Math.atan2(vx, vz) - (a.h ?? 0))) * (1 - Math.exp(-2.5 * dt));
    const m = look.group.matrix;
    m.makeRotationFromEuler(a.eul ??= new G.THREE.Euler(0, 0, 0, 'YXZ').set(Math.min(.2, speed * .008), a.h ?? 0, -.12, 'YXZ'));
    a.eul.set(Math.min(.2, speed * .008), a.h ?? 0, -.12, 'YXZ');
    // The lamp hangs under the nose: the body is above it.
    m.setPosition(at.x, at.y + .3, at.z);
    look.group.matrixWorldNeedsUpdate = true;
    look.turn(this.clock * 27, 1);
  }

  /** A chase must not end in a knot at the first corner: they back out, slip past each other, and one that cannot is replaced out of sight. */
  unknot(u, p, dt) {
    const { car } = u;
    if (u.foot || !car.pilot || car.pilot.reverse || !['pursue', 'search', 'part'].includes(u.phase) || Math.abs(car.speed) > .8) {
      if (Math.abs(car.speed) > 4) u.knots = 0;
      u.still = 0;
      return false;
    }
    u.still = (u.still ?? 0) + dt;
    if (u.still < 1.5) return false;
    car.slip = G.time + 4;
    if (u.still < 2.4) return false;
    u.still = .6;
    u.knots = (u.knots ?? 0) + 1;
    car.pilot.backUp?.(true);
    if (u.knots < 4 || distance(car.pos, point(p)) < 32 || G.peds?.sees?.(car.pos)) return false;
    this.dispatch = Math.min(this.dispatch, this.clock + .4);
    this.tries++;
    return true;
  }

  stepUnit(u, p, at, seen) {
    const { car } = u;
    const here = point(p), ride = p.vehicle;
    const d = distance(car.pos, here);
    const ownSight = seen && sight(car.pos, here, 1.1, ride ? .75 : 1.18, 65);
    const slow = Math.abs(ride?.speed ?? p.speed ?? 0) < 1.25;
    // Somebody standing in a park or a yard: no nearer than this by car, the rest is on foot.
    u.least = seen && !ride && slow ? Math.min(u.least ?? Infinity, d) : null;
    const nearest = u.least !== null && d < 48 && (d > u.least + .4 || Math.abs(car.speed) < 1);
    const stopping = slow && (nearest || d < (ride ? 12 : 14)) && (!ride || u.index === 0 || this.level === 1);
    const cover = this.level >= 4 && car.id === 'dobla' && d > 8 && d < 24;
    // Held up in traffic or by a kerb: the last stretch is quicker on foot.
    u.held = Math.abs(car.speed) < .8 ? u.held ?? this.clock : null;
    if (u.spin) return this.swinging(u, this.dt);
    if (u.part && !u.foot) return;
    const jammed = u.held !== null && this.clock - u.held > 4 && d < 75 && slow;
    if (!u.foot && G.peds && this.clock > (u.shaken ?? 0) && Math.abs(car.speed) < 3.1 && (ownSight && (stopping || cover) || jammed)) {
      const exit = car.point(car.width / 2 + .65, 0, .4);
      u.ped = this.spawnOfficer({ x: exit.x, z: exit.z, heading: car.heading });
      if (u.ped) {
        u.foot = true;
        u.next = u.tyreTries = u.ran = u.puffed = 0;
        car.lawEmpty = true;
        car.stop();
        car.door?.('fl', true);
        u.ped.say?.('Police! Stop right there.');
      }
    }
    if (u.foot && !live(u.ped)) {
      // He stays where he fell; the car goes on with another at the wheel.
      car.lawEmpty = u.foot = u.boarding = false;
      u.shaken = this.clock + 12;
      u.ped = null;
      // Those left far behind are cleared away.
      for (const q of this.officers.filter((o) => !live(o) && !(distance(o.pos, G.player.pos) < 80))) {
        this.officers.splice(this.officers.indexOf(q), 1);
        q.remove?.();
      }
      u.phase = '';
      u.next = 0;
      car.door?.('fl', false);
    }
    if (u.foot) {
      if (this.clock < u.next) return;
      u.next = this.clock + .55;
      const q = u.ped;
      const space = distance(q.pos, here);
      const canSee = seen && sight(q.pos, here, 1.5, ride ? .7 : 1.15, 42);
      if (this.level >= 4 && canSee && !this.peace(p) && space > 5 && this.clock > Math.max(u.fire ?? 0, this.volley ?? 0) && !slow) {
        q.lookAt?.(p);
        const tyre = ride && (u.tyreTries ?? 0) < 3 && (ride.punctured?.size ?? 0) < 2;
        if (tyre) u.tyreTries = (u.tyreTries ?? 0) + 1;
        G.combat?.officerShot?.(q, tyre ? ride : p, !!tyre);
        u.fire = this.clock + 2.4;
        // One at a time, however many there are.
        this.volley = this.clock + (ride && Math.abs(ride.speed) > 8 && this.level < 5 ? 2.2 : 1.1);
      } else if (this.clock < (u.puffed ?? 0)) q.lookAt?.(p);
      else if (!canSee || space > 2) {
        q.walkTo?.(at.x, at.z, { run: true, speed: officerPace(this.level), straight: 50 });
        // Only a long run after somebody takes his breath away, not the last steps to one who waits.
        const [run, rest] = breath(this.level);
        u.ran = slow || space < 3 ? 0 : (u.ran ?? 0) + .55;
        if (u.ran > run) {
          u.ran = 0;
          u.puffed = this.clock + rest;
          q.walkTo?.(q.pos.x, q.pos.z, { run: false });
          q.say?.('Stop… I said stop…');
        }
      }
      if ((ride && Math.abs(ride.speed) > 5 || !seen) && (space > 34 || d > 39) && !u.boarding) {
        const finish = () => {
          if (!this.cars.includes(u) || u.ped !== q || !live(q)) return;
          q.remove?.();
          const i = this.officers.indexOf(q);
          if (i >= 0) this.officers.splice(i, 1);
          u.foot = u.boarding = false;
          u.ped = null;
          u.phase = '';
          car.lawEmpty = false;
          car.door?.('fl', false);
        };
        u.boarding = true;
        Promise.resolve(q.enter?.(car, 0)).then(finish, () => { u.boarding = false; });
      }
      return;
    }
    // Nobody on a search stands about: from a street that is finished or shut on to another one.
    if (u.phase === 'search' && Math.abs(car.speed) < 1.2) {
      if ((u.idle = (u.idle ?? this.clock)) < this.clock - 1.8) {
        u.idle = null;
        u.next = 0;
        u.turn = (u.turn ?? 0) + 2.3;
      }
    } else u.idle = null;
    let phase = seen ? 'pursue' : 'search';
    if (seen && !ride && (d < 8 && Math.abs(car.speed) < 3 || nearest && ownSight)) phase = 'hold';
    if (seen && ride && slow && d < 13 && this.level >= 2 && u.index > 0) phase = 'box';
    if (phase === u.phase && this.clock < u.next) return;
    const changed = phase !== u.phase;
    u.phase = phase;
    if (phase !== 'search') u.turn = 0;
    u.next = this.clock + (phase === 'search' ? 5.7 : phase === 'box' ? 1.15 : 2.8);
    if (phase === 'hold') car.stop();
    else if (phase === 'search') {
      const pace = searchSpeed(this.level, distance(car.pos, at));
      if (changed) car.drive({ to: at, style: 'fast', speed: pace });
      else {
        const a = this.clock * .39 + u.index * 2.4 + (u.turn ?? 0);
        const r = this.radius * .76;
        const open = (q) => !q.shut && !q.tunnel && q.length > 25;
        let n = null;
        for (let k = 0; k < 5 && !(n && distance(n, car.pos) > 25); k++) n = G.world.nearestRoad(at.x + Math.sin(a + k) * r, at.z + Math.cos(a + k) * r, open) ?? n;
        car.drive({ to: n ?? at, style: 'fast', speed: Math.min(this.level >= HOT ? 16 : 13, pace) });
      }
    } else if (phase === 'box') {
      const sign = u.index % 2 ? 1 : -1;
      const end = ride.point(sign * 2.1, 0, sign * (ride.length + .6));
      car.drive({ to: end, style: 'chase', speed: 6 });
    } else if (changed || !car.pilot || car.pilot.target !== p || u.level !== this.level) {
      u.level = this.level;
      car.drive({ target: p, style: 'chase', speed: chaseSpeed(this.level) });
    }
  }

  enforce(p, at) {
    const v = p.vehicle;
    if (v?.aircraft) this.traffic = null;
    else if (v && G.world?.nearestRoad) {
      const n = G.world.nearestRoad(at.x, at.z);
      const prev = this.traffic;
      this.traffic = n && { n, at: { x: at.x, z: at.z }, v };
      if (n && n.d <= n.road.width * .55 && Math.abs(v.speed) > (LIMIT[n.road.cls] ?? 10) + 5) this.report('speed');
      if (prev?.v === v && Math.abs(v.speed) > 3 && G.world.signalAt?.size) {
        const r = prev.n.road;
        const end = (at.x - prev.at.x) * prev.n.tx + (at.z - prev.at.z) * prev.n.tz > 0;
        const line = end ? r.length - 5 : 5;
        const behind = end ? prev.n.s < line && prev.n.s > line - 12 : prev.n.s > line && prev.n.s < line + 12;
        const [x, z, tx, tz] = along(r, clamp(line, 0, r.length));
        const front = ((at.x - x) * tx + (at.z - z) * tz) * (end ? 1 : -1);
        const lateral = Math.abs((at.x - x) * tz - (at.z - z) * tx);
        if (r.length > 12 && behind && front >= 0 && lateral < r.width * .58 &&
            ['red', 'ready'].includes(signalState(r.id, end ? r.b : r.a))) this.report('red');
      }
    } else {
      this.traffic = null;
      const weapon = G.combat?.weapon;
      // A gun in the hand is one thing, a gun pointed at somebody another.
      if ((weapon === 'pistol' || weapon === 'shotgun') && (G.cam?.aiming || G.time < (p.raised ?? 0))) this.report('weapon');
      const yard = G.places?.warehouse, gate = G.places?.factory_gate;
      const zone = G.world?.restricted?.find?.((b) => inBox(at.x, at.z, b));
      const surface = G.world.surface?.(at.x, at.z);
      const serviceYard = yard && gate && distance(at, yard) < 12 && distance(at, gate) > 14 &&
        [SURF.yard, SURF.apron, SURF.concrete].includes(surface);
      if ((zone || serviceYard) && !G.missions?.active) this.report('trespass');
    }
  }

  release(b) {
    if (this.booking !== b) return;
    this.booking = null;
    b.player.control?.(true);
  }

  async book(p) {
    const b = { player: p, epoch: this.epoch };
    this.booking = b;
    const same = () => b.epoch === this.epoch && G.player === p;
    const valid = () => this.booking === b && same();
    const { level } = this;
    const amount = fineFor(level, G.econ?.balance ?? 0);
    try {
      if (p.vehicle) p.exit?.();
      this.toldArrest?.remove();
      this.toldArrest = null;
      p.control?.(false);
      p.play?.('hands_up', { loop: true });
      G.ui?.subtitle?.('Police officer', 'Hands where I can see them. We’ll talk at the station.', 3);
      const screen = G.menu?.busted ?? G.ui?.busted;
      if (screen) await screen();
      if (!valid()) return;
      await G.ui?.fade?.(true, .65);
      if (!valid()) {
        G.ui?.fade?.(false, .3);
        return;
      }
      p.crouching = false;
      p.play?.('idle');
      const station = G.places?.police;
      if (station) p.teleport?.(station.x, station.z, station.heading);
      const taken = Object.keys(G.combat?.weapons ?? {}).filter((id) => confiscated(level, id));
      for (const id of taken) G.combat.take(id);
      G.combat?.select?.('fists');
      if (amount > 0) G.econ?.spend?.(amount, 'Police fine');
      this.clean();
      // Before the news: a mission that starts over takes the controls for itself.
      this.release(b);
      G.emit('arrested', { fine: amount, paid: amount, unpaid: 0 });
      await G.ui?.fade?.(false, .75);
      if (!same()) return;
      G.ui?.notify?.(`Fine: ${money(amount)}.${taken.length ? ' Your firearms were confiscated.' : ''}`, { title: 'Released', seconds: 6 });
      G.ui?.subtitle?.('Duty officer', 'The çay is free. Try to make that the only reason you come back.', 5);
      G.audio?.play?.('tea_glass', { at: p.pos });
    } finally {
      this.release(b);
    }
  }

  update(dt) {
    this.clock += dt;
    const p = G.player;
    if (!live(p) || this.booking || !G.world) return;
    const at = point(p);
    this.tickCalls(dt);
    this.scan -= dt;
    if (this.scan <= 0) {
      this.scan = .15;
      this.enforce(p, at);
      const outfit = G.state?.chars?.[p.id ?? G.state?.char]?.outfit;
      if (this.outfit != null && outfit !== this.outfit) this.disguise('clothes', 8);
      this.outfit = outfit;
    }
    this.tickHome();
    if (!this.level) {
      this.heat = Math.max(0, this.heat - FORGET * dt);
      this.patrolArea(at);
      return;
    }
    this.lastSeen ??= { x: at.x, z: at.z };
    if (this.level === 5 || this.level > 2 && p.vehicle?.aircraft) this.airSupport(this.searching ? this.lastSeen : at, dt);
    const seen = this.seen(at);
    this.radio(p, seen ? at : this.lastSeen, seen);
    if (seen) {
      this.mark(at);
      this.guessed = null;
      if (p.vehicle) this.lastWay = { x: p.vehicle.vx, z: p.vehicle.vz };
      // A glimpse does not start the count of the callers anew.
      if ((this.inView = (this.inView ?? 0) + dt) > 6) this.tips = 0;
    } else {
      this.inView = 0;
      this.tip(p, at);
      this.mislead(at);
      this.searching = true;
      this.hidden += dt * (p.resting ? 1.6 : hidingPace(distance(at, this.lastSeen)));
      this.radius = Math.min(125, 24 + this.hidden * 3.1);
      this.evading = this.hidden >= 1.8;
      this.losing = this.evading ? clamp((this.hidden + this.bonus) / (dropAfter(this.level) * policeOf(G.settings).cool), 0, 1) : 0;
      if (this.losing >= 1) {
        if (this.level === 1) return this.shake();
        // One star at a time; the search goes on for the rest.
        this.set(this.level - 1);
        this.hidden = this.losing = this.bonus = 0;
      }
    }
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const u = this.cars[i];
      if (!live(u.car)) { this.cars.splice(i, 1); this.dropUnit(u); }
      // One that gets no nearer for a while (a knot of traffic, the wrong side of a barrier) hands over to a colleague.
      else if (!u.foot && this.lastSeen) {
        const d = distance(u.car.pos, this.lastSeen);
        if (!(d > (u.best ?? Infinity) - 6)) [u.best, u.bestAt] = [d, this.clock];
        // In a serious chase one that was left far behind is out of it at once.
        const out = this.level >= HOT && distance(u.car.pos, at) > 260 && this.hidden < WARM ? 2.5 : 9;
        if (d < 70 && out > 5 || this.clock - u.bestAt < out || G.peds?.sees?.(u.car.pos)) continue;
        this.cars.splice(i, 1);
        this.dropUnit(u);
        this.tries++;
        this.dispatch = Math.min(this.dispatch, this.clock + .5);
      }
    }
    if (this.cars.length < carsFor(this.level) && this.clock >= this.dispatch && (!this.evading || this.hidden < reinforce(this.level) || distance(at, this.lastSeen) < 24)) {
      this.dispatch = this.clock + (this.cars.length ? CALLOUT[1] : 2);
      this.unit(this.lastSeen);
    }
    if (seen && this.level >= 3 && !p.vehicle?.aircraft) this.blockade(at, p);
    this.tickStrip(p.vehicle);
    if (this.blocks.length && this.blocks.every((v) => distance(v.pos, this.lastSeen) > 200 || !live(v))) this.dropBlocks();
    for (let i = this.cars.length - 1; i >= 0; i--) if (this.unknot(this.cars[i], p, dt)) this.dropUnit(this.cars.splice(i, 1)[0]);
    this.dt = dt;
    this.parts(p, at, seen, dt);
    const goal = seen ? this.lastSeen : this.guess(p) ?? this.lastSeen;
    for (const u of this.cars) this.stepUnit(u, p, goal, seen);
    const near = this.officers.some((q) => live(q) && !q.vehicle && sight(q.pos, at, 1.5, .9, p.vehicle ? 5 : 3.2));
    const carNear = this.cars.some(({ car }) => sight(car.pos, at, 1, .9, 9.5));
    if (seen && (near || carNear) && !this.warned) {
      this.warned = this.clock || .001;
      G.ui?.subtitle?.('Police', this.level === 1 ? 'Pull over and stay where you are.' : 'Stop! Hands where we can see them.', 3);
      G.ui?.help?.('Stop and surrender, or get out of sight.', 4);
    }
    const riding = !!p.vehicle;
    const close = p.enabled !== false && seen && !(this.truce > this.clock) && (near || carNear && (!G.peds || riding)) && !G.input?.down?.('attack');
    this.comply = arrestTick(this.comply, close, Math.abs(p.vehicle?.speed ?? p.speed ?? 0), dt);
    const share = this.comply / arrestSeconds(riding);
    if (share > .1) {
      this.toldArrest ??= G.ui?.bar?.('Arrest');
      this.toldArrest?.set(share);
      G.ui?.help?.(riding ? 'Drive off to get away, or stay and be arrested.' : 'Run to get away, or stay and be arrested.', .3);
    } else if (this.toldArrest) {
      this.toldArrest.remove();
      this.toldArrest = null;
    }
    if (share >= 1) this.book(p).catch((error) => console.error('Police booking', error));
  }
}
