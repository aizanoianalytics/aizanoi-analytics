// Score helpers: scale-degree notation, chord spelling, melody and pattern parsing.

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  hicaz: [0, 1.5, 4, 5, 7, 8, 10],
  kurdi: [0, 1, 3, 5, 7, 8, 10],
  ussak: [0, 1.5, 3.5, 5, 7, 8, 10],
  saba: [0, 1.5, 3, 5, 7, 8, 10],
  rast: [0, 2, 3.5, 5, 7, 9, 10.5],
  huseyni: [0, 2, 3.5, 5, 7, 9, 10],
  buselik: [0, 2, 3, 5, 7, 9, 11],
};

export const FORM80 = [
  'intro', 'verse', 'chorus', 'verse', 'chorus', 'solo', 'bridge', 'chorus', 'verse', 'chorus', 'ending',
];
export const FORM64 = ['intro', 'verse', 'chorus', 'verse', 'chorus', 'solo', 'bridge', 'chorus', 'ending'];

// Small layer factories keep the song files readable; every song overrides what it needs.
export const L = {
  pad: (o = {}) => ({
    inst: 'pad', kind: 'chord', gain: 0.15, octave: 12, rev: 0.35,
    opts: { cut: 760, open: 3200, atk: 0.3, rel: 0.55 }, ...o,
  }),
  strings: (o = {}) => ({
    inst: 'strings', kind: 'chord', gain: 0.2, rev: 0.45, opts: { atk: 0.24, rel: 0.5 }, ...o,
  }),
  bass: (pattern, o = {}) => ({ inst: 'bass', kind: 'pitchPat', pattern, gain: 0.5, octave: -12, rev: 0.04, ...o }),
  upright: (pattern, o = {}) => ({
    inst: 'upright', kind: 'pitchPat', pattern, gain: 0.62, octave: -12, rev: 0.12, ring: 0.55, ...o,
  }),
  keys: (inst, pattern, o = {}) => ({
    inst, kind: 'chordPat', pattern, gain: 0.26, rev: 0.3, dly: 0.08, ...o,
  }),
  arp: (inst, pattern, o = {}) => ({
    inst, kind: 'chordPat', pattern, gain: 0.24, rev: 0.28, dly: 0.12, ring: 0.2, ...o,
  }),
  comp: (inst, o = {}) => ({ inst, kind: 'chord', gain: 0.2, rev: 0.3, ...o }),
  lead: (inst, o = {}) => ({ inst, kind: 'melody', gain: 0.36, rev: 0.32, dly: 0.16, ...o }),
};

