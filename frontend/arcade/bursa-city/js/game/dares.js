/** Purple rings in the streets: a minute of nonsense against the clock, any time, as often as one likes. Rules in funrules.js. */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, money } from '../core/g.js';
import { inCity } from '../world/bounds.js';
import { lanePoint } from '../veh/lanes.js';
import { Balloons } from './balloons.js';
import { DARES, MEDALS, darePay, dashMarks, medal, skyCourse, skyMarks } from './funrules.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const TEXT = {
  skittles: { ask: 'Knock over what stands about', unit: 'down', go: 'Bins, signs, posts, bollards: whatever falls counts.' },
  drift: { ask: 'Slide through the corners', unit: 'm', go: 'Handbrake and steering into the corner, then gas. Metres on the slide count.' },
  near: { ask: 'Pass close, touch nothing', unit: 'close', go: 'Fast past moving cars, a hand’s breadth away. Touching one costs you a point.' },
  dash: { ask: 'Run to the last ring', unit: 's', go: 'On foot, through every ring. Fences can be jumped.' },
  sky: { ask: 'Fly through every ring', unit: 's', go: 'Gas climbs. Let it go to sink, and turn early: the wing follows late.' },
  pop: { ask: 'Burst the balloons', unit: 'burst', go: 'The stall lends the pistol, and nobody minds the noise here.' },
};
const HOOP = 5.6;
/** What a slide must be to count: less than for the counter of the stunts, for here one has asked for it. */
const SLIDE = { speed: 5.5, side: 1.5 };

export class Dares {
  constructor() {
    this.on = null;
    this.marks = new Map();
    this.pins = new Map();
    for (const type of ['load', 'newGame', 'death', 'arrested', 'missionStart', 'jobStart', 'switchChar']) G.on(type, () => {
      this.stop();
      this.bare();
    });
    G.on('smash', ({ vehicle, ref }) => {
      const r = this.on;
      if (r?.dare.kind === 'skittles' && !r.count && vehicle === G.player.vehicle && ref !== 'bush') this.point(1);
    });
    G.on('crash', (e) => {
      const r = this.on;
      if (r?.dare.kind === 'near' && !r.count && e.vehicle === G.player.vehicle && !e.landing && G.time > (r.hit ?? 0)) {
        r.hit = G.time + 1.5;
        if (r.n > 0) this.point(-1);
      }
    });
  }
  /** At the stall one may shoot. */
  excuses(kind) {
    return this.on?.dare.kind === 'pop' && ['shot', 'weapon'].includes(kind);
  }
  bare() {
    for (const list of [this.marks, this.pins]) {
      for (const m of list.values()) m.remove();
      list.clear();
    }
  }
  /** Each ring at the kerb of the street nearest to where the rules put it. */
  get list() {
    return (this.spots ??= DARES.map((d) => {
      const s = d.stand && [...(G.air?.stands ?? []), ...(G.air?.pads ?? [])].find((q) => q.id === d.stand);
      if (s) return d.kind === 'pop' ? { ...d, ...this.lawn(s) } : { ...d, x: s.x + 6.5, z: s.z, heading: 0 };
      const n = G.world.nearestRoad(d.x, d.z, (q) => !q.shut && !q.link && !q.tunnel && !q.round && q.width > 6 && q.length > 50 && /secondary|tertiary|residential|unclassified/.test(q.cls)) ?? G.world.nearestRoad(d.x, d.z);
      if (!n) return { ...d, heading: 0 };
      const at = clamp(n.s, 18, Math.max(18, n.road.length - 18));
      const [x, z, tx, tz] = lanePoint(n.road, 1, at, n.road.width / 2 - 1.3);
      return { ...d, x, z, heading: Math.atan2(tx, tz) };
    }));
  }
  /** Near a spot, the open ground with the widest view: where to stand and which way to look. */
  lawn(s) {
    const w = G.world;
    let best = { x: s.x + 9, z: s.z, heading: 0 }, least = Infinity;
    for (let a = 0; a < 6.2; a += 0.52) for (const d of [9, 15, 22, 30]) {
      const x = s.x + Math.sin(a) * d, z = s.z + Math.cos(a) * d;
      const n = w.nearestRoad(x, z);
      if ((n && n.d < n.road.width / 2 + 4) || G.nav.blocked(x, z, w.height(x, z), 1.2)) continue;
      const posts = [];
      w.solid.near(x, z, 26, null, (p) => posts.push(p));
      for (let h = 0; h < 6.2; h += 0.39) {
        let n = d * 0.03;
        for (const p of posts) {
          const [px, pz] = [p.x - x, p.z - z];
          const r = Math.hypot(px, pz);
          if (r < 26 && (px * Math.sin(h) + pz * Math.cos(h)) / (r || 1) > 0.55) n += p.ref === 'tree' ? 1.5 : 0.4;
        }
        for (const e of [-0.7, 0, 0.7]) if (w.solid.ray(x, w.height(x, z) + 1.4, z, Math.sin(h + e), Math.cos(h + e), 24) < 22) n += 3;
        if (n < least) [best, least] = [{ x, z, heading: h }, n];
      }
    }
    return best;
  }
  get hint() {
    return !!this.prompting;
  }
  best(id) {
    return G.book.data.dares[id] ?? null;
  }
  get idle() {
    return !G.missions.active && !G.activities.active && !G.police.level && !G.transit.ride && !G.shops.active && !G.fares.on && !G.duty.on && !G.race.race && G.player.health > 0;
  }

