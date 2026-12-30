// Menu and mission themes, all original and all looping except the win sting.

import { SCALES, L } from './score.js';

const MAJ = SCALES.major;
const MIN = SCALES.minor;
const PHR = SCALES.phrygian;
const DOR = SCALES.dorian;

// ─── menu: wide, warm, 100 bpm, ney and strings ──────────────────────────────
const MENU = {
  id: 'menu',
  title: 'Ataevler, Slowly',
  artist: 'Bursa City Ensemble',
  bpm: 100,
  meter: [4, 4],
  steps: 16,
  kit: 'jazz',
  key: 65,
  scale: MAJ,
  form: ['a', 'b', 'a2', 'c'],
  sections: {
    a: {
      bars: 8,
      chords: ['0:M', '4:M', '5:m', '3:M'],
      melody:
        '4:1.5 5:.5 7:1 5:1 | ' +
        '6:.5 5:.5 4:.5 5:.5 4:1 2:1 | ' +
        '2:1 3:.5 4:.5 5:1 3:1 | ' +
        '4:.5 3:.5 2:1 1:2 | ' +
        '4:1.5 5:.5 7:1 6:1 | ' +
        '5:.5 4:.5 3:.5 4:.5 5:1 3:1 | ' +
        '2:1 3:.5 4:.5 3:1 1:1 | ' +
        '2:.5 1:.5 0:1 0:2',
    },
    b: {
      bars: 8,
      chords: ['3:M', '4:M', '5:m', '0:M'],
      melody:
        '3:1 5:.5 4:.5 3:1 2:1 | ' +
        '4:1 5:.5 4:.5 3:1 2:1 | ' +
        '5:1 6:.5 7:.5 6:1 5:1 | ' +
        '4:.5 5:.5 4:.5 3:.5 4:2 | ' +
        '3:1 5:.5 4:.5 3:1 1:1 | ' +
        '2:1 3:.5 4:.5 3:1 2:1 | ' +
        '1:1 2:.5 3:.5 4:1 2:1 | ' +
        '3:.5 2:.5 1:1 0:2',
    },
    a2: {
      bars: 8,
      chords: ['0:M', '4:M', '5:m', '3:M'],
      melody:
        '4:1.5 5:.5 7:1 5:.5 6:.5 | ' +
        '5:.5 4:.5 3:.5 4:.5 5:1 4:1 | ' +
        '2:1 3:.5 4:.5 5:1 4:.5 3:.5 | ' +
        '2:.5 1:.5 2:1 4:2 | ' +
        '4:1.5 5:.5 7:1 6:.5 5:.5 | ' +
        '4:.5 3:.5 2:.5 4:.5 3:1 5:1 | ' +
        '4:.5 5:.5 4:.5 3:.5 2:1 3:1 | ' +
        '2:.5 1:.5 0:1 0:2',
    },
    c: {
      bars: 8,
      chords: ['5:m', '3:M', '0:M', '4:M'],
      melody:
        '5:1 6:.5 5:.5 4:1 3:1 | ' +
        '4:1 5:.5 4:.5 3:1 2:1 | ' +
        '3:1 4:.5 5:.5 4:1 2:1 | ' +
        '3:1 4:.5 3:.5 2:1 1:1 | ' +
        '5:1 4:.5 3:.5 2:1 1:1 | ' +
        '2:1 3:.5 4:.5 5:1 4:1 | ' +
        '3:.5 4:.5 5:.5 6:.5 5:1 4:1 | ' +
        '4:.5 3:.5 2:1 0:2',
    },
  },
  drums: {
    a: 'P.H. ..B. P.H. ..B.',
    b: 'P.H. M.BH P.H. ..B.',
    a2: 'P.H. M.BH P.H. ..B.',
    c: 'P.H. ..B. P.HM ..B.',
  },
  drumGain: 0.62,
  layers: [
    L.pad({
      gain: 0.18, rev: 0.5, sections: ['a', 'b', 'a2', 'c'],
      opts: { cut: 360, open: 1400, atk: 0.45, rel: 0.8, wave: 'sawtooth', detune: 8 },
    }),
    L.strings({ gain: 0.22, octave: 12, rev: 0.52, sections: ['a', 'b', 'a2', 'c'] }),
    L.upright('0:2 7:1 5:1', { gain: 0.56, rev: 0.16, ring: 0.7, sections: ['a', 'b', 'a2', 'c'] }),
    L.keys('guitar', 'c0:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c0:.25 c1:.25 c2:.25 c3:.25 c4:.25 c3:.25 c2:.25 c1:.25 c0:.25 c1:.25', {
      gain: 0.2, rev: 0.32, dly: 0.14, ring: 0.32, sections: ['a', 'b', 'a2', 'c'],
    }),
    L.lead('flute', {
      gain: 0.44, rev: 0.46, dly: 0.24, sections: ['a', 'b', 'a2', 'c'],
      opts: { breath: 0.14, vib: 0.009, atk: 0.08 },
    }),
    L.lead('strings', {
      gain: 0.27, rev: 0.5, dly: 0.12, sections: ['a2', 'c'], octave: 12,
      opts: { atk: 0.12, rel: 0.4, ensemble: 7 },
    }),
    L.lead('rhodes', {
      gain: 0.3, rev: 0.38, dly: 0.16, sections: ['b'], octave: -12,
      opts: { index: 1.15, sus: 0.5, rel: 0.2 },
    }),
    L.arp('pluck', 'c1:.5 c2:.5 c3:.5 c4:.5 c2:.5 c3:.5 c4:.5 c3:.5', {
      sections: ['a2', 'c'], gain: 0.15, rev: 0.42, dly: 0.24, ring: 0.35, octave: 24,
    }),
  ],
};

