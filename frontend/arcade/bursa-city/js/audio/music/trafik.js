// Trafik — light bossa nova and soft keys under the news bulletins.

import { SCALES, FORM80, L } from './score.js';

const MAJ = SCALES.major;
const DOR = SCALES.dorian;

const BOSSA = 'T:.5 r:.25 c2:.25 r:.25 T:.25 r:.5 c1:.25 r:.25 c2:.25 c3:.25 r:.25 c1:.25 c2:.5';
const BOSSA_ARP = 'c0:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c0:.25 c1:.25 c2:.25 c3:.25 c4:.25 c3:.25 c2:.25 c1:.25 c0:.25 c1:.25';
const BOSSA_ARP_2 = 'c0:.25 c2:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c2:.25 c0:.25 c2:.25 c1:.25 c2:.25 c4:.25 c3:.25 c2:.25 c1:.25';
const BASS_TWO = '0:1.5 7:.5 5:1 7:1';
const BASS_SYNC = '0:1 7:.5 0:.5 5:1 7:1';
const BASS_ROOT = '0:1 7:1 0:1 7:1';

const KEYS_SOFT = (pattern, o = {}) => L.keys('rhodes', pattern, {
  gain: 0.2, rev: 0.36, dly: 0.1, opts: { index: 1.05, sus: 0.55, rel: 0.2 }, ...o,
});
const FLUTE_LEAD = (o = {}) => L.lead('flute', {
  sections: ['intro', 'verse', 'chorus', 'solo', 'bridge', 'ending'], gain: 0.38, rev: 0.42, dly: 0.2,
  opts: { breath: 0.14, vib: 0.008, atk: 0.075 }, ...o,
});
const SOFT_PAD = L.pad({
  gain: 0.085, octave: 24, rev: 0.5, sections: ['chorus', 'bridge', 'solo'],
  opts: { cut: 620, open: 2600, atk: 0.5, rel: 0.7, wave: 'triangle', detune: 6 },
});

