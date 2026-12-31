/**
 * What the drivers of the traffic do besides driving: they leave the car in the second row with the hazards on and run
 * into a shop, the minibus stops for whoever waves, and after a bump each reacts by his temper: one shouts, one takes
 * pictures for the insurance, one only wants to get away. The rules of the road are in veh/pilot.js, tempers in veh/flow.js.
 */
import { G, clamp, dist2, hash, pick, rnd } from '../core/g.js';
import { address } from '../data/street-lines.js';
import { ROAD } from '../data/road-lines.js';
import { temperOf } from '../veh/flow.js';
import { RANK } from '../veh/lanes.js';
import { open } from '../char/streetlife.js';
import { SURF } from '../world/data.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const said = [];
function fresh(kind) {
  const list = ROAD[kind];
  let line = pick(list);
  for (let i = 0; i < 5 && said.includes(line); i++) line = pick(list);
  said.push(line);
  if (said.length > 24) said.shift();
  return line;
}
const say = (ped, kind) => ped.say(address(fresh(kind), G.player.id === 'defne'));
const lost = (p) => !p || p.gone || p.health <= 0;
const fit = (p) => p && !p.gone && p.health > 0 && !p.fear && p.state === 'foot';

export class Manners {
  constructor(traffic) {
    this.traffic = traffic;
    this.tasks = new Set();
    this.wait = 3;
    this.next = { errand: 6, hail: 4, row: 0 };
    this.off = [
      G.on('enterVehicle', ({ vehicle, by }) => {
        if (by === G.player) for (const t of this.tasks) if (t.v === vehicle) this.stolen(t);
      }),
    ];
  }

  begin(v, task) {
    const a = v.ambient;
    if (!a || a.task) return null;
    Object.assign(task, { v, since: G.time });
    a.task = task;
    this.tasks.add(task);
    return task;
  }
  /** The car goes on as it was; whoever is still in the street stays there. */
  end(t, go = true) {
    this.tasks.delete(t);
    const { v } = t;
    if (v.ambient?.task === t) v.ambient.task = null;
    for (const p of [t.ped, t.waits]) if (p && !p.gone && !p.vehicle) {
      p.task = null;
      if (p.invisible) p.remove();
      else {
        p.seated = null;
        G.peds.join(p);
      }
    }
    if (!go || v.gone || v.wrecked || !v.ambient) return;
    v.ambient.blink = false;
    v.blink = 0;
    if (v.pilot) {
      v.pilot.pauseUntil = 0;
      v.pilot.max = t.max ?? null;
      v.pilot.wantShift = 0;
    } else this.traffic.resume(v);
  }

  /** The driver out of his seat and on his feet beside the car; he comes back to it. */
  async out(t) {
    const { v } = t;
    const a = v.ambient;
    const ped = a?.driver;
    if (!ped || ped.vehicle !== v) return null;
    t.ped = ped;
    ped.task = t;
    ped.ambient = false;
    a.driver = a.seated = null;
    a.away = ped;
    await ped.leave();
    if (ped.gone || !this.tasks.has(t) || ped.health <= 0) return null;
    ped.life = null;
    return ped;
  }
  async back(t) {
    const { v, ped } = t;
    if (lost(ped) || v.gone || v.wrecked || v.driver === G.player || !v.ambient) return this.end(t, false);
    if (!fit(ped)) return void (t.state = 'scared');
    const a = v.ambient;
    t.state = 'back';
    const ok = await ped.enter(v, 0);
    if (!this.tasks.has(t)) return;
    if (!ok || v.driver !== ped || !v.ambient) return this.end(t);
    a.driver = a.seated = ped;
    a.away = null;
    ped.task = t.ped = null;
    await ped.wait(rnd(0.6, 1.4));
    this.end(t);
  }
  stolen(t) {
    const { ped } = t;
    this.end(t, false);
    if (!fit(ped)) return;
    ped.invisible = false;
    say(ped, 'stolen');
    void ped.walkTo(G.player.pos.x, G.player.pos.z, { run: true, stop: 3 });
  }

