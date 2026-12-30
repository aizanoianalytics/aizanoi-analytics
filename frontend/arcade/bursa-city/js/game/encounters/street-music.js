/**
 * What is played in the street: davul and zurna for a wedding, a saz on a corner. Own tunes, computed once and looped in
 * their place in the city.
 */
import { G } from '../../core/g.js';

const TAU = Math.PI * 2;
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const ready = new Map();

/** Notes as [pitch or 0, eighths]. A hicaz tune for a line dance, and its answer. */
const DANCE = [
  [69, 2], [70, 1], [73, 1], [74, 2], [74, 2], [76, 1], [74, 1], [73, 1], [70, 1], [69, 4],
  [69, 2], [70, 1], [73, 1], [74, 2], [76, 2], [77, 1], [76, 1], [74, 1], [73, 1], [74, 4],
  [76, 2], [77, 1], [76, 1], [74, 2], [73, 2], [74, 1], [73, 1], [70, 1], [73, 1], [70, 4],
  [73, 1], [74, 1], [73, 1], [70, 1], [69, 2], [67, 2], [69, 1], [70, 1], [69, 1], [67, 1], [69, 4],
];
/** A slow hüseyni song. */
const SONG = [
  [57, 2], [64, 2], [62, 1], [60, 1], [62, 2], [64, 3], [67, 1], [64, 4],
  [67, 2], [69, 2], [67, 1], [64, 1], [62, 2], [64, 1], [62, 1], [60, 2], [59, 4],
  [60, 2], [62, 1], [64, 1], [62, 2], [60, 2], [59, 1], [60, 1], [59, 1], [55, 1], [57, 4],
  [57, 1], [60, 1], [62, 1], [60, 1], [59, 2], [57, 2], [55, 2], [57, 6],
];

function zurna(out, sr, list, eighth, gain) {
  let t = 0;
  let ph = 0;
  let f = hz(list[0][0]);
  let lp = 0;
  const total = list.reduce((s, [, d]) => s + d, 0) * eighth;
  let k = 0;
  let left = list[0][1] * eighth;
  for (let i = 0; i < Math.min(out.length, total * sr); i++) {
    if ((left -= 1 / sr) <= 0 && k < list.length - 1) left += list[++k][1] * eighth;
    t = i / sr;
    // One long breath: the pitch slides from note to note, and trembles on the long ones.
    const into = list[k][1] * eighth - left;
    const goal = hz(list[k][0]) * (1 + 0.008 * Math.sin(TAU * 5.6 * t) * Math.min(1, into * 5));
    f += (goal - f) * (1 - Math.exp(-110 / sr));
    ph += (TAU * f) / sr;
    let v = 0;
    for (let h = 1; h < 9; h++) v += Math.sin(h * ph) * [0, 0.55, 0.9, 1, 0.62, 0.4, 0.22, 0.12, 0.07][h];
    lp += (v - lp) * 0.42;
    // The tongue between two notes.
    out[i] += lp * gain * (0.62 + 0.38 * Math.min(1, into * 26)) * Math.min(1, (total - t) * 9, t * 60);
  }
}

function thump(out, sr, at, gain) {
  let ph = 0;
  for (let j = 0, i = Math.round(at * sr); j < sr * 0.42; j++, i++) {
    const x = j / sr;
    ph += (TAU * (56 + 46 * Math.exp(-x * 26))) / sr;
    out[i % out.length] += (Math.sin(ph) + 0.34 * Math.sin(1.59 * ph) + 0.16 * Math.sin(2.3 * ph)) * Math.exp(-x * 9.5) * Math.min(1, x * 500) * gain;
  }
}
/** The thin stick on the other skin. */
function click(out, sr, at, gain) {
  for (let j = 0, i = Math.round(at * sr); j < sr * 0.06; j++, i++) {
    const x = j / sr;
    out[i % out.length] += (Math.sin(TAU * 410 * x) + 0.6 * Math.sin(TAU * 655 * x) + 0.3 * Math.sin(TAU * 1180 * x)) * Math.exp(-x * 78) * Math.min(1, x * 900) * gain;
  }
}