export const TRAFIK = [
  // 1 ───────────────────────────────────────────────────────────────────────
  {
    id: 'trf-izmiryolu',
    title: 'İzmir Yolu Bossa',
    artist: 'Trafik Işıkları',
    bpm: 100,
    meter: [4, 4],
    steps: 16,
    kit: 'bossa',
    key: 65,
    scale: MAJ,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:maj7', '0:maj7', '5:m7', '4:7'],
        melody:
          '4:1 3:.5 2:.5 1:1 2:1 | 4:1 3:.5 4:.5 5:1 4:1 | 2:1 4:.5 3:.5 2:1 1:1 | 1:.5 2:.5 3:1 2:2',
      },
      verse: {
        chords: ['0:maj7', '5:m7', '1:m7', '4:7'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '1:1 2:.5 3:.5 4:1 5:1 | ' +
          '4:.5 3:.5 2:1 0:2 | ' +
          '4:1.5 5:.5 4:1 3:1 | ' +
          '2:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 5:1 4:1 | ' +
          '3:.5 2:.5 1:1 2:1 0:1',
      },
      chorus: {
        chords: ['3:maj7', '4:7', '2:m7', '5:m7'],
        melody:
          '3:1.5 4:.5 5:1 3:1 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '2:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 5:2 | ' +
          '3:1.5 4:.5 5:1 6:1 | ' +
          '5:.5 4:.5 3:.5 4:.5 5:1 3:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '1:.5 2:.5 0:1 0:2',
      },
      solo: {
        chords: ['0:maj7', '5:m7', '1:m7', '4:7'],
        melody:
          '0:.5 2:.5 3:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:1 2:1 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 2:.5 1:.5 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '5:.5 6:.5 5:.5 4:.5 5:.5 4:.5 3:.5 4:.5 | ' +
          '5:.5 4:.5 3:.5 2:.5 3:1 4:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '2:.5 1:.5 0:1 0:2',
      },
      bridge: {
        chords: ['1:m7', '4:7', '0:maj7', '5:m7'],
        melody:
          '1:1 2:.5 3:.5 4:1 5:1 | ' +
          '4:1 3:.5 2:.5 1:1 2:1 | ' +
          '0:1 2:.5 3:.5 4:1 2:1 | ' +
          '3:.5 2:.5 1:1 0:2 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '1:1 2:.5 3:.5 2:1 1:1 | ' +
          '0:1 2:.5 4:.5 3:1 2:1 | ' +
          '1:1 1:.5 2:.5 0:2',
      },
      ending: {
        chords: ['0:maj7', '5:m7', '1:m7', '0:maj7'],
        melody:
          '4:1 3:.5 2:.5 1:1 0:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 0:2 | ' +
          '0:4',
      },
    },
    drums: {
      intro: 'K.H. .HM. .... ..R.',
      verse: 'K.HR .HM. K.HR M.M.',
      chorus: ['K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR RRRR'],
      solo: ['K.HR .HM. K.HR .HMR', 'K.HR .HM. K.HR .HMR', 'K.HR .HM. K.HR .HMR', 'K.HR .HMM K.HR RRRR'],
      bridge: 'K.H. .HM. K... ..R.',
      ending: 'K... .HR. .... ....',
    },
    drumGain: 0.8,
    layers: [
      SOFT_PAD,
      L.upright(BASS_TWO, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.6, ring: 0.6, rev: 0.14, gate: 0.92 }),
      L.upright(BASS_ROOT, { sections: ['intro', 'ending'], gain: 0.54, ring: 0.6, rev: 0.14 }),
      L.keys('guitar', BOSSA, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.24, rev: 0.26, dly: 0.08, ring: 0.55, strum: 0.014 }),
      L.arp('guitar', BOSSA_ARP, { sections: ['intro', 'ending'], gain: 0.22, rev: 0.28, dly: 0.1, ring: 0.35 }),
      KEYS_SOFT('T:.5 r:.5 c1:.5 r:.5 c2:.5 r:.5 c3:.5 r:.5', { sections: ['bridge'], gain: 0.18 }),
      FLUTE_LEAD(),
      L.lead('rhodes', {
        sections: ['chorus', 'bridge'], gain: 0.36, rev: 0.38, dly: 0.16,
        opts: { index: 1.15, sus: 0.52, rel: 0.2 },
      }),
      L.arp('pluck', 'c1:.5 c2:.5 c3:.5 c4:.5 c2:.5 c3:.5 c4:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.32, rev: 0.36, dly: 0.22, ring: 0.3, octave: 24,
      }),
    ],
  },

  // 2 ───────────────────────────────────────────────────────────────────────
  {
    id: 'trf-yavasserit',
    title: 'Yavaş Şerit',
    artist: 'Sahil Yolu İkilisi',
    bpm: 92,
    meter: [4, 4],
    steps: 16,
    kit: 'bossa',
    key: 62,
    scale: DOR,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:m7', '3:m7', '0:m7', '3:m7'],
        melody:
          '4:1 2:.5 3:.5 4:1 2:1 | 1:1 2:.5 3:.5 4:1 5:1 | 4:1 3:.5 2:.5 1:1 2:1 | 2:.5 1:.5 0:1 0:2',
      },
      verse: {
        chords: ['0:m7', '3:m7', '2:maj7', '4:m7'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '0:1 1:.5 2:.5 3:1 4:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '4:1.5 5:.5 6:1 5:1 | ' +
          '4:1 3:.5 2:.5 1:1 2:1 | ' +
          '3:1 4:.5 5:.5 4:1 3:1 | ' +
          '2:.5 1:.5 0:1 2:1 0:1',
      },
      chorus: {
        chords: ['3:7', '6:maj7', '0:m7', '4:m7'],
        melody:
          '3:1.5 5:.5 4:1 3:1 | ' +
          '6:1 5:.5 4:.5 5:1 3:1 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '3:.5 4:.5 2:1 4:2 | ' +
          '3:1.5 4:.5 5:1 6:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 5:1 3:1 | ' +
          '5:.5 4:.5 3:1 4:2',
      },
      solo: {
        chords: ['0:m7', '3:m7', '2:maj7', '4:m7'],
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
        chords: ['2:maj7', '3:7', '0:m7', '0:m7'],
        melody:
          '2:1 4:.5 3:.5 2:1 1:1 | ' +
          '3:1 4:.5 3:.5 2:1 3:1 | ' +
          '0:1 2:.5 3:.5 4:1 2:1 | ' +
          '1:1 2:.5 3:.5 2:1 1:1 | ' +
          '3:1 5:.5 4:.5 3:1 2:1 | ' +
          '4:1 5:.5 4:.5 3:1 4:1 | ' +
          '0:1 2:.5 3:.5 2:1 1:1 | ' +
          '0:1 1:.5 2:.5 0:2',
      },
      ending: {
        chords: ['0:m7', '3:m7', '0:m7', '0:m7'],
        melody:
          '4:1 3:.5 2:.5 1:1 0:1 | ' +
          '3:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 0:2 | ' +
          '0:4',
      },
    },
    drums: {
      intro: 'K.H. .HM. .... ..R.',
      verse: 'K.HR .HM. K.HR M.M.',
      chorus: ['K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR RRRR'],
      solo: ['K.HR .HM. K.HR .HMR', 'K.HR .HM. K.HR .HMR', 'K.HR .HM. K.HR .HMR', 'K.HR .HMM K.HR RRRR'],
      bridge: 'K.H. .HM. K... ..R.',
      ending: 'K... .HR. .... ....',
    },
    drumGain: 0.8,
    layers: [
      SOFT_PAD,
      L.upright(BASS_SYNC, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.6, ring: 0.58, rev: 0.14, gate: 0.9 }),
      L.upright(BASS_ROOT, { sections: ['intro', 'ending'], gain: 0.54, ring: 0.58, rev: 0.14 }),
      L.keys('guitar', BOSSA, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.24, rev: 0.26, dly: 0.08, ring: 0.55, strum: 0.014 }),
      L.arp('guitar', BOSSA_ARP_2, { sections: ['intro', 'ending'], gain: 0.22, rev: 0.28, dly: 0.1, ring: 0.35 }),
      KEYS_SOFT('c0:.5 r:.5 c2:.5 r:.5 c1:.5 r:.5 c3:.5 r:.5', { sections: ['bridge'], gain: 0.18 }),
      FLUTE_LEAD(),
      L.lead('rhodes', {
        sections: ['chorus', 'bridge'], gain: 0.36, rev: 0.38, dly: 0.16,
        opts: { index: 1.15, sus: 0.52, rel: 0.2 },
      }),
      L.arp('pluck', 'c1:.5 c2:.5 c3:.5 c4:.5 c2:.5 c3:.5 c4:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.32, rev: 0.36, dly: 0.22, ring: 0.3, octave: 24,
      }),
    ],
  },

  // 3 ───────────────────────────────────────────────────────────────────────
  {
    id: 'trf-sabircay',
    title: 'Sabır Çayı',
    artist: 'Ağır Trafik Beşlisi',
    bpm: 104,
    meter: [4, 4],
    steps: 16,
    kit: 'bossa',
    key: 67,
    scale: MAJ,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:maj7', '5:m7', '0:maj7', '5:m7'],
        melody:
          '4:1 3:.5 2:.5 1:1 2:1 | 4:1 3:.5 4:.5 5:1 4:1 | 2:1 4:.5 3:.5 2:1 1:1 | 1:.5 2:.5 3:1 2:2',
      },
      verse: {
        chords: ['0:maj7', '5:m7', '1:m7', '4:7'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '1:1 2:.5 3:.5 4:1 5:1 | ' +
          '4:.5 3:.5 2:1 0:2 | ' +
          '4:1.5 5:.5 4:1 3:1 | ' +
          '2:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 4:.5 5:1 4:1 | ' +
          '3:.5 2:.5 1:1 2:1 0:1',
      },
      chorus: {
        chords: ['3:maj7', '4:7', '2:m7', '5:m7'],
        melody:
          '3:1.5 4:.5 5:1 3:1 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '2:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 5:2 | ' +
          '3:1.5 4:.5 5:1 6:1 | ' +
          '5:.5 4:.5 3:.5 4:.5 5:1 3:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '5:.5 4:.5 3:1 2:2',
      },
      solo: {
        chords: ['0:maj7', '5:m7', '1:m7', '4:7'],
        melody:
          '0:.5 2:.5 3:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:1 2:1 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 2:.5 1:.5 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '5:.5 6:.5 5:.5 4:.5 5:.5 4:.5 3:.5 4:.5 | ' +
          '5:.5 4:.5 3:.5 2:.5 3:1 4:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '2:.5 1:.5 0:1 0:2',
      },
      bridge: {
        chords: ['1:m7', '4:7', '0:maj7', '5:m7'],
        melody:
          '1:1 2:.5 3:.5 4:1 5:1 | ' +
          '4:1 3:.5 2:.5 1:1 2:1 | ' +
          '0:1 2:.5 3:.5 4:1 2:1 | ' +
          '3:.5 2:.5 1:1 0:2 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '1:1 2:.5 3:.5 2:1 1:1 | ' +
          '0:1 2:.5 4:.5 3:1 2:1 | ' +
          '1:1 1:.5 2:.5 0:2',
      },
      ending: {
        chords: ['0:maj7', '5:m7', '1:m7', '0:maj7'],
        melody:
          '4:1 3:.5 2:.5 1:1 0:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 0:2 | ' +
          '0:4',
      },
    },
    drums: {
      intro: 'K.H. .HM. .... ..R.',
      verse: 'K.HR .HM. K.HR M.M.',
      chorus: ['K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR RRRR'],
      solo: ['K.HR .HM. K.HR .HMR', 'K.HR .HM. K.HR .HMR', 'K.HR .HM. K.HR .HMR', 'K.HR .HMM K.HR RRRR'],
      bridge: 'K.H. .HM. K... ..R.',
      ending: 'K... .HR. .... ....',
    },
    drumGain: 0.82,
    layers: [
      SOFT_PAD,
      L.upright(BASS_TWO, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.6, ring: 0.58, rev: 0.14, gate: 0.92 }),
      L.upright(BASS_ROOT, { sections: ['intro', 'ending'], gain: 0.54, ring: 0.58, rev: 0.14 }),
      L.keys('guitar', BOSSA, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.24, rev: 0.26, dly: 0.08, ring: 0.55, strum: 0.014 }),
      L.arp('guitar', BOSSA_ARP, { sections: ['intro', 'ending'], gain: 0.22, rev: 0.28, dly: 0.1, ring: 0.35 }),
      L.comp('organ', { sections: ['bridge'], gain: 0.14, rev: 0.34, gate: 0.9, opts: { cut: 2200, sus: 0.8 } }),
      FLUTE_LEAD(),
      L.lead('rhodes', {
        sections: ['chorus', 'bridge'], gain: 0.36, rev: 0.38, dly: 0.16,
        opts: { index: 1.15, sus: 0.52, rel: 0.2 },
      }),
      L.arp('pluck', 'c1:.5 c2:.5 c3:.5 c4:.5 c2:.5 c3:.5 c4:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.32, rev: 0.36, dly: 0.22, ring: 0.3, octave: 24,
      }),
    ],
  },

  // 4 ───────────────────────────────────────────────────────────────────────
  {
    id: 'trf-besevler',
    title: 'Beşevler Bossa',
    artist: 'Kavşak Orkestrası',
    bpm: 96,
    meter: [4, 4],
    steps: 16,
    kit: 'bossa',
    key: 60,
    scale: MAJ,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:maj7', '5:m7', '0:maj7', '5:m7'],
        melody:
          '4:1 3:.5 2:.5 1:1 2:1 | 4:1 3:.5 4:.5 5:1 4:1 | 2:1 4:.5 3:.5 2:1 1:1 | 1:.5 2:.5 3:1 2:2',
      },
      verse: {
        chords: ['0:maj7', '5:m7', '1:m7', '4:7'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '0:1 1:.5 2:.5 3:1 4:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '4:1.5 5:.5 6:1 5:1 | ' +
          '4:1 3:.5 2:.5 1:1 2:1 | ' +
          '3:1 4:.5 5:.5 4:1 3:1 | ' +
          '2:.5 1:.5 0:1 2:1 0:1',
      },
      chorus: {
        chords: ['3:maj7', '4:7', '2:m7', '5:m7'],
        melody:
          '3:1.5 4:.5 5:1 3:1 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '2:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 5:2 | ' +
          '3:1.5 4:.5 5:1 6:1 | ' +
          '5:.5 4:.5 3:.5 4:.5 5:1 3:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '2:.5 1:.5 5:1 5:2',
      },
      solo: {
        chords: ['0:maj7', '5:m7', '1:m7', '4:7'],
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
        chords: ['1:m7', '4:7', '0:maj7', '5:m7'],
        melody:
          '1:1 2:.5 3:.5 4:1 5:1 | ' +
          '4:1 3:.5 2:.5 1:1 2:1 | ' +
          '0:1 2:.5 3:.5 4:1 2:1 | ' +
          '3:.5 2:.5 1:1 0:2 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '1:1 2:.5 3:.5 2:1 1:1 | ' +
          '0:1 2:.5 4:.5 3:1 2:1 | ' +
          '1:1 1:.5 2:.5 0:2',
      },
      ending: {
        chords: ['0:maj7', '5:m7', '1:m7', '0:maj7'],
        melody:
          '4:1 3:.5 2:.5 1:1 0:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 0:2 | ' +
          '0:4',
      },
    },
    drums: {
      intro: 'K.H. .HM. .... ..R.',
      verse: 'K.HR .HM. K.HR M.M.',
      chorus: ['K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR RRRR'],
      solo: ['K.HR .HM. K.HR .HMR', 'K.HR .HM. K.HR .HMR', 'K.HR .HM. K.HR .HMR', 'K.HR .HMM K.HR RRRR'],
      bridge: 'K.H. .HM. K... ..R.',
      ending: 'K... .HR. .... ....',
    },
    drumGain: 0.8,
    layers: [
      SOFT_PAD,
      L.upright(BASS_SYNC, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.6, ring: 0.58, rev: 0.14, gate: 0.9 }),
      L.upright(BASS_ROOT, { sections: ['intro', 'ending'], gain: 0.54, ring: 0.58, rev: 0.14 }),
      L.keys('guitar', BOSSA, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.24, rev: 0.26, dly: 0.08, ring: 0.55, strum: 0.014 }),
      L.arp('guitar', BOSSA_ARP_2, { sections: ['intro', 'ending'], gain: 0.22, rev: 0.28, dly: 0.1, ring: 0.35 }),
      KEYS_SOFT('c0:.5 r:.5 c1:.5 r:.5 c2:.5 r:.5 c3:.5 r:.5', { sections: ['bridge'], gain: 0.18 }),
      FLUTE_LEAD(),
      L.lead('rhodes', {
        sections: ['chorus', 'bridge'], gain: 0.36, rev: 0.38, dly: 0.16,
        opts: { index: 1.15, sus: 0.52, rel: 0.2 },
      }),
      L.arp('pluck', 'c1:.5 c2:.5 c3:.5 c4:.5 c2:.5 c3:.5 c4:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.32, rev: 0.36, dly: 0.22, ring: 0.3, octave: 24,
      }),
    ],
  },

  // 5 ───────────────────────────────────────────────────────────────────────
  {
    id: 'trf-sondakika',
    title: 'Son Dakika',
    artist: 'Haber Odası Üçlüsü',
    bpm: 108,
    meter: [4, 4],
    steps: 16,
    kit: 'bossa',
    key: 62,
    scale: MAJ,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:maj7', '5:m7', '0:maj7', '5:m7'],
        melody:
          '4:1 5:.5 4:.5 2:1 0:1 | 2:1 4:.5 3:.5 2:1 1:1 | 3:1 4:.5 3:.5 2:1 1:1 | 2:.5 1:.5 0:1 0:2',
      },
      verse: {
        chords: ['0:maj7', '5:m7', '1:m7', '4:7'],
        melody:
          '4:1 5:.5 4:.5 2:1 0:1 | ' +
          '2:1 1:.5 2:.5 3:1 2:1 | ' +
          '3:1.5 4:.5 5:1 3:1 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '4:1 5:.5 4:.5 2:1 3:1 | ' +
          '2:1 1:.5 0:.5 1:1 2:1 | ' +
          '3:1 4:.5 5:.5 6:1 4:1 | ' +
          '5:.5 4:.5 2:1 0:2',
      },
      chorus: {
        chords: ['3:maj7', '4:7', '2:m7', '5:m7'],
        melody:
          '3:1.5 5:.5 4:1 3:1 | ' +
          '4:1 5:.5 6:.5 5:1 4:1 | ' +
          '2:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 5:2 | ' +
          '3:1.5 4:.5 5:1 6:1 | ' +
          '5:.5 4:.5 3:.5 4:.5 5:1 3:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '1:.5 2:.5 5:1 5:2',
      },
      solo: {
        chords: ['0:maj7', '5:m7', '1:m7', '4:7'],
        melody:
          '0:.5 2:.5 3:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:1 2:1 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 2:.5 1:.5 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 2:.5 3:.5 | ' +
          '5:.5 4:.5 3:.5 2:.5 3:1 4:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 2:.5 1:.5 0:.5 0:2',
      },
      bridge: {
        chords: ['1:m7', '4:7', '0:maj7', '5:m7'],
        melody:
          '1:1 2:.5 3:.5 4:1 5:1 | ' +
          '4:1 3:.5 2:.5 1:1 2:1 | ' +
          '0:1 2:.5 3:.5 4:1 2:1 | ' +
          '3:.5 2:.5 1:1 0:2 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '1:1 2:.5 3:.5 2:1 1:1 | ' +
          '0:1 2:.5 4:.5 3:1 2:1 | ' +
          '5:1 4:.5 3:.5 2:1 5:1',
      },
      ending: {
        chords: ['0:maj7', '5:m7', '1:m7', '0:maj7'],
        melody:
          '4:1 3:.5 2:.5 1:1 0:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 2:1 0:2 | ' +
          '0:4',
      },
    },
    drums: {
      intro: 'K.H. .HM. .... ..R.',
      verse: 'K.HR .HM. K.HR M.M.',
      chorus: ['K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR .HMR', 'K.HR .HMM K.HR RRRR'],
      solo: ['K.HR .HM. K.HR .HMR', 'K.HR .HM. K.HR .HMR', 'K.HR .HM. K.HR .HMR', 'K.HR .HMM K.HR RRRR'],
      bridge: 'K.H. .HM. K... ..R.',
      ending: 'K... .HR. .... ....',
    },
    drumGain: 0.82,
    layers: [
      SOFT_PAD,
      L.upright(BASS_TWO, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.6, ring: 0.56, rev: 0.14, gate: 0.92 }),
      L.upright(BASS_ROOT, { sections: ['intro', 'ending'], gain: 0.54, ring: 0.56, rev: 0.14 }),
      L.keys('guitar', BOSSA, { sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.24, rev: 0.26, dly: 0.08, ring: 0.55, strum: 0.014 }),
      L.arp('guitar', BOSSA_ARP, { sections: ['intro', 'ending'], gain: 0.22, rev: 0.28, dly: 0.1, ring: 0.35 }),
      KEYS_SOFT('c0:.5 r:.5 c2:.5 r:.5 c1:.5 r:.5 c3:.5 r:.5', { sections: ['bridge'], gain: 0.18 }),
      FLUTE_LEAD(),
      L.lead('rhodes', {
        sections: ['chorus', 'bridge'], gain: 0.36, rev: 0.38, dly: 0.16,
        opts: { index: 1.15, sus: 0.52, rel: 0.2 },
      }),
      L.arp('pluck', 'c1:.5 c2:.5 c3:.5 c4:.5 c2:.5 c3:.5 c4:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.32, rev: 0.36, dly: 0.22, ring: 0.3, octave: 24,
      }),
    ],
  },
];
