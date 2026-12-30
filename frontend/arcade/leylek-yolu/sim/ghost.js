// The best flight so far, remembered as one point a second and small enough to
// sit in the save file. Drawn as a pale gold bird to race against.
const EVERY = 1,
  SCALE = 4,
  MOST = 900;
const cap = (v) => Math.max(-32767, Math.min(32767, Math.round(v * SCALE)));

export class Recorder {
  constructor() {
    this.points = [];
    this.due = 0;
  }
  add(f) {
    if (f.time < this.due || this.points.length >= MOST * 3) return;
    this.due += EVERY;
    // Halved along the road, so sixteen kilometres fit.
    this.points.push(cap(f.x), cap(f.y), cap(f.z / 2));
  }
  text() {
    const bytes = new Uint8Array(Int16Array.from(this.points).buffer);
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  }
}

export class Ghost {
  constructor(text) {
    const raw = atob(text),
      bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    this.p = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 6) * 3);
    this.n = this.p.length / 3;
    this.bird = { x: 0, y: 0, z: 0, yaw: 0, bank: 0, pitch: 0 };
    this.mark = 0;
    this.gap = null;
  }
  static valid(text) {
    return typeof text === 'string' && text.length >= 80 && text.length <= 9000 && /^[A-Za-z0-9+/]+=*$/.test(text);
  }
  #at(i, k) {
    const j = Math.max(0, Math.min(this.n - 1, i)) * 3 + k;
    return (this.p[j] / SCALE) * (k === 2 ? 2 : 1);
  }
  /** The bird at this second, on a smooth line through its neighbours; null once it has arrived. */
  at(time) {
    const u = time / EVERY,
      i = Math.floor(u),
      t = u - i;
    if (i >= this.n - 1) return null;
    const v = [0, 0, 0],
      d = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const a = this.#at(i - 1, k),
        b = this.#at(i, k),
        c = this.#at(i + 1, k),
        e = this.#at(i + 2, k),
        m0 = (c - a) / 2,
        m1 = (e - b) / 2;
      v[k] = b + t * (m0 + t * (3 * (c - b) - 2 * m0 - m1 + t * (2 * (b - c) + m0 + m1)));
      d[k] = m0 + t * (2 * (3 * (c - b) - 2 * m0 - m1) + t * 3 * (2 * (b - c) + m0 + m1));
    }
    const o = this.bird,
      yaw = Math.atan2(d[0], -d[2]),
      turn = Math.atan2(Math.sin(yaw - o.yaw), Math.cos(yaw - o.yaw));
    o.bank += (Math.max(-0.9, Math.min(0.9, turn * 45)) - o.bank) * 0.06;
    [o.x, o.y, o.z] = v;
    o.yaw = yaw;
    return o;
  }
  /** Seconds the living bird is ahead (+) or behind (-) at its furthest point. */
  lead(z, time) {
    while (this.mark < this.n - 1 && this.#at(this.mark, 2) > z) this.mark++;
    if (this.#at(this.mark, 2) > z) return null;
    return this.mark * EVERY - time;
  }
}
