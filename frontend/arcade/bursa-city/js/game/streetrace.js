/** The driver beside you at the red light revs his engine: sound the horn, and it is a race for money. Rules in stuntrules.js. */
import { G, clamp, damp, money, pick, rnd } from '../core/g.js';
import { signalState } from '../world/dressing.js';
import { along } from '../world/data.js';
import { inCity } from '../world/bounds.js';
import { gates, rivalPace, stakeFor, verdict } from './stuntrules.js';

const FAST = /saloon|hatchback|sport|estate|motor/;
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const ASK = ['Hey, does that thing go?', 'To the end of the road? For money?', 'Nice paint. Does it move?', 'Green means go, abi.', 'My cousin tuned mine. Yours?'];
const LOST = ['Tuned by my cousin, abi. Come again.', 'Buy new plugs with what is left!', 'Next time bring a car.'];
const WON = ['All right, all right. Take it.', 'My clutch! It was my clutch!', 'Again next week. Same light.'];

export class StreetRace {
  constructor() {
    this.offer = this.race = null;
    this.rest = 25;
    this.waited = 0;
    this.asked = null;
    for (const type of ['load', 'newGame', 'death', 'arrested', 'missionStart', 'jobStart', 'switchChar', 'exitVehicle']) G.on(type, () => this.stop(type === 'exitVehicle' && this.race ? 'You got out. The stake is gone.' : ''));
  }
  /** The prompt line belongs to the challenge while it stands. */
  get hint() {
    return !!this.offer;
  }

  // ---- the challenge ------------------------------------------------------------------------------------------------
  /** The light the player waits at, or null. */
  light(v) {
    const n = G.world.nearestRoad(v.pos.x, v.pos.z);
    if (!n || n.d > n.road.width / 2 + 1) return null;
    const dir = Math.sin(v.heading) * n.tx + Math.cos(v.heading) * n.tz > 0 ? 1 : -1;
    const node = dir > 0 ? n.road.b : n.road.a;
    const left = dir > 0 ? n.road.length - n.s : n.s;
    const state = signalState(n.road.id, node);
    return state && left < 40 ? { node, state, left, key: `${n.road.id}:${node}` } : null;
  }
  look(dt) {
    const p = G.player, v = p.vehicle;
    const ready = p.free && v?.driver === p && !v.police && FAST.test(v.spec.class) && Math.abs(v.speed) < 1 && !G.missions.active && !G.activities.active && !G.police.level && !G.transit.ride && !G.shops.active && !G.fares.on && !G.dares.on;
    if (!ready) return (this.waited = 0);
    if ((this.waited += dt) < 0.7 || G.frame % 12) return;
    const light = this.light(v);
    if (!light || light.state === 'green' || light.state === 'amber') return;
    const stake = stakeFor(G.econ.balance);
    if (!stake || this.asked === light.key + Math.floor(G.time / 45)) return;
    const s = Math.sin(v.heading), c = Math.cos(v.heading);
    let best = null;
    for (const o of G.traffic.cars) {
      const a = o.ambient;
      const d = flat(o.pos, v.pos);
      if (d > 20 || !FAST.test(o.spec.class) || o.bike !== v.bike || a.kind || a.incident || a.park || o.siren || Math.abs(o.speed) > 1 || Math.sin(o.heading) * s + Math.cos(o.heading) * c < 0.8) continue;
      if (!best || d < best.d) best = { o, d };
    }
    if (!best) return;
    this.asked = light.key + Math.floor(G.time / 45);
    if (Math.random() > 0.75) return;
    const { o } = best;
    this.offer = { v: o, stake, since: G.time, key: light.key, from: { x: v.pos.x, z: v.pos.z } };
    o.ambient.next = Infinity;
    if (o.driver) {
      o.driver.lookAt?.(p);
      o.driver.name = 'Driver';
      o.driver.say?.(pick(ASK), 3);
    } else G.ui.subtitle('Driver', pick(ASK), 3);
  }
  /** Three stabs at the throttle, a pause, and again; the car rocks with it. */
  rev(v) {
    const t = ((G.time - (this.offer?.since ?? this.race?.since ?? 0)) * 1.7) % 4;
    const on = t < 2.6 && t % 0.86 < 0.4;
    v.engine.rpm = damp(v.engine.rpm, on ? 0.82 : 0.2, on ? 9 : 4, G.dt);
    v.engine.load = damp(v.engine.load, on ? 0.9 : 0.1, 9, G.dt);
    if (on) v.sp.rv += 0.9 * G.dt;
  }

