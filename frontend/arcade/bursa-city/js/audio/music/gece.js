// Gece — night jazz and downtempo: brushed drums, upright bass, Rhodes, ney-like flute.

import { SCALES, FORM80, L } from './score.js';

const MIN = SCALES.minor;
const DOR = SCALES.dorian;
const MIX = SCALES.mixolydian;

const BASS_LEFT = '0:.5 2:.5 4:.5 5:.5 6:.5 4:.5 2:.5 0:.5';
const WALK = '0:.5 7:.5 10:.5 7:.5 12:.5 10:.5 7:.5 5:.5';
const WALK_OPEN = '0:.5 7:.5 5:.5 7:.5 12:.5 7:.5 5:.5 2:.5';
const WALK_ROOT = '0:.5 7:.5 0:.5 7:.5 12:.5 7:.5 0:.5 7:.5';
const COMP = 'c1:.75 c2:.25 r:.5 c3:.5 c1:.5 r:.25 c2:.25 c3:.5 r:.5';
const COMP_2 = 'r:.5 c1:.5 c2:.5 r:.5 c0:.5 c2:.5 c3:.5 r:.5';

const KEYS = (pattern, o = {}) => L.keys('rhodes', pattern, {
  gain: 0.24, rev: 0.34, dly: 0.1, opts: { index: 1.25, sus: 0.5, rel: 0.18 }, ...o,
});
const NIGHT_PAD = L.pad({
  gain: 0.085, octave: 24, rev: 0.55, sections: ['chorus', 'bridge', 'solo'],
  opts: { cut: 560, open: 2400, atk: 0.55, rel: 0.8, wave: 'triangle', detune: 6 },
});

