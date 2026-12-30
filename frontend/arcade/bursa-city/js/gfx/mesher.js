/** Collects simple shapes into one geometry: position, normal, uv, vertex colour and four free numbers per vertex. */
import * as THREE from '../vendor/three.module.min.js';

export class Mesher {
  constructor({ extra = false } = {}) {
    this.p = [];
    this.n = [];
    this.t = [];
    this.c = [];
    this.e = extra ? [] : null;
    this.i = [];
    this.color = [1, 1, 1];
    this.data = [0, 0, 0, 0];
    this.m = null;
  }
  get count() {
    return this.p.length / 3;
  }
  vert(x, y, z, nx, ny, nz, u = 0, v = 0) {
    const m = this.m;
    if (m) {
      const e = m.elements;
      const X = e[0] * x + e[4] * y + e[8] * z + e[12];
      const Y = e[1] * x + e[5] * y + e[9] * z + e[13];
      const Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      const A = e[0] * nx + e[4] * ny + e[8] * nz;
      const B = e[1] * nx + e[5] * ny + e[9] * nz;
      const C = e[2] * nx + e[6] * ny + e[10] * nz;
      const L = Math.hypot(A, B, C) || 1;
      this.p.push(X, Y, Z);
      this.n.push(A / L, B / L, C / L);
    } else {
      this.p.push(x, y, z);
      this.n.push(nx, ny, nz);
    }
    this.t.push(u, v);
    const { color, data } = this;
    this.c.push(color[0], color[1], color[2]);
    if (this.e) this.e.push(data[0], data[1], data[2], data[3]);
    return this.p.length / 3 - 1;
  }
  /** Four corners, counter-clockwise seen from the front; uv runs 0..u, 0..v. */
  quad(a, b, c, d, u = 1, v = 1, u0 = 0, v0 = 0) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = d[0] - a[0];
    const vy = d[1] - a[1];
    const vz = d[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const L = Math.hypot(nx, ny, nz) || 1;
    nx /= L;
    ny /= L;
    nz /= L;
    const o = this.vert(...a, nx, ny, nz, u0, v0);
    this.vert(...b, nx, ny, nz, u0 + u, v0);
    this.vert(...c, nx, ny, nz, u0 + u, v0 + v);
    this.vert(...d, nx, ny, nz, u0, v0 + v);
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
    return this;
  }
  tri(a, b, c) {
    this.quad(a, b, c, c);
    this.i.length -= 3;
    return this;
  }
  /** Axis-aligned box by centre and size (use `at` for a turned frame). `skip` leaves faces out: any of "+x-x+y-y+z-z". */
  box(x, y, z, sx, sy, sz, skip = '') {
    const a = x - sx / 2;
    const b = x + sx / 2;
    const c = y - sy / 2;
    const d = y + sy / 2;
    const e = z - sz / 2;
    const f = z + sz / 2;
    if (!skip.includes('+z')) this.quad([a, c, f], [b, c, f], [b, d, f], [a, d, f], sx, sy);
    if (!skip.includes('-z')) this.quad([b, c, e], [a, c, e], [a, d, e], [b, d, e], sx, sy);
    if (!skip.includes('+x')) this.quad([b, c, f], [b, c, e], [b, d, e], [b, d, f], sz, sy);
    if (!skip.includes('-x')) this.quad([a, c, e], [a, c, f], [a, d, f], [a, d, e], sz, sy);
    if (!skip.includes('+y')) this.quad([a, d, f], [b, d, f], [b, d, e], [a, d, e], sx, sz);
    if (!skip.includes('-y')) this.quad([a, c, e], [b, c, e], [b, c, f], [a, c, f], sx, sz);
    return this;
  }
  /** Upright tapered cylinder, or along any direction with `at`. */
  tube(x, y, z, r0, r1, h, seg = 8, caps = true) {
    const o = this.count;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      const s = Math.sin(a);
      const c = Math.cos(a);
      const ny = (r0 - r1) / h;
      this.vert(x + s * r0, y, z + c * r0, s, ny, c, k / seg, 0);
      this.vert(x + s * r1, y + h, z + c * r1, s, ny, c, k / seg, h);
    }
    for (let k = 0; k < seg; k++) {
      const q = o + k * 2;
      this.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
    }
    if (caps) {
      const t = this.count;
      this.vert(x, y + h, z, 0, 1, 0, 0.5, 0.5);
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        this.vert(x + Math.sin(a) * r1, y + h, z + Math.cos(a) * r1, 0, 1, 0, 0.5 + Math.sin(a) / 2, 0.5 + Math.cos(a) / 2);
      }
      for (let k = 0; k < seg; k++) this.i.push(t, t + k + 1, t + k + 2);
    }
    return this;
  }
  sphere(x, y, z, r, seg = 10, rings = 6, sy = 1) {
    const o = this.count;
    for (let j = 0; j <= rings; j++)
      for (let k = 0; k <= seg; k++) {
        const b = (j / rings) * Math.PI;
        const a = (k / seg) * Math.PI * 2;
        const nx = Math.sin(b) * Math.sin(a);
        const ny = Math.cos(b);
        const nz = Math.sin(b) * Math.cos(a);
        this.vert(x + nx * r, y + ny * r * sy, z + nz * r, nx, ny / sy, nz, k / seg, 1 - j / rings);
      }
    for (let j = 0; j < rings; j++)
      for (let k = 0; k < seg; k++) {
        const q = o + j * (seg + 1) + k;
        this.i.push(q, q + seg + 1, q + 1, q + 1, q + seg + 1, q + seg + 2);
      }
    return this;
  }
  /** Runs fn with everything placed at x,y,z and turned by `ry` (heading: 0 looks along +z). */
  at(x, y, z, ry, fn, scale = 1) {
    const old = this.m;
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    if (scale !== 1) m.scale(new THREE.Vector3(scale, scale, scale));
    this.m = old ? old.clone().multiply(m) : m;
    fn(this);
    this.m = old;
    return this;
  }
  tint(hex, k = 1) {
    const c = new THREE.Color(hex);
    this.color = [c.r * k, c.g * k, c.b * k];
    return this;
  }
  get empty() {
    return !this.i.length;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    // Plain loops: a mapping function per number costs seconds over the whole city.
    const n = new Int8Array(this.n.length);
    for (let k = 0; k < n.length; k++) n[k] = Math.round(this.n[k] * 127);
    const c = new Uint8Array(this.c.length);
    for (let k = 0; k < c.length; k++) c[k] = Math.min(255, Math.round(this.c[k] * 255));
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3, true));
    if (this.e) {
      // Shares of one, nearly always: a byte each will do.
      const e = new Uint8Array(this.e.length);
      let fits = true;
      for (let k = 0; fits && k < e.length; k++) {
        const v = this.e[k];
        if (!(v >= 0 && v <= 1)) fits = false;
        e[k] = Math.round(v * 255);
      }
      g.setAttribute('extra', fits ? new THREE.BufferAttribute(e, 4, true) : new THREE.Float32BufferAttribute(this.e, 4));
    }
    const Index = this.count > 65535 ? Uint32Array : Uint16Array;
    g.setIndex(new THREE.BufferAttribute(new Index(this.i), 1));
    g.computeBoundingSphere();
    return g;
  }
}
