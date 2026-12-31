// Kaset — the eighties as Bursa remembers them: drum machine, synthesisers and a chorus with too much echo.

import { SCALES, FORM80, FORM64, L } from './score.js';

const MIN = SCALES.minor, MAJ = SCALES.major, DOR = SCALES.dorian;
// Hicaz as a keyboard without quarter tones plays it.
const HIC = [0, 1, 4, 5, 7, 8, 10];
const ALL = ['intro', 'verse', 'chorus', 'solo', 'bridge', 'ending'];
const SONG = ['verse', 'chorus', 'solo', 'bridge'];
const GALLOP = '0:.5 0:.25 0:.25 12:.5 0:.5 0:.5 0:.25 0:.25 12:.5 0:.5';
const DISCO = '0:.5 12:.5 0:.5 12:.5 0:.5 12:.5 0:.5 12:.5';
const RUN16 = 'c0:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c2:.25 c3:.25 c0:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c2:.25 c3:.25';
const BEAT = 'K.H.S.H.K.K.S.H.';
const FOUR = 'K.H.K.H.K.H.K.H.';

const pad = (o = {}) => L.pad({ gain: 0.16, rev: 0.45, sections: ALL, pump: 0.5, ...o });
const lead = (o = {}) => L.lead('synlead', { gain: 0.3, octave: 12, rev: 0.35, dly: 0.3, sections: ALL, ...o });

