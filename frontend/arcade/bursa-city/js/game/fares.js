/** Take any taxi or minibus, press a key, and the work begins: somebody waves, wants to go somewhere, and pays by the clock. Rules in funrules.js. */
import { G, clamp, money, pick, rnd } from '../core/g.js';
import { TeaGlass } from '../ui/teaglass.js';
import { CABS, CALL, callTimes, farePay, fareTime, rateOf, rowBonus, stopPay } from './funrules.js';
import { FULL, teaBonus, teaShare } from './tearules.js';
import { kerb } from './encounters/places.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const MODELS = ['f_adult', 'm_adult', 'm_suit', 'f_suit', 'f_scarf', 'm_old', 'f_old', 'm_young', 'f_young', 'm_fan', 'm_worker', 'f_young2', 'm_adult2'];
const NAMES = { f: ['Aylin', 'Seda', 'Gülten', 'Nuray', 'Emine', 'Zehra', 'Ebru'], m: ['Suat', 'Levent', 'Bora', 'Haluk', 'Selim', 'Orhan', 'Cem'] };
const ASK = ['{to}, please. And I am late.', '{to}. The short way, not the long one.', 'Can you do {to}? My phone is at three percent.', '{to}, abi. Do not ask why.', 'To {to}. My sister is already angry.', '{to}! There is a little something in it if you hurry.'];
const GOOD = ['Here already? Keep the rest.', 'My uncle drove a taxi for thirty years. Never like that.', 'Fast and I still have my tea in me. Well done.', 'Five stars, if you had an app.'];
const FAIR = ['Right here is fine, thanks.', 'Well, we arrived.', 'Take it. And eat something, you look pale.'];
const LATE = ['By now I could have walked it.', 'The wedding is over, by the way.', 'I pay what the meter says. Not a kuruş more.'];
const KNOCK = ['Hey! That was a car!', 'Allah Allah! I have a family!', 'The brake is the one in the middle!', 'My eggs! I had EGGS!'];
const BOLT = ['Look, a stork!', 'I left my wallet in my other life!', 'My cousin pays! He is right behind you!'];
const CAUGHT = ['All right! All right! Take it, with interest!', 'You run fast for somebody who sits all day.', 'I was only stretching my legs!'];
const STOP = ['İnecek var!', 'İnecek var, kaptan!', 'Müsait bir yerde, kaptan!', 'Somebody is getting off here!', 'By the green door, please. No, that one is blue. Anyway: here!', 'Here is fine, kaptan. My knees do the rest.'];
const WHERE = ['Kaptan! I said HERE!', 'İnecek var dedik! My stop is getting smaller behind us!', 'Hello? Somebody is getting off! Me!'];
const THERE = ['Eline sağlık, kaptan.', 'Hayırlı işler, kaptan!', 'Right at my door. God bless your clutch.', 'Kolay gelsin!'];
const WALK = ['Now I can walk back two stops. Bravo.', 'I wanted the bakery, not the next province!'];
const SPILL = ['Your tea, kaptan! Your TEA!', 'There goes the tea. All over the lottery ticket.', 'My grandmother drives softer. With the bus.', 'Mind the glass! That is a good one!'];
const NEAR = ['Ooh! Do that again!', 'You could have posted a letter through that gap.'];

export class Fares {
  constructor() {
    this.on = null;
    this.asked = 0;
    this.row = 0;
    for (const type of ['load', 'newGame', 'death', 'arrested', 'missionStart', 'jobStart', 'switchChar']) G.on(type, () => this.stop());
    G.on('exitVehicle', (e) => { if (e.by === G.player && this.on) this.left = G.time; });
    G.on('crash', (e) => {
      const r = this.on;
      if (!r || e.vehicle !== r.v || r.phase !== 'ride' || e.landing || !((e.dv ?? 0) > 2)) return;
      r.smooth = Math.max(0, r.smooth - 0.22);
      r.tea?.knock(e.dv);
      if (G.time > (r.word ?? 0)) this.say(KNOCK);
    });
  }
  kind(v) {
    return v?.taxi ? 'taxi' : v?.id === 'minibus' ? 'minibus' : null;
  }
  get hint() {
    return !!this.prompting;
  }