// ─── chase ───────────────────────────────────────────────────────────────────
const CHASE = {
  id: 'chase',
  title: 'Lodos Chase',
  artist: 'Bursa City Ensemble',
  bpm: 140,
  meter: [4, 4],
  steps: 16,
  kit: 'rock',
  key: 57,
  scale: PHR,
  form: ['a', 'b', 'a', 'b'],
  sections: {
    a: {
      bars: 8,
      chords: ['0:m', '0:m', '1:M', '6:M'],
      melody:
        '0:.25 0:.25 3:.25 0:.25 2:.25 0:.25 1:.25 0:.25 0:.25 0:.25 3:.25 0:.25 4:.25 3:.25 2:.25 1:.25 | ' +
        '0:.25 0:.25 3:.25 0:.25 2:.25 0:.25 1:.25 0:.25 0:.25 3:.25 4:.25 3:.25 2:.25 1:.25 0:.25 1:.25 | ' +
        '1:.25 1:.25 4:.25 1:.25 3:.25 1:.25 2:.25 1:.25 1:.25 1:.25 4:.25 1:.25 5:.25 4:.25 3:.25 2:.25 | ' +
        '2:.25 4:.25 2:.25 4:.25 0:.25 0:.25 1:.25 0:.25 2:.25 1:.25 0:.25 0:.25 0:.5 0:.5 | ' +
        '0:.25 0:.25 3:.25 0:.25 4:.25 0:.25 3:.25 0:.25 2:.25 3:.25 4:.25 5:.25 4:.25 3:.25 2:.25 1:.25 | ' +
        '0:.25 2:.25 3:.25 2:.25 0:.25 2:.25 3:.25 2:.25 0:.5 1:.5 0:.25 2:.25 0:.25 0:.25 | ' +
        '1:.25 1:.25 4:.25 1:.25 5:.25 4:.25 3:.25 2:.25 1:.25 1:.25 4:.25 1:.25 3:.25 2:.25 1:.25 0:.25 | ' +
        '0:.25 0:.25 1:.25 0:.25 4:.25 3:.25 2:.25 1:.25 0:.5 0:.5 0:.5 0:.5',
    },
    b: {
      bars: 8,
      chords: ['5:M', '6:M', '1:M', '0:m'],
      melody:
        '5:.5 5:.5 5:.25 4:.25 5:.5 6:.5 5:.5 4:.5 5:.5 | ' +
        '3:.5 4:.5 5:.5 4:.5 3:1 2:1 | ' +
        '1:.25 1:.25 4:.25 1:.25 3:.25 1:.25 2:.25 1:.25 1:.5 3:.5 4:.5 5:.5 | ' +
        '4:.25 3:.25 2:.25 1:.25 0:.5 0:.5 0:.5 1:.25 0:.25 0:.25 0:.25 0:.5 | ' +
        '5:.5 6:.5 5:.5 4:.5 5:.5 6:.5 7:.5 5:.5 | ' +
        '6:.5 5:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 | ' +
        '1:.25 1:.25 4:.25 1:.25 5:.25 4:.25 3:.25 2:.25 1:.5 3:.5 1:.5 0:.5 | ' +
        '0:.25 0:.25 1:.25 0:.25 4:.25 3:.25 2:.25 1:.25 0:.5 0:.5 0:.5 0:.5',
    },
  },
  drums: {
    a: ['K... S... K.K. S..K', 'K... S... K.K. S..K', 'K... S... K.K. S..K', 'K... S... S.SS TTTT'],
    b: ['K..K S..K K..K S.Z.', 'K..K S..K K..K S.Z.', 'K..K S..K K..K S.Z.', 'K... S..K SSST TTTT'],
  },
  drumGain: 0.86,
  drumDrive: 1.3,
  layers: [
    L.pad({
      gain: 0.14, rev: 0.3, sections: ['a', 'b'],
      opts: { cut: 380, open: 1700, atk: 0.2, rel: 0.4, wave: 'sawtooth', detune: 8 },
    }),
    L.lead('baglama', {
      gain: 0.33, drive: 2.0, rev: 0.18, dly: 0.1, sections: ['a', 'b'],
    }),
    L.comp('organ', {
      gain: 0.17, drive: 1.5, gate: 0.86, rev: 0.24, sections: ['a', 'b'],
      opts: { cut: 2600, sus: 0.8 },
    }),
    L.arp('guitar', 'T:.25 r:.25 T:.5 T:.25 r:.25 T:.25 T:.25 T:.25 T:.25 r:.25 T:.25 r:.25 T:.25 T:.25 r:.25', {
      gain: 0.17, drive: 1.45, ring: 0.4, rev: 0.16, dly: 0.04, strum: 0.01, octave: 12, sections: ['a', 'b'],
      opts: { atk: 0.012 },
    }),
    L.bass('0:.5 0:.5 0:.5 0:.5 0:.5 0:.5 12:.5 0:.5', {
      gain: 0.56, drive: 1.35, gate: 0.6, rev: 0.03, sections: ['a', 'b'],
    }),
  ],
};