  // ---- begin and end ------------------------------------------------------------------------------------------------
  begin(dare) {
    const p = G.player;
    const r = { dare, n: 0, left: dare.seconds, count: 3.4, said: 4, marks: dare.marks, from: { x: p.pos.x, z: p.pos.z } };
    if (dare.kind === 'sky') {
      const w = G.world;
      const top = (x, z) => Math.max(w.height(x, z, 900), w.terrain(x, z) + 8);
      let way = null;
      // Always the same round, so that one can fly against oneself.
      const from = { x: dare.x, y: G.world.height(dare.x, dare.z), z: dare.z };
      for (let k = 0; k < 12 && !way; k++) way = skyCourse(from, k * 0.52, top, (x, z) => inCity(x, z, 40));
      if (!way) return void G.ui.help('Too much wind today. Try another ring.', 3);
      Object.assign(r, { rings: way.rings, metres: way.metres, marks: skyMarks(dare, way.metres), at: 0, count: 0 });
      r.left = r.marks[0];
    } else if (dare.kind === 'dash') {
      r.rings = this.course(dare);
      if (!r.rings) return void G.ui.help('The way is blocked today. Try another ring.', 3);
      r.marks = dashMarks(dare, r.metres = r.rings.metres);
      r.left = r.marks[0];
      r.at = 0;
    } else {
      r.bar = G.ui.bar(TEXT[dare.kind].unit === 'm' ? 'Metres to gold' : 'To gold');
      r.bar.set(0);
    }
    if (dare.kind === 'pop') {
      const c = G.combat;
      const had = c.weapons.pistol;
      r.lent = { of: c.weapons, had: had ? { ...had } : null, weapon: c.weapon };
      c.give('pistol', 60);
      c.select('pistol');
      G.cam.yaw = p.heading = dare.heading;
      G.cam.pitch = 0;
      r.stall = new Balloons({ x: p.pos.x, y: p.pos.y, z: p.pos.z }, dare.heading, dare.marks[2] + 2, () => this.on === r && this.point(1));
    }
    if (r.rings) {
      const end = r.rings.at(-1);
      r.ghost = G.ghostRun?.(`${dare.id}:${Math.round(end.x / 5)}:${Math.round(end.z / 5)}`, dare.kind === 'sky' ? 'sky' : 'run', r.rings.length);
    }
    this.on = r;
    this.bare();
    G.audio?.ui?.('ok');
    G.ui.banner(dare.name, TEXT[dare.kind].ask, { color: '#a77be0' });
    G.ui.help(TEXT[dare.kind].go, 6);
    if (dare.kind === 'sky') {
      this.hoops(r);
      G.air.strap(r.rings[0].h, dare.stand);
      G.cam.yaw = r.rings[0].h;
    }
    if (r.rings) this.ring();
  }
  /** The rings of a round in the air, all of them to be seen from the start. */
  hoops(r) {
    this.hoop ??= new THREE.TorusGeometry(HOOP, 0.34, 10, 48);
    r.hoops = r.rings.map((q) => {
      const m = new THREE.Mesh(this.hoop, new THREE.MeshBasicMaterial({ color: '#8d5fd0', transparent: true, opacity: 0.5, fog: true }));
      m.position.set(q.x, q.y, q.z);
      m.rotation.y = q.h;
      m.pos = m.position;
      G.scene.add(m);
      return m;
    });
  }
  /** Rings about 45 m apart along the way somebody on foot would take to a place some streets away. */
  course(dare) {
    let best = null;
    // From the sign, not from where he stands: the same way every time, so that one can run against oneself.
    const from = { x: dare.x, y: G.world.height(dare.x, dare.z, G.player.pos.y + 1), z: dare.z };
    for (let k = 0; k < 10; k++) {
      const a = dare.heading + 0.7 + k * 0.63;
      for (const d of [230, 170, 120]) {
        const to = G.nav.pavement(dare.x + Math.sin(a) * d, dare.z + Math.cos(a) * d, 25);
        if (!to) continue;
        const way = G.nav.path(from, to);
        if (!way?.length || flat(way.at(-1), to) > 6) continue;
        let metres = 0;
        let run = 0;
        let last = from;
        const rings = [];
        for (const q of way) {
          const s = flat(q, last);
          metres += s;
          run += s;
          last = q;
          // Not where a car is parked or a tree stands.
          if (run > 40 && !G.nav.blocked(q.x, q.z, q.y, 0.6) && !G.vehicles.reach(q.x, q.z, q.y ?? 0, 1.4)) {
            rings.push({ x: q.x, y: q.y, z: q.z });
            run = 0;
          }
        }
        if (run > 12 || !rings.length) rings.push({ x: to.x, y: to.y, z: to.z });
        else rings[rings.length - 1] = { x: to.x, y: to.y, z: to.z };
        rings.metres = metres;
        // Rather one with corners than a straight pavement, and never a tour of the quarter.
        const bends = metres / Math.max(1, flat(from, to));
        if (metres > 130 && metres < 460 && rings.length > 2 && (!best || Math.min(1.6, bends) > best.bends)) best = { rings, bends: Math.min(1.6, bends) };
      }
      if (best && k > 4) break;
    }
    return best?.rings ?? null;
  }
  ring() {
    const r = this.on;
    r.mark?.remove();
    r.after?.remove();
    const q = r.rings[r.at];
    if (r.hoops) {
      r.hoops.forEach((m, i) => {
        m.visible = i >= r.at;
        m.material.color.set(i === r.at ? '#ffd9fb' : '#a35cf0');
        m.material.opacity = i === r.at ? 1 : 0.6;
      });
      r.mark = G.pointer({ pos: r.hoops[r.at].position, height: HOOP + 0.6 }, '#c79bff', 0.9);
      r.after = null;
    } else r.mark = G.marker({ ...q, r: 2, color: '#c79bff' });
    if (!r.hoops) r.after = r.rings[r.at + 1] ? G.marker({ ...r.rings[r.at + 1], r: 1.3, color: '#7a5aa8' }) : null;
    r.pin?.remove();
    r.pin = G.map.blip({ x: q.x, z: q.z, color: '#a77be0', label: r.dare.name, category: 'dares' });
  }
  point(n) {
    const r = this.on;
    r.n = Math.max(0, r.n + n);
    G.audio?.ui?.(n > 0 ? 'move' : 'error');
    const now = medal(r.n, r.marks);
    if (now > (r.medal ?? 0)) {
      r.medal = now;
      G.audio?.ui?.('ok');
      if (now === 3) this.finish();
    }
  }
  finish() {
    const r = this.on;
    const { dare } = r;
    const dash = !!r.rings;
    const value = dash ? Math.round(r.time * 10) / 10 : Math.floor(r.n);
    const got = dash ? (r.done ? medal(value, r.marks, true) : 0) : medal(value, r.marks);
    const { dares } = G.book.data;
    const old = dares[dare.id];
    const pay = darePay(got, old?.[1] ?? 0);
    const record = got > 0 && (!old || (dash ? value < old[0] : value > old[0]));
    if (r.done) r.ghost?.finish();
    if (got > 0) dares[dare.id] = [record ? value : old[0], Math.max(got, old?.[1] ?? 0)];
    if (pay) G.econ.add(pay, 'Street challenge');
    const unit = TEXT[dare.kind].unit;
    G.ui.banner(got ? `${MEDALS[got][0].toUpperCase()}${MEDALS[got].slice(1)}` : 'Not today', [dash && !r.done ? `ring ${r.at + 1} of ${r.rings.length}` : `${value} ${unit}`, pay ? `+${money(pay)}` : '', record && old ? 'your best' : '', got < 3 ? `gold: ${r.marks[2]} ${unit}` : ''].filter(Boolean).join(' · '), { color: ['#577087', '#c88859', '#c4cfda', '#edc66c'][got] });
    G.audio?.ui?.(got ? 'win' : 'lose');
    G.emit('dare', { id: dare.id, medal: got, value });
    this.stop();
  }
  stop(text) {
    const r = this.on;
    if (!r) return;
    this.on = null;
    r.mark?.remove();
    r.after?.remove();
    r.bar?.remove();
    r.pin?.remove();
    r.stall?.stop();
    r.ghost?.stop();
    if (r.lent && r.lent.of === G.combat.weapons) {
      const c = G.combat;
      if (r.lent.had) Object.assign(c.weapons.pistol, r.lent.had);
      else delete c.weapons.pistol;
      c.select(c.weapons[r.lent.weapon] || r.lent.weapon === 'fists' ? r.lent.weapon : 'fists');
    }
    for (const m of r.hoops ?? []) {
      m.removeFromParent();
      m.material.dispose();
    }
    G.ui.objective('');
    this.rest = G.time + 4;
    if (text) G.ui.notify(text, { title: r.dare.name, seconds: 3 });
  }

