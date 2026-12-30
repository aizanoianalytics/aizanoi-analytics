// Nilüfer FM — bright Turkish-flavoured dance pop, 2012.

import { SCALES, FORM80, L } from './score.js';

const MAJ = SCALES.major;
const MIN = SCALES.minor;
const DOR = SCALES.dorian;

const BASS_8 = '0:.5 0:.5 12:.5 0:.5 7:.5 0:.5 12:.5 7:.5';
const BASS_PUSH = '0:.5 r:.25 0:.25 0:.5 12:.5 0:.25 0:.25 7:.5 7:.25 12:.25 0:.5';
const BASS_WALK = '0:.5 0:.5 7:.5 0:.5 12:.5 0:.5 7:.5 0:.5';
const BASS_POP = '0:.5 r:.25 0:.25 7:.5 0:.5 12:.5 7:.5 0:.75 7:.25';

const RHODES_1 = 'c0:.75 c1:.25 r:.25 c2:.25 c1:.25 c3:.25 r:.25 c2:.25 r:.25 c1:.25 c1:.5 r:.25 c2:.25';
const RHODES_2 = 'c0:.5 c1:.5 r:.25 c2:.25 c1:.5 c2:.5 c3:.25 c2:.25 c1:.5 r:.5';
const RHODES_SOFT = 'T:.5 r:.25 c2:.25 r:.5 T:.5 r:.25 c1:.25 c2:.25 r:.25 c3:.5';