// ─── stealth ─────────────────────────────────────────────────────────────────
const STEALTH = {
  id: 'stealth',
  title: 'Quiet Stairwell',
  artist: 'Bursa City Ensemble',
  bpm: 96,
  meter: [4, 4],
  steps: 16,
  kit: 'jazz',
  key: 62,
  scale: MIN,
  form: ['a', 'b'],
  sections: {
    a: {
      bars: 4,
      chords: ['0:m', '0:m', '1:M', '0:m'],
      melody:
        '0:.25 r:.25 0:.25 3:.25 r:.25 2:.25 0:.5 r:.25 2:.25 3:.25 2:.25 r:1 | ' +
        'r:.25 0:.25 2:.25 r:.25 3:.25 2:.25 0:.5 r:.25 1:.25 0:.25 3:.25 r:1 | ' +
        '1:.25 r:.25 1:.25 4:.25 r:.25 3:.25 1:.5 r:.25 3:.25 4:.25 3:.25 r:1 | ' +
        'r:.25 1:.25 2:.25 r:.25 4:.25 3:.25 1:.5 r:.25 0:.25 2:.25 1:.25 r:1',
    },
    b: {
      bars: 4,
      chords: ['3:m', '0:m', '4:M', '0:m'],
      melody:
        '3:1 r:.5 5:.5 4:1 r:1 | ' +
        '3:.5 r:.5 2:.5 r:.5 0:1 r:1 | ' +
        '1:.5 r:.25 2:.25 3:.5 r:.5 4:.5 r:.25 3:.25 2:.5 r:.25 1:.25 | ' +
        '0:.5 r:.5 3:.5 r:.5 0:.5 r:.5 0:.5 r:.5',
    },
  },
  // form repeats short 4-bar sections twice through the arrangement
  drums: {
    a: ['K.H. ..R. .M.H ..R.', 'K.H. ..R. .M.H ..R.', 'K.H. ..R. .M.H ..R.', 'K.H. ..R. .M.H ..RY'],
    b: ['K.H. ..R. K.H. ..R.', 'K.H. ..R. K.HM ..R.', 'K.H. ..R. K.H. ..R.', 'K.H. ..R. K.H. ..R.'],
  },
  drumGain: 0.64,
  layers: [
    L.pad({
      gain: 0.12, rev: 0.45, sections: ['a', 'b'],
      opts: { cut: 280, open: 850, atk: 0.5, rel: 0.8, wave: 'triangle', detune: 5 },
    }),
    L.upright('0:.5 r:.5 0:.5 r:.5 7:.5 r:.5 5:.5 r:.5', {
      gain: 0.58, ring: 0.5, rev: 0.14, gate: 0.8, sections: ['a', 'b'],
    }),
    L.arp('pluck', 'c0:.25 r:.25 c2:.25 r:.25 c1:.25 r:.25 c3:.25 r:.25 c0:.25 r:.25 c2:.25 r:.25 c1:.25 c2:.25 r:.25 r:.25', {
      gain: 0.2, rev: 0.3, dly: 0.16, ring: 0.12, octave: 12, sections: ['a', 'b'],
    }),
    L.keys('rhodes', 'r:.5 c2:.25 r:.25 r:.5 c1:.25 c3:.25 r:.5 c2:.25 r:.25 r:.5 c1:.25 r:.25', {
      gain: 0.22, rev: 0.34, dly: 0.12, opts: { index: 0.9, sus: 0.3, rel: 0.1 }, sections: ['a', 'b'],
    }),
    L.lead('rhodes', {
      gain: 0.42, rev: 0.34, dly: 0.2, sections: ['a', 'b'],
      opts: { index: 1.1, sus: 0.3, rel: 0.18, atk: 0.01 },
    }),
    L.arp('pluck', 'c2:.25 r:.25 c3:.25 r:.5 c1:.25 r:.25 c2:.25 r:.5 c3:.25 r:.25 c4:.25 r:.25 c2:.25 r:.25', {
      sections: ['a', 'b'], gain: 0.14, rev: 0.4, dly: 0.22, ring: 0.28, octave: 24,
    }),
  ],
};

