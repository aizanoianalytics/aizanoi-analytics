/** The streets one has been on: noted as one goes, drawn on the big map, counted by neighbourhood. Rules in streetrules.js. */
import { G } from '../core/g.js';
import { DISTRICTS } from '../data/districts.js';
import { inCity } from '../world/bounds.js';
import { district } from './places.js';
import { has, pack, pieceAt, share, spot, survey, unpack } from './streetrules.js';

export class StreetsBook {
  constructor() {
    this.wait = 0;
    for (const type of ['load', 'newGame']) G.on(type, () => (this.bits = null));
  }
  /** Worked out when it is first needed. */
  get plan() {
    return (this.plan_ ??= Object.assign(survey(G.world.roads), { all: new Map(), told: 0 }));
  }
  /** Which neighbourhood a piece belongs to takes a while for all of them: a few at a time, or the rest at once. */
  place(most = Infinity) {
    const { plan } = this;
    for (let k = 0; k < most && plan.told < plan.n; k++, plan.told++) {
      const p = plan.list[plan.told];
      const [x, z] = spot(p.road, (p.from + p.to) / 2);
      p.where = inCity(x, z) ? district(G.world, x, z, true) : '';
      if (p.where) plan.all.set(p.where, (plan.all.get(p.where) ?? 0) + 1);
    }
    return plan.told === plan.n;
  }
  open() {
    const { plan } = this;
    this.place();
    this.bits = unpack(G.state.flags.streets, plan.n);
    this.done = new Map();
    this.total = 0;
    this.path = null;
    plan.list.forEach((p, k) => has(this.bits, k) && this.count(p));
  }
  count(p) {
    if (!p.where) return;
    this.done.set(p.where, (this.done.get(p.where) ?? 0) + 1);
    this.total++;
  }
  mark(k) {
    const p = this.plan.list[k];
    this.bits[k >> 3] |= 1 << (k & 7);
    this.count(p);
    if (this.path) this.draw(p);
    this.dirty = true;
    const { where } = p;
    if (!where) return;
    const [n, all] = [this.done.get(where), this.plan.all.get(where)];
    const before = share(n - 1, all), now = share(n, all);
    const mark = [50, 100].find((m) => before < m && now >= m);
    if (!mark) return;
    const pay = mark === 100 ? 1500 : 400;
    G.econ.add(pay, 'City Book');
    G.ui.notify(mark === 100 ? `Every street of ${where}. The postman asks you for the way.` : `Half the streets of ${where}.`, { title: 'City Book', icon: 'star', seconds: 5 });
  }
  /** Per neighbourhood: { name, percent }, the most travelled first; those nobody has set foot in come last. */
  list() {
    if (!this.bits) this.open();
    return DISTRICTS.map(([name]) => ({ name, percent: this.percent(name) })).sort((a, b) => b.percent - a.percent || (a.name < b.name ? -1 : 1));
  }
  percent(name) {
    if (!this.bits) this.open();
    return share(this.done.get(name), this.plan.all.get(name));
  }
  /** Of the whole city, in tenths. */
  get whole() {
    if (!this.bits) this.open();
    let all = 0;
    for (const n of this.plan.all.values()) all += n;
    return Math.floor((this.total / Math.max(1, all)) * 1000) / 10;
  }

  // ---- the map ------------------------------------------------------------------------------------------------------
  draw({ road, from, to }) {
    const [x, z] = spot(road, from);
    this.path.moveTo(x, z);
    for (const p of road.pts) if (p.s > from && p.s < to) this.path.lineTo(p.x, p.z);
    this.path.lineTo(...spot(road, to));
  }
  /** In metres of the city; `scale` pixels to one of them. */
  paint(ctx, scale) {
    if (!this.bits) this.open();
    if (!this.path) {
      this.path = new Path2D();
      this.plan.list.forEach((p, k) => has(this.bits, k) && this.draw(p));
    }
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = '#2f9a6c';
    ctx.lineCap = 'butt';
    ctx.lineWidth = Math.max(3.4, 1.7 / scale);
    ctx.stroke(this.path);
    ctx.restore();
  }

  /** Four times a second; a walker counts as well as a driver, a bus or a flight does not. */
  update(dt) {
    if ((this.wait -= dt) > 0 || G.mode !== 'play' || G.time < 6) return;
    this.wait = 0.25;
    if (!this.bits) return void (this.place(700) && this.open());
    const p = G.player;
    if (p.vehicle?.aircraft || p.state === 'fly' || G.air?.flying || G.transit.ride || p.invisible) return;
    const { x, y, z } = p.vehicle?.pos ?? p.pos;
    const n = G.world.nearestRoad(x, z);
    if (n && n.d < n.road.width / 2 + 5 && (!n.road.bridge || Math.abs(G.world.height(n.x, n.z, y + 1) - y) < 3)) {
      const k = pieceAt(this.plan, n.road, n.s);
      if (k >= 0 && !has(this.bits, k)) this.mark(k);
    }
    if (!this.dirty || G.time < (this.kept ?? 0)) return;
    this.kept = G.time + 5;
    this.dirty = false;
    G.state.flags.streets = pack(this.bits, this.plan.n);
  }
}
export const installStreetsBook = () => (G.streetsbook = new StreetsBook());
