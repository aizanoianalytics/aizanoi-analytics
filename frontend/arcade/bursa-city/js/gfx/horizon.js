/**
 * What the houses hide. Seen from a street a block of flats covers hundreds of trees, balconies and parked cars behind it;
 * the graphics card would work out every corner of them only to find a wall in front. Here the sky line is worked out
 * instead: for every half degree all round, how steeply one must look up to see over the houses that stand within 25, 40, 60 …
 * metres. Whatever lies further off and below that line is left out.
 * The idea is the horizon culling of terrains and cities (Downs, Möller, Séquin 2001, "Occlusion Horizons for Driving
 * through Urban Scenery"); written anew, and turned round: rings instead of a sweep from front to back, so that it can be
 * asked in any order. No imports, so that tests can run it.
 */
const BINS = 720;
const TURN = BINS / (Math.PI * 2);
export const RINGS = [18, 28, 40, 55, 75, 100, 135, 180, 240, 330];
const CELL = 80;
const LOW = -1e9;
const SIN = Float64Array.from({ length: BINS }, (_, k) => Math.sin(k / TURN));
const COS = Float64Array.from({ length: BINS }, (_, k) => Math.cos(k / TURN));

export class Horizon {
  /** `houses`: [{pts: [x, z, …], n, base, top}], solid from the ground to `top`. */
  constructor(houses) {
    this.cells = new Map();
    for (const b of houses) {
      let [x0, z0, x1, z1] = [1e9, 1e9, -1e9, -1e9];
      for (let i = 0; i < b.n; i++) {
        x0 = Math.min(x0, b.pts[i * 2]);
        x1 = Math.max(x1, b.pts[i * 2]);
        z0 = Math.min(z0, b.pts[i * 2 + 1]);
        z1 = Math.max(z1, b.pts[i * 2 + 1]);
      }
      // Garden sheds and kiosks hide next to nothing.
      if (b.top - b.base < 2.8 || Math.max(x1 - x0, z1 - z0) < 5) continue;
      const k = this.key((x0 + x1) / 2, (z0 + z1) / 2);
      if (!this.cells.has(k)) this.cells.set(k, []);
      this.cells.get(k).push({ pts: b.pts, n: b.n, top: b.top, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 });
    }
    /** steepness of the line over the houses, ring by ring */
    this.line = new Float32Array(BINS * RINGS.length);
    this.dist = new Float32Array(BINS + 1);
    this.ready = false;
  }

  key(x, z) {
    return Math.floor((x + 2e4) / CELL) * 4096 + Math.floor((z + 2e4) / CELL);
  }

