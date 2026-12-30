/** Shared helpers for Civciv Arena gaming lounge: storage, dated prices, chiptune synth, keys. */

export const SCORE_KEY = 'bursa-city.arcade';
export const GAME_META = {
  counter: { title: 'Dust Street', genre: '4v4 Tactical FPS', blurb: 'Four a side, buy rounds, dust alley' },
  lanes: { title: 'Highway Taxi', genre: 'Arcade Racer', blurb: 'Ring road dash against the meter' },
  blocks: { title: 'Concrete Block', genre: 'Renewal Puzzle', blurb: 'Floors up, balconies facing out' },
  park: { title: 'Tight Spot', genre: 'Parking Puzzle', blurb: 'Unblock a crowded Ataevler side street' },
};

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
export const pad2 = (n) => String(Math.floor(n)).padStart(2, '0');

/** The pixel games draw in their own small units on a canvas this many times finer, so that their lettering can be read. */
export const FINE = 4;

export function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${pad2(s / 60)}:${pad2(s % 60)}`;
}

export function fmtTL(v) {
  const n = Number(v) || 0;
  return `${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })} TL`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function stepPrice(ms, table) {
  let out = table[0][1];
  for (const [iso, val] of table) {
    if (ms >= Date.parse(iso)) out = val;
  }
  return out;
}

/** Date-aware local facts & prices for May 2024 – Oct 2026 (aligned with r5/r6/r7). */
export function loungeInfo(G) {
  const raw = G?.sky?.date ?? G?.state?.date;
  const d = raw instanceof Date && Number.isFinite(+raw)
    ? raw
    : typeof raw === 'number' && Number.isFinite(raw)
      ? new Date(raw)
      : new Date(Date.UTC(2025, 4, 15));
  const ms = +d;
  const year = clamp(d.getUTCFullYear(), 2024, 2026);
  const dateStr = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  const hourRate = stepPrice(ms, [['2024-01-01', 60], ['2025-01-01', 80], ['2026-01-01', 100]]);
  const teaPrice = stepPrice(ms, [['2024-01-01', 10], ['2025-01-01', 15], ['2026-06-04', 20], ['2026-07-02', 22.5]]);
  const simitPrice = stepPrice(ms, [['2024-01-01', 12.5], ['2024-08-19', 15], ['2025-06-16', 20]]);
  const pitchTotal = stepPrice(ms, [['2024-01-01', 1400], ['2025-01-01', 2000], ['2026-01-01', 2500]]);
  const pitchShare = Math.round(pitchTotal / 10);
  const netLabel = ms >= Date.UTC(2026, 3, 1) ? '5G' : '4.5G';
  const hasDrought = ms >= Date.UTC(2025, 8, 15);
  const hasCoveredPazar = ms >= Date.UTC(2026, 6, 20);
  const hasCadde = ms >= Date.UTC(2026, 6, 3);
  const hasDogLaw = ms >= Date.UTC(2024, 7, 2);
  return {
    date: d,
    ms,
    year,
    dateStr,
    hourRate,
    teaPrice,
    simitPrice,
    pitchTotal,
    pitchShare,
    netLabel,
    hasDrought,
    hasCoveredPazar,
    hasCadde,
    hasDogLaw,
  };
}

export function loadScores() {
  const out = { counter: 0, lanes: 0, blocks: 0, park: 0 };
  try {
    const raw = localStorage.getItem(SCORE_KEY);
    if (raw) {
      const o = JSON.parse(raw);
      for (const k of Object.keys(out)) {
        const v = Number(o && o[k]);
        if (Number.isFinite(v) && v > out[k]) out[k] = Math.round(v);
      }
    }
  } catch (e) {
    /* private mode or no storage */
  }
  return out;
}

export function recordScore(game, score) {
  const scores = loadScores();
  const v = Math.max(0, Math.round(Number(score) || 0));
  const best = scores[game] || 0;
  if (v <= best) return { best, fresh: false };
  scores[game] = v;
  try {
    localStorage.setItem(SCORE_KEY, JSON.stringify(scores));
  } catch (e) {
    /* nothing we can do */
  }
  return { best: v, fresh: true };
}

export function px(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  if (x) x.imageSmoothingEnabled = false;
  return { c, x };
}

const PREVENT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab']);

/** Arrows move along the buttons of an open panel, Enter or the pad's A presses the one that is lit. */
export function panelKeys(keys, panel) {
  const now = performance.now();
  const list = [...panel.querySelectorAll('[data-act]')].filter((b) => !b.hidden);
  const ask = list.map((b) => b.dataset.act).join();
  if (!(now - panel.seen < 300) || panel.ask !== ask) {
    panel.ask = ask;
    panel.since = now;
    panel.at = 0;
  }
  panel.seen = now;
  if (keys.hit('ArrowRight', 'ArrowDown')) panel.at++;
  if (keys.hit('ArrowLeft', 'ArrowUp')) panel.at += list.length - 1;
  panel.at %= list.length;
  list.forEach((b, i) => b.classList.toggle('is-picked', i === panel.at));
  // Whoever still hammers the keys of the game has not chosen yet.
  if (now - panel.since > 350 && keys.hit('Enter', 'NumpadEnter', 'Space')) {
    panel.seen = 0;
    list[panel.at].click();
  }
}

export function createKeys(win = window) {
  const downSet = new Set();
  const hitSet = new Set();
  const code = (e) => e.code || e.key;
  const kd = (e) => {
    const c = code(e);
    if (!downSet.has(c)) hitSet.add(c);
    downSet.add(c);
    if (PREVENT.has(c)) e.preventDefault();
  };
  const ku = (e) => {
    downSet.delete(code(e));
  };
  const blur = () => {
    downSet.clear();
    hitSet.clear();
  };
  // A gamepad plays the keys: stick or cross for the arrows, A drops, fires and confirms, B leaves.
  const padSet = new Set();
  const readPad = () => {
    const g = [...(globalThis.navigator?.getGamepads?.() ?? [])].find((p) => p?.connected);
    const on = (i) => g.buttons[i]?.pressed || g.buttons[i]?.value > 0.35;
    const now = new Set();
    if (g) {
      const [x = 0, y = 0, lx = 0] = g.axes;
      const add = (yes, ...cs) => { if (yes) for (const c of cs) now.add(c); };
      add(on(14) || x < -0.5, 'ArrowLeft');
      add(on(15) || x > 0.5, 'ArrowRight');
      add(on(12) || y < -0.5, 'ArrowUp');
      add(on(13) || y > 0.5, 'ArrowDown');
      add(lx < -0.5, 'KeyA');
      add(lx > 0.5, 'KeyD');
      add(on(0), 'Space', 'Enter');
      add(on(7), 'Space');
      add(on(1) || on(9), 'Escape');
      add(on(2), 'KeyR', 'PadX');
      add(on(3), 'KeyH', 'PadY');
      add(on(4), 'KeyZ', 'PadLB');
      add(on(5), 'KeyE', 'PadRB');
    }
    for (const c of now) if (!padSet.has(c)) { hitSet.add(c); downSet.add(c); }
    for (const c of padSet) if (!now.has(c)) downSet.delete(c);
    padSet.clear();
    for (const c of now) padSet.add(c);
  };
  readPad();
  hitSet.clear();
  win.addEventListener('keydown', kd);
  win.addEventListener('keyup', ku);
  win.addEventListener('blur', blur);
  return {
    down(...cs) {
      for (const c of cs) if (downSet.has(c)) return true;
      return false;
    },
    hit(...cs) {
      for (const c of cs) if (hitSet.has(c)) return true;
      return false;
    },
    endFrame() {
      hitSet.clear();
      readPad();
    },
    clear() {
      downSet.clear();
      hitSet.clear();
    },
    dispose() {
      win.removeEventListener('keydown', kd);
      win.removeEventListener('keyup', ku);
      win.removeEventListener('blur', blur);
    },
  };
}

const NOTE = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Per-game chiptune voice: square lead, triangle bass, noise drums, all through one master gain. */
export function createChip(G) {
  let ac = null;
  let master = null;
  let noise = null;
  let timer = 0;
  let song = null;
  let step = 0;
  let nextT = 0;

  function vol() {
    let v = 0.7;
    try {
      const m = typeof G?.settings?.master === 'number' ? G.settings.master : 1;
      const s = typeof G?.settings?.sfx === 'number'
        ? G.settings.sfx
        : G?.settings?.volume?.sfx;
      if (typeof s === 'number' && Number.isFinite(s)) v = s * m;
    } catch (e) {
      /* settings not ready yet */
    }
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function ensure() {
    if (!ac) {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return null;
      try {
        ac = new AC();
      } catch (e) {
        ac = null;
        return null;
      }
      master = ac.createGain();
      master.gain.value = 0.5 * vol();
      master.connect(ac.destination);
      const len = Math.floor(ac.sampleRate * 0.25);
      noise = ac.createBuffer(1, len, ac.sampleRate);
      const d = noise.getChannelData(0);
      let seed = 2026;
      for (let i = 0; i < len; i++) {
        seed = (seed * 16807) % 2147483647;
        d[i] = seed / 1073741823.5 - 1;
      }
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }

  function voice(wave, f0, f1, at, dur, gain) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(Math.max(20, f0), at);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g);
    g.connect(master);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  function perc(kind, at, gain) {
    if (!noise) return;
    const src = ac.createBufferSource();
    const f = ac.createBiquadFilter();
    const g = ac.createGain();
    src.buffer = noise;
    f.type = kind === 'h' ? 'highpass' : kind === 's' ? 'bandpass' : 'lowpass';
    f.frequency.value = kind === 'h' ? 6500 : kind === 's' ? 1900 : 170;
    g.gain.setValueAtTime(Math.max(0.0002, gain), at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + (kind === 'h' ? 0.03 : kind === 's' ? 0.12 : 0.18));
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(at, 0, 0.25);
  }

  function schedule(i, t, out) {
    const lead = song.lead && song.lead[i % song.lead.length];
    if (lead) voice(song.wave || 'square', NOTE(lead), 0, t, song.stepDur * (song.hold || 1.7), 0.1 * out);
    const harm = song.harm && song.harm[i % song.harm.length];
    if (harm) voice('triangle', NOTE(harm), 0, t, song.stepDur * 1.4, 0.085 * out);
    const bass = song.bass && song.bass[Math.floor(i / (song.bassEach || 2)) % song.bass.length];
    if (bass) voice('triangle', NOTE(bass), 0, t, song.stepDur * (song.bassEach || 2) * 0.9, 0.19 * out);
    const dr = song.drums && song.drums[i % song.drums.length];
    if (dr && dr !== '.') perc(dr, t, (dr === 'h' ? 0.045 : 0.15) * out);
  }

  function tick() {
    if (!song || !ac) return;
    master.gain.value = 0.5 * vol();
    while (nextT < ac.currentTime + 0.12) {
      const out = vol();
      if (out > 0) schedule(step % song.len, nextT, out);
      step++;
      nextT += song.stepDur;
    }
  }

  const SFX = {
    click: [['sq', 760, 900, 0, 0.05, 0.07]],
    type: [['sq', 1250, 0, 0, 0.022, 0.035]],
    msg: [['sq', 880, 0, 0, 0.06, 0.06], ['sq', 1175, 0, 0.07, 0.09, 0.06]],
    shoot: [['sw', 340, 90, 0, 0.09, 0.11], ['n', 's', 0, 0.07]],
    shotgun: [['sw', 190, 48, 0, 0.17, 0.15], ['n', 'k', 0, 0.18]],
    hit: [['sq', 190, 70, 0, 0.07, 0.1]],
    hurt: [['sw', 160, 60, 0, 0.2, 0.12], ['n', 'k', 0, 0.12]],
    reload: [['sq', 300, 0, 0, 0.05, 0.07], ['sq', 430, 0, 0.14, 0.06, 0.07]],
    buy: [['sq', 660, 0, 0, 0.07, 0.07], ['sq', 990, 0, 0.08, 0.1, 0.07]],
    coin: [['sq', 988, 0, 0, 0.06, 0.06], ['sq', 1319, 0, 0.06, 0.12, 0.06]],
    place: [['sq', 220, 0, 0, 0.045, 0.06]],
    slide: [['triangle', 260, 340, 0, 0.06, 0.08]],
    bump: [['sw', 180, 110, 0, 0.09, 0.08]],
    tea: [['triangle', 1046, 1318, 0, 0.08, 0.06], ['triangle', 1568, 0, 0.09, 0.11, 0.05]],
    clear: [['sq', 523, 0, 0, 0.07, 0.07], ['sq', 659, 0, 0.07, 0.07, 0.07], ['sq', 784, 0, 0.14, 0.07, 0.07], ['sq', 1047, 0, 0.21, 0.12, 0.07]],
    bad: [['sw', 220, 110, 0, 0.26, 0.1]],
    jump: [['sq', 300, 620, 0, 0.13, 0.06]],
    crash: [['sw', 150, 40, 0, 0.3, 0.15], ['n', 'k', 0, 0.26]],
    honk: [['sq', 392, 0, 0, 0.12, 0.08], ['sq', 392, 0, 0.14, 0.14, 0.08]],
    checkpoint: [['sq', 659, 0, 0, 0.07, 0.07], ['sq', 784, 0, 0.07, 0.07, 0.07], ['sq', 988, 0, 0.14, 0.16, 0.07]],
    win: [['sq', 523, 0, 0, 0.09, 0.07], ['sq', 659, 0, 0.09, 0.09, 0.07], ['sq', 784, 0, 0.18, 0.09, 0.07], ['sq', 1047, 0, 0.27, 0.22, 0.07]],
    lose: [['sq', 440, 0, 0, 0.12, 0.07], ['sq', 349, 0, 0.13, 0.12, 0.07], ['sq', 262, 0, 0.26, 0.3, 0.07]],
  };

  return {
    unlock() {
      ensure();
    },
    play(def) {
      if (!ensure()) return;
      song = {
        len: 16,
        bpm: 120,
        div: 4,
        bassEach: 2,
        wave: 'square',
        hold: 1.7,
        ...def,
      };
      song.stepDur = 60 / song.bpm / song.div;
      step = 0;
      nextT = ac.currentTime + 0.09;
      if (timer) clearInterval(timer);
      timer = setInterval(tick, 28);
      tick();
    },
    stop() {
      song = null;
      if (timer) clearInterval(timer);
      timer = 0;
    },
    sfx(name) {
      if (!ensure()) return;
      const out = vol();
      if (out <= 0) return;
      const list = SFX[name] || SFX.click;
      const t = ac.currentTime + 0.005;
      for (const n of list) {
        if (n[0] === 'n') perc(n[1], t + n[2], n[3] * out);
        else voice(n[0] === 'sq' ? 'square' : n[0] === 'sw' ? 'sawtooth' : n[0], n[1], n[2], t + n[3], n[4], n[5] * out);
      }
    },
    dispose() {
      song = null;
      if (timer) clearInterval(timer);
      timer = 0;
      if (ac) {
        try {
          ac.close();
        } catch (e) {
          /* already closed */
        }
      }
      ac = null;
      master = null;
      noise = null;
    },
  };
}