// ─── tension ─────────────────────────────────────────────────────────────────
const TENSION = {
  id: 'tension',
  title: 'Under the Overpass',
  artist: 'Bursa City Ensemble',
  bpm: 124,
  meter: [4, 4],
  steps: 16,
  kit: 'pop',
  key: 57,
  scale: PHR,
  form: ['a', 'b'],
  sections: {
    a: {
      bars: 8,
      chords: ['0:m', '0:m', '1:M', '0:m'],
      melody:
        '0:2.5 1:.5 0:1 | 0:2.5 1:.5 0:1 | 1:2 4:1 3:1 | 2:1.5 4:.5 3:1 2:1 | ' +
        '0:2.5 1:.5 0:1 | 4:2 5:1 4:1 | 1:2 4:1 3:1 | 2:1 1:1 0:2',
    },
    b: {
      bars: 8,
      chords: ['5:M', '1:M', '0:m', '0:m'],
      melody:
        '5:2 4:1 3:1 | 1:2 3:1 1:1 | 0:2 2:1 4:1 | 4:2 3:1 2:1 | ' +
        '5:1.5 6:.5 5:1 4:1 | 1:1.5 2:.5 1:1 0:1 | 0:2 1:1 2:1 | 0:3 0:1',
    },
  },
  drums: {
    a: ['K... ..H. K... ..H.', 'K... ..H. K... ..H.', 'K... ..H. K... ..H.', 'K... ..H. K... ..H.'],
    b: ['K... ..H. K... ..H.', 'K... ..H. K... ..H.', 'K... ..H. K... S..S', 'K... ..H. K... ..H.'],
  },
  drumGain: 0.7,
  layers: [
    L.pad({
      gain: 0.15, rev: 0.4, sections: ['a', 'b'],
      opts: { cut: 220, open: 750, atk: 0.35, rel: 0.6, wave: 'sawtooth', detune: 9 },
    }),
    L.bass('0:.5 0:.5 0:.5 0:.5 0:.5 0:.5 0:.5 0:.5', {
      gain: 0.56, octave: 0, rev: 0.03, gate: 0.62, sections: ['a', 'b'],
    }),
    {
      inst: 'strings', kind: 'chordPat', gain: 0.22, octave: 12, rev: 0.4, gate: 0.55, sections: ['a', 'b'],
      pattern: 'c0:.25 c1:.25 c2:.25 c1:.25 c0:.25 c1:.25 c2:.25 c1:.25 c0:.25 c1:.25 c2:.25 c1:.25 c0:.25 c1:.25 c2:.25 c1:.25',
      opts: { atk: 0.03, rel: 0.18, ensemble: 5 },
    },
    {
      inst: 'strings', kind: 'melody', gain: 0.4, octave: 12, rev: 0.42, dly: 0.1, sections: ['a', 'b'],
      opts: { atk: 0.08, rel: 0.35, ensemble: 7 },
    },
    L.lead('flute', {
      gain: 0.2, rev: 0.45, dly: 0.14, sections: ['b'], octave: 12,
      opts: { breath: 0.18, vib: 0.012, atk: 0.1, scoop: -35 },
    }),
  ],
};