// Scale-degree notation and chord spelling.
export const QUAL = {
  M: [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  sus: [0, 5, 7],
  dim: [0, 3, 6],
  '5': [0, 7],
  m6: [0, 3, 7, 9],
  '6': [0, 4, 7, 9],
  add9: [0, 4, 7, 14],
  m9: [0, 3, 7, 10, 14],
  '9': [0, 4, 7, 10, 14],
};

// Scale-stacked chords stay inside a makam or mode, quarter tones included.
const SCALE_STACKS = {
  s: [0, 2, 4],
  s7: [0, 2, 4, 6],
  s9: [0, 2, 4, 6, 8],
  s5: [0, 4],
  s4: [0, 3],
  s6: [0, 2, 6],
};

export function degToMidi(deg, base, scale) {
  const len = scale.length;
  const oct = Math.floor(deg / len);
  const idx = deg - oct * len;
  return base + oct * 12 + scale[idx];
}

export function mtof(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function parseChord(def, token) {
  const i = token.indexOf(':');
  const deg = parseInt(token.slice(0, i), 10);
  const qual = token.slice(i + 1);
  const base = def.key - 12 + (def.chordOct ?? 0);
  const root = degToMidi(deg, base, def.scale);
  let ivs;
  if (QUAL[qual]) {
    ivs = QUAL[qual];
  } else if (SCALE_STACKS[qual]) {
    const offs = SCALE_STACKS[qual];
    ivs = offs.map((o) => degToMidi(deg + o, base, def.scale) - root);
  } else {
    ivs = QUAL.M;
  }
  return { root, notes: ivs.map((x) => root + x), token };
}

// Melody tokens: `degree[#|b]:beats`, or `r:beats`. Degrees run through the scale,
// so 7 is the root an octave above 0 and -1 the degree below the tonic.
export function parseMelody(str, beatsPerBar) {
  const tokens = str.trim().split(/\s+/).filter((t) => t && t !== '|');
  const notes = [];
  let beat = 0;
  for (const tok of tokens) {
    const m = /^(r|-?\d+[#b]?):([0-9]*\.?[0-9]+)$/.exec(tok);
    if (!m) throw new Error('Bad melody token: ' + tok);
    const dur = parseFloat(m[2]);
    if (!(dur > 0)) throw new Error('Bad duration: ' + tok);
    if (m[1] !== 'r') {
      const dm = /^(-?\d+)([#b]?)$/.exec(m[1]);
      const deg = parseInt(dm[1], 10);
      const acc = dm[2] === '#' ? 1 : dm[2] === 'b' ? -1 : 0;
      notes.push({ beat, dur, deg, acc });
    }
    beat += dur;
  }
  const bars = Math.max(1, Math.ceil(beat / beatsPerBar - 1e-6));
  return { bars, beats: beat, notes };
}

// Pattern tokens: `value:beats`; `r:beats` is a rest. Values are semitone offsets
// (pitch patterns) or chord references handled by the scheduler.
const PAT_CACHE = new Map();

export function parsePattern(str) {
  const hit = PAT_CACHE.get(str);
  if (hit) return hit;
  const tokens = str.trim().split(/\s+/).filter((t) => t && t !== '|');
  const events = [];
  let beat = 0;
  for (const tok of tokens) {
    const idx = tok.lastIndexOf(':');
    if (idx < 1) throw new Error('Bad pattern token: ' + tok);
    const val = tok.slice(0, idx);
    const dur = parseFloat(tok.slice(idx + 1));
    if (!(dur > 0)) throw new Error('Bad pattern duration: ' + tok);
    if (val !== 'r') events.push({ beat, dur, val });
    beat += dur;
  }
  const out = { events, beats: beat };
  if (PAT_CACHE.size > 400) PAT_CACHE.clear();
  PAT_CACHE.set(str, out);
  return out;
}

export function sectionBars(def, name, beatsPerBar) {
  const sec = def.sections[name];
  if (!sec) return 0;
  if (sec.bars) return sec.bars;
  const bpb = beatsPerBar ?? (4 * def.meter[0]) / def.meter[1];
  if (sec.melody) return parseMelody(sec.melody, bpb).bars;
  if (sec.counter) return parseMelody(sec.counter, bpb).bars;
  if (sec.chords) return sec.chords.length;
  return 0;
}

export function themeName(def) {
  return def.id || def.title || '';
}

function groupBars(parsed, beatsPerBar) {
  const out = [];
  for (let i = 0; i < parsed.bars; i++) out.push([]);
  for (const n of parsed.notes) {
    const b = Math.floor(n.beat / beatsPerBar + 1e-6);
    if (b >= 0 && b < out.length) out[b].push(n);
  }
  return out;
}

export function buildPlan(def) {
  const beatLen = 60 / def.bpm;
  const beatsPerBar = (4 * def.meter[0]) / def.meter[1];
  const barDur = beatsPerBar * beatLen;
  const parts = {};
  for (const [name, sec] of Object.entries(def.sections)) {
    const bars = sectionBars(def, name, beatsPerBar);
    const mel = sec.melody ? parseMelody(sec.melody, beatsPerBar) : null;
    const counter = sec.counter ? parseMelody(sec.counter, beatsPerBar) : null;
    parts[name] = {
      name,
      bars,
      chords: sec.chords || [],
      mel,
      counter,
      melBars: mel ? groupBars(mel, beatsPerBar) : null,
      counterBars: counter ? groupBars(counter, beatsPerBar) : null,
    };
  }
  const bars = [];
  const times = {};
  for (const name of def.form) {
    const part = parts[name];
    const nth = times[name] = (times[name] ?? 0) + 1;
    if (!part) throw new Error('Missing section: ' + name);
    if (!part.chords.length) throw new Error('Missing chords: ' + name);
    for (let i = 0; i < part.bars; i++) {
      const tok = part.chords[i % part.chords.length];
      bars.push({ section: name, bar: i, of: part.bars, chord: parseChord(def, tok), token: tok, nth, last: i === part.bars - 1 });
    }
  }
  // How often each section comes at all: the last chorus may open up.
  for (const b of bars) b.final = b.nth === times[b.section] && b.nth > 1;
  return { def, beatLen, beatsPerBar, barDur, parts, bars, total: bars.length * barDur };
}

export function songSeconds(def) {
  const beatsPerBar = (4 * def.meter[0]) / def.meter[1];
  let bars = 0;
  for (const name of def.form) bars += sectionBars(def, name, beatsPerBar);
  return (bars * beatsPerBar * 60) / def.bpm;
}

// Test-time sanity check: returns a list of human-readable problems.
export function validateSong(def) {
  const issues = [];
  const bpb = (4 * def.meter[0]) / def.meter[1];
  for (const name of def.form) {
    if (!def.sections[name]) issues.push(name + ': in form but no section');
  }
  for (const [name, sec] of Object.entries(def.sections)) {
    if (!def.form.includes(name)) issues.push(name + ': section not used in form');
    if (!sec.chords || !sec.chords.length) issues.push(name + ': no chords');
    for (const tok of sec.chords || []) {
      if (!/^-?\d+:[\w]+$/.test(tok)) issues.push(name + ': bad chord ' + tok);
    }
    for (const key of ['melody', 'counter']) {
      if (!sec[key]) continue;
      try {
        const p = parseMelody(sec[key], bpb);
        const rem = Math.abs(p.beats / bpb - Math.round(p.beats / bpb));
        if (rem > 0.01) issues.push(name + ': ' + key + ' is ' + p.beats.toFixed(2) + ' beats, not whole bars');
      } catch (e) {
        issues.push(name + ': ' + e.message);
      }
    }
  }
  const steps = def.steps ?? 16;
  for (const [name, dr] of Object.entries(def.drums || {})) {
    const pats = typeof dr === 'string' ? [dr] : Array.isArray(dr) ? dr : [dr.pattern].flat();
    for (const p of pats) {
      const n = p.replace(/\s+/g, '').length;
      if (n !== steps) issues.push(name + ': drum pattern length ' + n + ' != steps ' + steps);
      if (/[^KSCHOPYTWZBDEQGRMFLlNJX.]/.test(p.replace(/\s+/g, ''))) issues.push(name + ': odd drum char in ' + p);
    }
  }
  for (const layer of def.layers || []) {
    if (!layer.inst || !layer.kind) issues.push('layer missing inst/kind');
    if (layer.pattern) {
      const pats = Array.isArray(layer.pattern) ? layer.pattern : [layer.pattern];
      for (const p of pats) {
        try {
          const parsed = parsePattern(p);
          const rem = Math.abs(parsed.beats / bpb - Math.round(parsed.beats / bpb));
          if (rem > 0.01) issues.push('layer ' + layer.inst + ' pattern ' + parsed.beats.toFixed(2) + ' beats, section ' + bpb + ' per bar');
        } catch (e) {
          issues.push('layer ' + layer.inst + ': ' + e.message);
        }
      }
    }
  }
  return issues;
}
