/** A large map of one byte per square metre, kept as blocks: what is all one surface costs four bytes. No imports, so that tests can run it. */
const B = 5;
const N = 1 << B;

export class Blocks {
  constructor(data, w, h) {
    this.w = w;
    this.h = h;
    this.cols = Math.ceil(w / N);
    const rows = Math.ceil(h / N);
    /** start of a block in `data`, or -1 - value where all of it is the same */
    this.at = new Int32Array(this.cols * rows);
    const mixed = [];
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < this.cols; c++) {
        const [x1, y1] = [Math.min(w, (c + 1) * N), Math.min(h, (r + 1) * N)];
        const first = data[r * N * w + c * N];
        let same = true;
        for (let y = r * N; same && y < y1; y++) for (let o = y * w + c * N, e = y * w + x1; o < e; o++) if (data[o] !== first) { same = false; break; }
        if (same) this.at[r * this.cols + c] = -1 - first;
        else {
          this.at[r * this.cols + c] = mixed.length * N * N;
          mixed.push(r * this.cols + c);
        }
      }
    this.data = new Uint8Array(mixed.length * N * N);
    mixed.forEach((k, i) => {
      const [c, r] = [k % this.cols, Math.floor(k / this.cols)];
      for (let y = 0; y < N && r * N + y < h; y++) this.data.set(data.subarray((r * N + y) * w + c * N, (r * N + y) * w + Math.min(w, (c + 1) * N)), (i * N + y) * N);
    });
  }
  get(i, j) {
    const a = this.at[(j >> B) * this.cols + (i >> B)];
    return a < 0 ? -1 - a : this.data[a + ((j & (N - 1)) << B) + (i & (N - 1))];
  }
}

/** Reads the first channel of a picture's pixels into `out` from `o` on. */
export function firstBytes(rgba, out, o) {
  const p = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.byteLength >> 2);
  for (let i = 0; i < p.length; i++) out[o + i] = p[i]; // the low byte: every machine that runs a browser is little-endian
}