// ─── sad ─────────────────────────────────────────────────────────────────────
const SAD = {
  id: 'sad',
  title: 'Boş Daire',
  artist: 'Bursa City Strings',
  bpm: 70,
  meter: [4, 4],
  steps: 16,
  kit: 'jazz',
  key: 64,
  scale: MIN,
  form: ['a', 'b'],
  sections: {
    a: {
      bars: 8,
      chords: ['0:m', '5:M', '3:m', '4:m'],
      melody:
        '4:1.5 3:.5 2:1 0:1 | 2:1 1:.5 0:.5 1:1 2:1 | 3:1 4:.5 3:.5 2:1 1:1 | 2:.5 1:.5 2:1 4:2 | ' +
        '5:1.5 4:.5 3:1 2:1 | 3:1 4:.5 3:.5 2:1 0:1 | 1:1 2:.5 3:.5 4:1 5:1 | 4:.5 3:.5 2:1 0:2',
    },
    b: {
      bars: 8,
      chords: ['2:M', '6:M', '0:m', '5:M'],
      melody:
        '2:1.5 3:.5 4:1 2:1 | 4:1 3:.5 2:.5 1:1 2:1 | 0:1 2:.5 3:.5 4:1 2:1 | 5:1 4:.5 3:.5 2:2 | ' +
        '4:1.5 5:.5 4:1 3:1 | 4:1 3:.5 2:.5 1:1 0:1 | 2:1 3:.5 4:.5 3:1 2:1 | 1:.5 2:.5 0:1 0:2',
    },
  },
  drums: {},
  layers: [
    L.pad({
      gain: 0.16, rev: 0.55, sections: ['a', 'b'],
      opts: { cut: 480, open: 1900, atk: 0.6, rel: 0.9, wave: 'triangle', detune: 6 },
    }),
    L.strings({ gain: 0.22, octave: 12, rev: 0.55, sections: ['a', 'b'] }),
    {
      inst: 'strings', kind: 'melody', gain: 0.34, rev: 0.5, dly: 0.16, sections: ['a', 'b'], octave: 12,
      opts: { atk: 0.14, rel: 0.45, ensemble: 7 },
    },
    L.lead('rhodes', {
      gain: 0.36, rev: 0.4, dly: 0.2, sections: ['a', 'b'],
      opts: { index: 1.25, sus: 0.55, rel: 0.25, atk: 0.01 },
    }),
    L.keys('guitar', 'c0:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c0:.25 c1:.25 c2:.25 c3:.25 c4:.25 c3:.25 c2:.25 c1:.25 c0:.25 c1:.25', {
      gain: 0.26, rev: 0.4, dly: 0.18, ring: 0.36, sections: ['a', 'b'],
    }),
    L.upright('0:1.5 7:.5 5:2', { gain: 0.66, rev: 0.2, ring: 0.9, gate: 0.95, sections: ['a', 'b'] }),
    L.lead('flute', {
      gain: 0.22, rev: 0.5, dly: 0.22, sections: ['b'], octave: 12,
      opts: { breath: 0.16, vib: 0.008, atk: 0.11 },
    }),
    L.arp('pluck', 'c0:.5 c2:.5 c1:.5 c2:.5 c3:.5 c2:.5 c1:.5 c2:.5', {
      sections: ['a', 'b'], gain: 0.16, rev: 0.46, dly: 0.22, ring: 0.4, octave: 24,
    }),
  ],
};

