/**
 * The ground in squares of 1440 m, fetched when somebody comes near and in the quiet minutes after the start. Cut by
 * scripts/bursa-city/pack-ground.mjs. Until a square is there the plain ground shows; the page keeps the packed bytes and opens
 * them only for what lies around. No imports but the plain numbers, so that tests can run it.
 */
const unzigzag = (lo, hi) => {
  const z = lo | (hi << 8);
  return (z >>> 1) ^ -(z & 1);
};
const inflate = async (data) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());

export class Plots {
  /** `get(name)`: the bytes of a file. `x0`, `z0`, `tile`: where the tiles lie. */
  constructor(get, { x0, z0, tile }) {
    Object.assign(this, { get, x0, z0, tile });
    this.list = new Map();
  }

  async open() {
    const about = JSON.parse(new TextDecoder().decode(await inflate(await this.get('ground.bin'))));
    this.about = about;
    const size = about.plot * this.tile;
    for (const [key, t] of Object.entries(about.plots)) {
      const [i, j] = key.split('_').map(Number);
      const tiles = new Map();
      let corners = 0, index = 0;
      for (let k = 0; k < t.length; k += 4) {
        tiles.set(t[k + 1] * about.nx + t[k], { v: corners, n: t[k + 2], q: index, c: t[k + 3] });
        corners += t[k + 2];
        index += t[k + 3];
      }
      this.list.set(key, { key, x: this.x0 + (i + 0.5) * size, z: this.z0 + (j + 0.5) * size, half: size / 2, tiles, corners, index, file: null, bytes: null, busy: null });
    }
    return this;
  }

  /** Every tile that has ground: i, j. */
  *tiles() {
    for (const p of this.list.values()) for (const id of p.tiles.keys()) yield [id % this.about.nx, Math.floor(id / this.about.nx)];
  }
  at(i, j) {
    return this.list.get(`${Math.floor(i / this.about.plot)}_${Math.floor(j / this.about.plot)}`);
  }

  /** Brings a square in; resolves when its tiles can be read. */
  fetch(p) {
    if (p.bytes) return Promise.resolve();
    return (p.busy ??= (async () => {
      try {
        p.file ??= await this.get(`ground_${p.key}.bin`);
        p.bytes = await inflate(p.file);
      } finally {
        p.busy = null;
      }
    })());
  }

  distance(p, x, z) {
    return Math.hypot(Math.max(0, Math.abs(p.x - x) - p.half), Math.max(0, Math.abs(p.z - z) - p.half));
  }

  /** Brings in what lies within `r` metres. */
  near(x, z, r) {
    return Promise.all([...this.list.values()].filter((p) => this.distance(p, x, z) < r).map((p) => this.fetch(p)));
  }

  /** Whether all of that is there. */
  has(x, z, r) {
    for (const p of this.list.values()) if (!p.bytes && this.distance(p, x, z) < r) return false;
    return true;
  }

  /** Whether a tile can be built; if not, its square is sent for. One that cannot be had is tried again later. */
  ready(i, j) {
    const p = this.at(i, j);
    if (p.bytes) return true;
    if (!p.busy && !(performance.now() < p.again)) {
      p.again = performance.now() + 4000;
      this.fetch(p).catch(() => {});
    }
    return false;
  }

  /** Fetches the rest one after another, the nearest first, and lets go of what lies open far away. */
  async rest(eye) {
    for (;;) {
      const { x, z } = eye();
      let next = null, best = Infinity;
      for (const p of this.list.values()) {
        const d = this.distance(p, x, z);
        if (p.bytes && d > 2600) p.bytes = null;
        if (!p.file && !p.busy && !(performance.now() < p.again) && d < best) [next, best] = [p, d];
      }
      if (!next && [...this.list.values()].every((p) => p.file)) return;
      if (next) {
        next.again = performance.now() + 15000;
        try {
          next.file = await this.get(`ground_${next.key}.bin`);
        } catch { /* later */ }
      }
      await new Promise((r) => setTimeout(r, next ? 60 : 3000));
    }
  }

  /** The tile as numbers: corners in centimetres from its own corner, their surfaces, triangles. */
  read(i, j) {
    const p = this.at(i, j), b = p.bytes, { v, n, q, c } = p.tiles.get(j * this.about.nx + i);
    const { corners: V, index: Q } = p;
    const xz = new Int16Array(n * 2), index = new Uint16Array(c);
    for (const e of [0, 1]) {
      const lo = V * 2 * e + v, hi = lo + V;
      for (let k = 0, at = 0; k < n; k++) xz[k * 2 + e] = at += unzigzag(b[lo + k], b[hi + k]);
    }
    const lo = V * 4 + q, hi = lo + Q;
    for (let k = 0, top = 0; k < c; k++) {
      const d = unzigzag(b[lo + k], b[hi + k]);
      index[k] = top - d;
      if (!d) top++;
    }
    return { xz, index, sid: b.subarray(V * 4 + Q * 2 + v, V * 4 + Q * 2 + v + n) };
  }
}