  say(lines, vars = {}) {
    const r = this.on;
    const q = r?.party[0];
    if (!q) return;
    r.word = G.time + 5;
    G.ui.subtitle(q.name, pick(lines).replace('{to}', vars.to ?? ''), 3.5);
  }

  // ---- beginning and end --------------------------------------------------------------------------------------------
  begin(v) {
    this.on = { v, kind: this.kind(v), phase: 'seek', party: [], earned: 0, count: 0 };
    this.row = 0;
    G.audio?.ui?.('ok');
    G.ui.banner(this.on.kind === 'taxi' ? 'For hire' : 'Dolmuş', 'Drive to whoever waves. Fast and smooth earns tips.');
    G.ui.help(`${G.input.label('interact')} ends the shift whenever you like.`, 6);
    this.seek();
  }
  stop(text) {
    const r = this.on;
    if (!r) return;
    this.on = null;
    this.clean(r);
    for (const q of r.party) this.release(q, r.v);
    if (r.dodger) this.release(r.dodger, r.v);
    G.ui.objective('');
    if (text) G.ui.notify(`${text}${r.count ? ` ${r.count} ${r.count === 1 ? 'fare' : 'fares'}, ${money(r.earned)}.` : ''}`, { title: r.kind === 'taxi' ? 'Taxi' : 'Dolmuş', seconds: 5 });
  }
  clean(r) {
    r.mark?.remove();
    r.arrow?.remove();
    r.bar?.remove();
    r.mark = r.arrow = r.bar = null;
    r.tea?.remove();
    r.tea = null;
    const now = G.state?.waypoint;
    if (now && r.pin && now.x === r.pin.x && now.z === r.pin.z) G.map.clearRoute();
  }
  release(q, v) {
    if (q.gone) return;
    const go = () => {
      if (q.gone) return;
      q.scene = null;
      G.peds.join(q);
    };
    if (q.vehicle) void q.leave().then(go, go);
    else go();
  }
  target(p, r = 6) {
    const run = this.on;
    this.clean(run);
    run.goal = p;
    run.mark = G.marker({ x: p.x, z: p.z, r, color: '#f2c230' });
    G.map.route(p.x, p.z, p.name);
    run.pin = G.state.waypoint;
  }