// ─── win: short one-shot fanfare ─────────────────────────────────────────────
const WIN = {
  id: 'win',
  title: 'Final Whistle',
  artist: 'Bursa City Band',
  bpm: 120,
  meter: [4, 4],
  steps: 16,
  kit: 'march',
  key: 67,
  scale: MAJ,
  form: ['a'],
  sections: {
    a: {
      bars: 8,
      chords: ['0:M', '4:M', '0:M', '4:M', '3:M', '4:M', '0:M', '0:M'],
      melody:
        '0:.5 2:.5 4:.5 2:.5 4:.5 6:.5 7:1 | ' +
        '7:.5 6:.5 4:.5 6:.5 5:.5 4:.5 2:.5 5:.5 | ' +
        '0:.5 2:.5 4:.5 2:.5 4:.5 6:.5 7:1 | ' +
        '7:.5 6:.5 5:.5 4:.5 2:1 4:1 | ' +
        '3:1 5:.5 4:.5 3:1 5:1 | ' +
        '6:1 5:.5 4:.5 5:1 7:1 | ' +
        '0:.5 2:.5 4:.5 6:.5 7:.5 6:.5 5:.5 4:.5 | ' +
        '4:.5 2:.5 3:.5 4:.5 0:2',
    },
  },
  drums: {
    a: [
      'K.SS S.SS K.SS S.Z.',
      'K.SS S.SS K.SS S.Z.',
      'K.SS S.SS K.SS S.Z.',
      'K.SS S.SS K.SS S.Z.',
      'K.SS S.SS K.SS S.Z.',
      'K.SS S.SS K.SS S.Z.',
      'K.SS S.SS SSST TTTT',
      'K... S.SS Z.......',
    ],
  },
  drumGain: 0.86,
  layers: [
    L.pad({ gain: 0.14, rev: 0.3, sections: ['a'], opts: { cut: 400, open: 1600, atk: 0.15, rel: 0.4 } }),
    L.strings({ gain: 0.2, octave: 12, rev: 0.45, sections: ['a'] }),
    L.lead('brass', { gain: 0.36, rev: 0.28, dly: 0.06, sections: ['a'] }),
    L.lead('brass', { gain: 0.16, rev: 0.3, dly: 0.04, sections: ['a'], third: true }),
    L.keys('brass', 'T:.25 T:.25 r:.25 T:.25 r:.5 r:.5 T:.25 T:.25 r:.25 T:.25 r:.5 r:.5', {
      gain: 0.2, rev: 0.28, gate: 0.55, sections: ['a'],
    }),
    L.bass('0:.5 0:.5 7:.5 0:.5 0:.5 0:.5 7:.5 0:.5', { gain: 0.5, gate: 0.55, rev: 0.04, sections: ['a'] }),
  ],
};

