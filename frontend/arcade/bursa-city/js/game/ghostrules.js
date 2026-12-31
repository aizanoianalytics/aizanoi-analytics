/**
 * The ghost of the best run, rules only: how a run is written down, packed for the browser's own store and read again, and
 * how far one is ahead of it at a gate. Four times a second, whole decimetres, only what changed since the last time.
 * That a run can be kept as differences beside the save is an idea of blockdrive (PHPJunior, MIT); own code and format.
 */
export const EVERY = 0.25;
/** Nobody needs a ghost of longer than this (samples), and so many courses are kept: the oldest goes first. */
export const MOST = 2400;
export const COURSES = 48;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Recorder {
  constructor() {
    this.t = 0;
    this.due = 0;
    this.list = [];
    this.gates = [];
  }
  tick(dt, { x, y, z }, h) {
    this.t += dt;
    if (this.t < this.due || this.list.length >= MOST) return;
    // Written down at even times: between two frames the difference is some centimetres.
    this.due = (Math.floor(this.t / EVERY) + 1) * EVERY;
    this.list.push([this.t, x, y, z, h]);
  }
  gate() {
    this.gates.push(Math.round(this.t * 100) / 100);
  }
}

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
/** A whole number as one or more letters: five bits each, the sixth says that there is more. */
function put(n) {
  let v = n < 0 ? -n * 2 - 1 : n * 2;
  let out = '';
  do {
    const low = v % 32;
    v = Math.floor(v / 32);
    out += DIGITS[low + (v ? 32 : 0)];
  } while (v);
  return out;
}
/** What is kept of a run: {t, g: gates, r: the way}. */
export function pack(rec) {
  let last = [0, 0, 0, 0, 0];
  let r = '';
  for (const [t, x, y, z, h] of rec.list) {
    const now = [Math.round(t * 50), Math.round(x * 10), Math.round(y * 10), Math.round(z * 10), Math.round(h * 40)];
    r += now.map((v, i) => put(v - last[i])).join('');
    last = now;
  }
  return { t: Math.round(rec.t * 100) / 100, g: rec.gates, r };
}
/** The same back again, or null for anything that is not one. */
export function unpack(saved) {
  if (!saved || typeof saved.r !== 'string' || !(saved.t > 0) || !Array.isArray(saved.g) || !saved.g.every(Number.isFinite)) return null;
  const nums = [];
  let v = 0, k = 1;
  for (const c of saved.r) {
    const d = DIGITS.indexOf(c);
    if (d < 0) return null;
    v += (d % 32) * k;
    if (d >= 32) k *= 32;
    else {
      nums.push(v % 2 ? -(v + 1) / 2 : v / 2);
      v = 0;
      k = 1;
    }
  }
  if (nums.length % 5 || nums.length < 10 || nums.length > MOST * 5) return null;
  const last = [0, 0, 0, 0, 0];
  const list = [];
  for (let i = 0; i < nums.length; i += 5) {
    for (let j = 0; j < 5; j++) last[j] += nums[i + j];
    list.push([last[0] / 50, last[1] / 10, last[2] / 10, last[3] / 10, last[4] / 40]);
  }
  return { time: saved.t, gates: saved.g, list };
}

/** Where the ghost was `t` seconds after the start; `out` is filled and given back, with its speed in m/s. */
export function where({ list }, t, out = {}) {
  let i = out.i ?? 0;
  if (i > 0 && (i >= list.length - 1 || list[i][0] > t)) i = 0;
  while (i < list.length - 2 && list[i + 1][0] <= t) i++;
  const a = list[i], b = list[i + 1];
  const k = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0] || 1)));
  out.i = i;
  out.x = a[1] + (b[1] - a[1]) * k;
  out.y = a[2] + (b[2] - a[2]) * k;
  out.z = a[3] + (b[3] - a[3]) * k;
  out.h = a[4] + wrap(b[4] - a[4]) * k;
  out.speed = t >= b[0] ? 0 : Math.hypot(b[1] - a[1], b[3] - a[3]) / (b[0] - a[0] || 1);
  return out;
}
/** "+0.8 s" behind, "−1.2 s" ahead, null without anything to compare with. */
export const gap = (ghost, n, t) => (ghost && Number.isFinite(ghost.gates[n]) ? t - ghost.gates[n] : null);
export const gapText = (d) => `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} s`;
/** The names of the courses a gate list stands for: another way is another course. */
export const courseOf = (name, list) => {
  let n = 0;
  for (const p of list) n = (Math.imul(n, 31) + Math.round(p.x) * 7 + Math.round(p.z)) | 0;
  return `${name}:${(n >>> 0).toString(36)}`;
};
/** Puts a run into the store: the better one stays, and the oldest go when there are too many. */
export function keep(all, id, run) {
  const old = all[id];
  if (old && old.t <= run.t) return false;
  delete all[id];
  all[id] = run;
  const names = Object.keys(all);
  for (const n of names.slice(0, Math.max(0, names.length - COURSES))) delete all[n];
  return true;
}
