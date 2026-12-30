/** Plain storage for things drawn many times over, and which of them a shadow map can see. No imports, so that tests can run it. */

/** Matrices and colours of the things on one tile, in single precision: a million of them fill 76 MB instead of over 200. */
export class Store {
  constructor(place) {
    Object.assign(this, place);
    this.n = 0;
    /** lowest and highest thing: balconies of one tile hang over ten storeys */
    this.lo = this.hi = this.y;
    this.m = new Float32Array(4 * 16);
    this.c = new Float32Array(4 * 3);
  }
  /** `matrix`: 16 numbers, column by column; `color`: 0..1 rgb or null for white. */
  add(matrix, color) {
    const { n } = this;
    if ((n + 1) * 16 > this.m.length) this.resize(n * 2);
    this.m.set(matrix, n * 16);
    this.lo = Math.min(this.lo, matrix[13]);
    this.hi = Math.max(this.hi, matrix[13]);
    if (color) this.c.set(color, n * 3);
    else this.c.fill(1, n * 3, n * 3 + 3);
    return this.n++;
  }
  resize(n) {
    const [m, c] = [new Float32Array(n * 16), new Float32Array(n * 3)];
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

/** Whether a ball lies in the beam of a parallel light: a and b are its axes across the light, u and v its middle on them,
 *  r half its width. How far up the beam the thing is does not matter, for its shadow comes down it. */
export function inBox(box, x, y, z, radius) {
  const r = box.r + radius;
  const a = box.ax * x + box.ay * y + box.az * z - box.u;
  if (a > r || a < -r) return false;
  const b = box.bx * x + box.by * y + box.bz * z - box.v;
  return b <= r && b >= -r;
}