// ─── morning ─────────────────────────────────────────────────────────────────
const MORNING = {
  id: 'morning',
  title: 'Kettle Steam',
  artist: 'Bursa City Band',
  bpm: 104,
  meter: [4, 4],
  steps: 16,
  kit: 'bossa',
  key: 65,
  scale: MAJ,
  form: ['a', 'b'],
  sections: {
    a: {
      bars: 8,
      chords: ['0:M', '3:M', '4:M', '5:m'],
      melody:
        '0:1 2:.5 3:.5 4:1 2:1 | 3:1 4:.5 3:.5 2:1 1:1 | 2:1 3:.5 4:.5 5:1 4:1 | 3:.5 2:.5 1:1 0:2 | ' +
        '0:1 2:.5 3:.5 4:1 5:1 | 6:1 5:.5 4:.5 3:1 2:1 | 1:1 2:.5 3:.5 4:1 3:1 | 2:.5 1:.5 0:1 0:2',
    },
    b: {
      bars: 8,
      chords: ['5:m', '3:M', '0:M', '4:M'],
      melody:
        '5:1 4:.5 3:.5 2:1 1:1 | 3:1 5:.5 4:.5 3:1 2:1 | 0:1 2:.5 3:.5 4:1 2:1 | 1:.5 2:.5 3:1 2:2 | ' +
        '5:1 6:.5 5:.5 4:1 3:1 | 4:1 3:.5 2:.5 1:1 2:1 | 0:1 2:.5 4:.5 3:1 2:1 | 1:.5 2:.5 0:1 0:2',
    },
  },
  drums: {
    a: 'K.H. .HM. ..R. M.M.',
    b: 'K.H. .HM. ..R. M.HM',
  },
  drumGain: 0.62,
  layers: [
    L.pad({ gain: 0.15, rev: 0.42, sections: ['a', 'b'], opts: { cut: 420, open: 1400, atk: 0.35, rel: 0.6, wave: 'triangle' } }),
    L.upright('0:1.5 7:.5 5:1 7:1', { gain: 0.56, rev: 0.14, ring: 0.6, gate: 0.9, sections: ['a', 'b'] }),
    L.keys('guitar', 'c0:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c0:.25 c1:.25 c2:.25 c3:.25 c4:.25 c3:.25 c2:.25 c1:.25 c0:.25 c1:.25', {
      gain: 0.22, rev: 0.28, dly: 0.1, ring: 0.32, sections: ['a', 'b'],
    }),
    L.keys('rhodes', 'c0:.75 c1:.25 r:.25 c2:.25 c1:.25 c3:.25 r:.25 c2:.25 r:.25 c1:.25 c1:.5 r:.25 c2:.25', {
      gain: 0.2, rev: 0.32, dly: 0.08, sections: ['a', 'b'],
    }),
    L.lead('flute', {
      gain: 0.38, rev: 0.42, dly: 0.18, sections: ['a', 'b'],
      opts: { breath: 0.14, vib: 0.008, atk: 0.075 },
    }),
    L.lead('rhodes', {
      gain: 0.34, rev: 0.36, dly: 0.16, sections: ['b'], octave: -12,
      opts: { index: 1.15, sus: 0.5, rel: 0.2 },
    }),
  ],
};

export const THEMES = { menu: MENU, chase: CHASE, stealth: STEALTH, tension: TENSION, sad: SAD, win: WIN, morning: MORNING };
