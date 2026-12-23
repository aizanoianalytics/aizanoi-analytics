// Bakes the analytic terrain into two scrolling (toroidal) texture windows:
// a fine one around the bird and a coarse one out to the horizon.
const N = 512;

export class Window {
  constructor(gl, terrain, texel) {
    this.gl = gl;
    this.t = terrain;
    this.texel = texel;
    this.h = new Float32Array(N * N);
    this.c = new Uint8Array(N * N * 4);
    this.n = new Uint8Array(N * N * 4);
    this.crease = new Float32Array(N * N);
    const make = (internal, format, type, filter) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, internal, N, N);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      return tex;
    };
    this.texH = make(gl.R32F, 0, 0, gl.NEAREST);
    this.texC = make(gl.RGBA8, 0, 0, gl.LINEAR);
    this.texN = make(gl.RGBA8, 0, 0, gl.LINEAR);
    this.x0 = null;
    this.z0 = 0;
    this.o = { fine: texel < 20 };
  }

  dispose() {
    const gl = this.gl;
    gl.deleteTexture(this.texH);
    gl.deleteTexture(this.texC);
    gl.deleteTexture(this.texN);
  }

  /** Fill texel rectangle [x0,x1) × [z0,z1) in absolute texel coordinates. */
  #heights(x0, x1, z0, z1) {
    const { h, c, crease, o, texel, t } = this;
    for (let z = z0; z < z1; z++)
      for (let x = x0; x < x1; x++) {
        t.sample(x * texel, z * texel, o);
        const k = (z & (N - 1)) * N + (x & (N - 1)),
          q = k * 4;
        h[k] = o.h;
        crease[k] = o.crease;
        c[q] = o.r > 255 ? 255 : o.r;
        c[q + 1] = o.g > 255 ? 255 : o.g;
        c[q + 2] = o.b > 255 ? 255 : o.b;
        c[q + 3] = o.p * 16;
      }
  }

  #normals(x0, x1, z0, z1) {
    const { h, n, crease, texel } = this,
      m = N - 1;
    for (let z = z0; z < z1; z++)
      for (let x = x0; x < x1; x++) {
        const k = (z & m) * N + (x & m),
          q = k * 4;
        const dx = (h[(z & m) * N + ((x + 1) & m)] - h[(z & m) * N + ((x - 1) & m)]) / (2 * texel);
        const dz = (h[((z + 1) & m) * N + (x & m)] - h[((z - 1) & m) * N + (x & m)]) / (2 * texel);
        const l = 1 / Math.sqrt(dx * dx + dz * dz + 1);
        n[q] = (-dx * l * 0.5 + 0.5) * 255;
        n[q + 1] = (-dz * l * 0.5 + 0.5) * 255;
        n[q + 2] = crease[k] * 255;
        n[q + 3] = 255;
      }
  }

  #uploadRows(z0, z1) {
    const gl = this.gl,
      m = N - 1;
    let from = z0;
    while (from < z1) {
      const row = from & m,
        count = Math.min(z1 - from, N - row);
      gl.bindTexture(gl.TEXTURE_2D, this.texH);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, N, count, gl.RED, gl.FLOAT, this.h, row * N);
      gl.bindTexture(gl.TEXTURE_2D, this.texC);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, N, count, gl.RGBA, gl.UNSIGNED_BYTE, this.c, row * N * 4);
      gl.bindTexture(gl.TEXTURE_2D, this.texN);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, N, count, gl.RGBA, gl.UNSIGNED_BYTE, this.n, row * N * 4);
      from += count;
    }
  }

  #uploadColumns(x0, x1) {
    const gl = this.gl,
      m = N - 1;
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, N);
    let from = x0;
    while (from < x1) {
      const col = from & m,
        count = Math.min(x1 - from, N - col);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, col);
      gl.bindTexture(gl.TEXTURE_2D, this.texH);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, col, 0, count, N, gl.RED, gl.FLOAT, this.h, 0);
      gl.bindTexture(gl.TEXTURE_2D, this.texC);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, col, 0, count, N, gl.RGBA, gl.UNSIGNED_BYTE, this.c, 0);
      gl.bindTexture(gl.TEXTURE_2D, this.texN);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, col, 0, count, N, gl.RGBA, gl.UNSIGNED_BYTE, this.n, 0);
      from += count;
    }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
  }

  /** Rows that can be baked ahead of time, so loading can yield between slices. */
  *fill(camX, camZ) {
    const x0 = Math.round(camX / this.texel) - N / 2,
      z0 = Math.round(camZ / this.texel) - N / 2;
    for (let r = 0; r < N; r += 64) {
      this.#heights(x0, x0 + N, z0 + r, z0 + r + 64);
      yield r / N;
    }
    this.#normals(x0, x0 + N, z0, z0 + N);
    this.x0 = x0;
    this.z0 = z0;
    this.#uploadRows(z0, z0 + N);
  }

  update(camX, camZ) {
    const step = 8,
      nx = Math.round(camX / this.texel) - N / 2,
      nz = Math.round(camZ / this.texel) - N / 2;
    let dx = nx - this.x0,
      dz = nz - this.z0;
    if (Math.abs(dx) > N / 2 || Math.abs(dz) > N / 2) {
      for (const _ of this.fill(camX, camZ));
      return;
    }
    if (Math.abs(dz) >= step) {
      dz = Math.sign(dz) * step;
      const a = dz > 0 ? this.z0 + N : this.z0 + dz,
        b = dz > 0 ? this.z0 + N + dz : this.z0;
      this.#heights(this.x0, this.x0 + N, a, b);
      this.z0 += dz;
      const na = Math.max(this.z0, a - 1),
        nb = Math.min(this.z0 + N, b + 1);
      this.#normals(this.x0, this.x0 + N, na, nb);
      this.#uploadRows(na, nb);
    } else if (Math.abs(dx) >= step) {
      dx = Math.sign(dx) * step;
      const a = dx > 0 ? this.x0 + N : this.x0 + dx,
        b = dx > 0 ? this.x0 + N + dx : this.x0;
      this.#heights(a, b, this.z0, this.z0 + N);
      this.x0 += dx;
      const na = Math.max(this.x0, a - 1),
        nb = Math.min(this.x0 + N, b + 1);
      this.#normals(na, nb, this.z0, this.z0 + N);
      this.#uploadColumns(na, nb);
    }
  }
}

/** Grid patches for the nested rings: a full patch and one with its middle open. */
export function gridMesh(half, hole) {
  const side = half * 2 + 1,
    verts = new Float32Array(side * side * 2),
    index = [];
  for (let z = 0; z < side; z++)
    for (let x = 0; x < side; x++) {
      verts[(z * side + x) * 2] = x - half;
      verts[(z * side + x) * 2 + 1] = z - half;
    }
  for (let z = 0; z < half * 2; z++)
    for (let x = 0; x < half * 2; x++) {
      if (hole && x >= half - hole && x < half + hole && z >= half - hole && z < half + hole) continue;
      const a = z * side + x,
        b = a + 1,
        c = a + side,
        d = c + 1;
      if ((x + z) & 1) index.push(a, c, b, b, c, d);
      else index.push(a, c, d, a, d, b);
    }
  return { verts, index: new Uint16Array(index) };
}
