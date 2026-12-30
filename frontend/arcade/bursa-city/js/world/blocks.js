/** A large map of one small number (0..15) per square metre, kept as blocks: what is all one surface costs four bytes, the rest half a byte a square. No imports, so that tests can run it. */
const B = 4;
const N = 1 << B;
const SIZE = (N * N) / 2;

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
        const x1 = Math.min(w, (c + 1) * N), y1 = Math.min(h, (r + 1) * N);
        const first = data[r * N * w + c * N];
        let same = true;
        for (let y = r * N; same && y < y1; y++) for (let o = y * w + c * N, e = y * w + x1; same && o < e; o++) same = data[o] === first;
        if (same) this.at[r * this.cols + c] = -1 - first;
        else {
          this.at[r * this.cols + c] = mixed.length * SIZE;
          mixed.push(r * this.cols + c);
        }
      }
    this.data = new Uint8Array(mixed.length * SIZE);
    mixed.forEach((k, n) => {
      const c = k % this.cols, r = (k - c) / this.cols;
      for (let y = r * N; y < Math.min(h, (r + 1) * N); y++)
        for (let x = c * N; x < Math.min(w, (c + 1) * N); x++) this.data[n * SIZE + (((y & (N - 1)) << B) + (x & (N - 1)) >> 1)] |= data[y * w + x] << ((x & 1) << 2);
    });
  }
  get(i, j) {
    const a = this.at[(j >> B) * this.cols + (i >> B)];
    if (a < 0) return -1 - a;
    return (this.data[a + (((j & (N - 1)) << B) + (i & (N - 1)) >> 1)] >> ((i & 1) << 2)) & 15;
  }
}

/** Reads the first channel of a picture's pixels into `out` from `o` on. */
export function firstBytes(rgba, out, o) {
  const p = new Uint32Array(rgba.buffer, rgba.byteOffset, rgba.byteLength >> 2);
  for (let i = 0; i < p.length; i++) out[o + i] = p[i]; // the low byte: every machine that runs a browser is little-endian
}