export const POP = [
  // 1 ───────────────────────────────────────────────────────────────────────
  {
    id: 'pop-simit',
    title: 'Simit in the Morning',
    artist: 'Ayşe Kırmızı & the Kettle',
    bpm: 116,
    meter: [4, 4],
    steps: 16,
    kit: 'pop',
    key: 65,
    scale: MAJ,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:M', '4:M', '5:m', '3:M'],
        melody: '4:1 7:1 5:1 4:1 | 3:1 6:1 4:2 | 2:1 5:1 3:1 2:1 | 1:1 2:1 4:2',
      },
      verse: {
        chords: ['0:M', '5:m', '3:M', '4:M'],
        melody:
          '2:.5 2:.5 4:.5 4:.5 4:1 2:.5 1:.5 | ' +
          '0:.5 2:.5 4:1 4:.5 2:.5 1:.5 2:.5 | ' +
          '3:.5 3:.5 5:.5 5:.5 5:1 3:.5 2:.5 | ' +
          '2:.5 3:.5 4:1 4:.5 3:.5 2:.5 1:.5 | ' +
          '2:.5 2:.5 4:.5 4:.5 4:1 2:.5 1:.5 | ' +
          '0:.5 2:.5 4:1 5:.5 4:.5 3:.5 2:.5 | ' +
          '1:.5 2:.5 3:.5 5:.5 4:1 3:.5 2:.5 | ' +
          '1:.5 1:.5 2:.5 2:.5 0:2',
      },
      chorus: {
        chords: ['3:M', '4:M', '2:m', '5:m'],
        melody:
          '5:1 5:.5 4:.5 5:1 7:1 | ' +
          '6:.5 5:.5 4:.5 5:.5 4:1 2:1 | ' +
          '4:1 4:.5 3:.5 4:1 6:1 | ' +
          '5:.5 4:.5 3:.5 2:.5 5:1 4:.5 3:.5 | ' +
          '5:1 5:.5 4:.5 5:1 7:1 | ' +
          '7:.5 6:.5 5:.5 4:.5 5:1 3:1 | ' +
          '2:.5 3:.5 4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 | ' +
          '4:.5 3:.5 2:1 2:2',
      },
      solo: {
        chords: ['3:M', '4:M', '2:m', '5:m'],
        melody:
          '0:.5 2:.5 4:.5 5:.5 7:1 5:.5 4:.5 | ' +
          '3:.5 4:.5 6:.5 5:.5 4:1 2:1 | ' +
          '1:.5 2:.5 3:.5 4:.5 5:1 6:.5 5:.5 | ' +
          '4:.5 3:.5 2:.5 1:.5 0:2 | ' +
          '5:.5 7:.5 5:.5 4:.5 2:1 4:.5 5:.5 | ' +
          '6:.5 5:.5 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 3:.5 4:.5 5:.5 6:.5 7:.5 6:.5 5:.5 | ' +
          '4:1 2:1 0:2',
      },
      bridge: {
        chords: ['5:m', '3:M', '0:M', '4:M'],
        melody:
          '5:1 4:1 3:1 2:1 | ' +
          '3:1 4:1 5:2 | ' +
          '4:1 2:1 0:1 2:1 | ' +
          '1:1 2:1 4:1 3:1 | ' +
          '5:1 5:.5 4:.5 3:1 2:1 | ' +
          '3:1 4:.5 5:.5 6:1 5:1 | ' +
          '4:.5 5:.5 4:.5 3:.5 2:1 0:1 | ' +
          '1:1 2:1 4:1 1:1',
      },
      ending: {
        chords: ['0:M', '5:m', '3:M', '0:M'],
        melody:
          '4:1 5:.5 4:.5 2:1 0:1 | ' +
          '5:1 4:1 3:1 2:1 | ' +
          '3:1 4:1 5:1 1:1 | ' +
          '0:4',
      },
    },
    drums: {
      intro: '.E.Q.ED.Q.E.Q.D.',
      verse: 'K...S...H..EH...',
      chorus: ['K..KS..KH.EH.EHH', 'K..KS..KH.EH.EHH', 'K..KS..KH.EH.EHH', 'K...S...K..EHHSS'],
      solo: ['K..KS..KH.EHE.HH', 'K..KS..KH.EHE.HH', 'K..KS..KH.EHE.HH', 'K..KS..KK.EHHSSS'],
      bridge: 'K...S..EH.EH....',
      ending: 'K...S...K...S...',
    },
    drumGain: 0.82,
    layers: [
      L.pad({ gain: 0.16 }),
      L.bass(BASS_8, { sections: ['verse', 'chorus', 'solo'], gain: 0.48 }),
      L.bass(BASS_WALK, { sections: ['bridge', 'ending'], gain: 0.44 }),
      L.bass('0:1 7:1 12:1 7:1', { sections: ['intro'], gain: 0.4 }),
      L.arp('saz', 'c0:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c2:.5 c0:.25 c1:.25 c2:.25 c3:.25 c4:.25 c3:.25 c2:.5',
        { sections: ['verse', 'chorus', 'solo'], gain: 0.19, rev: 0.25, dly: 0.1 }),
      L.keys('rhodes', RHODES_1, { sections: ['verse', 'chorus', 'bridge'], gain: 0.2 }),
      L.lead('saz', { sections: ['intro', 'verse', 'chorus', 'solo', 'bridge', 'ending'], gain: 0.33, rev: 0.3, dly: 0.18 }),
      L.lead('flute', { sections: ['chorus', 'solo'], gain: 0.16, octave: 12, rev: 0.38, dly: 0.12 }),
    ],
  },

  // 2 ───────────────────────────────────────────────────────────────────────
  {
    id: 'pop-turnitup',
    title: 'Turn It Up, Ataevler',
    artist: 'Pembe Vapur',
    bpm: 122,
    meter: [4, 4],
    steps: 16,
    kit: 'pop',
    key: 62,
    scale: MIN,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:m', '0:m', '5:M', '6:M'],
        melody: '0:1 2:1 4:1 2:1 | 5:1 4:1 3:1 2:1 | 4:1 2:1 1:1 0:1 | 1:1 2:1 4:2',
      },
      verse: {
        chords: ['0:m', '5:M', '2:M', '6:M'],
        melody:
          '4:.5 4:.5 5:.5 4:.5 2:1 1:.5 2:.5 | ' +
          '3:.5 3:.5 4:.5 3:.5 1:1 0:.5 1:.5 | ' +
          '2:.5 2:.5 3:.5 2:.5 4:1 5:.5 4:.5 | ' +
          '3:1 2:1 1:1 0:1 | ' +
          '4:.5 4:.5 5:.5 4:.5 2:1 1:.5 2:.5 | ' +
          '3:.5 3:.5 4:.5 3:.5 1:1 2:.5 3:.5 | ' +
          '4:.5 5:.5 6:.5 4:.5 5:1 4:.5 3:.5 | ' +
          '2:1 1:.5 0:.5 1:1 0:1',
      },
      chorus: {
        chords: ['5:M', '6:M', '0:m', '2:M'],
        melody:
          '5:1 5:.5 6:.5 5:1 3:1 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:1 2:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:1 1:1 | ' +
          '2:.5 3:.5 4:.5 2:.5 1:1 0:1 | ' +
          '5:1 5:.5 6:.5 7:1 5:1 | ' +
          '6:.5 5:.5 4:.5 5:.5 6:1 4:1 | ' +
          '3:.5 4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 2:.5 | ' +
          '1:.5 2:.5 4:1 2:2',
      },
      solo: {
        chords: ['5:M', '6:M', '0:m', '2:M'],
        melody:
          '0:.25 2:.25 4:.25 5:.25 4:.25 2:.25 0:.5 2:.25 3:.25 4:.25 5:.25 6:.25 5:.25 4:.5 | ' +
          '5:.5 4:.5 3:.5 4:.5 2:1 4:1 | ' +
          '4:.25 5:.25 6:.25 5:.25 4:.25 2:.25 1:.5 2:.25 3:.25 4:.25 5:.25 4:.25 3:.25 2:.5 | ' +
          '1:.5 2:.5 3:.5 4:.5 5:1 4:1 | ' +
          '7:.5 6:.5 5:.5 4:.5 5:1 4:.5 3:.5 | ' +
          '4:.5 5:.5 6:.5 4:.5 5:1 3:1 | ' +
          '2:.5 3:.5 4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 | ' +
          '2:.5 1:.5 2:1 4:2',
      },
      bridge: {
        chords: ['3:m', '0:m', '5:M', '4:M'],
        melody:
          '3:2 4:1 5:1 | ' +
          '4:1 3:1 2:1 0:1 | ' +
          '1:1 2:1 3:2 | ' +
          '4:1 5:1 4:1 2:1 | ' +
          '3:1 4:.5 5:.5 6:1 5:1 | ' +
          '4:1 3:.5 2:.5 1:1 0:1 | ' +
          '5:1 6:1 7:1 6:1 | ' +
          '5:1 4:1 3:1 4:1',
      },
      ending: {
        chords: ['0:m', '5:M', '2:M', '0:m'],
        melody:
          '4:1 2:1 1:1 0:1 | ' +
          '5:1 4:1 3:2 | ' +
          '4:1 3:1 2:1 1:1 | ' +
          '0:4',
      },
    },
    drums: {
      intro: '..E.Q..D..E.Q..D',
      verse: 'K.H.S.CHH..EH..H',
      chorus: ['K..KS.CKH.EH.EHH', 'K..KS.CKH.EH.EHH', 'K..KS.CKH.EH.EHH', 'K...S.C.K..EHSSS'],
      solo: ['K..KS.CKH.EHE.HH', 'K..KS.CKH.EHE.HH', 'K..KS.CKH.EHE.HH', 'K..KS.CKK.EHHSSS'],
      bridge: 'K...S.CEH.EH....',
      ending: 'K...S...K...S..E',
    },
    drumGain: 0.85,
    layers: [
      L.pad({ gain: 0.14, opts: { cut: 380, open: 1250, atk: 0.26, rel: 0.5, wave: 'triangle' } }),
      L.bass(BASS_PUSH, { sections: ['verse', 'chorus', 'solo'], gain: 0.5 }),
      L.bass('0:.5 0:.5 5:.5 0:.5 7:.5 0:.5 12:.5 7:.5', { sections: ['bridge', 'ending'], gain: 0.46 }),
      L.bass('0:1 0:1 5:1 7:1', { sections: ['intro'], gain: 0.42 }),
      L.keys('rhodes', RHODES_2, { sections: ['verse', 'chorus', 'bridge'], gain: 0.23 }),
      L.arp('pluck', 'c0:.25 c2:.25 c1:.25 c2:.25 c1:.25 c3:.25 c2:.25 c3:.25 c0:.25 c2:.25 c1:.25 c2:.25 c1:.25 c3:.25 c2:.25 c3:.25',
        { sections: ['chorus', 'solo'], gain: 0.2, rev: 0.25, dly: 0.14 }),
      L.lead('rhodes', { sections: ['intro', 'verse', 'bridge'], gain: 0.5, rev: 0.3, dly: 0.14, opts: { index: 1.7, sus: 0.45 } }),
      L.lead('saz', { sections: ['chorus', 'solo'], gain: 0.32, rev: 0.3, dly: 0.16 }),
    ],
  },

  // 3 ───────────────────────────────────────────────────────────────────────
  {
    id: 'pop-kettle',
    title: 'Kettle on the Balcony',
    artist: 'Selin & the Saat',
    bpm: 108,
    meter: [4, 4],
    steps: 16,
    kit: 'pop',
    key: 67,
    scale: MAJ,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:M', '5:m', '3:M', '4:M'],
        melody: '4:1 2:1 1:1 2:1 | 4:1 3:1 2:1 1:1 | 2:1 4:1 3:1 2:1 | 1:1 2:1 4:2',
      },
      verse: {
        chords: ['0:M', '5:m', '3:M', '4:M'],
        melody:
          '2:1 2:.5 1:.5 0:1 1:1 | ' +
          '2:.5 4:.5 3:.5 2:.5 1:1 0:1 | ' +
          '4:1 4:.5 3:.5 2:1 3:1 | ' +
          '2:.5 1:.5 0:1 0:2 | ' +
          '2:1 2:.5 1:.5 0:1 2:1 | ' +
          '4:.5 5:.5 4:.5 3:.5 2:1 1:1 | ' +
          '3:.5 4:.5 5:.5 3:.5 4:1 2:1 | ' +
          '1:.5 0:.5 1:.5 2:.5 0:2',
      },
      chorus: {
        chords: ['3:M', '4:M', '2:m', '5:m'],
        melody:
          '4:1 4:.5 5:.5 4:1 2:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:1 5:1 | ' +
          '2:.5 3:.5 4:.5 2:.5 1:1 2:1 | ' +
          '4:1 3:.5 2:.5 4:2 | ' +
          '4:1 4:.5 5:.5 6:1 4:1 | ' +
          '5:.5 4:.5 3:.5 4:.5 5:1 6:1 | ' +
          '5:.5 4:.5 3:.5 2:.5 3:1 4:1 | ' +
          '3:.5 2:.5 1:.5 2:.5 2:2',
      },
      solo: {
        chords: ['3:M', '4:M', '2:m', '5:m'],
        melody:
          '0:.5 2:.5 4:.5 6:.5 5:1 4:.5 2:.5 | ' +
          '3:.5 4:.5 5:.5 6:.5 5:1 4:1 | ' +
          '4:.5 2:.5 1:.5 2:.5 4:1 6:1 | ' +
          '5:.5 4:.5 2:.5 1:.5 2:2 | ' +
          '6:.5 5:.5 4:.5 5:.5 6:1 7:1 | ' +
          '6:.5 5:.5 4:.5 3:.5 4:1 5:1 | ' +
          '4:.5 3:.5 2:.5 1:.5 2:.5 3:.5 4:.5 5:.5 | ' +
          '4:1 3:1 2:1 2:1',
      },
      bridge: {
        chords: ['5:m', '3:M', '0:M', '4:M'],
        melody:
          '4:2 3:1 2:1 | ' +
          '1:1 2:1 3:2 | ' +
          '0:1 1:1 2:1 4:1 | ' +
          '3:1 2:1 1:1 0:1 | ' +
          '4:1 5:.5 4:.5 3:1 2:1 | ' +
          '3:1 4:.5 3:.5 2:1 1:1 | ' +
          '2:1 3:1 4:1 5:1 | ' +
          '4:1 3:1 2:1 4:1',
      },
      ending: {
        chords: ['0:M', '5:m', '3:M', '0:M'],
        melody:
          '4:1 2:1 1:1 2:1 | ' +
          '4:1 3:1 2:1 1:1 | ' +
          '2:1 4:1 3:1 2:1 | ' +
          '0:4',
      },
    },
    drums: {
      intro: '..E.Q.M.D..E.Q.M',
      verse: 'K.HM..S.H.H.M.E.',
      chorus: ['K.HMS.HKH.HH.EHH', 'K.HMS.HKH.HH.EHH', 'K.HMS.HKH.HH.EHH', 'K.HMS.KKH.EHHSSS'],
      solo: ['K..MS..KH.EHE.HH', 'K..MS..KH.EHE.HH', 'K..MS..KH.EHE.HH', 'K..MS.KKH.EHHSSS'],
      bridge: 'K...M..SH..M.E..',
      ending: 'K...S...K...M...',
    },
    drumGain: 0.76,
    layers: [
      L.pad({ gain: 0.15, opts: { cut: 450, open: 1350, atk: 0.34, rel: 0.55, wave: 'triangle' } }),
      L.bass(BASS_POP, { sections: ['verse', 'chorus', 'solo'], gain: 0.47 }),
      L.bass('0:1 7:1 12:1 7:1', { sections: ['intro', 'bridge', 'ending'], gain: 0.42 }),
      L.keys('guitar', 'T:.5 r:.25 c2:.25 r:.25 T:.25 r:.5 c1:.25 r:.25 c2:.25 c3:.25 r:.25 c1:.25 c2:.5',
        { sections: ['verse', 'chorus', 'bridge'], gain: 0.24, rev: 0.24, dly: 0.06, ring: 0.5, strum: 0.014 }),
      L.arp('guitar', 'c0:.25 c2:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c2:.25 c0:.25 c2:.25 c1:.25 c2:.25 c4:.25 c3:.25 c2:.25 c1:.25',
        { sections: ['intro', 'solo', 'ending'], gain: 0.22, rev: 0.26, dly: 0.1, ring: 0.35 }),
      L.lead('flute', { sections: ['verse', 'chorus', 'solo'], gain: 0.4, rev: 0.36, dly: 0.18 }),
      L.lead('rhodes', { sections: ['intro', 'bridge'], gain: 0.44, rev: 0.32, dly: 0.14 }),
    ],
  },

  // 4 ───────────────────────────────────────────────────────────────────────
  {
    id: 'pop-teaglass',
    title: 'Tea Glass Heart',
    artist: 'Yonca Metro',
    bpm: 112,
    meter: [4, 4],
    steps: 16,
    kit: 'pop',
    key: 57,
    scale: MIN,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:m', '5:M', '2:M', '6:M'],
        melody: '4:1 2:1 1:1 0:1 | 5:1 0:1 2:1 1:1 | 2:1 4:1 3:1 2:1 | 1:1 3:1 2:2',
      },
      verse: {
        chords: ['0:m', '5:M', '2:M', '6:M'],
        melody:
          '4:1 4:.5 3:.5 4:1 2:1 | ' +
          '1:.5 2:.5 3:.5 2:.5 1:1 0:1 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:1 3:1 | ' +
          '2:.5 3:.5 4:1 2:2 | ' +
          '4:1 4:.5 3:.5 4:1 5:1 | ' +
          '6:.5 5:.5 4:.5 3:.5 2:1 1:1 | ' +
          '2:.5 3:.5 4:.5 5:.5 3:1 2:1 | ' +
          '1:.5 2:.5 1:.5 0:.5 0:2',
      },
      chorus: {
        chords: ['5:M', '6:M', '0:m', '0:m'],
        melody:
          '7:1 6:.5 5:.5 6:1 4:1 | ' +
          '5:.5 6:.5 7:.5 6:.5 5:1 3:1 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:1 2:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 4:2 | ' +
          '7:1 7:.5 6:.5 7:1 5:1 | ' +
          '6:.5 5:.5 4:.5 5:.5 6:1 7:1 | ' +
          '7:.5 6:.5 5:.5 4:.5 5:1 4:.5 3:.5 | ' +
          '2:.5 3:.5 4:1 4:2',
      },
      solo: {
        chords: ['5:M', '6:M', '0:m', '0:m'],
        melody:
          '0:.25 2:.25 4:.25 5:.25 4:.25 2:.25 0:.5 2:.25 3:.25 4:.25 5:.25 6:.25 5:.25 4:.5 | ' +
          '7:.5 6:.5 5:.5 4:.5 5:1 4:1 | ' +
          '3:.5 5:.5 4:.5 2:.5 4:1 3:1 | ' +
          '2:.5 1:.5 2:1 0:2 | ' +
          '4:.5 5:.5 7:.5 6:.5 5:1 4:.5 3:.5 | ' +
          '2:.5 3:.5 4:.5 5:.5 4:1 2:1 | ' +
          '3:.5 4:.5 5:.5 6:.5 7:.5 6:.5 5:.5 4:.5 | ' +
          '3:1 2:1 1:.5 0:.5 0:1',
      },
      bridge: {
        chords: ['3:m', '0:m', '5:M', '4:M'],
        melody:
          '3:1 5:1 4:1 2:1 | ' +
          '3:1 4:.5 3:.5 2:1 1:1 | ' +
          '0:1 2:1 4:1 3:1 | ' +
          '1:1 2:1 3:1 2:1 | ' +
          '5:1 4:1 3:1 5:1 | ' +
          '4:1 3:.5 2:.5 1:1 0:1 | ' +
          '2:1 3:1 4:1 5:1 | ' +
          '6:1 5:1 4:1 4:1',
      },
      ending: {
        chords: ['0:m', '5:M', '0:m', '0:m'],
        melody:
          '4:1 2:1 1:1 0:1 | ' +
          '5:1 4:1 3:1 2:1 | ' +
          '1:1 2:1 0:1 2:1 | ' +
          '0:4',
      },
    },
    drums: {
      intro: '.E.Q.E.D.E.Q.E.D',
      verse: 'K...S...H..EH..Q',
      chorus: ['K..KS..KH.EH.EHQ', 'K..KS..KH.EH.EHQ', 'K..KS..KH.EH.EHQ', 'K...S..KK..EHSSS'],
      solo: ['K..KS.EKH.EHE.HQ', 'K..KS.EKH.EHE.HQ', 'K..KS.EKH.EHE.HQ', 'K..KS.EKK.EHHSSS'],
      bridge: 'K...S..EH.E.H.Q.',
      ending: 'K...S...K...S...',
    },
    drumGain: 0.82,
    layers: [
      L.pad({ gain: 0.17, opts: { cut: 400, open: 1200, atk: 0.32, rel: 0.6 } }),
      L.strings({ gain: 0.16, sections: ['chorus', 'bridge', 'ending'], rev: 0.5 }),
      L.bass(BASS_8, { sections: ['verse', 'chorus', 'solo'], gain: 0.48 }),
      L.bass('0:.5 0:.5 5:.5 0:.5 7:.5 0:.5 5:.5 7:.5', { sections: ['bridge', 'ending'], gain: 0.44 }),
      L.bass('0:1 0:1 5:1 7:1', { sections: ['intro'], gain: 0.4 }),
      L.arp('saz', 'c0:.25 c2:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c2:.25 c0:.25 c2:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c3:.25',
        { sections: ['verse', 'chorus', 'solo'], gain: 0.21, rev: 0.26, dly: 0.12 }),
      L.keys('rhodes', RHODES_1, { sections: ['verse', 'chorus', 'bridge'], gain: 0.19 }),
      L.lead('saz', { sections: ['intro', 'verse', 'chorus', 'solo', 'bridge', 'ending'], gain: 0.34, rev: 0.32, dly: 0.18 }),
      L.lead('strings', { sections: ['chorus', 'bridge'], gain: 0.16, octave: 0, rev: 0.4 }),
    ],
  },

  // 5 ───────────────────────────────────────────────────────────────────────
  {
    id: 'pop-twostops',
    title: 'Two Stops, One Song',
    artist: 'Deniz Feneri',
    bpm: 120,
    meter: [4, 4],
    steps: 16,
    kit: 'pop',
    key: 64,
    scale: DOR,
    form: FORM80,
    sections: {
      intro: {
        chords: ['0:m', '6:M', '0:m', '6:M'],
        melody: '0:1 2:1 4:1 2:1 | 6:1 5:1 4:1 2:1 | 0:1 2:1 4:1 5:1 | 6:1 5:1 4:2',
      },
      verse: {
        chords: ['0:m', '3:M', '6:M', '4:m'],
        melody:
          '4:.5 4:.5 5:.5 4:.5 2:1 0:.5 2:.5 | ' +
          '3:.5 3:.5 4:.5 3:.5 1:1 2:.5 3:.5 | ' +
          '6:.5 5:.5 4:.5 2:.5 4:1 3:.5 2:.5 | ' +
          '1:1 2:.5 3:.5 4:1 2:1 | ' +
          '4:.5 4:.5 5:.5 4:.5 2:1 0:.5 2:.5 | ' +
          '3:.5 4:.5 5:.5 4:.5 2:1 1:.5 2:.5 | ' +
          '4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 2:.5 1:.5 | ' +
          '2:.5 1:.5 2:.5 3:.5 0:2',
      },
      chorus: {
        chords: ['2:M', '6:M', '0:m', '3:M'],
        melody:
          '5:1 5:.5 6:.5 5:1 3:1 | ' +
          '4:.5 5:.5 6:.5 4:.5 5:1 2:1 | ' +
          '3:.5 4:.5 5:.5 4:.5 3:1 1:1 | ' +
          '2:.5 3:.5 4:.5 3:.5 2:1 0:1 | ' +
          '5:1 7:.5 6:.5 5:1 4:1 | ' +
          '6:.5 5:.5 4:.5 5:.5 6:1 4:1 | ' +
          '3:.5 4:.5 5:.5 6:.5 5:1 4:1 | ' +
          '3:.5 2:.5 1:.5 2:.5 3:2',
      },
      solo: {
        chords: ['2:M', '6:M', '0:m', '3:M'],
        melody:
          '0:.25 4:.25 2:.25 4:.25 5:.25 4:.25 2:.5 0:.25 2:.25 4:.25 5:.25 6:.25 5:.25 4:.5 | ' +
          '6:.5 5:.5 4:.5 3:.5 4:1 5:1 | ' +
          '6:.25 5:.25 4:.25 5:.25 6:.25 7:.25 6:.5 5:.25 4:.25 3:.25 4:.25 5:.25 4:.25 3:.5 | ' +
          '2:.5 3:.5 4:.5 5:.5 3:1 2:1 | ' +
          '7:.5 6:.5 5:.5 4:.5 5:1 6:.5 4:.5 | ' +
          '5:.5 4:.5 3:.5 4:.5 5:1 3:1 | ' +
          '2:.5 3:.5 4:.5 5:.5 6:.5 5:.5 4:.5 3:.5 | ' +
          '2:.5 1:.5 2:1 3:2',
      },
      bridge: {
        chords: ['4:m', '2:M', '3:M', '0:m'],
        melody:
          '4:2 3:1 2:1 | ' +
          '1:1 2:1 3:2 | ' +
          '0:1 2:1 4:1 3:1 | ' +
          '2:1 1:1 0:1 2:1 | ' +
          '3:1 4:.5 5:.5 6:1 5:1 | ' +
          '4:1 3:.5 2:.5 1:1 2:1 | ' +
          '5:1 6:1 7:1 5:1 | ' +
          '4:1 3:1 2:1 0:1',
      },
      ending: {
        chords: ['0:m', '3:M', '0:m', '0:m'],
        melody:
          '4:1 2:1 1:1 0:1 | ' +
          '3:1 4:1 2:2 | ' +
          '4:1 2:1 1:1 0:1 | ' +
          '0:4',
      },
    },
    drums: {
      intro: '.E.Q..D..E.Q..D.',
      verse: 'K...S...H..EH.Q.',
      chorus: ['K..KS..KH.EH.EHH', 'K..KS..KH.EH.EHH', 'K..KS..KH.EH.EHH', 'K...S..KK..EHHSS'],
      solo: ['K..KS.EKH.EHE.HH', 'K..KS.EKH.EHE.HH', 'K..KS.EKH.EHE.HH', 'K..KS.EKK.EHHSSS'],
      bridge: 'K...S..EH..H.Q..',
      ending: 'K...S...K...S...',
    },
    drumGain: 0.84,
    layers: [
      L.pad({ gain: 0.15, opts: { cut: 390, open: 1300, atk: 0.28, rel: 0.5 } }),
      L.bass(BASS_PUSH, { sections: ['verse', 'chorus', 'solo'], gain: 0.5 }),
      L.bass(BASS_WALK, { sections: ['bridge', 'ending'], gain: 0.44 }),
      L.bass('0:1 0:1 7:1 12:1', { sections: ['intro'], gain: 0.4 }),
      L.keys('rhodes', RHODES_2, { sections: ['intro', 'verse', 'chorus', 'bridge'], gain: 0.22 }),
      L.arp('saz', 'c0:.25 c2:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c2:.25 c0:.25 c2:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c3:.25',
        { sections: ['chorus', 'solo'], gain: 0.2, rev: 0.26, dly: 0.12 }),
      L.lead('rhodes', { sections: ['intro', 'verse', 'bridge'], gain: 0.5, rev: 0.3, dly: 0.16, opts: { index: 1.6, sus: 0.42 } }),
      L.lead('saz', { sections: ['chorus', 'solo'], gain: 0.34, rev: 0.32, dly: 0.18 }),
      L.lead('flute', { sections: ['chorus'], gain: 0.15, octave: 12, rev: 0.38, dly: 0.1 }),
    ],
  },
];