function pluck(out, sr, note, at, seconds, gain, seed) {
  const n = Math.max(2, Math.round(sr / hz(note)));
  const ring = new Float32Array(n);
  let a = seed * 7919 + 1;
  let was = 0;
  for (let i = 0; i < n; i++) {
    a = (a * 16807) % 2147483647;
    was = was * 0.55 + ((a / 2147483647) * 2 - 1) * 0.45;
    ring[i] = was;
  }
  const len = Math.min(sr * seconds, sr * 2.4);
  for (let j = 0, i = Math.round(at * sr); j < len; j++, i++) {
    const v = ring[j % n];
    ring[j % n] = 0.4985 * (v + ring[(j + 1) % n]);
    out[i % out.length] += v * gain * Math.min(1, j / 40, (len - j) / 500);
  }
}

const TUNES = {
  dance(sr) {
    const eighth = 0.25;
    const out = new Float32Array(Math.round(sr * 64 * eighth));
    zurna(out, sr, DANCE, eighth, 0.115);
    for (let b = 0; b < 32; b++) {
      const t = b * 0.5;
      if (b % 4 !== 3) thump(out, sr, t, b % 4 ? 0.5 : 0.75);
      if (b % 4 === 2) thump(out, sr, t + 0.25, 0.42);
      click(out, sr, t + 0.25, 0.2);
      if (b % 2 === 0) click(out, sr, t + 0.375, 0.12);
      else click(out, sr, t, 0.16);
    }
    return out;
  },
  saz(sr) {
    const eighth = 0.27;
    const all = SONG.reduce((s, [, d]) => s + d, 0);
    const out = new Float32Array(Math.round(sr * all * eighth));
    let t = 0;
    SONG.forEach(([n, d], i) => {
      // The melody string with its twin an octave up, struck again on long notes; the open string below it.
      for (let k = 0; k < d; k += d > 2 ? 2 : d) {
        const at = (t + k) * eighth;
        pluck(out, sr, n, at, d * eighth + 0.6, k ? 0.24 : 0.42, i + 1);
        pluck(out, sr, n + 12, at + 0.006, d * eighth + 0.3, 0.12, i + 40);
      }
      if (t % 4 === 0) pluck(out, sr, 45, t * eighth, 2, 0.3, i + 90);
      t += d;
    });
    return out;
  },
};

/** Starts a tune somewhere; `stop(seconds)` lets it die away. Without sound (nobody has clicked yet) it tries again. */
export function tune(name, at, volume = 1) {
  let voice = null;
  let next = 0;
  let over = false;
  const start = () => {
    const a = G.audio;
    if (!a?.ctx || !a.buses || a.ctx.state !== 'running') return;
    if (!ready.has(name)) {
      const sr = 24000;
      const data = TUNES[name](sr);
      const buffer = a.ctx.createBuffer(1, data.length, sr);
      buffer.copyToChannel(data, 0);
      ready.set(name, buffer);
    }
    voice = a.voice({ at, volume, priority: 3, attack: 0.4 }, (input, when) => {
      const src = a.ctx.createBufferSource();
      src.buffer = ready.get(name);
      src.loop = true;
      src.connect(input);
      src.start(when);
      return { nodes: [src], sources: [src], duration: Infinity, rate: src.playbackRate };
    });
  };
  return {
    tick() {
      if (over || voice?.active || G.time < next) return;
      next = G.time + 1.5;
      start();
    },
    set: (o) => voice?.set?.(o),
    stop(seconds = 0.8) {
      over = true;
      voice?.stop?.(seconds);
    },
  };
}
/** For tests: the samples of a tune at a low rate. */
export const render = (name, sr = 8000) => TUNES[name](sr);