  // ---- the next passenger -------------------------------------------------------------------------------------------
  seek() {
    const r = this.on;
    r.phase = 'seek';
    r.party = [];
    r.again = 0;
    G.ui.objective('Looking for a fare');
  }
  find() {
    const r = this.on;
    const { v } = r;
    const eye = v.pos;
    const ctx = { eye, way: v.heading, riding: true };
    const at = kerb(ctx, { id: v.id, min: 45, max: 190, rank: 5 }) ?? kerb(ctx, { id: 'lineo', min: 30, max: 260, rank: 5, head: 0.5 });
    if (!at) return false;
    const [lo, hi] = CABS[r.kind].heads;
    const heads = lo + Math.floor(Math.random() * (hi - lo + 1));
    for (let i = 0; i < heads; i++) {
      const model = pick(MODELS);
      const along = (i - (heads - 1) / 2) * 0.8;
      const q = G.peds.spawn(model, { x: at.walk.x + at.tx * along, z: at.walk.z + at.tz * along, y: at.walk.y, heading: at.walk.heading, variant: Math.floor(Math.random() * 3), name: pick(NAMES[model[0]]) });
      q.life = null;
      q.scene = this;
      r.party.push(q);
    }
    r.phase = 'pick';
    this.target({ x: at.x, z: at.z, name: r.party[0].name }, 5);
    r.arrow = G.pointer(r.party[0], '#f2c230', 0.8);
    G.ui.objective(`Pick up ${r.party[0].name}${heads > 1 ? ` and ${heads - 1} more` : ''}`);
    return true;
  }
  /** Somewhere with a name, not round the corner and not at the other end of the province. */
  destination() {
    const r = this.on;
    const { pos } = r.v;
    const reach = Math.min(1500, 650 + 90 * this.row);
    const list = Object.values(G.places).filter((p) => p?.name && Number.isFinite(p.x) && !/Home|Flat|flat/.test(p.name)).map((p) => [flat(p, pos), p]).filter(([d]) => d > 280 && d < reach);
    for (let i = 0; i < 14; i++) {
      let p;
      if (list.length) p = pick(list)[1];
      else {
        const a = rnd(-3.1, 3.1), d = rnd(350, 700);
        p = { x: pos.x + Math.sin(a) * d, z: pos.z + Math.cos(a) * d };
      }
      const n = G.world.nearestRoad(p.x, p.z, (q) => !q.shut && !q.link && !q.tunnel && q.cls !== 'service' && q.width > 4.5);
      if (!n || flat(n, p) > 70) continue;
      const way = G.world.routePoints(pos.x, pos.z, n.x, n.z, { heading: r.v.heading });
      if (!way || way.length < 2) continue;
      let metres = 0;
      for (let k = 1; k < way.length; k++) metres += Math.hypot(way[k][0] - way[k - 1][0], way[k][1] - way[k - 1][1]);
      if (metres < 250 || metres > 2600) continue;
      return { x: n.x, z: n.z, name: p.name ?? G.world.street(n.x, n.z) ?? G.world.district(n.x, n.z), metres };
    }
    return null;
  }
  async board() {
    const r = this.on;
    const seats = r.kind === 'taxi' ? [3, 2, 1] : [1, 2, 3];
    r.phase = 'board';
    r.mark?.remove();
    r.arrow?.remove();
    r.mark = r.arrow = null;
    G.ui.objective('Wait for them to get in');
    const since = G.time;
    r.late = false;
    const got = await Promise.all(r.party.map(async (q, i) => {
      const free = seats[i] < (r.v.seats || 4) ? seats[i] : 1;
      void q.wait(9).then(() => (r.late = true));
      const ok = await Promise.race([q.enter(r.v, free).catch(() => false), q.wait(9).then(() => null)]);
      if (this.on !== r) return false;
      if (ok !== true && q.vehicle !== r.v && !q.gone && q.health > 0) q.attach(r.v, free);
      return q.vehicle === r.v;
    }));
    if (this.on !== r || r.phase !== 'board') return;
    r.party = r.party.filter((q, i) => got[i] || (this.release(q, r.v), false));
    const to = r.party.length ? this.destination() : null;
    if (!to) {
      for (const q of r.party) this.release(q, r.v);
      return this.seek();
    }
    r.phase = 'ride';
    r.to = to;
    r.smooth = 1;
    r.time = r.left = fareTime(to.metres, this.row);
    r.rate = rateOf(G.sky.hour, Math.max(G.sky.wet ?? 0, G.sky.isRaining ? 1 : 0));
    r.call = r.missed = null;
    r.calls = r.kind === 'minibus' ? callTimes(r.party.length).map((k) => k * r.time) : [];
    this.target(to, 7);
    r.tea = new TeaGlass();
    r.bar = G.ui.bar('Time for a tip');
    r.bar.set(1);
    G.ui.objective(`Take ${r.party[0].name} to ${to.name}`);
    this.say(ASK, { to: to.name });
    r.since = since;
    if (!G.state.flags.tip_tea) {
      G.state.flags.tip_tea = true;
      G.ui.help('The glass of tea on the dashboard is yours. Whoever drives without spilling a drop is paid more.', 7);
    }
  }
  /** On the way: the tea, and those who want to get off before the end. */
  ride(dt) {
    const r = this.on;
    const { v } = r;
    const was = r.tea.level;
    if (r.tea.update(dt, v) && Math.floor(was * 4 - 1e-6) > Math.floor(r.tea.level * 4 - 1e-6) && G.time > (r.word ?? 0)) this.say(SPILL);
    const { call } = r;
    if (!call) {
      // While it rolls: whoever calls at a red light would be out before he has said it.
      if (!r.calls.length || r.party.length < 2 || v.speed < 5 || r.time - r.left < r.calls[0] || flat(v.pos, r.goal) < 90) return;
      r.calls.shift();
      const q = r.party.findLast((o) => o !== r.missed);
      if (q === r.party[0]) return;
      r.call = { q, until: G.time + CALL.within, from: { x: v.pos.x, z: v.pos.z } };
      r.word = G.time + 5;
      G.ui.subtitle(q.name, pick(STOP), 3.5);
      G.audio?.ui?.('ok');
      G.ui.objective(`${q.name} wants to get off. Stop at the kerb.`);
      return;
    }
    const left = call.until - G.time;
    if (Math.abs(v.speed) < 0.9 && this.kerbed(v)) return this.letOut(true);
    if (left < CALL.within * 0.45 && !call.again) {
      call.again = true;
      r.word = G.time + 4;
      G.ui.subtitle(call.q.name, pick(WHERE), 3);
    }
    if (left < -9) this.letOut(false);
  }
  /** At the edge of the street, or in one so narrow that it makes no difference. */
  kerbed(v) {
    const n = G.world.nearestRoad(v.pos.x, v.pos.z);
    if (!n || n.d > n.road.width / 2) return true;
    const right = (v.pos.x - n.x) * -Math.cos(v.heading) + (v.pos.z - n.z) * Math.sin(v.heading);
    return right > n.road.width / 2 - v.width - 2.4;
  }
  /** `soon`: where he asked for it. Otherwise he goes without paying as soon as the car stands. */
  letOut(soon) {
    const r = this.on;
    const { q } = r.call;
    r.call = null;
    G.ui.objective(`Take ${r.party[0].name} to ${r.to.name}`);
    if (!soon) {
      r.combo = 0;
      r.missed = q;
      r.smooth = Math.max(0, r.smooth - 0.25);
      G.ui.subtitle(q.name, pick(WALK), 3.5);
      r.word = G.time + 5;
      return;
    }
    r.combo = (r.combo ?? 0) + 1;
    r.party = r.party.filter((o) => o !== q);
    r.left = Math.min(r.time, r.left + CALL.back);
    const cab = CABS[r.kind];
    const sum = stopPay((cab.flag + (cab.km * r.to.metres) / 1000) * r.rate, r.combo - 1);
    r.earned += sum;
    r.count++;
    G.econ.add(sum, r.combo > 1 ? `Dolmuş fare ×${r.combo}` : 'Dolmuş fare');
    G.audio?.ui?.('cash');
    G.audio?.play?.('bus_doors', { at: r.v.pos, volume: 0.5 });
    G.ui.subtitle(q.name, pick(THERE), 3);
    r.word = G.time + 4;
    this.release(q, r.v);
  }
  /** Now and then somebody tries to go without paying; whoever catches up with him gets twice the fare. */
  bolt(sum) {
    const r = this.on;
    const [q] = r.party;
    this.say(BOLT);
    this.clean(r);
    r.party = [];
    Object.assign(r, { phase: 'dodge', dodger: q, sum, until: G.time + 30, bolts: G.time });
    G.ui.objective(`${q.name} did not pay. Catch up on foot.`);
    r.arrow = G.pointer(q, '#ff7a4a', 0.8);
    void q.leave().then(() => !q.gone && q.flee(r.v, 24), () => {});
  }
  dodge() {
    const r = this.on;
    const q = r.dodger;
    const p = G.player;
    const d = q.gone ? 99 : flat(q.pos, p.pos);
    const out = !q.vehicle && G.time > r.bolts + 1.6;
    const caught = out && !p.vehicle && (d < 1.35 || q.state === 'ragdoll');
    if (!caught && !q.gone && q.health > 0 && G.time < r.until && d < 90 && !(G.input.hit('interact') && !G.ui.asking && p.vehicle === r.v)) {
      if (out && q.order?.kind !== 'flee' && q.state === 'foot') q.flee(p, 8);
      return;
    }
    r.arrow?.remove();
    r.arrow = r.dodger = null;
    G.ui.objective('');
    if (caught) {
      const sum = r.sum * 2;
      if (q.state === 'foot') {
        q.set_?.(null);
        q.fear = 0;
        void q.play('hands_up', { loop: false });
      }
      q.say?.(pick(CAUGHT));
      r.earned += sum;
      r.count++;
      G.econ.add(sum, 'Taxi fare');
      G.audio?.ui?.('cash');
      G.ui.banner(money(sum), 'the fare, and as much again for the run');
      G.book?.add('fares');
      q.wait(2.5).then(() => this.release(q, r.v));
    } else {
      G.ui.notify('Gone, and so is the fare.', { title: 'Taxi', seconds: 3 });
      this.release(q, r.v);
    }
    // Time to walk back to the car.
    r.away = true;
    this.left = G.time + 60;
    r.again = G.time + 3;
    r.phase = 'seek';
  }
  async drop() {
    const r = this.on;
    r.phase = 'drop';
    const { fare, tip } = farePay(r.kind, { metres: r.to.metres, heads: Math.max(1, r.party.filter((q) => q !== r.missed).length), left: r.left, time: r.time, smooth: r.smooth * teaShare(r.tea?.level ?? 1), streak: this.row, rate: r.rate });
    const level = r.tea?.level ?? 0;
    const tea = r.left > 0 ? teaBonus(level, fare) : 0;
    if (r.kind === 'taxi' && r.party.length === 1 && r.count >= 2 && !/_old|scarf/.test(r.party[0].model) && G.time > (this.calm ?? 0) && Math.random() < 0.2) {
      this.calm = G.time + 400;
      return this.bolt(fare);
    }
    this.say(r.left <= 0 ? LATE : tip > fare * 0.45 ? GOOD : FAIR);
    this.clean(r);
    this.row = r.left > 0 ? this.row + 1 : 0;
    const bonus = rowBonus(this.row);
    const sum = fare + tip + bonus + tea;
    r.earned += sum;
    r.count++;
    G.econ.add(sum, r.kind === 'taxi' ? 'Taxi fare' : 'Dolmuş fares');
    G.audio?.ui?.('cash');
    G.ui.banner(money(sum), [`fare ${fare}`, tip ? `tip ${tip}` : 'no tip', tea ? `not a drop spilt +${tea}` : level < FULL && level < 0.35 ? 'tea everywhere' : '', r.rate > 1 ? (r.rate > 1.5 ? 'night and rain' : r.rate > 1.25 ? 'night rate' : 'rain rate') : '', bonus ? `${this.row} in a row +${bonus}` : this.row > 1 ? `${this.row} in a row` : ''].filter(Boolean).join(' · '));
    G.book?.add('fares');
    G.ui.objective('');
    for (const q of r.party) this.release(q, r.v);
    r.party = [];
    r.again = G.time + 2.5;
    r.phase = 'seek';
  }