  // ---- the second row ---------------------------------------------------------------------------------------------
  /** A shop on the right within reach of the next few metres, or for the courier a front door. */
  shopFor(v) {
    const s = Math.sin(v.heading);
    const c = Math.cos(v.heading);
    const list = G.peds.street.places.map.get(v.bike ? 'door' : 'shop');
    if (!list) return null;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const p of list.get((Math.floor((v.pos.x + 8000) / 40) + i) * 4096 + Math.floor((v.pos.z + 8000) / 40) + j) ?? []) {
          const dx = p.x - v.pos.x;
          const dz = p.z - v.pos.z;
          const ahead = dx * s + dz * c;
          const right = dz * s - dx * c;
          if (ahead < 11 || ahead > 34 || (v.pilot.approach && v.pilot.approach.s - v.pilot.s < ahead + 14) || right < 3 || right > 14 || Math.abs(p.y - v.pos.y) > 1.4 || !open(p)) continue;
          return { p, ahead };
        }
    return null;
  }
  errand(v) {
    const p = v.pilot;
    const road = p.pts[p.at]?.road;
    if (!road || road.round || road.link || road.bridge || road.tunnel || RANK[road.cls] > 5 || road.width < 6.8 || v.length > 6 || p.why || (p.approach && p.approach.s - p.s < 30)) return false;
    if (p.zebras.some((z) => z.s - p.s > 5 && z.s - p.s < 34)) return false;
    const shop = this.shopFor(v);
    if (!shop) return false;
    const t = this.begin(v, { kind: 'errand', state: 'near', shop: shop.p, stop: p.s + shop.ahead, max: p.max });
    if (!t) return false;
    p.max = 6;
    v.ambient.blink = true;
    v.ambient.blinkTill = G.time + 999;
    v.blink = 1;
    return true;
  }
  runErrand(t) {
    const { v } = t;
    const p = v.pilot;
    if (t.state === 'near') {
      if (G.time - t.since > 12 || p.s > t.stop + 3) return this.end(t);
      p.wantShift = v.bike ? 0.9 : 0.4;
      const gap = t.stop - p.s;
      if (gap > 0.6) {
        p.max = clamp(Math.sqrt(3 * gap), 0.8, 7);
        return;
      }
      p.pauseUntil = G.time + 90;
      v.blink = -2;
      if (Math.abs(v.speed) > 0.2) return;
      t.state = 'out';
      if (!v.ambient.driver?.vehicle) {
        // Nobody to be seen at the wheel: he waits for somebody who comes out with the bread.
        t.state = 'sits';
        t.until = G.time + rnd(9, 20);
        return;
      }
      v.lock(false);
      void this.out(t).then((ped) => {
        if (!ped) return this.end(t);
        t.state = 'walk';
        const { out } = t.shop;
        // The rider brings the lahmacun up while it is hot.
        if (v.bike) ped.body.held = { kind: 'courier_bag', hand: 'right' };
        void ped.walkTo(out.x, out.z, { y: out.y, speed: v.bike ? 2.7 : 1.9, straight: 16 }).then((ok) => {
          if (!this.tasks.has(t)) return;
          if (!ok || !fit(ped)) return void this.back(t);
          t.state = 'in';
          G.peds.street.through(ped, t.shop, false, () => {
            ped.invisible = true;
            ped.body.held = null;
            ped.seated = { stands: true, heading: t.shop.heading };
            ped.life = null;
            t.until = G.time + rnd(11, 26);
            t.state = 'inside';
          });
        });
      });
    } else if (t.state === 'sits') {
      if (G.time > t.until) this.end(t);
    } else if (t.state === 'inside' && G.time > t.until) {
      const { ped } = t;
      ped.invisible = false;
      ped.seated = null;
      t.state = 'home';
      G.peds.street.through(ped, t.shop, true, () => {
        ped.life = null;
        if (G.vehicles.list.some((o) => o.pilot?.hold === v && o.pilot.blocked > 4) && Math.random() < 0.7) say(ped, 'secondrow');
        void this.back(t);
      });
    } else if (G.time - t.since > 100) this.end(t);
  }

  // ---- the minibus ------------------------------------------------------------------------------------------------
  /** Somebody on the right waves, and it stops wherever it is. */
  hail(v) {
    const p = v.pilot;
    const road = p.pts[p.at]?.road;
    if (!road || road.round || road.link || road.bridge || road.tunnel || RANK[road.cls] > 5 || p.why || Math.abs(p.angle) > 0.1 || (p.approach && p.approach.s - p.s < 30)) return false;
    const s = Math.sin(v.heading);
    const c = Math.cos(v.heading);
    for (const q of G.peds.crowd) {
      if (!fit(q) || q.seated || q.lead || q.mates || q.order?.kind !== 'walk' || q.kerb || q.scene || q.trip?.why === 'jog' || G.world.surface(q.pos.x, q.pos.z) === SURF.asphalt) continue;
      const dx = q.pos.x - v.pos.x;
      const dz = q.pos.z - v.pos.z;
      const ahead = dx * s + dz * c;
      const right = dz * s - dx * c;
      if (ahead < 17 || ahead > 44 || right < 2.2 || right > 6.5 || Math.abs(q.pos.y - v.pos.y) > 1.5) continue;
      if (G.world.solid.ray(q.pos.x, q.pos.y + 0.9, q.pos.z, s * 0 + c, -s, 2) < 1.5) continue;
      const t = this.begin(v, { kind: 'hail', state: 'near', waits: q, stop: p.s + ahead - 0.4, max: p.max });
      if (!t) return false;
      q.set_(null);
      q.pause = G.time + 30;
      q.glass = v.pos;
      q.doing = 'hail';
      void q.play('wave', { loop: false, full: false });
      return true;
    }
    return false;
  }
  runHail(t) {
    const { v, waits: q } = t;
    const p = v.pilot;
    if (t.state === 'near') {
      if (!fit(q) || G.time - t.since > 14 || p.s > t.stop + 3) return this.end(t);
      if (G.time > (t.wave ?? t.since + 1.7)) {
        t.wave = G.time + 2.2;
        void q.play('wave', { loop: false, full: false });
        if (hash(q.uid) < 0.5 && flat(q.pos, G.camera.position) < 25) say(q, 'dolmus');
      }
      p.wantShift = 0.6;
      const gap = t.stop - p.s;
      if (gap > 0.6) {
        p.max = clamp(Math.sqrt(3.4 * gap), 0.8, 10);
        return;
      }
      p.pauseUntil = G.time + 30;
      v.ambient.blink = true;
      v.ambient.blinkTill = G.time + 30;
      v.blink = -2;
      if (Math.abs(v.speed) > 0.2) return;
      t.state = 'door';
      t.at = G.time;
      G.audio?.play?.('bus_doors', { at: v.pos, volume: 0.5 });
      v.door?.('fr', true);
      const door = v.point(-v.width / 2 - 0.35, 0, 0.3);
      q.pause = 0;
      q.glass = q.doing = null;
      // First out, then in.
      if (Math.random() < 0.55 && G.peds.crowd.length < G.peds.target + 6 && !G.nav.blocked(door.x, door.z, door.y, 0.3)) {
        const out = G.peds.person(door.x, door.z, G.world.height(door.x, door.z, v.pos.y + 0.8), { heading: v.heading - Math.PI / 2 });
        G.peds.street.begin(out, true);
        G.peds.stroll(out);
      }
      void q.wait(0.8).then(() => {
        if (!this.tasks.has(t) || !fit(q)) return;
        q.set_({ kind: 'walk', to: door, speed: 1.6, way: [door], i: 0, still: 0, stop: 0.3, done: () => {} });
        t.state = 'boards';
      });
      return;
    }
    if (t.state === 'boards') {
      const door = v.point(-v.width / 2 - 0.35, 0, 0.3);
      if (fit(q) && flat(q.pos, door) < 0.55) {
        t.waits = null;
        q.remove();
        t.state = 'shut';
        t.at = G.time;
      } else if (G.time - t.at > 9 || !fit(q)) this.shut(t);
    } else if (t.state === 'shut' && G.time - t.at > 0.9) this.shut(t);
    else if (G.time - t.since > 30) this.end(t);
  }
  shut(t) {
    t.v.door?.('fr', false);
    G.audio?.play?.('bus_doors', { at: t.v.pos, volume: 0.5 });
    this.end(t);
  }

  // ---- after a bump -----------------------------------------------------------------------------------------------
  /** `by`: the other car, or somebody. True if the driver makes something of it. */
  crashed(v, hit, by) {
    const a = v.ambient;
    if (!a || a.task || v.bike || v.siren || a.kind === 'wedding') return false;
    const mind = temperOf(v.uid, a.kind);
    const theirs = by?.ambient ? by : null;
    if (theirs && (G.time < this.next.row || dist2(v.pos, G.camera.position) > 70 ** 2)) return false;
    const seated = a.driver?.vehicle === v;
    // The timid one wants to be gone, and so does one of the hasty.
    if (!seated || mind === 'timid' || (mind === 'hasty' && hash(v.uid * 5) < 0.2)) return false;
    if (theirs) this.next.row = G.time + 75;
    const t = this.begin(v, { kind: 'bump', state: 'stop', by, mind, seconds: rnd(9, 15) + (theirs ? 6 : 0), hit });
    if (!t) return false;
    v.pilot.pauseUntil = G.time + 90;
    a.blink = true;
    a.blinkTill = G.time + 90;
    v.blink = -2;
    a.incident = null;
    if (theirs?.ambient && !theirs.ambient.task && theirs.ambient.driver?.vehicle === theirs && !theirs.bike) {
      const o = this.begin(theirs, { kind: 'bump', state: 'stop', by: v, mind: temperOf(theirs.uid, theirs.ambient.kind), seconds: t.seconds - 1, hit, second: true });
      if (o) {
        theirs.pilot.pauseUntil = G.time + 90;
        theirs.ambient.blink = true;
        theirs.ambient.blinkTill = G.time + 90;
        theirs.blink = -2;
        t.foe = o;
        o.foe = t;
      }
    }
    return true;
  }
  runBump(t) {
    const { v } = t;
    if (t.state === 'stop') {
      if (Math.abs(v.speed) > 0.3) return G.time - t.since > 6 ? this.end(t) : undefined;
      if (G.time - t.since < 0.7 + (t.second ? 0.6 : 0)) return;
      t.state = 'out';
      void this.out(t).then((ped) => {
        if (!ped) return this.end(t);
        t.state = 'at';
        t.until = G.time + t.seconds;
        this.confront(t, ped);
      });
      return;
    }
    if (t.state !== 'at') return void (G.time - t.since > 60 && t.state !== 'back' && this.end(t));
    const { ped } = t;
    if (!fit(ped)) return;
    const foe = this.foe(t);
    if (!ped.speed && foe) ped.face(foe.x, foe.z, G.dt, 5);
    if (G.time > (t.word ?? 0) && !ped.order) {
      t.word = G.time + rnd(2.6, 4.2);
      const near = foe && flat(ped.pos, foe) < 9;
      if (t.mind === 'hasty') void ped.play('insult', { loop: false, full: false });
      else if (t.mind === 'brisk' || t.photo) {
        // Pictures of everything, for the insurance.
        ped.body.held = { kind: 'phone', hand: 'right', lit: true };
        ped.body.overlay('phone');
      } else void ped.play(pick(['refuse', 'talk']), { loop: false, full: false });
      const turn = !t.foe || Math.floor(G.time / 3) % 2 === (t.second ? 1 : 0);
      if (turn && near && Math.random() < 0.75) say(ped, t.foe ? 'argue' : t.mind === 'hasty' ? 'angry' : t.mind === 'brisk' ? 'photo' : 'sad');
    }
    // He has driven off: a last word after him.
    if (foe && !t.foe && flat(ped.pos, foe) > 34 && G.time < t.until - 1.5) {
      t.until = G.time + 1.5;
      say(ped, 'gone');
      void ped.play('insult', { loop: false, full: false });
    }
    if (G.time < t.until) return;
    ped.body.held = null;
    ped.body.overlay(null);
    void this.back(t);
  }
  foe(t) {
    if (t.foe) return t.foe.ped && !t.foe.ped.gone ? t.foe.ped.pos : t.by.pos;
    return G.player.pos;
  }
  /** To where the paint is gone, or up to whoever did it. */
  confront(t, ped) {
    const { v } = t;
    const to = t.mind === 'hasty' || t.foe ? this.foe(t) : t.hit ?? v.pos;
    const a = Math.atan2(ped.pos.x - to.x, ped.pos.z - to.z);
    const r = t.foe ? 0.85 : 1.7;
    const x = to.x + Math.sin(a) * r;
    const z = to.z + Math.cos(a) * r;
    if (flat(ped.pos, to) < 14 && flat(ped.pos, { x, z }) > 0.8 && !G.nav.blocked(x, z, ped.pos.y, 0.3)) void ped.walkTo(x, z, { speed: t.mind === 'hasty' ? 2.6 : 1.5, stop: 0.5, straight: 15 });
    ped.lookAt(G.player);
    // Around them people stop and look.
    if (t.foe && !t.second) G.peds.gather(v.pos);
  }

  update(dt) {
    for (const t of this.tasks) {
      const { v } = t;
      if (v.gone || !v.ambient || v.wrecked || v.ambient.panicUntil) {
        this.end(t, !v.gone && !v.wrecked && !!v.ambient && !!t.ped === false);
        if (v.ambient && !v.gone && !v.wrecked && v.ambient.panicUntil && v.pilot) v.pilot.pauseUntil = 0;
        continue;
      }
      // Something frightened him away from the car: he comes back for it when it is quiet again.
      if (!lost(t.ped) && !t.ped.vehicle) {
        if (t.ped.fear) {
          t.state = 'scared';
          t.ped.seated = null;
          t.ped.invisible = false;
          t.seen = G.time;
          if (v.pilot) v.pilot.pauseUntil = G.time + 30;
          continue;
        }
        if (t.state === 'scared') {
          if (G.time - t.seen > 1.5) void this.back(t);
          continue;
        }
      }
      if (t.ped && !fit(t.ped) && t.state !== 'back' && t.ped.state !== 'leave' && !t.ped.vehicle) {
        this.end(t, false);
        // Its driver is gone for good.
        this.traffic.release(v);
        v.stop();
        v.parked = true;
        continue;
      }
      if (!v.pilot) continue;
      if (t.kind === 'errand') this.runErrand(t);
      else if (t.kind === 'hail') this.runHail(t);
      else this.runBump(t);
    }
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.5;
    const { hour } = G.sky;
    const eye = G.camera.position;
    const errands = hour > 7.5 && hour < 22.5 && G.time > this.next.errand;
    const hails = hour > 6 && hour < 24 && G.time > this.next.hail;
    if (!errands && !hails) return;
    for (const v of this.traffic.cars) {
      const a = v.ambient;
      const p = v.pilot;
      if (!p || a.task || a.incident || a.park || a.panicUntil || a.flags || v.siren || v.speed < 3 || p.pauseUntil > G.time || dist2(v.pos, eye) > 95 ** 2) continue;
      if (hails && a.kind === 'minibus') {
        if (this.hail(v)) return void (this.next.hail = G.time + rnd(16, 34));
      } else if (errands && (v.bike ? a.kind === 'courier' : !a.kind) && a.driver?.vehicle === v && this.tasks.size < 3 && this.errand(v)) return void (this.next.errand = G.time + rnd(28, 60));
    }
  }
}