  // ---- every frame --------------------------------------------------------------------------------------------------
  offers() {
    const p = G.player;
    const { idle } = this;
    let near = null;
    for (const d of this.list) {
      const far = flat(d, p.pos);
      if (idle && far < 90 && !this.marks.has(d.id)) this.marks.set(d.id, G.marker({ x: d.x, z: d.z, r: 2.6, color: '#a77be0' }));
      else if ((!idle || far > 105) && this.marks.has(d.id)) {
        this.marks.get(d.id).remove();
        this.marks.delete(d.id);
      }
      if (idle && far < 260 && !this.pins.has(d.id)) this.pins.set(d.id, G.map.blip({ x: d.x, z: d.z, color: '#7a4fb0', label: d.name, category: 'dares' }));
      else if ((!idle || far > 290) && this.pins.has(d.id)) {
        this.pins.get(d.id).remove();
        this.pins.delete(d.id);
      }
      if (idle && far < 4) near = d;
    }
    const v = p.vehicle;
    if (v?.aircraft) near = null;
    const foot = ['dash', 'sky', 'pop'].includes(near?.kind);
    const show = near && p.free && !(G.time < this.rest) && !p.boarding && (!v || (v.driver === p && Math.abs(v.speed) < 6)) && !G.encounters.scene?.met ? near : null;
    if (G.frame % 8 === 0 || !show) {
      if (show) {
        const best = this.best(show.id);
        const fits = foot ? !v : v && v.id !== 'bicycle' && !(show.kind === 'drift' && v.bike);
        this.fits = fits;
        G.ui.prompt(fits ? G.input.label('interact') : '•', fits ? `${show.name} · ${TEXT[show.kind].ask}${best?.[1] ? ` · ${MEDALS[best[1]]}` : ''}` : `${show.name} · ${foot ? 'come on foot' : show.kind === 'drift' ? 'come with a car' : 'come at the wheel'}`, 'interact');
      } else if (this.prompting) G.ui.prompt(null);
    }
    this.prompting = !!show;
    if (show && this.fits && G.input.hit('interact')) {
      G.input.eat('interact');
      G.ui.prompt(null);
      this.prompting = false;
      this.begin(show);
    }
  }
  update(dt) {
    if (G.mode !== 'play') return;
    const r = this.on;
    if (!r) return this.offers();
    const p = G.player;
    const v = p.vehicle;
    const { kind } = r.dare;
    if (G.police.level > 1) return this.stop('Not with the police behind you.');
    if (kind === 'sky') {
      if (G.air.mode !== 'canopy') return this.stop('Back on the ground.');
    } else if (kind === 'pop' && flat(p.pos, r.from) > 12) return this.stop('Too far from the stall.');
    else if (kind === 'dash' || kind === 'pop' ? v : !v || v.driver !== p) return this.stop('Called off.');
    if (G.input.hit('interact')) {
      G.input.eat('interact');
      return this.stop('Called off.');
    }
    if (r.count > 0) {
      r.count = Math.max(0, r.count - dt);
      const n = Math.ceil(r.count);
      if (n !== r.said && n <= 3) {
        r.said = n;
        G.ui.objective(n ? `${n}` : 'Go!');
        G.audio?.ui?.(n ? 'move' : 'ok');
      }
      // Whoever runs too early waits for the others.
      if (kind === 'dash' && flat(p.pos, r.from) > 4) r.count = Math.max(r.count, 0.8);
      return;
    }
    r.time = (r.time ?? 0) + dt;
    r.left -= dt;
    if (r.rings) {
      const q = r.rings[r.at];
      r.ghost?.tick(dt, p);
      const through = kind === 'sky' ? Math.hypot(q.x - p.pos.x, q.y - p.pos.y - 1, q.z - p.pos.z) < HOOP + 0.6 : flat(q, p.pos) < 2.3 && Math.abs((q.y ?? p.pos.y) - p.pos.y) < 3;
      if (through) {
        r.at++;
        r.ghost?.gate();
        G.audio?.ui?.('ok');
        if (r.at >= r.rings.length) {
          r.done = true;
          return this.finish();
        }
        this.ring();
      }
      if (G.frame % 6 === 0) {
        const now = medal(r.time, r.marks, true);
        G.ui.objective(`Ring ${r.at + 1}/${r.rings.length} · ${r.time.toFixed(1)} s · ${now ? `${MEDALS[now]} until ${r.marks[now - 1]} s` : ''}`);
      }
    } else {
      r.stall?.update(dt);
      const speed = v ? Math.hypot(v.vx, v.vz) : 0;
      if (kind === 'drift' && v.onGround && speed > SLIDE.speed && Math.abs(v.vx * Math.cos(v.heading) - v.vz * Math.sin(v.heading)) > SLIDE.side) this.point_(speed * dt);
      if (kind === 'near') {
        const near = G.stunts.passes ?? 0;
        if (r.passes === undefined) r.passes = near;
        if (near > r.passes) this.point(near - r.passes);
        r.passes = near;
      }
      if (this.on !== r) return;
      r.bar.set(clamp(r.n / r.marks[2], 0, 1), `${Math.floor(r.n)} ${TEXT[kind].unit}`);
      if (G.frame % 6 === 0) {
        const next = r.marks[medal(r.n, r.marks)];
        G.ui.objective(`${Math.ceil(r.left)} s · ${Math.floor(r.n)} ${TEXT[kind].unit} · ${MEDALS[medal(r.n, r.marks) + 1]} at ${next}`);
      }
    }
    if (r.left <= 0) this.finish();
  }
  /** Metres add up without a sound for each of them. */
  point_(n) {
    const r = this.on;
    const before = medal(r.n, r.marks);
    r.n += n;
    const now = medal(r.n, r.marks);
    if (now === before) return;
    G.audio?.ui?.('ok');
    if (now === 3) this.finish();
  }
}
export const installDares = () => (G.dares = new Dares());