  /** The eye is at x, y, z and may move by `slack` metres before this is asked again. */
  look(x, y, z, slack = 0) {
    const { line } = this;
    line.fill(LOW);
    Object.assign(this, { x, y, z, slack, ready: true });
    const far = RINGS[RINGS.length - 1];
    const n = Math.ceil((far + 40) / CELL);
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        const list = this.cells.get(this.key(x + i * CELL, z + j * CELL));
        if (list) for (const b of list) this.stand(b, far);
      }
    for (let r = 1; r < RINGS.length; r++)
      for (let k = 0, o = r * BINS; k < BINS; k++, o++) if (line[o - BINS] > line[o]) line[o] = line[o - BINS];
  }

  stand(b, far) {
    // Asked for a hundred houses at a time while the game runs: nothing here makes anything new.
    const { x, y, z, slack, dist, line } = this;
    const mx = b.x - x, mz = b.z - z;
    if (Math.sqrt(mx * mx + mz * mz) - b.r > far) return;
    const { pts, n } = b;
    // Far houses that do not reach the height of the eye hide nothing that matters.
    const h = b.top - y;
    if (h < -1.2) return;
    const c = Math.atan2(mx, mz);
    let lo = 1e9, hi = -1e9, near = 1e18, turned = 0;
    let px = pts[n * 2 - 2] - x, pz = pts[n * 2 - 1] - z;
    let pa = angle(px, pz, c);
    for (let i = 0; i < n; i++) {
      const qx = pts[i * 2] - x, qz = pts[i * 2 + 1] - z;
      const qa = angle(qx, qz, c);
      let step = qa - pa;
      if (step > Math.PI) step -= Math.PI * 2;
      else if (step < -Math.PI) step += Math.PI * 2;
      turned += step;
      if (qa < lo) lo = qa;
      if (qa > hi) hi = qa;
      const d = reach(px, pz, qx, qz);
      if (d < near) near = d;
      px = qx;
      pz = qz;
      pa = qa;
    }
    near = Math.sqrt(near);
    // Inside it, or so near that it reaches round behind: no telling.
    if (Math.abs(turned) > 3 || near < slack + 0.4 || hi - lo > 3.1) return;
    const less = slack ? Math.asin(Math.min(1, slack / near)) : 0;
    const base = c * TURN;
    const from = Math.ceil((lo + less) * TURN + base), to = Math.floor((hi - less) * TURN + base);
    if (to <= from) return;
    const w = Math.min(to - from, BINS);
    dist.fill(1e9, 0, w + 1);
    px = pts[n * 2 - 2] - x;
    pz = pts[n * 2 - 1] - z;
    pa = angle(px, pz, c);
    for (let i = 0; i < n; i++) {
      const qx = pts[i * 2] - x, qz = pts[i * 2 + 1] - z;
      const qa = angle(qx, qz, c);
      const ex = qx - px, ez = qz - pz;
      const up = px * ez - pz * ex;
      const k1 = Math.min(w, Math.floor(Math.max(pa, qa) * TURN + base) - from);
      for (let k = Math.max(0, Math.ceil(Math.min(pa, qa) * TURN + base) - from); k <= k1; k++) {
        const o = (k + from + BINS * 2) % BINS;
        const d = up / (SIN[o] * ez - COS[o] * ex);
        if (d > 0 && d < dist[k]) dist[k] = d;
      }
      px = qx;
      pz = qz;
      pa = qa;
    }
    for (let k = 0; k < w; k++) {
      const d = Math.max(dist[k], dist[k + 1]);
      if (d + slack > far) continue;
      const s = h > 0 ? h / (d + slack) : h / Math.max(d - slack, 0.5);
      let r = 0;
      while (RINGS[r] < d + slack) r++;
      const o = r * BINS + ((k + from + BINS * 2) % BINS);
      if (s > line[o]) line[o] = s;
    }
  }

  /** Whether something round `x`, `z`, `r` metres about and no higher than `top` lies wholly behind houses. */
  hides(x, z, r, top) {
    const dx = x - this.x, dz = z - this.z;
    const d = Math.sqrt(dx * dx + dz * dz), near = d - r;
    if (near < RINGS[0]) return false;
    let ring = RINGS.length - 1;
    while (RINGS[ring] > near) ring--;
    const h = top - this.y;
    const s = h > 0 ? h / near : h / (d + r);
    const a = Math.atan2(dx, dz) * TURN, w = Math.asin(r / d) * TURN;
    const { line } = this;
    const o = ring * BINS;
    for (let k = Math.floor(a - w), e = Math.floor(a + w); k <= e; k++) {
      if (line[o + (k < 0 ? k + BINS : k >= BINS ? k - BINS : k)] < s) return false;
    }
    return true;
  }
}

/** Direction of a point as seen from the eye, counted from `c`. */
function angle(x, z, c) {
  let a = Math.atan2(x, z) - c;
  if (a > Math.PI) a -= Math.PI * 2;
  else if (a < -Math.PI) a += Math.PI * 2;
  return a;
}
/** Distance of the origin from the stretch p–q, squared. */
function reach(px, pz, qx, qz) {
  const ex = qx - px, ez = qz - pz;
  const t = Math.max(0, Math.min(1, -(px * ex + pz * ez) / (ex * ex + ez * ez || 1)));
  const x = px + ex * t, z = pz + ez * t;
  return x * x + z * z;
}