export const KASET = [
  // 1 ── driving out of town with the window down
  {
    id: 'kas-sahil', title: 'Mudanya Yolu 88', artist: 'Kaset Çocukları', bpm: 112, meter: [4, 4], steps: 16, kit: 'eighty', key: 57, scale: MIN, form: FORM80,
    sections: {
      intro: { chords: ['0:m', '5:M', '2:M', '6:M'], melody: '4:3 2:1 | 3:3 4:1 | 4:2 6:2 | 4:4' },
      verse: {
        chords: ['0:m', '0:m', '5:M', '6:M'],
        melody: 'r:.5 0:.5 2:.5 3:.5 4:1.5 3:.5 | 2:1.5 0:.5 r:2 | r:.5 0:.5 2:.5 3:.5 5:1.5 4:.5 | 4:1 3:1 2:1 1:1 | r:.5 0:.5 2:.5 3:.5 4:1.5 6:.5 | 7:1.5 6:.5 4:2 | 5:1 5:.5 4:.5 3:1 5:1 | 4:3 r:1',
      },
      chorus: {
        chords: ['5:M', '6:M', '0:m', '2:M'],
        melody: '7:1.5 7:.5 6:.5 7:.5 9:1 | 8:1.5 6:.5 4:2 | 7:1.5 7:.5 6:.5 4:.5 2:1 | 4:3 r:1 | 7:1.5 7:.5 6:.5 7:.5 9:1 | 8:1.5 8:.5 9:.5 8:.5 6:1 | 7:1 6:.5 4:.5 6:1 4:1 | 4:4',
      },
      solo: { chords: ['0:m', '5:M', '2:M', '6:M'], melody: '0:.5 2:.5 4:.5 7:.5 6:.5 4:.5 2:.5 4:.5 | 5:.5 4:.5 2:.5 0:.5 2:1 5:1 | 4:.5 6:.5 9:.5 8:.5 6:1 4:1 | 8:1 6:1 8:1 9:1 | 11:1.5 9:.5 7:1 9:1 | 7:.5 6:.5 5:.5 4:.5 5:2 | 6:.5 7:.5 9:.5 11:.5 9:1 6:1 | 8:4' },
      bridge: { chords: ['3:m', '5:M', '6:M', '4:m'], melody: '3:2 5:2 | 7:2 5:2 | 6:2 8:2 | 4:4 | 3:2 5:2 | 7:2 9:2 | 8:2 6:2 | 8:4' },
      ending: { chords: ['0:m', '5:M', '6:M', '0:m'], melody: '7:2 6:2 | 5:2 4:2 | 4:2 1:2 | 0:4' },
    },
    drums: { intro: 'K...H...K...H.H.', verse: BEAT, chorus: 'K.HHS.H.K.KHS.HO', solo: BEAT, bridge: 'K...S.......S...', ending: BEAT },
    drumGain: 0.8, drumRev: 0.22,
    layers: [pad(), lead(), L.bass(GALLOP, { inst: 'synbass', gain: 0.42, octave: -12, sections: [...SONG, 'ending'] }), L.arp('dx', RUN16, { gain: 0.15, octave: 24, dly: 0.25, sections: ['intro', 'chorus', 'solo'] }), L.keys('synbrass', 'T:.75 r:.75 T:.5 r:2', { gain: 0.16, octave: 12, sections: ['chorus'], nth: 2 }), L.arp('bell', 'c2:1 c1:1 c0:1 c1:1', { gain: 0.12, octave: 24, dly: 0.3, sections: ['verse'], nth: 2 })],
  },
  // 2 ── Hicaz on a keyboard bought on instalments
  {
    id: 'kas-neon', title: 'Neon Kahvehane', artist: 'Cihan & Sentez', bpm: 104, meter: [4, 4], steps: 16, kit: 'eighty', key: 62, scale: HIC, form: FORM80,
    sections: {
      intro: { chords: ['0:M', '1:M', '6:m', '0:M'], melody: '4:1.5 3:.5 2:1 1:1 | 1:1.5 2:.5 3:1 2:1 | 1:1 0:1 -1:1 1:1 | 0:4' },
      verse: {
        chords: ['0:M', '0:M', '1:M', '0:M'],
        melody: '0:.75 1:.25 2:1 2:.5 3:.5 2:1 | 1:.5 2:.5 1:.5 0:.5 0:2 | 3:.75 4:.25 5:1 4:.5 3:.5 2:1 | 2:.5 1:.5 1:.5 0:.5 0:2 | 0:.75 1:.25 2:1 3:.5 4:.5 5:1 | 4:.5 5:.5 4:.5 3:.5 4:2 | 5:.75 4:.25 3:1 3:.5 2:.5 1:1 | 2:.5 1:.5 1:.5 0:.5 0:2',
      },
      chorus: {
        chords: ['3:m', '1:M', '6:m', '0:M'],
        melody: '7:1 7:.5 6:.5 5:1 4:1 | 5:1 5:.5 4:.5 3:2 | 4:1 4:.5 3:.5 2:1 1:1 | 2:.5 3:.5 4:1 4:2 | 7:1 7:.5 8:.5 7:1 6:1 | 5:.5 6:.5 5:.5 4:.5 3:2 | 4:.5 5:.5 4:.5 3:.5 2:.5 3:.5 2:.5 1:.5 | 0:4',
      },
      solo: { chords: ['0:M', '1:M', '6:m', '0:M'], melody: '7:.5 6:.25 5:.25 4:.5 3:.5 2:.5 3:.5 4:1 | 5:.5 4:.25 3:.25 2:.5 1:.5 3:1 1:1 | 1:.5 2:.5 3:.5 4:.5 3:.5 2:.5 1:.5 -1:.5 | 0:2 2:1 4:1 | 9:.5 8:.25 7:.25 8:.5 7:.5 6:.5 5:.5 4:1 | 5:.5 6:.5 7:.5 8:.5 7:1 5:1 | 6:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 3:.5 | 2:.5 1:.5 0:3' },
      bridge: { chords: ['3:m', '3:m', '1:M', '0:M'], melody: '3:1 5:1 7:2 | 8:1 7:1 5:2 | 5:1 4:1 3:1 5:1 | 4:4 | 3:1 5:1 7:2 | 9:1 8:1 7:2 | 5:1 4:1 3:1 1:1 | 0:4' },
      ending: { chords: ['1:M', '6:m', '1:M', '0:M'], melody: '5:1.5 4:.5 3:2 | 1:1 0:1 -1:2 | 3:1 2:1 1:2 | 0:4' },
    },
    drums: { intro: '..E.Q..D...E.Q.D', verse: { pattern: 'K.HQS.QHK.KQS.H.' }, chorus: 'K.HHS.HQK.KHS.HO', solo: 'K.HQS.QHK.KQS.H.', bridge: 'K..QS..QK..QS.QQ', ending: 'K...S...K...S...' },
    drumGain: 0.8, drumRev: 0.2,
    layers: [pad({ gain: 0.13 }), lead({ gain: 0.28 }), L.lead('klarnet', { gain: 0.24, sections: ['chorus'], nth: 2, rev: 0.4, dly: 0.2, octave: 0 }), L.bass('0:.75 0:.25 12:.5 0:.5 7:.5 0:.5 10:.5 12:.5', { inst: 'synbass', gain: 0.42, sections: [...SONG, 'ending'] }), L.keys('synbrass', 'r:.5 T:.25 r:.25 r:.5 T:.25 r:.25 r:.5 T:.5 r:1', { gain: 0.13, octave: 12, sections: ['verse', 'chorus', 'solo'] }), L.arp('baglama', 'c0:.25 c0:.25 c1:.25 c0:.25 c2:.25 c0:.25 c1:.25 c0:.25', { gain: 0.16, octave: 12, sections: ['intro', 'bridge', 'solo', 'verse'] })],
  },
  // 3 ── Italo disco for a boxy car with a loud exhaust
  {
    id: 'kas-kartal', title: 'Kırmızı Kartal', artist: 'Disko Nilüfer', bpm: 124, meter: [4, 4], steps: 16, kit: 'eighty', key: 64, scale: MIN, form: FORM80, pump: 0.7,
    sections: {
      intro: { chords: ['0:m', '0:m', '5:M', '6:M'], melody: '0:.5 r:.5 0:.5 2:.5 r:.5 1:.5 0:1 | 0:.5 r:.5 0:.5 4:.5 r:.5 3:.5 2:1 | 0:.5 r:.5 0:.5 2:.5 r:.5 1:.5 0:1 | 1:.5 r:.5 1:.5 3:.5 r:.5 2:.5 1:1' },
      verse: {
        chords: ['0:m', '6:M', '5:M', '6:M'],
        melody: '4:.5 4:.5 r:.5 3:.5 2:1 0:1 | 1:.5 1:.5 r:.5 2:.5 1:2 | 0:.5 0:.5 r:.5 2:.5 5:1 4:1 | 3:.5 4:.5 r:.5 3:.5 1:2 | 4:.5 4:.5 r:.5 3:.5 2:1 4:1 | 6:.5 6:.5 r:.5 4:.5 3:2 | 5:.5 5:.5 r:.5 4:.5 2:1 0:1 | 1:1 2:1 3:2',
      },
      chorus: {
        chords: ['0:m', '2:M', '5:M', '6:M'],
        melody: '7:1 4:.5 7:.5 r:.5 6:.5 7:1 | 9:1 6:.5 9:.5 r:.5 8:.5 6:1 | 7:1 5:.5 7:.5 r:.5 8:.5 9:1 | 8:1.5 6:.5 8:2 | 7:1 4:.5 7:.5 r:.5 6:.5 7:1 | 9:1 6:.5 9:.5 r:.5 10:.5 11:1 | 10:.5 9:.5 7:1 9:.5 7:.5 5:1 | 6:1.5 5:.5 6:1 8:1',
      },
      solo: { chords: ['0:m', '5:M', '3:m', '4:m'], melody: '7:.25 6:.25 4:.25 6:.25 7:.5 9:.5 7:.5 6:.5 4:1 | 5:.25 4:.25 2:.25 4:.25 5:.5 7:.5 5:.5 4:.5 2:1 | 3:.25 5:.25 7:.25 5:.25 10:.5 9:.5 7:.5 5:.5 7:1 | 8:.5 6:.5 4:.5 6:.5 8:2 | 11:1 9:.5 7:.5 9:1 7:1 | 12:1 11:.5 9:.5 7:2 | 10:.5 9:.5 7:.5 5:.5 7:.5 9:.5 10:1 | 11:4' },
      bridge: { chords: ['3:m', '6:M', '2:M', '5:M'], melody: '5:3 3:1 | 6:3 4:1 | 6:3 9:1 | 7:4 | 5:3 7:1 | 8:3 6:1 | 9:2 8:2 | 7:4' },
      ending: { chords: ['0:m', '6:M', '5:M', '0:m'], melody: '7:1 4:.5 7:.5 r:.5 6:.5 7:1 | 6:1 4:1 3:2 | 5:1 4:1 2:2 | 0:4' },
    },
    drums: { intro: FOUR, verse: 'K.O.C.O.K.O.C.O.', chorus: 'K.OHC.OHK.OHC.OO', solo: 'K.O.C.O.K.O.C.O.', bridge: '..H...H...H...HH', ending: FOUR },
    drumGain: 0.78, drumRev: 0.16,
    layers: [pad({ gain: 0.17 }), lead({ gain: 0.27 }), L.bass(DISCO, { inst: 'synbass', gain: 0.44, sections: ALL }), L.arp('dx', 'c0:.25 c2:.25 c1:.25 c2:.25 c3:.25 c2:.25 c1:.25 c2:.25', { gain: 0.14, octave: 24, dly: 0.3, sections: ['intro', 'chorus', 'solo', 'bridge'] }), L.keys('synbrass', 'r:.5 T:.25 r:.75 T:.25 r:.25 T:.5 r:1.5', { gain: 0.15, octave: 12, sections: ['chorus', 'solo'], nth: 1 }), L.arp('bell', 'c3:.5 r:.5 c2:.5 r:.5 c1:.5 r:.5 c2:.5 r:.5', { gain: 0.11, octave: 24, dly: 0.35, sections: ['verse'], nth: 2 })],
  },
  // 4 ── the slow one, for the end of the wedding
  {
    id: 'kas-vapur', title: 'Son Vapur', artist: 'Ayla Deniz', bpm: 78, meter: [4, 4], steps: 16, kit: 'eighty', key: 60, scale: MAJ, form: FORM64,
    sections: {
      intro: { chords: ['0:add9', '4:M', '5:m7', '3:maj7'], melody: '2:1.5 1:.5 0:1 4:1 | 4:2 3:1 1:1 | 2:1.5 1:.5 0:1 -2:1 | 0:3 r:1' },
      verse: {
        chords: ['0:add9', '4:M', '5:m7', '3:maj7'],
        melody: 'r:.5 2:.5 2:.5 1:.5 2:1 4:1 | 4:.5 3:.5 1:1 r:1 1:1 | r:.5 0:.5 0:.5 1:.5 2:1 4:1 | 3:2.5 2:.5 1:1 | r:.5 2:.5 2:.5 1:.5 2:1 4:1 | 6:.5 5:.5 4:1 r:1 4:1 | 5:.5 4:.5 2:1 r:.5 2:.5 4:1 | 3:1 2:.5 1:.5 1:2',
      },
      chorus: {
        chords: ['3:M', '4:M', '2:m7', '5:m'],
        melody: '7:1.5 6:.5 5:.5 4:.5 5:1 | 6:1.5 5:.5 4:2 | 4:1 6:.5 7:.5 8:1 6:1 | 7:3 4:1 | 7:1.5 6:.5 5:.5 7:.5 9:1 | 8:1.5 7:.5 6:2 | 7:.5 6:.5 4:1 2:.5 4:.5 6:1 | 5:3 r:1',
      },
      solo: { chords: ['0:M', '4:M', '5:m', '3:M'], melody: '4:1.5 7:.5 9:1 7:1 | 8:1.5 6:.5 4:2 | 5:.5 7:.5 9:.5 11:.5 9:1 7:1 | 7:1 5:1 3:2 | 9:1.5 8:.5 7:1 4:1 | 6:.5 7:.5 8:.5 9:.5 8:2 | 9:1 7:.5 5:.5 4:1 5:1 | 5:1 4:.5 3:.5 4:2' },
      bridge: { chords: ['1:m7', '4:M', '2:m7', '5:m'], melody: '3:1 5:1 7:2 | 6:1 5:1 4:2 | 4:1 6:1 8:2 | 7:3 r:1 | 3:1 5:1 7:1 8:1 | 9:1 8:1 6:2 | 8:1 7:1 6:1 4:1 | 5:4' },
      ending: { chords: ['3:maj7', '4:M', '0:add9', '0:M'], melody: '5:2 4:1 3:1 | 4:2 1:2 | 2:1 1:1 0:2 | 0:4' },
    },
    drums: { intro: '........P...P...', verse: 'K.P.S.P.K.PKS.P.', chorus: 'K.H.S.H.K.KHS.H.', solo: 'K.H.S.H.K.KHS.H.', bridge: 'K.P.S.P.K.PKS.P.', ending: 'K.......K.......' },
    drumGain: 0.72, drumRev: 0.35,
    layers: [pad({ gain: 0.17 }), lead({ gain: 0.26, sections: ['chorus', 'solo', 'bridge'] }), L.lead('klarnet', { gain: 0.3, octave: 12, rev: 0.5, dly: 0.22, sections: ['intro', 'verse', 'ending'] }), L.bass('0:1.5 0:.5 0:1 7:.5 12:.5', { gain: 0.42, sections: [...SONG, 'ending'] }), L.arp('dx', 'c0:.5 c1:.5 c2:.5 c3:.5 c4:.5 c3:.5 c2:.5 c1:.5', { gain: 0.24, octave: 12, dly: 0.14, rev: 0.4, sections: ALL }), L.strings({ gain: 0.15, octave: 24, rev: 0.5, sections: ['chorus', 'bridge'], nth: 2 })],
  },
  // 5 ── lights on the promenade, everybody in a white jacket
  {
    id: 'kas-podyum', title: 'Podyum Işıkları', artist: 'Lodos Ekspres', bpm: 108, meter: [4, 4], steps: 16, kit: 'eighty', key: 59, scale: DOR, form: FORM80, swing: 0.1,
    sections: {
      intro: { chords: ['0:m7', '3:7', '0:m7', '3:7'], melody: 'r:4 | r:2 7:.5 6:.5 4:1 | r:4 | r:2 4:.5 6:.5 7:1' },
      verse: {
        chords: ['0:m7', '3:7', '0:m7', '3:7'],
        melody: 'r:.5 4:.25 4:.25 4:.5 6:.5 4:1 r:1 | r:.5 2:.5 3:.5 4:.5 2:1 r:1 | r:.5 4:.25 4:.25 6:.5 7:.5 6:1 4:1 | 5:.5 4:.5 2:.5 0:.5 0:1 r:1 | r:.5 4:.25 4:.25 4:.5 6:.5 4:1 r:1 | r:.5 5:.5 4:.5 2:.5 3:1 r:1 | r:.5 7:.25 7:.25 8:.5 7:.5 6:.5 4:.5 6:1 | 5:.5 4:.5 2:1 0:2',
      },
      chorus: {
        chords: ['2:maj7', '3:7', '4:m7', '0:m7'],
        melody: '6:1.5 4:.5 6:.5 7:.5 8:1 | 7:1 5:.5 7:.5 5:2 | 8:1.5 6:.5 8:.5 9:.5 11:1 | 9:1 7:1 r:2 | 6:1.5 4:.5 6:.5 7:.5 8:1 | 9:1 7:.5 5:.5 7:2 | 8:.5 8:.5 6:.5 4:.5 6:1 8:1 | 7:3 r:1',
      },
      solo: { chords: ['0:m7', '3:7', '0:m7', '3:7'], melody: '7:.5 r:.25 7:.25 6:.5 4:.5 3:.5 4:.5 r:1 | 5:.5 r:.25 5:.25 4:.5 2:.5 0:.5 2:.5 r:1 | 4:.25 5:.25 6:.25 7:.25 9:.5 7:.5 6:.5 4:.5 6:1 | 9:.5 7:.5 5:.5 4:.5 5:1 r:1 | 11:.5 r:.25 11:.25 9:.5 8:.5 7:.5 6:.5 4:1 | 5:.5 7:.5 9:.5 10:.5 9:1 7:1 | 8:.25 7:.25 6:.25 4:.25 6:.5 4:.5 3:.5 2:.5 0:1 | 2:.5 3:.5 4:3' },
      bridge: { chords: ['5:dim', '4:m7', '3:7', '4:m7'], melody: '5:2 7:2 | 8:2 6:2 | 5:2 7:2 | 6:4 | 5:2 7:2 | 8:2 11:2 | 9:2 7:2 | 8:4' },
      ending: { chords: ['0:m7', '3:7', '0:m7', '0:m7'], melody: '7:1 6:.5 4:.5 r:2 | 5:1 4:.5 2:.5 r:2 | 4:.5 3:.5 2:.5 0:.5 0:2 | 0:4' },
    },
    drums: { intro: 'K..KS..K..K.S.H.', verse: 'K.HKS.HP.KH.S.HP', chorus: 'K.HKS.HPKKH.S.OP', solo: 'K.HKS.HP.KH.S.HP', bridge: 'K...S...K...S.TW', ending: 'K.HKS.HP.KH.S.HP' },
    drumGain: 0.8, drumRev: 0.18,
    layers: [pad({ gain: 0.12 }), L.lead('synlead', { gain: 0.26, octave: 12, rev: 0.3, dly: 0.25, sections: ALL }), L.bass(['0:.5 r:.25 0:.25 12:.25 r:.25 10:.25 0:.25 r:.5 7:.25 10:.25 12:.5 10:.5', '0:.5 r:.25 0:.25 12:.25 r:.25 10:.25 0:.25 r:.25 0:.25 3:.25 5:.25 7:.5 5:.5'], { gain: 0.46, sections: ALL }), L.keys('synbrass', 'r:.75 T:.25 r:1 r:.75 T:.25 T:.5 r:.5', { gain: 0.17, octave: 12, sections: ['chorus', 'solo', 'intro'] }), L.keys('dx', 'T:1.5 T:.5 r:.5 T:.5 r:1', { gain: 0.22, octave: 12, sections: ['verse', 'bridge', 'ending'] }), L.comp('guitar', { kind: 'chordPat', pattern: 'r:.25 T:.25 r:.25 U:.25 r:.5 T:.25 U:.25 r:.25 T:.25 r:.25 U:.25 r:.5 T:.25 U:.25', gain: 0.14, octave: 24, gate: 0.4, ring: 0.09, sections: ['verse', 'chorus', 'solo'] })],
  },
];