export const GECE = [
  // 1 ───────────────────────────────────────────────────────────────────────
  {
    id: 'gece-nilufer',
    title: "Nilüfer'de Gece",
    artist: 'Lodos Dörtlüsü',
    bpm: 88,
    meter: [4, 4],
    steps: 16,
    kit: 'jazz',
    key: 62,
    scale: DOR,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:m9', '3:7', '0:m9', '3:7'],
        melody: '4:1 3:.5 2:.5 4:1 2:1 | 1:1 2:.5 4:.5 3:1 1:1 | 4:1 5:.5 4:.5 3:1 2:1 | 1:.5 2:.5 3:1 4:1 2:1',
      },
      verse: {
        chords: ['0:m9', '3:7', '2:7', '6:7'],
        melody:
          '4:1.5 3:.5 4:.5 5:.5 4:1 | ' +
          '2:1 1:.5 0:.5 2:1 3:1 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '1:.5 2:.5 0:1 0:2 | ' +
          '4:1.5 3:.5 4:.5 5:.5 6:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '1:.5 0:.5 1:1 0:2',
      },
      chorus: {
        chords: ['3:m7', '6:7', '2:7', '4:m7'],
        melody:
          '3:1.5 5:.5 4:1 3:1 | ' +
          '6:1 5:.5 4:.5 5:2 | ' +
          '7:1 6:.5 5:.5 4:1 3:1 | ' +
          '4:.5 3:.5 2:1 4:2 | ' +
          '3:1.5 4:.5 5:1 6:1 | ' +
          '7:1 6:.5 5:.5 4:1 5:1 | ' +
          '4:.5 5:.5 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 0:2',
      },
      solo: {
        chords: ['0:m9', '3:7', '2:7', '6:7'],
        melody:
          '0:.5 2:.5 4:.5 5:.5 4:.5 2:.5 0:.5 2:.5 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:1 2:1 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 2:.5 1:.5 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '5:.5 6:.5 5:.5 4:.5 5:.5 4:.5 3:.5 4:.5 | ' +
          '5:.5 4:.5 3:.5 2:.5 3:1 4:1 | ' +
          '4:.5 5:.5 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 0:2',
      },
      bridge: {
        chords: ['5:m7', '4:m7', '3:m7', '0:m9'],
        melody:
          '5:1 6:.5 5:.5 4:1 5:1 | ' +
          '4:1 3:.5 2:.5 3:1 5:1 | ' +
          '4:1 3:.5 2:.5 1:1 2:1 | ' +
          '1:1 2:.5 3:.5 2:1 1:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '3:1 4:.5 5:.5 4:1 3:1 | ' +
          '2:1 3:1 2:1 4:1',
      },
      ending: {
        chords: ['0:m9', '3:7', '0:m9', '0:m9'],
        melody:
          '4:1 3:.5 2:.5 1:1 0:1 | ' +
          '5:1 4:.5 3:.5 2:1 3:1 | ' +
          '2:.5 1:.5 2:1 0:2 | ' +
          '0:4',
      },
    },
    drums: {
      intro: 'P.H. B.H. P.H. B.H.',
      verse: 'P.Y. B.Y. P.Y. B.YR',
      chorus: ['P.Y. B.YH P.Y. B.YR', 'P.Y. B.YH P.Y. B.YR', 'P.Y. B.YH P.Y. B.YR', 'P.Y. B.Y. B.SS T.T.'],
      solo: ['P.Y. B.Y. P.Y. B.KR', 'P.Y. B.Y. P.Y. B.KR', 'P.Y. B.Y. P.Y. B.KR', 'P.Y. B.Y. B.SS T.T.'],
      bridge: 'P.H. B.Y. P.H. B.R.',
      ending: 'P.H. B.H. P.H. B.H.',
    },
    drumGain: 0.8,
    layers: [
      NIGHT_PAD,
      L.upright(WALK, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.62, ring: 0.5, rev: 0.16, gate: 0.8 }),
      L.upright(BASS_LEFT, { sections: ['intro', 'ending'], gain: 0.56, ring: 0.5, rev: 0.16, gate: 0.85 }),
      KEYS(COMP, { sections: ['verse', 'chorus', 'bridge'] }),
      L.arp('guitar', 'c1:.5 r:.5 c2:.5 r:.5 c3:.5 r:.5 c4:.5 r:.5', {
        sections: ['intro', 'solo'], gain: 0.2, rev: 0.34, dly: 0.16, ring: 0.45, octave: 12,
      }),
      L.lead('rhodes', {
        sections: ['intro', 'verse', 'chorus', 'bridge', 'ending'], gain: 0.46, rev: 0.34, dly: 0.16,
        opts: { index: 1.3, sus: 0.48, rel: 0.2 },
      }),
      L.lead('flute', {
        sections: ['chorus', 'solo', 'bridge'], gain: 0.36, rev: 0.45, dly: 0.2,
        opts: { breath: 0.15, vib: 0.008, atk: 0.08 },
      }),
      L.arp('pluck', 'c1:.5 c2:.5 c3:.5 c4:.5 c2:.5 c3:.5 c4:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.32, rev: 0.36, dly: 0.22, ring: 0.3, octave: 24,
      }),
    ],
  },

  // 2 ───────────────────────────────────────────────────────────────────────
  {
    id: 'gece-sis',
    title: 'Sis ve Ney',
    artist: 'Mavi Saat Üçlüsü',
    bpm: 82,
    meter: [4, 4],
    steps: 16,
    kit: 'jazz',
    key: 64,
    scale: MIN,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:m9', '5:maj7', '0:m9', '5:maj7'],
        melody: '4:1 2:.5 3:.5 4:1 5:1 | 4:1 3:.5 2:.5 0:2 | 2:1 4:.5 3:.5 2:1 1:1 | 2:.5 1:.5 0:1 0:2',
      },
      verse: {
        chords: ['0:m9', '5:maj7', '3:m7', '4:7'],
        melody:
          '4:1.5 3:.5 4:.5 5:.5 4:1 | ' +
          '2:1 1:.5 0:.5 2:1 3:1 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '1:.5 2:.5 0:1 0:2 | ' +
          '5:1.5 4:.5 3:1 4:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 5:1 4:1 | ' +
          '3:.5 2:.5 1:1 0:2',
      },
      chorus: {
        chords: ['3:m7', '6:7', '5:maj7', '0:m9'],
        melody:
          '3:1.5 4:.5 5:1 3:1 | ' +
          '6:1 5:.5 4:.5 5:2 | ' +
          '5:1 4:.5 3:.5 2:1 3:1 | ' +
          '4:.5 3:.5 2:1 0:2 | ' +
          '3:1.5 4:.5 5:1 6:1 | ' +
          '6:1 5:.5 4:.5 3:1 2:1 | ' +
          '4:.5 5:.5 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 0:2',
      },
      solo: {
        chords: ['3:m7', '6:7', '5:maj7', '0:m9'],
        melody:
          '0:.5 2:.5 4:.5 3:.5 2:.5 1:.5 0:.5 2:.5 | ' +
          '4:.5 5:.5 4:.5 3:.5 4:1 2:1 | ' +
          '3:.5 4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 2:.5 | ' +
          '1:.5 2:.5 1:.5 0:.5 0:2 | ' +
          '7:.5 6:.5 5:.5 4:.5 5:.5 4:.5 3:.5 4:.5 | ' +
          '5:.5 4:.5 3:.5 4:.5 5:1 4:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 2:.5 1:.5 0:.5 0:2',
      },
      bridge: {
        chords: ['3:m7', '4:7', '0:m9', '0:m9'],
        melody:
          '3:1 5:.5 4:.5 3:1 2:1 | ' +
          '4:1 5:.5 4:.5 3:1 1:1 | ' +
          '2:1 4:.5 3:.5 2:1 1:1 | ' +
          '0:1 2:.5 3:.5 2:1 1:1 | ' +
          '3:1 4:.5 5:.5 6:1 5:1 | ' +
          '4:1 3:.5 2:.5 3:1 4:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 1:.5 0:.5 0:2',
      },
      ending: {
        chords: ['0:m9', '4:7', '0:m9', '0:m9'],
        melody:
          '4:1 3:.5 2:.5 1:1 0:1 | ' +
          '4:.5 3:.5 2:1 1:1 0:1 | ' +
          '2:.5 1:.5 2:1 0:2 | ' +
          '0:4',
      },
    },
    drums: {
      intro: 'P.H. B.Y. P.H. B.H.',
      verse: 'P.H. B.Y. P.H. B.R.',
      chorus: ['P.Y. B.YH P.Y. B.YR', 'P.Y. B.YH P.Y. B.YR', 'P.Y. B.YH P.Y. B.YR', 'P..Y B.Y. S.SS TTTT'],
      solo: ['P.Y. B.K. P.Y. B.YR', 'P.Y. B.K. P.Y. B.YR', 'P.Y. B.K. P.Y. B.YR', 'P..Y B.Y. S.SS TTTT'],
      bridge: 'P.H. B.Y. P.H. B.R.',
      ending: 'P.H. B.H. P.H. B.H.',
    },
    drumGain: 0.78,
    layers: [
      NIGHT_PAD,
      L.upright(WALK_OPEN, { sections: ['verse', 'chorus', 'solo', 'bridge', 'ending'], gain: 0.62, ring: 0.52, rev: 0.16, gate: 0.82 }),
      L.upright(BASS_LEFT, { sections: ['intro'], gain: 0.56, ring: 0.52, rev: 0.16 }),
      KEYS(COMP_2, { sections: ['intro', 'verse', 'bridge'] }),
      KEYS(COMP, { sections: ['chorus', 'solo'], gain: 0.22 }),
      L.lead('flute', {
        sections: ['intro', 'verse', 'chorus', 'solo', 'bridge', 'ending'], gain: 0.4, rev: 0.46, dly: 0.2,
        opts: { breath: 0.16, vib: 0.009, atk: 0.09 },
      }),
      L.lead('rhodes', {
        sections: ['chorus', 'bridge'], gain: 0.38, rev: 0.34, dly: 0.16,
        opts: { index: 1.2, sus: 0.5, rel: 0.2 },
      }),
      L.arp('pluck', 'c1:.5 c2:.5 c3:.5 c4:.5 c2:.5 c3:.5 c4:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.32, rev: 0.36, dly: 0.22, ring: 0.3, octave: 24,
      }),
    ],
  },

  // 3 ───────────────────────────────────────────────────────────────────────
  {
    id: 'gece-uykusuz',
    title: 'Uykusuz Şehir',
    artist: 'Gece Vardiyası',
    bpm: 96,
    meter: [4, 4],
    steps: 16,
    kit: 'jazz',
    key: 69,
    scale: MIN,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:m7', '3:m7', '0:m7', '3:m7'],
        melody: '2:1 4:.5 3:.5 2:1 1:1 | 2:1 3:.5 4:.5 5:1 3:1 | 4:1 3:.5 2:.5 1:1 0:1 | 1:.5 2:.5 3:1 2:1 0:1',
      },
      verse: {
        chords: ['0:m7', '3:m7', '2:maj7', '6:7'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '2:1 1:.5 0:.5 1:1 2:1 | ' +
          '3:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '4:1.5 5:.5 4:1 3:1 | ' +
          '4:1 3:.5 2:.5 1:1 2:1 | ' +
          '3:1 4:.5 5:.5 6:1 4:1 | ' +
          '5:.5 4:.5 3:1 2:1 0:1',
      },
      chorus: {
        chords: ['5:maj7', '4:7', '0:m7', '3:m7'],
        melody:
          '5:1.5 6:.5 5:1 4:1 | ' +
          '4:1 6:.5 5:.5 4:1 2:1 | ' +
          '0:1 2:.5 4:.5 5:1 4:1 | ' +
          '3:.5 4:.5 5:1 3:2 | ' +
          '5:1.5 6:.5 7:1 6:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 5:1 3:1 | ' +
          '2:.5 1:.5 2:1 0:2',
      },
      solo: {
        chords: ['0:m7', '3:m7', '2:maj7', '6:7'],
        melody:
          '0:.5 2:.5 4:.5 3:.5 2:.5 1:.5 0:.5 2:.5 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:1 2:1 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 2:.5 1:.5 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '7:.5 6:.5 5:.5 4:.5 5:.5 4:.5 3:.5 2:.5 | ' +
          '3:.5 4:.5 5:.5 3:.5 4:1 2:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 2:.5 1:.5 0:.5 0:2',
      },
      bridge: {
        chords: ['3:m7', '6:7', '2:maj7', '0:m7'],
        melody:
          '3:1 5:.5 4:.5 3:1 2:1 | ' +
          '6:1 5:.5 4:.5 3:1 2:1 | ' +
          '0:1 2:.5 3:.5 4:1 2:1 | ' +
          '1:1 2:.5 3:.5 2:1 1:1 | ' +
          '3:1 4:.5 5:.5 4:1 3:1 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '0:1 2:.5 4:.5 3:1 2:1 | ' +
          '2:1 1:.5 0:.5 0:2',
      },
      ending: {
        chords: ['0:m7', '4:7', '0:m7', '0:m7'],
        melody:
          '4:1 3:.5 2:.5 1:1 0:1 | ' +
          '0:1 2:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 0:2 | ' +
          '0:4',
      },
    },
    drums: {
      intro: 'P... B... P..Y B...',
      verse: 'P.Y. B.Y. P.Y. B.YR',
      chorus: ['P.Y. B.YH P.Y. B.YR', 'P.Y. B.YH P.Y. B.YR', 'P.Y. B.YH P.Y. B.YR', 'P.Y. B.Y. B.SS T.T.'],
      solo: ['P.Y. B.Y. P.Y. B.KR', 'P.Y. B.Y. P.Y. B.KR', 'P.Y. B.Y. P.Y. B.KR', 'P.Y. B.Y. B.SS T.T.'],
      bridge: 'P.H. B.Y. P.H. B.R.',
      ending: 'P.H. B.H. P.H. B.H.',
    },
    drumGain: 0.8,
    layers: [
      NIGHT_PAD,
      L.upright(WALK_ROOT, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.6, ring: 0.48, rev: 0.16, gate: 0.8 }),
      L.upright(BASS_LEFT, { sections: ['intro', 'ending'], gain: 0.55, ring: 0.48, rev: 0.16 }),
      KEYS(COMP, { sections: ['verse', 'chorus', 'bridge'] }),
      L.arp('pluck', 'c0:.25 c2:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c2:.25 c0:.25 c2:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c2:.25', {
        sections: ['chorus', 'solo'], gain: 0.16, rev: 0.3, dly: 0.18, ring: 0.25, octave: 12,
      }),
      L.lead('rhodes', {
        sections: ['intro', 'verse', 'chorus', 'bridge', 'ending'], gain: 0.46, rev: 0.34, dly: 0.16,
        opts: { index: 1.35, sus: 0.46, rel: 0.2 },
      }),
      L.lead('flute', {
        sections: ['chorus', 'solo', 'bridge'], gain: 0.34, rev: 0.45, dly: 0.2,
        opts: { breath: 0.15, vib: 0.008, atk: 0.08 },
      }),
      L.arp('pluck', 'c1:.5 c2:.5 c3:.5 c4:.5 c2:.5 c3:.5 c4:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.32, rev: 0.36, dly: 0.22, ring: 0.3, octave: 24,
      }),
    ],
  },

  // 4 ───────────────────────────────────────────────────────────────────────
  {
    id: 'gece-ayva',
    title: 'Ayva ve Ney',
    artist: 'Karanfil Üçlüsü',
    bpm: 92,
    meter: [4, 4],
    steps: 16,
    kit: 'jazz',
    key: 60,
    scale: DOR,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:m7', '3:7', '0:m7', '3:7'],
        melody: '4:1 3:.5 2:.5 1:1 0:1 | 1:1 2:.5 3:.5 2:1 1:1 | 2:1 4:.5 3:.5 2:1 1:1 | 2:.5 1:.5 0:1 0:2',
      },
      verse: {
        chords: ['0:m7', '3:7', '2:maj7', '6:7'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '0:1 1:.5 2:.5 1:1 0:1 | ' +
          '2:1 3:.5 4:.5 5:1 4:1 | ' +
          '3:.5 2:.5 1:1 0:2 | ' +
          '4:1.5 5:.5 6:1 5:1 | ' +
          '4:1 3:.5 2:.5 1:1 2:1 | ' +
          '3:1 4:.5 5:.5 4:1 3:1 | ' +
          '2:.5 1:.5 0:1 0:2',
      },
      chorus: {
        chords: ['3:m7', '6:7', '2:maj7', '0:m7'],
        melody:
          '3:1.5 4:.5 5:1 3:1 | ' +
          '6:1 5:.5 4:.5 3:1 2:1 | ' +
          '3:1 2:.5 1:.5 0:1 2:1 | ' +
          '1:.5 2:.5 0:1 0:2 | ' +
          '3:1.5 4:.5 5:1 6:1 | ' +
          '5:.5 4:.5 3:.5 4:.5 5:1 4:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:1 2:1 | ' +
          '1:.5 2:.5 0:1 0:2',
      },
      solo: {
        chords: ['0:m7', '3:7', '2:maj7', '6:7'],
        melody:
          '0:.5 2:.5 3:.5 4:.5 3:.5 2:.5 1:.5 0:.5 | ' +
          '1:.5 2:.5 3:.5 4:.5 3:1 2:1 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 2:.5 1:.5 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '5:.5 6:.5 5:.5 4:.5 5:.5 4:.5 3:.5 4:.5 | ' +
          '5:.5 4:.5 3:.5 2:.5 3:1 4:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 2:.5 1:.5 0:.5 0:2',
      },
      bridge: {
        chords: ['4:m7', '3:m7', '2:maj7', '1:m7'],
        melody:
          '4:1 5:.5 4:.5 3:1 4:1 | ' +
          '3:1 4:.5 3:.5 2:1 3:1 | ' +
          '5:1 6:.5 5:.5 4:1 5:1 | ' +
          '4:1 3:.5 2:.5 1:1 2:1 | ' +
          '0:1 2:.5 3:.5 4:1 2:1 | ' +
          '1:1 2:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '1:1 0:1 1:1 2:1',
      },
      ending: {
        chords: ['0:m7', '3:7', '0:m7', '0:m7'],
        melody:
          '4:1 3:.5 2:.5 1:1 0:1 | ' +
          '3:1 2:.5 1:.5 0:1 2:1 | ' +
          '1:.5 2:.5 1:.5 0:.5 0:2 | ' +
          '0:4',
      },
    },
    drums: {
      intro: 'P... B... P..Y B...',
      verse: 'P.Y. B.Y. P.Y. B.YR',
      chorus: ['P.Y. B.YH P.Y. B.YR', 'P.Y. B.YH P.Y. B.YR', 'P.Y. B.YH P.Y. B.YR', 'P.Y. B.Y. B.SS T.T.'],
      solo: ['P.Y. B.K. P.Y. B.YR', 'P.Y. B.K. P.Y. B.YR', 'P.Y. B.K. P.Y. B.YR', 'P.Y. B.Y. B.SS T.T.'],
      bridge: 'P.H. B.Y. P.H. B.R.',
      ending: 'P.H. B.H. P.H. B.H.',
    },
    drumGain: 0.79,
    layers: [
      NIGHT_PAD,
      L.upright(WALK_OPEN, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.62, ring: 0.5, rev: 0.16, gate: 0.82 }),
      L.upright(BASS_LEFT, { sections: ['intro', 'ending'], gain: 0.56, ring: 0.5, rev: 0.16 }),
      KEYS(COMP_2, { sections: ['verse', 'chorus', 'bridge'] }),
      L.arp('guitar', 'c1:.5 r:.25 c2:.25 c3:.5 r:.5 c4:.5 c3:.5 r:.25 c2:.25 r:.5',
        { sections: ['intro', 'solo'], gain: 0.2, rev: 0.34, dly: 0.16, ring: 0.4, octave: 12 }),
      L.lead('rhodes', {
        sections: ['intro', 'verse', 'chorus', 'bridge', 'ending'], gain: 0.46, rev: 0.34, dly: 0.16,
        opts: { index: 1.25, sus: 0.48, rel: 0.2 },
      }),
      L.lead('flute', {
        sections: ['chorus', 'solo', 'bridge'], gain: 0.37, rev: 0.46, dly: 0.2,
        opts: { breath: 0.15, vib: 0.009, atk: 0.08 },
      }),
      L.arp('pluck', 'c1:.5 c2:.5 c3:.5 c4:.5 c2:.5 c3:.5 c4:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.32, rev: 0.36, dly: 0.22, ring: 0.3, octave: 24,
      }),
    ],
  },

  // 5 ───────────────────────────────────────────────────────────────────────
  {
    id: 'gece-sabaha',
    title: 'Sabaha Karşı',
    artist: 'Son Otobüs Cazı',
    bpm: 84,
    meter: [4, 4],
    steps: 16,
    kit: 'jazz',
    key: 65,
    scale: MIX,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:maj7', '2:m7', '0:maj7', '2:m7'],
        melody: '4:1 2:.5 3:.5 4:1 5:1 | 4:1 3:.5 2:.5 1:1 2:1 | 0:1 2:.5 3:.5 4:1 2:1 | 1:.5 2:.5 0:1 0:2',
      },
      verse: {
        chords: ['0:maj7', '2:m7', '3:maj7', '4:7'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '1:1 2:.5 3:.5 4:1 5:1 | ' +
          '4:.5 3:.5 2:1 0:2 | ' +
          '4:1.5 5:.5 4:1 3:1 | ' +
          '2:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 5:1 4:1 | ' +
          '3:.5 2:.5 1:1 0:2',
      },
      chorus: {
        chords: ['3:maj7', '2:m7', '6:maj7', '0:maj7'],
        melody:
          '3:1.5 4:.5 5:1 3:1 | ' +
          '2:1 4:.5 3:.5 2:1 1:1 | ' +
          '6:1 5:.5 4:.5 5:1 4:1 | ' +
          '3:.5 4:.5 2:1 0:2 | ' +
          '3:1.5 4:.5 5:1 6:1 | ' +
          '5:.5 4:.5 3:.5 4:.5 5:1 3:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '1:.5 2:.5 0:1 0:2',
      },
      solo: {
        chords: ['3:maj7', '2:m7', '6:maj7', '0:maj7'],
        melody:
          '0:.5 2:.5 3:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:1 2:1 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 2:.5 1:.5 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '5:.5 6:.5 5:.5 4:.5 5:.5 4:.5 3:.5 4:.5 | ' +
          '5:.5 4:.5 3:.5 2:.5 3:1 4:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 2:.5 1:.5 0:.5 0:2',
      },
      bridge: {
        chords: ['4:7', '3:maj7', '2:m7', '0:maj7'],
        melody:
          '4:1 5:.5 4:.5 3:1 4:1 | ' +
          '3:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 5:1 4:1 | ' +
          '3:.5 2:.5 1:1 0:2 | ' +
          '4:1 3:.5 2:.5 3:1 4:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '1:1 2:1 0:2',
      },
      ending: {
        chords: ['0:maj7', '4:7', '0:maj7', '0:maj7'],
        melody:
          '4:1 3:.5 2:.5 1:1 0:1 | ' +
          '4:.5 3:.5 2:1 1:1 0:1 | ' +
          '2:.5 1:.5 2:1 0:2 | ' +
          '0:4',
      },
    },
    drums: {
      intro: 'P.H. B.H. P.H. B.H.',
      verse: 'P.Y. B.Y. P.Y. B.YR',
      chorus: ['P.Y. B.YH P.Y. B.YR', 'P.Y. B.YH P.Y. B.YR', 'P.Y. B.YH P.Y. B.YR', 'P.Y. B.Y. B.SS T.T.'],
      solo: ['P.Y. B.K. P.Y. B.YR', 'P.Y. B.K. P.Y. B.YR', 'P.Y. B.K. P.Y. B.YR', 'P.Y. B.Y. B.SS T.T.'],
      bridge: 'P.H. B.Y. P.H. B.R.',
      ending: 'P.H. B.H. P.H. B.H.',
    },
    drumGain: 0.78,
    layers: [
      NIGHT_PAD,
      L.upright(WALK_OPEN, { sections: ['verse', 'chorus', 'solo', 'bridge', 'ending'], gain: 0.62, ring: 0.5, rev: 0.16, gate: 0.82 }),
      L.upright(BASS_LEFT, { sections: ['intro'], gain: 0.56, ring: 0.5, rev: 0.16 }),
      KEYS(COMP, { sections: ['verse', 'chorus', 'bridge'] }),
      L.keys('rhodes', 'T:.5 r:.5 T:.5 r:.5 T:.5 r:.5 T:.5 r:.5', {
        sections: ['intro'], gain: 0.2, rev: 0.34, dly: 0.1, gate: 0.8, opts: { index: 1.1, sus: 0.5 },
      }),
      L.arp('guitar', 'c1:.5 r:.5 c2:.5 r:.5 c3:.5 r:.5 c4:.5 r:.5', {
        sections: ['solo'], gain: 0.19, rev: 0.34, dly: 0.16, ring: 0.42, octave: 12,
      }),
      L.lead('rhodes', {
        sections: ['intro', 'verse', 'chorus', 'bridge', 'ending'], gain: 0.46, rev: 0.34, dly: 0.16,
        opts: { index: 1.28, sus: 0.48, rel: 0.2 },
      }),
      L.lead('flute', {
        sections: ['chorus', 'solo', 'bridge'], gain: 0.36, rev: 0.46, dly: 0.2,
        opts: { breath: 0.15, vib: 0.008, atk: 0.08 },
      }),
      L.arp('pluck', 'c1:.5 c2:.5 c3:.5 c4:.5 c2:.5 c3:.5 c4:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.32, rev: 0.36, dly: 0.22, ring: 0.3, octave: 24,
      }),
    ],
  },
];
