/** Plain storage for things drawn many times over, and which of them a shadow map can see. No imports, so that tests can run it. */

/** Room for numbers, cut from large sheets: asking for tens of thousands of small arrays one by one takes most of a second. */
let sheet = null, used = 0;
function room(n) {
  if (!sheet || used + n > sheet.length) [sheet, used] = [new Float32Array(Math.max(sheet ? 1 << 20 : 1 << 14, n)), 0];
  return sheet.subarray(used, (used += n));
}

/** Matrices and colours of the things on one tile, in single precision: a million of them fill 76 MB instead of over 200. */
export class Store {
  constructor(place) {
    Object.assign(this, place);
    this.n = 0;
    /** lowest and highest thing: balconies of one tile hang over ten storeys */
    this.lo = this.hi = this.y;
    this.m = room(4 * 16);
    this.c = room(4 * 3);
  }
  /** `matrix`: 16 numbers, column by column; `color`: 0..1 rgb or null for white. */
  add(matrix, color) {
    const { n } = this;
    if ((n + 1) * 16 > this.m.length) this.resize(Math.max(4, n * 2));
    this.m.set(matrix, n * 16);
    this.lo = Math.min(this.lo, matrix[13]);
    this.hi = Math.max(this.hi, matrix[13]);
    if (color) this.c.set(color, n * 3);
    else this.c.fill(1, n * 3, n * 3 + 3);
    return this.n++;
  }
  resize(n) {
    const m = room(n * 16), c = room(n * 3);
    const keep = Math.min(n, this.n);
    m.set(this.m.subarray(0, keep * 16));
    c.set(this.c.subarray(0, keep * 3));
    this.m = m;
    this.c = c;
  }
  trim() {
    if (this.m.length > Math.max(this.n, 1) * 16) this.resize(Math.max(this.n, 1));
  }
  get middle() {
    return (this.lo + this.hi) / 2;
  }
  get tall() {
    return (this.hi - this.lo) / 2;
  }
  /** Thing `i` to place `to` of an instanced mesh. */
  copy(i, mesh, to) {
    const { m, c } = this;
    const a = mesh.instanceMatrix.array, b = mesh.instanceColor.array;
    for (let v = 0, o = to * 16, q = i * 16; v < 16; v++) a[o + v] = m[q + v];
    for (let v = 0, o = to * 3, q = i * 3; v < 3; v++) b[o + v] = c[q + v];
  }
  copyAll(mesh, to) {
    const { n } = this;
    mesh.instanceMatrix.array.set(this.m.length === n * 16 ? this.m : this.m.subarray(0, n * 16), to * 16);
    mesh.instanceColor.array.set(this.c.length === n * 3 ? this.c : this.c.subarray(0, n * 3), to * 3);
  }
}

/** Lets go of the last sheet, most of it still blank. */
export function spare() {
  sheet = null;
}

/** Everything is in its place: the tiles of a kind move side by side into one piece of memory. Tens of thousands of small
 *  arrays cost more in bookkeeping than in numbers. A tile that grows later takes a piece of its own again. */
export function pack(stores) {
  let n = 0;
  for (const s of stores) n += s.n;
  const [m, c] = [new Float32Array(n * 16), new Float32Array(n * 3)];
  let o = 0;
  for (const s of stores) {
    const e = o + s.n;
    m.set(s.m.subarray(0, s.n * 16), o * 16);
    c.set(s.c.subarray(0, s.n * 3), o * 3);
    s.m = m.subarray(o * 16, e * 16);
    s.c = c.subarray(o * 3, e * 3);
    o = e;
  }
}

/** Whether a ball lies in the beam of a parallel light: a and b are its axes across the light, u and v its middle on them,
 *  r half its width. How far up the beam the thing is does not matter, for its shadow comes down it. */
export function inBox(box, x, y, z, radius) {
  const r = box.r + radius;
  const a = box.ax * x + box.ay * y + box.az * z - box.u;
  if (a > r || a < -r) return false;
  const b = box.bx * x + box.by * y + box.bz * z - box.v;
  return b <= r && b >= -r;
}