  // ---- every frame --------------------------------------------------------------------------------------------------
  offer(v) {
    const p = G.player;
    const free = p.free && v?.driver === p && this.kind(v) && !v.mission && !v.wrecked && !G.missions.active && !G.activities.active && !G.police.level && !G.transit.ride && !G.shops.active && !G.race.offer && !G.race.race && !G.encounters.scene?.met && !G.dares?.on && !G.duty?.on;
    if (this.car !== v) {
      this.car = v;
      this.asked = 0;
    }
    // Shown for the first seconds at the wheel, and whenever the car stands.
    if (free) this.asked += G.dt;
    const show = free && !G.ui.asking && !G.shops.hintId && (this.asked < 9 || Math.abs(v.speed) < 1);
    if (show && G.frame % 8 === 0) G.ui.prompt(G.input.label('interact'), this.kind(v) === 'taxi' ? 'Work as a taxi driver' : 'Drive a dolmuş round', 'interact');
    if (!show && this.prompting) G.ui.prompt(null);
    this.prompting = show;
    if (show && G.input.hit('interact')) {
      G.input.eat('interact');
      G.ui.prompt(null);
      this.prompting = false;
      this.begin(v);
    }
  }
  update(dt) {
    if (G.mode !== 'play') return;
    const p = G.player;
    const r = this.on;
    if (!r) return this.offer(p.vehicle);
    const { v } = r;
    if (v.gone || v.wrecked || v.burning) return this.stop('That car has done its last trip.');
    if (r.phase === 'dodge') return this.dodge();
    if (p.vehicle !== v) {
      if (G.time - (this.left ?? 0) > 12 || flat(p.pos, v.pos) > (r.away ? 220 : 30)) this.stop('End of the shift.');
      else if (G.frame % 20 === 0) G.ui.objective('Back to the wheel, or the shift is over');
      return;
    }
    r.away = false;
    if (G.input.hit('interact') && !G.encounters.hint && !G.race.hint && !G.ui.asking && r.phase !== 'board') {
      G.input.eat('interact');
      if (r.phase === 'ride' && !r.sure) {
        r.sure = G.time;
        return void G.ui.help('Press Interact again to put them out here and end the shift.', 3);
      }
      return this.stop('End of the shift.');
    }
    if (r.sure && G.time - r.sure > 3) r.sure = null;
    // Driven past: the pin goes as soon as one has been near it, and is needed again.
    if ((r.phase === 'pick' || r.phase === 'ride') && G.frame % 30 === 0 && !G.state.waypoint && flat(v.pos, r.goal) > 32) {
      G.map.route(r.goal.x, r.goal.z, r.goal.name);
      r.pin = G.state.waypoint;
    }
    if (r.phase === 'seek') {
      if (G.time < r.again) return;
      r.again = G.time + 1.5;
      if (!this.find() && !G.ui.helping) G.ui.help(`Nobody here. Try a busier street. ${G.input.label('interact')} ends the shift.`, 1.6);
    } else if (r.phase === 'pick') {
      const q = r.party[0];
      const d = flat(v.pos, r.goal);
      if (q.gone || q.health <= 0 || q.fear || q.state !== 'foot') {
        for (const o of r.party) this.release(o, v);
        this.clean(r);
        return this.seek();
      }
      if (d < 45 && G.time > (r.wave ?? 0)) {
        r.wave = G.time + 3.2;
        q.lookAt(v);
        void q.play('wave', { loop: false, full: false });
      }
      if (d > 420) {
        for (const o of r.party) this.release(o, v);
        this.clean(r);
        return this.seek();
      }
      if (d < 9 && Math.abs(v.speed) < 0.9) void this.board();
    } else if (r.phase === 'board') {
      // Whoever drives off leaves them standing.
      if (Math.abs(v.speed) > 7) {
        for (const o of r.party) this.release(o, v);
        this.seek();
      }
    } else if (r.phase === 'ride') {
      if (r.left > 0) {
        r.left = Math.max(0, r.left - dt);
        if (!r.left) {
          G.audio?.ui?.('error');
          G.ui.help('Too late for a tip. They still pay the fare.', 4);
        }
      }
      r.bar.set(clamp(r.left / r.time, 0, 1), `${Math.ceil(r.left)} s`);
      if (r.party.some((q) => q.vehicle !== v)) return this.stop('Your passenger is gone.');
      this.ride(dt);
      if (this.on !== r || r.phase !== 'ride') return;
      const near = G.stunts?.streak?.kinds?.near ?? 0;
      if (near > (r.near ?? 0) && G.time > (r.word ?? 0) && Math.random() < 0.4) this.say(NEAR);
      r.near = near;
      if (flat(v.pos, r.goal) < 10 && Math.abs(v.speed) < 0.9) void this.drop();
    }
  }
}
export const installFares = () => (G.fares = new Fares());