  // ---- the race -----------------------------------------------------------------------------------------------------
  /** A way of some 700 to 1300 m from here, on streets one can race in. */
  course(v) {
    const w = G.world;
    let spare = null;
    for (let i = 0; i < 40; i++) {
      const a = v.heading + rnd(-1, 1) * (0.4 + i * 0.03);
      const r = rnd(480, 860);
      const at = w.nearestRoad(v.pos.x + Math.sin(a) * r, v.pos.z + Math.cos(a) * r, (q) => !q.shut && !q.link && !q.round && !q.tunnel && q.length > 60 && /trunk|primary|secondary|tertiary/.test(q.cls));
      if (!at) continue;
      const [x, z] = along(at.road, clamp(at.s, 20, at.road.length - 20));
      if (!inCity(x, z, 40)) continue;
      const way = w.routePoints(v.pos.x, v.pos.z, x, z, { heading: v.heading });
      if (!way || way.length < 3) continue;
      let long = 0;
      for (let k = 1; k < way.length; k++) long += Math.hypot(way[k][0] - way[k - 1][0], way[k][1] - way[k - 1][1]);
      if (long > 620 && long < 1400) return { way, long };
      if (long > 400 && long < 2000) spare = { way, long };
    }
    return spare;
  }
  accept() {
    const { v: him, stake } = this.offer;
    const me = G.player.vehicle;
    const course = this.course(me);
    this.offer = null;
    if (!course || him.gone || !him.pilot || !G.econ.spend(stake, 'Street race stake')) return void G.ui.notify('The light changed. Another time.', { title: 'Street race' });
    const list = gates(course.way);
    this.race = {
      him, me, stake, list, long: course.long, count: 3.4, since: G.time, mine: 0, his: 0, at: { x: me.pos.x, z: me.pos.z }, said: 0, stuck: 0,
      base: clamp(Math.min(him.spec.top * 0.42, me.spec.top * 0.4), me.bike ? 11 : 13, 19),
    };
    const a = him.ambient;
    Object.assign(a, { incident: null, park: false, next: Infinity, panicUntil: 0, racing: true });
    G.audio?.ui?.('ok');
    G.ui.banner('Street race', `${(course.long / 1000).toFixed(1)} km · ${money(stake)} each`);
    G.emit('streetRace', { stake });
    this.show();
  }
  show() {
    const r = this.race;
    r.mark?.remove();
    const q = r.list[r.mine];
    if (!q) return;
    r.mark = G.marker({ x: q.x, z: q.z, r: 6, color: '#efae63' });
    G.map.route(q.x, q.z);
    r.ours = G.state.waypoint;
    // The rival goes on by himself; an arrow keeps him in sight.
    r.arrow ??= G.pointer(r.him, '#e2574c', 0.8);
  }
  progress(car, n) {
    const { list } = this.race;
    return n >= list.length ? 1e6 : n * 170 + 170 - Math.min(170, flat(car.pos, list[n]));
  }
  run(dt) {
    const r = this.race;
    const { him, me, list } = r;
    if (G.player.vehicle !== me) return this.stop('You got out. The stake is gone.');
    if (him.gone || !him.ambient || him.wrecked) return this.finish('won');
    const a = him.ambient;
    if (r.count > 0) {
      r.count -= dt;
      this.rev(him);
      him.pilot.pauseUntil = G.time + 0.2;
      const n = Math.ceil(r.count);
      if (n !== r.said && n <= 3 && n > 0) {
        r.said = n;
        G.ui.objective(`${n}`);
        G.audio?.ui?.('move');
      }
      if (verdict({ count: r.count, moved: flat(me.pos, r.at) }) === 'jumped') {
        G.econ.add(r.stake, 'Street race stake back');
        return this.stop('Too early. He laughs, and you get your stake back.');
      }
      if (r.count <= 0) {
        G.audio?.ui?.('ok');
        him.pilot.pauseUntil = 0;
        him.drive({ to: list.at(-1), style: 'fast', speed: r.base });
      }
      return;
    }
    // Knocks are part of it: nobody gets out to argue.
    a.incident = null;
    a.next = Infinity;
    him.blink = 0;
    if (!him.pilot) return this.finish('won');
    if (him.pilot.pauseUntil > G.time) him.pilot.pauseUntil = 0;
    while (r.his < list.length && flat(him.pos, list[r.his]) < 16) r.his++;
    if (r.mine < list.length && flat(me.pos, list[r.mine]) < 11) {
      r.mine++;
      if (r.mine < list.length) {
        G.audio?.ui?.('ok');
        this.show();
      }
    }
    const lead = this.progress(him, r.his) - this.progress(me, r.mine);
    him.pilot.max = rivalPace(r.base, clamp(lead, -400, 400));
    if (him.arrived) r.his = list.length;
    r.stuck = Math.abs(him.speed) < 1 ? r.stuck + dt : 0;
    if (r.stuck > 6) {
      r.stuck = 0;
      him.drive({ to: list.at(-1), style: 'fast', speed: r.base });
    }
    if (G.frame % 10 === 0) G.ui.objective(`Checkpoint ${Math.min(r.mine + 1, list.length)}/${list.length} · ${lead > 4 ? `${Math.round(Math.min(lead, 999))} m behind` : lead < -4 ? `${Math.round(Math.min(-lead, 999))} m ahead` : 'side by side'}`);
    const end = verdict({ count: 0, me: r.mine, him: r.his, last: list.length, crashed: me.wrecked || me.burning });
    if (end) this.finish(end);
    else if (Math.min(flat(me.pos, him.pos), 1e9) > 420 && lead < 0) this.finish('won');
  }
  finish(end) {
    const { stake, him } = this.race;
    if (end === 'won') {
      G.econ.add(stake * 2, 'Street race');
      G.ui.banner('First!', `+${money(stake * 2)}`);
      G.audio?.ui?.('win');
      G.state.flags.races = (G.state.flags.races ?? 0) + 1;
    } else {
      G.ui.banner('Beaten to it', `The ${money(stake)} are his.`);
      G.audio?.ui?.('lose');
    }
    if (flat(him.pos, G.player.pos) < 40) (him.driver?.say ? him.driver.say(pick(end === 'won' ? WON : LOST), 3) : G.ui.subtitle('Driver', pick(end === 'won' ? WON : LOST), 3));
    this.stop('');
    G.emit('streetRaceEnd', { won: end === 'won' });
  }
  stop(text) {
    const r = this.race;
    const v = r?.him ?? this.offer?.v;
    this.race = this.offer = null;
    this.rest = 90;
    this.waited = 0;
    if (v?.ambient && !v.gone) {
      v.ambient.racing = false;
      v.ambient.next = G.time + 15;
      if (r) G.traffic.resume(v);
    }
    if (!r) return;
    r.mark?.remove();
    r.arrow?.remove();
    const now = G.state?.waypoint;
    if (now && r.ours && now.x === r.ours.x && now.z === r.ours.z) G.map.clearRoute();
    G.ui.objective('');
    if (text) G.ui.notify(text, { title: 'Street race', seconds: 4 });
  }

  update(dt) {
    if (G.mode !== 'play') return;
    if (this.race) return this.run(dt);
    if (this.rest > 0) return void (this.rest -= dt);
    if (!this.offer) return this.look(dt);
    const o = this.offer;
    const me = G.player.vehicle;
    if (!me || o.v.gone || !o.v.ambient || o.v.ambient.incident || G.police.level || flat(me.pos, o.from) > 9 || flat(me.pos, o.v.pos) > 32 || G.time - o.since > 24) {
      G.ui.prompt(null);
      return this.stop('');
    }
    if (Math.abs(o.v.speed) < 1) this.rev(o.v);
    if (G.frame % 8 === 0) G.ui.prompt(G.input.label('horn'), `Race him for ${money(o.stake)}`, 'horn');
    if (G.input.hit('horn')) {
      G.ui.prompt(null);
      this.accept();
    }
  }
}
export const installStreetRace = () => (G.race = new StreetRace());
