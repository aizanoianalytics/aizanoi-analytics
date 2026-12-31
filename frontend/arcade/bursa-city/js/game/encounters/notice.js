/** The street has eyes: a nod for whoever comes by, a word on his driving, his car, his running, and what he did yesterday. */
import { G, dist2, hash, pick, rnd } from '../../core/g.js';
import { STREET, address } from '../../data/street-lines.js';

const said = [];
const SPORT = /^(bavyer|merzes|civik|kestrel)$/;
const OLD = /^(shaheen|w123|taurus)$/;
const BIG = /^(kamyon|tractor|citybus|transa|minibus)$/;

/** A line that was not heard lately. */
export function fresh(kind, r = Math.random) {
  const list = STREET[kind];
  let line = pick(list, r());
  for (let i = 0; i < 6 && said.includes(line); i++) line = pick(list, r());
  said.push(line);
  if (said.length > 30) said.shift();
  return line;
}

/** What there is to say about a car somebody gets out of; null if nothing. */
export function carWord(v) {
  if (v.police) return 'police_car';
  if (v.wrecked || v.health < 55 || v.dents > 5) return 'wreck';
  if (v.bike) return /bicycle|escooter/.test(v.id) ? null : 'bike';
  if (SPORT.test(v.id)) return 'sporty';
  if (OLD.test(v.id)) return 'classic';
  return BIG.test(v.id) ? 'big' : null;
}

export class Notice {
  constructor() {
    this.next = 9;
    this.wait = {};
    this.still = 0;
    this.bumped = -99;
    this.run = 0;
    this.off = [
      G.on('exitVehicle', ({ vehicle, by }) => {
        const kind = by === G.player && vehicle && carWord(vehicle);
        if (kind) void G.player.wait(1.6).then(() => !G.player.vehicle && this.word(kind, 9, 40, vehicle));
      }),
      G.on('crash', ({ vehicle, power, at }) => {
        const mine = vehicle && vehicle === G.player?.vehicle;
        if (mine) this.bumped = G.time;
        if (!at || power < 0.3 || !mine || G.mode !== 'play' || G.police.level > 0) return;
        // First they start, then they come nearer with the phones out, then they go home.
        if (power > 0.45) void G.player.wait(2.2).then(() => G.peds.watchers({ x: at.x, y: vehicle.pos.y, z: at.z }));
        void G.player.wait(1.1).then(() => this.word('crash', 24, 16, { pos: { ...at, y: at.y } }));
      }),
      G.on('rammed', ({ by }) => by === G.player && (this.bumped = G.time)),
    ];
  }

  /** Somebody within `r` metres says it, not more often than every `rest` seconds. */
  word(kind, r, rest = 20, look = G.player, gesture = null) {
    if ((this.wait[kind] ?? 0) > G.time || G.ui.speaking || G.mode !== 'play' || G.cam?.still) return null;
    const me = G.player.pos;
    let best = null, least = r * r;
    for (const p of G.peds.crowd) {
      if (p.gone || p.fear || p.vehicle || p.health <= 0 || p.state !== 'foot' || p.order?.kind === 'fight' || Math.abs(p.pos.y - me.y) > 2.5 || G.time < p.nextWord) continue;
      const d = dist2(p.pos.x, p.pos.z, me.x, me.z);
      if (d < least) [best, least] = [p, d];
    }
    if (!best) return null;
    this.wait[kind] = G.time + rest * rnd(0.8, 1.3);
    best.lookAt(look);
    best.say(address(fresh(kind), G.player.id === 'defne'));
    best.nextWord = G.time + 9;
    if (gesture && !best.speed && !best.seated) best.play(gesture, { loop: false, full: false });
    this.next = Math.max(this.next, 5);
    return best;
  }

  /** What a passer-by has on his mind about the one who comes towards him. */
  topic(q) {
    const { player: p, sky, state } = G;
    // What he did to this very person a moment ago comes first.
    const mind = q ? G.peds.street.opinion(q) : 0;
    if (mind < -0.6) return 'rude';
    if (mind > 0.8) return 'kind';
    const f = state.flags.street;
    if (p.health < 35) return 'hurt';
    const m = f?.met ?? {};
    if (f?.kept > 0 && f.kept >= f.helped && Math.random() < 0.5) return 'kept';
    if (f?.helped > 2 && Math.random() < 0.28) return 'helped';
    if ((m.wedding || m.sendoff) && Math.random() < 0.06) return 'dance';
    return sky.hour > 5 && sky.hour < 10 ? 'morning' : sky.hour > 18 || sky.hour < 4 ? 'evening' : 'hello';
  }

  update(dt, busy) {
    const p = G.player;
    if (G.mode !== 'play' || !p || p.health <= 0 || G.police.level > 0 || G.missions?.active) return;
    const v = p.vehicle;
    if (v) {
      this.still = this.run = 0;
      // Close past somebody, and much too fast.
      if (v.driver === p && Math.abs(v.speed) > 15 && G.frame % 6 === 0 && (this.wait.fast ?? 0) < G.time) this.word('fast', 7.5, 17);
      return;
    }
    if (busy) return;
    this.still = p.speed < 0.2 ? this.still + dt : 0;
    this.run = p.speed > 5 ? this.run + dt : 0;
    if (this.run > 1.4 && G.frame % 10 === 0 && !G.encounters.close) this.word('sprint', 6, 38);
    if (this.still > 26 && !G.encounters.scene?.met) {
      const q = this.word('lost', 9, 150);
      if (q) this.still = -30;
    }
    if ((this.next -= dt) > 0) return;
    this.next = rnd(5, 9);
    if (G.ui.speaking || G.combat.weapon !== 'fists') return;
    // Eye to eye with somebody who comes along: not everybody greets.
    const me = p.pos;
    for (const q of G.peds.crowd) {
      if (q.gone || q.fear || q.vehicle || q.scene || q.state !== 'foot' || q.health <= 0 || q.greeted || G.time < q.nextWord) continue;
      const dx = me.x - q.pos.x, dz = me.z - q.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 5 || d < 1 || Math.abs(q.pos.y - me.y) > 1.5 || (Math.sin(q.heading) * dx + Math.cos(q.heading) * dz) / d < 0.35) continue;
      q.greeted = true;
      const mind = G.peds.street.opinion(q);
      if (Math.abs(mind) < 0.6 && hash(q.uid * 31) > 0.55) continue;
      q.lookAt(p);
      q.nextWord = G.time + 9;
      q.say(address(fresh(this.topic(q)), p.id === 'defne'));
      if (mind < -0.6) {
        // Turns away as he says it.
        q.watchUntil = G.time + 0.9;
        if (!q.seated) void q.play('refuse', { loop: false, full: false });
      } else if (!q.seated && q.body.over !== 'phone') void q.play(Math.random() < 0.4 ? 'wave' : 'yes', { loop: false, full: false });
      this.next = rnd(16, 30);
      return;
    }
  }
}
