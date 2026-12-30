// Kestane — slow, heartbroken strings and darbuka in quarter-tone makams.

import { SCALES, FORM64, L } from './score.js';

const HIC = SCALES.hicaz;
const KUR = SCALES.kurdi;
const USS = SCALES.ussak;
const SAB = SCALES.saba;
const RAS = SCALES.rast;

const STR = (o = {}) => L.strings({ gain: 0.2, octave: 12, rev: 0.52, sections: ['verse', 'chorus', 'solo', 'bridge', 'ending'], ...o });
const PAD = L.pad({
  gain: 0.11, rev: 0.5, sections: ['intro', 'verse', 'chorus', 'solo', 'bridge', 'ending'],
  opts: { cut: 500, open: 1900, atk: 0.5, rel: 0.7, wave: 'triangle', detune: 5 },
});
const LEAD_STR = (o = {}) => L.lead('strings', {
  gain: 0.34, rev: 0.5, dly: 0.1, sections: ['intro', 'verse', 'chorus', 'solo', 'bridge', 'ending'],
  opts: { atk: 0.1, rel: 0.4, ensemble: 7 }, ...o,
});

export const KESTANE = [
  // 1 — Hicaz
  {
    id: 'kes-fali',
    title: 'Kestane Falı',
    artist: 'Gülbeyaz',
    bpm: 74,
    meter: [4, 4],
    steps: 16,
    kit: 'darbuka',
    key: 62,
    scale: HIC,
    form: FORM64,
    sections: {
      intro: {
        chords: ['0:s', '3:s', '1:s', '0:s'],
        melody: '4:1 3:.5 2:.5 1:1 2:1 | 1:1.5 2:.5 1:1 0:1 | 0:1 2:.5 3:.5 4:1 3:1 | 2:.5 1:.5 2:1 0:2',
      },
      verse: {
        chords: ['0:s', '1:s', '0:s', '3:s'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '1:1 2:.5 1:.5 0:2 | ' +
          '0:1 2:.5 3:.5 4:1 5:1 | ' +
          '4:.5 3:.5 2:1 1:2 | ' +
          '4:1.5 6:.5 5:1 4:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '1:1 2:.5 3:.5 4:1 2:1 | ' +
          '1:.5 0:1.5 0:2',
      },
      chorus: {
        chords: ['3:s', '5:s', '1:s', '0:s'],
        melody:
          '7:1.5 6:.5 5:1 4:1 | ' +
          '5:1 4:.5 3:.5 4:2 | ' +
          '7:1 6:.5 5:.5 4:1 3:1 | ' +
          '2:.5 1:.5 2:1 0:2 | ' +
          '7:1.5 6:.5 5:1 6:1 | ' +
          '5:.5 4:.5 3:.5 2:.5 1:1 2:1 | ' +
          '1:1 2:.5 3:.5 4:1 5:1 | ' +
          '4:1 2:.5 3:.5 0:2',
      },
      solo: {
        chords: ['0:s', '1:s', '0:s', '3:s'],
        melody:
          '0:.5 2:.5 3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 | ' +
          '1:.5 2:.5 3:.5 4:.5 3:1 2:1 | ' +
          '4:.5 3:.5 2:.5 1:.5 2:1 4:1 | ' +
          '3:.5 2:.5 1:1 0:2 | ' +
          '7:.5 6:.5 5:.5 4:.5 5:1 6:1 | ' +
          '7:.5 6:.5 5:.5 4:.5 3:1 4:1 | ' +
          '5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 3:.5 4:.5 | ' +
          '3:.5 2:.5 1:.5 0:.5 0:2',
      },
      bridge: {
        chords: ['4:s', '3:s', '1:s', '0:s'],
        melody:
          '4:1 6:1 5:1 4:1 | ' +
          '5:1 4:1 3:1 2:1 | ' +
          '1:1 3:1 5:1 3:1 | ' +
          '2:1 1:1 2:1 0:1 | ' +
          '4:1.5 3:.5 2:1 1:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '1:1 2:.5 3:.5 1:1 3:1 | ' +
          '2:1 1:.5 2:.5 0:2',
      },
      ending: {
        chords: ['0:s', '3:s', '0:s', '0:s'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '1:1 2:.5 1:.5 0:2 | ' +
          '0:1 2:.5 3:.5 4:1 2:1 | ' +
          '0:4',
      },
    },
    drums: {
      intro: '..E.Q..D...E.Q.D',
      verse: 'D...E..QD...E.Q.',
      chorus: ['D..E..Q.D..E..QD', 'D..E..Q.D..E..QD', 'D..E..Q.D..E..QD', 'D..E..QD..EEDDQQ'],
      solo: ['D..E.Q..D..E.Q.D', 'D..E.Q..D..E.Q.D', 'D..E.Q..D..E.Q.D', 'D..E.Q..D.E.EEDD'],
      bridge: '.D..E.Q..D...E.Q',
      ending: 'D.....E...D.....',
    },
    drumGain: 0.78,
    layers: [
      PAD,
      STR(),
      LEAD_STR(),
      L.arp('oud', 'c0:.5 r:.5 c1:.5 c0:.5 c2:.5 r:.5 c1:.5 r:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.22, rev: 0.34, dly: 0.14, ring: 0.5, octave: 12,
      }),
      L.upright('0:2 4:.5 0:.5 0:1', {
        sections: ['verse', 'chorus', 'solo', 'bridge', 'ending'], gain: 0.56, rev: 0.18, ring: 0.9,
      }),
      L.upright('0:1 4:1 5:1 4:1', { sections: ['intro'], gain: 0.5, rev: 0.18, ring: 0.9 }),
      L.lead('flute', {
        sections: ['chorus', 'bridge'], gain: 0.2, octave: 12, rev: 0.55, dly: 0.14, opts: { breath: 0.15, vib: 0.008 },
      }),
      L.arp('pluck', 'c0:.5 c1:.5 c2:.5 c1:.5 c0:.5 c1:.5 c2:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.3, rev: 0.4, dly: 0.18, ring: 0.45, octave: 24,
      }),
    ],
  },

  // 2 — Kürdi
  {
    id: 'kes-yarim',
    title: 'Yarım Kalan Çay',
    artist: 'Hülya & Udi Cemal',
    bpm: 76,
    meter: [4, 4],
    steps: 16,
    kit: 'darbuka',
    key: 64,
    scale: KUR,
    form: FORM64,
    sections: {
      intro: {
        chords: ['0:s', '3:s', '1:s', '0:s'],
        melody: '4:1 2:.5 3:.5 4:1 2:1 | 1:1.5 2:.5 1:1 0:1 | 0:1 2:.5 3:.5 4:1 3:1 | 2:.5 1:.5 0:1 0:2',
      },
      verse: {
        chords: ['0:s', '3:s', '1:s', '0:s'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '2:1 3:.5 2:.5 0:2 | ' +
          '0:1 1:.5 2:.5 3:1 4:1 | ' +
          '3:.5 2:.5 1:1 0:2 | ' +
          '4:1.5 5:.5 6:1 4:1 | ' +
          '3:1 4:.5 5:.5 3:1 2:1 | ' +
          '1:1 2:.5 3:.5 2:1 1:1 | ' +
          '2:.5 1:.5 0:1 0:2',
      },
      chorus: {
        chords: ['5:s', '3:s', '1:s', '0:s'],
        melody:
          '7:1.5 6:.5 5:1 4:1 | ' +
          '6:1 5:.5 4:.5 5:2 | ' +
          '4:1 5:.5 6:.5 5:1 4:1 | ' +
          '3:.5 4:.5 5:1 2:2 | ' +
          '7:1.5 6:.5 5:1 7:1 | ' +
          '6:.5 5:.5 4:.5 3:.5 4:1 2:1 | ' +
          '1:1 2:.5 3:.5 4:1 3:1 | ' +
          '2:.5 1:.5 0:1 0:2',
      },
      solo: {
        chords: ['0:s', '3:s', '1:s', '0:s'],
        melody:
          '0:.5 2:.5 3:.5 4:.5 3:.5 2:.5 1:.5 0:.5 | ' +
          '1:.5 2:.5 3:.5 4:.5 3:1 2:1 | ' +
          '4:.5 5:.5 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 3:.5 2:.5 1:.5 0:2 | ' +
          '7:.5 6:.5 5:.5 4:.5 5:1 6:1 | ' +
          '5:.5 4:.5 3:.5 2:.5 1:1 0:1 | ' +
          '1:.5 2:.5 3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 | ' +
          '1:.5 0:.5 1:.5 2:.5 0:2',
      },
      bridge: {
        chords: ['0:s', '4:s', '5:s', '1:s'],
        melody:
          '0:2 2:1 1:1 | ' +
          '4:1 3:1 2:1 1:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '1:1 2:1 1:1 0:1 | ' +
          '0:1 2:.5 3:.5 4:1 2:1 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '5:1 4:1 3:1 4:1 | ' +
          '3:1 2:1 1:1 2:1',
      },
      ending: {
        chords: ['0:s', '3:s', '0:s', '0:s'],
        melody:
          '4:1 2:.5 3:.5 4:1 2:1 | ' +
          '1:1 2:.5 1:.5 0:2 | ' +
          '0:1 2:.5 3:.5 2:1 1:1 | ' +
          '0:4',
      },
    },
    drums: {
      intro: '.D...E.Q..D...E.',
      verse: 'D...E..QD..E..Q.',
      chorus: ['D..E..Q.D..E..QD', 'D..E..Q.D..E..QD', 'D..E..Q.D..E..QD', 'D..E..Q.D.EEDDQQ'],
      solo: ['D..E.Q..D..E.Q.D', 'D..E.Q..D..E.Q.D', 'D..E.Q..D..E.Q.D', 'D..E.Q..D.EEDDQQ'],
      bridge: 'D.....E..D..E..Q',
      ending: 'D.....E...D.....',
    },
    drumGain: 0.76,
    layers: [
      PAD,
      STR(),
      LEAD_STR(),
      L.arp('oud', 'c0:.5 c1:.5 r:.5 c2:.5 c1:.5 r:.5 c0:.5 c1:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.22, rev: 0.34, dly: 0.14, ring: 0.5, octave: 12,
      }),
      L.upright('0:1.5 4:.5 0:1 5:1', {
        sections: ['verse', 'chorus', 'solo', 'bridge', 'ending'], gain: 0.56, rev: 0.18, ring: 0.9,
      }),
      L.upright('0:2 4:1 0:1', { sections: ['intro'], gain: 0.5, rev: 0.18, ring: 0.9 }),
      L.lead('flute', {
        sections: ['chorus', 'bridge'], gain: 0.19, rev: 0.55, dly: 0.14, opts: { breath: 0.14, vib: 0.008 },
      }),
      L.arp('pluck', 'c0:.5 c1:.5 c2:.5 c1:.5 c0:.5 c1:.5 c2:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.3, rev: 0.4, dly: 0.18, ring: 0.45, octave: 24,
      }),
    ],
  },

  // 3 — Uşşak
  {
    id: 'kes-eskikapi',
    title: 'Eski Kapı',
    artist: 'Mavi Yüzük',
    bpm: 72,
    meter: [4, 4],
    steps: 16,
    kit: 'darbuka',
    key: 60,
    scale: USS,
    form: FORM64,
    sections: {
      intro: {
        chords: ['0:s', '3:s', '5:s', '0:s'],
        melody: '4:1 3:.5 2:.5 3:1 2:1 | 1:1.5 2:.5 1:1 0:1 | 0:1 2:.5 3:.5 4:1 5:1 | 4:.5 3:.5 2:1 0:2',
      },
      verse: {
        chords: ['0:s', '3:s', '5:s', '0:s'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '2:1 1:.5 0:.5 1:2 | ' +
          '0:1 2:.5 3:.5 4:1 5:1 | ' +
          '4:.5 3:.5 2:1 0:2 | ' +
          '4:1.5 5:.5 6:1 5:1 | ' +
          '4:1 3:.5 2:.5 3:1 2:1 | ' +
          '1:1 2:.5 3:.5 4:1 3:1 | ' +
          '2:.5 1:.5 0:1 0:2',
      },
      chorus: {
        chords: ['3:s', '4:5', '0:s', '5:s'],
        melody:
          '3:1.5 4:.5 5:1 4:1 | ' +
          '3:1 2:.5 1:.5 2:1 3:1 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '1:.5 2:.5 3:1 0:2 | ' +
          '5:1.5 6:.5 7:1 6:1 | ' +
          '5:.5 4:.5 3:.5 2:.5 3:1 4:1 | ' +
          '5:1 4:.5 3:.5 4:1 3:1 | ' +
          '2:.5 1:.5 2:1 0:2',
      },
      solo: {
        chords: ['0:s', '3:s', '5:s', '0:s'],
        melody:
          '0:.5 2:.5 3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 | ' +
          '1:.5 2:.5 3:.5 4:.5 3:1 2:1 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:1 3:1 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '7:.5 6:.5 5:.5 4:.5 5:1 6:1 | ' +
          '5:.5 4:.5 3:.5 2:.5 1:1 2:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 2:.5 1:.5 0:.5 0:2',
      },
      bridge: {
        chords: ['5:s', '3:s', '1:s', '0:s'],
        melody:
          '5:1 6:1 5:1 4:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '1:1 2:.5 3:.5 2:1 1:1 | ' +
          '1:1 0:1 1:1 2:1 | ' +
          '0:1 2:.5 3:.5 4:1 2:1 | ' +
          '3:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:1 4:1 3:1 | ' +
          '2:1 1:1 2:1 0:1',
      },
      ending: {
        chords: ['0:s', '3:s', '0:s', '0:s'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '1:1 2:.5 1:.5 0:2 | ' +
          '0:1 2:.5 3:.5 4:1 2:1 | ' +
          '0:4',
      },
    },
    drums: {
      intro: '.D..E.Q...E.Q...',
      verse: 'D...E..Q.D...E.Q',
      chorus: ['D..E..Q.D..E..QD', 'D..E..Q.D..E..QD', 'D..E..Q.D..E..QD', 'D..E..Q.D.EEDDQQ'],
      solo: ['D..E.Q..D..E.Q.D', 'D..E.Q..D..E.Q.D', 'D..E.Q..D..E.Q.D', 'D..E.Q..D.EEDDQQ'],
      bridge: 'D......E.D...E..',
      ending: 'D.....E...D.....',
    },
    drumGain: 0.74,
    layers: [
      L.pad({
        gain: 0.13, rev: 0.52, sections: ['intro', 'verse', 'chorus', 'solo', 'bridge', 'ending'],
        opts: { cut: 310, open: 800, atk: 0.55, rel: 0.75, wave: 'triangle', detune: 5 },
      }),
      STR({ gain: 0.21, sections: ['chorus', 'solo', 'bridge', 'ending'] }),
      STR({ gain: 0.14, sections: ['verse'], rev: 0.5 }),
      LEAD_STR({ gain: 0.33 }),
      L.arp('oud', 'c0:.5 r:.5 c1:.5 c2:.5 r:.5 c1:.5 c0:.5 r:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.22, rev: 0.34, dly: 0.14, ring: 0.5, octave: 12,
      }),
      L.upright('0:2 5:.5 4:.5 0:1', {
        sections: ['verse', 'chorus', 'solo', 'bridge', 'ending'], gain: 0.55, rev: 0.18, ring: 0.9,
      }),
      L.upright('0:1 4:1 0:1 4:1', { sections: ['intro'], gain: 0.5, rev: 0.18, ring: 0.9 }),
      L.lead('flute', {
        sections: ['chorus', 'bridge'], gain: 0.2, octave: 12, rev: 0.55, dly: 0.14, opts: { breath: 0.15, vib: 0.009 },
      }),
      L.arp('pluck', 'c0:.5 c1:.5 c2:.5 c1:.5 c0:.5 c1:.5 c2:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.3, rev: 0.4, dly: 0.18, ring: 0.45, octave: 24,
      }),
    ],
  },

  // 4 — 9/8, Saba
  {
    id: 'kes-dokuzsekiz',
    title: 'Dokuz Sekiz Ağıt',
    artist: 'Udi Behçet',
    bpm: 84,
    meter: [9, 8],
    steps: 18,
    kit: 'darbuka',
    key: 62,
    scale: SAB,
    form: FORM64,
    sections: {
      intro: {
        chords: ['0:s', '3:s', '5:s', '0:s'],
        melody:
          '4:.5 3:.5 2:.5 1:.5 0:.5 1:.5 2:.5 3:.5 4:.5 | ' +
          '4:.5 3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 4:.5 3:.5 2:.5 1:.5 0:.5 1:.5 2:.5 3:.5 | ' +
          '2:.5 1:.5 0:1.5 1:.5 0:1.5',
      },
      verse: {
        chords: ['0:s', '3:s', '5:s', '0:s'],
        melody:
          '4:.5 4:.5 3:.5 2:.5 1:.5 0:.5 1:.5 2:.5 3:.5 | ' +
          '4:.5 4:.5 3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 | ' +
          '2:.5 3:.5 4:.5 3:.5 2:.5 1:.5 0:.5 1:.5 2:.5 | ' +
          '1:.5 2:.5 1:.5 0:1.5 0:.5 0:1 | ' +
          '4:.5 4:.5 5:.5 4:.5 3:.5 2:.5 3:.5 4:.5 3:.5 | ' +
          '2:.5 3:.5 4:.5 3:.5 2:.5 1:.5 2:.5 3:.5 4:.5 | ' +
          '3:.5 4:.5 3:.5 2:.5 1:.5 2:.5 1:.5 0:.5 1:.5 | ' +
          '2:.5 1:.5 0:1 1:.5 2:.5 1:.5 0:1',
      },
      chorus: {
        chords: ['5:s', '3:s', '1:s', '0:s'],
        melody:
          '5:.5 5:.5 6:.5 5:.5 4:.5 3:.5 4:.5 5:.5 4:.5 | ' +
          '3:.5 4:.5 3:.5 2:.5 1:.5 2:.5 3:.5 4:.5 3:.5 | ' +
          '2:.5 3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '1:.5 2:.5 1:.5 0:1.5 1:.5 0:.5 0:.5 | ' +
          '5:.5 5:.5 6:.5 7:.5 6:.5 5:.5 4:.5 5:.5 4:.5 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 3:.5 | ' +
          '4:.5 5:.5 4:.5 3:.5 2:.5 3:.5 2:.5 1:.5 0:.5 | ' +
          '1:.5 2:.5 1:.5 0:1.5 1:.5 0:.5 0:.5',
      },
      solo: {
        chords: ['0:s', '3:s', '5:s', '0:s'],
        melody:
          '0:.5 2:.5 3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 | ' +
          '0:.5 1:.5 2:.5 3:.5 4:.5 3:.5 2:.5 1:.5 0:.5 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 4:.5 5:.5 4:.5 | ' +
          '3:.5 2:.5 1:.5 2:.5 0:1.5 0:1 | ' +
          '5:.5 4:.5 3:.5 4:.5 5:.5 6:.5 7:.5 6:.5 5:.5 | ' +
          '4:.5 3:.5 2:.5 3:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 3:.5 | ' +
          '2:.5 1:.5 2:.5 1:.5 0:1.5 0:.5 0:.5',
      },
      bridge: {
        chords: ['3:s', '5:s', '1:s', '0:s'],
        melody:
          '3:.5 3:.5 4:.5 3:.5 2:.5 1:.5 2:.5 3:.5 2:.5 | ' +
          '5:.5 5:.5 6:.5 5:.5 4:.5 3:.5 4:.5 5:.5 4:.5 | ' +
          '1:.5 1:.5 2:.5 1:.5 0:.5 1:.5 2:.5 1:.5 0:.5 | ' +
          '0:.5 2:.5 1:.5 0:1.5 1:.5 0:.5 0:.5 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 3:.5 4:.5 3:.5 | ' +
          '5:.5 4:.5 3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 | ' +
          '2:.5 3:.5 4:.5 3:.5 2:.5 1:.5 0:.5 1:.5 2:.5 | ' +
          '3:.5 2:.5 1:.5 2:.5 1:.5 0:1.5 0:.5',
      },
      ending: {
        chords: ['0:s', '3:s', '0:s', '0:s'],
        melody:
          '4:.5 4:.5 3:.5 2:.5 1:.5 0:.5 1:.5 2:.5 3:.5 | ' +
          '2:.5 1:.5 0:1 1:.5 2:.5 1:.5 0:1 | ' +
          '0:.5 2:.5 1:.5 0:1.5 0:.5 0:1 | ' +
          '0:4.5',
      },
    },
    drums: {
      intro: 'D...E.Q.. D...E.Q..',
      verse: 'D..E..Q.D ..E..Q.D.',
      chorus: ['D.E.E.Q.D D.E.E.Q.D', 'D.E.E.Q.D D.E.E.Q.D', 'D.E.E.Q.D D.E.E.Q.D', 'D.E.E.Q.D E.EEDDDDD'],
      solo: ['D.E.Q.E.D E..Q.E.D.', 'D.E.Q.E.D E..Q.E.D.', 'D.E.Q.E.D E..Q.E.D.', 'D.E.Q.E.D E.EEDDDDD'],
      bridge: 'D..E.Q..D ..E.Q..D.',
      ending: 'D.......E .........',
    },
    drumGain: 0.76,
    layers: [
      PAD,
      STR(),
      LEAD_STR({ gain: 0.33 }),
      L.arp('oud', 'c0:.5 c1:.5 c2:.5 r:.5 c3:.5 c2:.5 c1:.5 r:.5 c0:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.22, rev: 0.34, dly: 0.14, ring: 0.5, octave: 12,
      }),
      L.upright('0:1.5 4:.5 5:.5 4:.5 0:1.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge', 'ending'], gain: 0.55, rev: 0.18, ring: 0.9,
      }),
      L.upright('0:1.5 4:1.5 0:1.5', { sections: ['intro'], gain: 0.5, rev: 0.18, ring: 0.9 }),
      L.lead('flute', {
        sections: ['chorus', 'bridge'], gain: 0.2, octave: 12, rev: 0.55, dly: 0.14, opts: { breath: 0.15, vib: 0.009 },
      }),
      L.arp('pluck', 'c0:.5 c1:.5 c2:.5 c1:.5 c0:.5 c1:.5 c2:.5 c3:.5 c2:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.3, rev: 0.4, dly: 0.18, ring: 0.45, octave: 24,
      }),
    ],
  },

  // 5 — Rast
  {
    id: 'kes-kisortasi',
    title: 'Kış Ortasında',
    artist: 'Ayva Kokusu',
    bpm: 80,
    meter: [4, 4],
    steps: 16,
    kit: 'darbuka',
    key: 62,
    scale: RAS,
    form: FORM64,
    sections: {
      intro: {
        chords: ['0:s', '4:s', '5:s', '3:s'],
        melody: '4:1 3:.5 2:.5 1:1 0:1 | 1:1 2:.5 3:.5 4:1 2:1 | 3:1 4:.5 3:.5 2:1 1:1 | 2:1 1:1 0:2',
      },
      verse: {
        chords: ['0:s', '4:s', '5:s', '0:s'],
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
        chords: ['3:s', '5:s', '4:s', '0:s'],
        melody:
          '5:1.5 6:.5 7:1 5:1 | ' +
          '6:1 5:.5 4:.5 5:2 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '1:.5 2:.5 3:1 1:2 | ' +
          '5:1.5 6:.5 7:1 6:1 | ' +
          '5:.5 4:.5 3:.5 5:.5 4:1 3:1 | ' +
          '2:1 3:.5 4:.5 3:1 2:1 | ' +
          '1:.5 2:.5 0:1 0:2',
      },
      solo: {
        chords: ['0:s', '4:s', '5:s', '0:s'],
        melody:
          '0:.5 2:.5 3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 | ' +
          '1:.5 2:.5 3:.5 4:.5 3:1 2:1 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:1 3:1 | ' +
          '2:.5 3:.5 2:.5 1:.5 0:2 | ' +
          '5:.5 6:.5 5:.5 4:.5 5:1 6:1 | ' +
          '5:.5 4:.5 3:.5 2:.5 3:1 4:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 2:.5 1:.5 0:.5 0:2',
      },
      bridge: {
        chords: ['5:s', '3:s', '1:s', '0:s'],
        melody:
          '5:1 6:.5 5:.5 4:1 5:1 | ' +
          '3:1 4:.5 3:.5 2:1 3:1 | ' +
          '1:1 2:.5 3:.5 2:1 1:1 | ' +
          '1:1 0:1 1:1 2:1 | ' +
          '5:1 4:.5 3:.5 2:1 1:1 | ' +
          '3:1 4:.5 3:.5 2:1 0:1 | ' +
          '2:1 3:1 4:1 5:1 | ' +
          '4:1 3:1 2:1 1:1',
      },
      ending: {
        chords: ['0:s', '5:s', '0:s', '0:s'],
        melody:
          '4:1.5 3:.5 2:1 1:1 | ' +
          '0:1 1:.5 2:.5 0:2 | ' +
          '0:1 2:.5 3:.5 4:1 3:1 | ' +
          '0:4',
      },
    },
    drums: {
      intro: 'D...E.Q.D...E.Q.',
      verse: 'D...E.Q.D...E.Q.',
      chorus: ['D..E..Q.D..E..QD', 'D..E..Q.D..E..QD', 'D..E..Q.D..E..QD', 'D..E..Q.D.EEDDQQ'],
      solo: ['D..E.Q..D..E.Q.D', 'D..E.Q..D..E.Q.D', 'D..E.Q..D..E.Q.D', 'D..E.Q..D.EEDDQQ'],
      bridge: '.D...E.Q.D...E..',
      ending: 'D.....E...D.....',
    },
    drumGain: 0.77,
    layers: [
      PAD,
      STR(),
      LEAD_STR(),
      L.arp('oud', 'c0:.5 c2:.5 c1:.5 c2:.5 r:.5 c1:.5 c0:.5 r:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.22, rev: 0.34, dly: 0.14, ring: 0.5, octave: 12,
      }),
      L.upright('0:1.5 5:.5 0:1 4:1', {
        sections: ['verse', 'chorus', 'solo', 'bridge', 'ending'], gain: 0.56, rev: 0.18, ring: 0.9,
      }),
      L.upright('0:2 4:2', { sections: ['intro'], gain: 0.5, rev: 0.18, ring: 0.9 }),
      L.lead('flute', {
        sections: ['chorus', 'bridge'], gain: 0.2, octave: 12, rev: 0.55, dly: 0.14, opts: { breath: 0.15, vib: 0.008 },
      }),
      L.arp('pluck', 'c0:.5 c1:.5 c2:.5 c1:.5 c0:.5 c1:.5 c2:.5 c3:.5', {
        sections: ['verse', 'chorus', 'solo', 'bridge'], gain: 0.3, rev: 0.4, dly: 0.18, ring: 0.45, octave: 24,
      }),
    ],
  },
];
