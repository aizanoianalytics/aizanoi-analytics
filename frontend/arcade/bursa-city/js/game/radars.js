/** Speed cameras: grey boxes at the big roads that flash whoever comes by too fast. No fine, no star; the best figure stays in the City Book. */
import { G } from '../core/g.js';
import { M, propMaterial } from '../gfx/props.js';
import { Mesher } from '../gfx/mesher.js';
import { lanePoint } from '../veh/lanes.js';
import { RADARS, flashes, radarBook, radarNote } from './radarrules.js';

function box() {
  const m = new Mesher({ extra: true });
  m.data = M.iron;
  m.tint('#6f757a').tube(0, 0, 0, 0.055, 0.05, 2.35, 8, false).box(0, 0.03, 0, 0.3, 0.06, 0.3);
  m.data = M.plain;
  m.tint('#8f979c').box(0, 2.62, 0, 0.42, 0.62, 0.36);
  m.tint('#e9b91d').box(0, 2.95, 0, 0.46, 0.05, 0.4).box(0, 2.3, 0, 0.46, 0.04, 0.4);
  m.data = M.glass;
  m.tint('#14181b').box(-0.09, 2.7, 0.185, 0.16, 0.2, 0.02).box(0.1, 2.52, 0.185, 0.14, 0.12, 0.02);
  m.data = M.plain;
  m.tint('#f2efe4').box(0.1, 2.75, 0.185, 0.14, 0.14, 0.02);
  return m.build();
}

export class Radars {
  constructor() {
    const w = G.world;
    G.field.define('radar', [{ geometry: box(), material: propMaterial({ key: 'radar' }), far: 190, cast: true }]);
    this.list = RADARS.map((r) => {
      const n = w.nearestRoad(r.x, r.z, (q) => !q.tunnel && !q.bridge && !q.link && !q.round && /trunk|primary|secondary|tertiary/.test(q.cls));
      const d = r.dir > 0 ? n.s : n.road.length - n.s;
      // On the pavement, looking at those who come towards it.
      const [x, z, tx, tz] = lanePoint(n.road, r.dir, d, n.road.width / 2 + 0.75);
      const y = w.height(x, z);
      const heading = Math.atan2(-tx, -tz) + 0.25;
      G.field.add('radar', x, y - 0.03, z, heading, 1, 1, 1, null);
      w.solid.addPost(x, z, 0.12, y - 0.5, y + 3, 'radar');
      return { ...r, x, z, y, tx, tz, half: n.road.width / 2 + 1.5 };
    });
    this.near = null;
  }
  get book() {
    const { flags } = G.state;
    if (this.of !== flags.radars || !this.of) this.of = flags.radars = radarBook(flags.radars);
    return this.of;
  }
  get found() {
    return Object.keys(this.book).length;
  }
  get best() {
    return Math.max(0, ...Object.values(this.book));
  }

  update() {
    const v = G.player.vehicle;
    if (!v || v.aircraft || v.driver !== G.player) return void (this.near = null);
    if (G.frame % 20 === 0) {
      let least = 70 ** 2;
      const was = this.near;
      this.near = null;
      for (const r of this.list) {
        const d = (r.x - v.pos.x) ** 2 + (r.z - v.pos.z) ** 2;
        if (d < least) [this.near, least] = [r, d];
      }
      if (this.near !== was) this.ahead = null;
    }
    const r = this.near;
    if (!r) return;
    const [dx, dz] = [r.x - v.pos.x, r.z - v.pos.z];
    // It sees him ten metres before he is there.
    const ahead = dx * r.tx + dz * r.tz - 9;
    const side = Math.abs(dx * r.tz - dz * r.tx);
    const before = this.ahead;
    this.ahead = ahead;
    if (before === null || before === undefined || before <= 0 || ahead > 0 || side > r.half * 2 || Math.abs(r.y - v.pos.y) > 4) return;
    const kmh = Math.round(Math.hypot(v.vx, v.vz) * 3.6);
    if (flashes(kmh, r.limit)) this.flash(r, kmh, v);
  }
  flash(r, kmh, v) {
    const before = this.best;
    const first = radarNote(this.book, r.id, kmh);
    G.fx.flashlight({ x: r.x - r.tx * 0.3, y: r.y + 2.72, z: r.z - r.tz * 0.3 });
    G.audio?.play?.('camera', { at: v.pos, volume: 0.9 });
    G.ui.notify(kmh > before ? `${kmh} km/h where ${r.limit} is allowed. Your best so far.` : `${kmh} km/h where ${r.limit} is allowed. Best: ${before} km/h.`, { title: r.name, seconds: 3.5 });
    if (kmh > before) G.stunts?.record('radar', kmh);
    if (first) G.book.next = 0;
    G.emit('radar', { id: r.id, kmh, first });
  }
}
export const installRadars = () => (G.radars = new Radars());
