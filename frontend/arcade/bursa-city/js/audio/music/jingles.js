// Two bars between the songs: every station signs with its own few notes on its own instruments.

import { SCALES, L } from './score.js';

const J = ['j'];
const jingle = (id, o) => ({ jingle: true, id, title: null, artist: null, meter: [4, 4], steps: 16, form: J, fills: false, drumGain: 0.7, ...o });
const one = (chords, melody) => ({ j: { chords, melody } });

export const JINGLES = {
  pop: [
    jingle('pop-j1', { bpm: 116, kit: 'pop', key: 65, scale: SCALES.major, sections: one(['3:M', '4:M', '0:M'], '4:.5 5:.5 6:.5 8:.5 r:.5 7:1.5 | 6:.5 7:.5 8:1 11:2 | 7:3 r:1'), drums: { j: ['K.C.K.C.K.C.KCCC', 'K.C.K.C.K.C.KCCC', 'K...............'] }, layers: [L.lead('bell', { gain: 0.3, octave: 12, dly: 0.2 }), L.keys('organ', 'T:.5 r:.5 T:.5 r:.5 T:1.5 r:.5', { gain: 0.2 }), L.bass('0:1 0:1 0:1 0:1', { gain: 0.4 })] }),
    jingle('pop-j2', { bpm: 120, kit: 'pop', key: 62, scale: SCALES.major, sections: one(['0:M', '4:M', '0:M'], '2:.5 4:.5 7:1 r:.5 6:.5 7:1 | 8:.5 7:.5 6:.5 4:.5 8:2 | 7:3 r:1'), drums: { j: ['K.H.C.H.K.H.C.H.', 'K.H.C.H.K.H.CCCC', 'Z...............'] }, layers: [L.lead('brass', { gain: 0.3, octave: 12 }), L.keys('guitar', 'T:.5 U:.5 T:.5 U:.5 T:.5 U:.5 T:.5 U:.5', { gain: 0.2 }), L.bass('0:.5 0:.5 7:.5 0:.5 0:.5 0:.5 7:.5 0:.5', { gain: 0.4 })] }),
  ],
  rock: [
    jingle('rock-j1', { bpm: 112, kit: 'rock', key: 64, scale: SCALES.phrygian, sections: one(['0:5', '1:5', '0:5'], '0:.5 1:.25 0:.25 3:.5 1:.5 0:1 4:1 | 3:.5 1:.5 2:.5 1:.5 1:2 | 0:3 r:1'), drums: { j: ['K.K.S.K.K.K.S.SS', 'K.K.S.K.SSTTWWKK', 'Z...............'] }, layers: [L.lead('saz', { gain: 0.36, octave: 0, ring: 0.6 }), L.keys('guitar', 'T:1 T:.5 T:.5 T:1 T:1', { gain: 0.24, drive: 1.4, octave: 0, ring: 0.6 }), L.bass('0:.5 0:.5 0:.5 0:.5 0:.5 0:.5 0:.5 0:.5', { gain: 0.42 })] }),
  ],
  kestane: [
    jingle('kes-j1', { bpm: 76, kit: 'darbuka', key: 62, scale: SCALES.hicaz, sections: one(['0:s', '0:s'], '4:.5 3:.25 2:.25 1:.5 2:.5 1:1 0:1 | 0:3 r:1'), drums: { j: ['D...E.Q.D.E.EEDD', 'D...............'] }, layers: [L.lead('strings', { gain: 0.36, octave: 12, rev: 0.5, opts: { atk: 0.08 } }), L.arp('kanun', 'c0:.25 c1:.25 c2:.25 c3:.25 c4:.25 c5:.25 c4:.25 c3:.25', { gain: 0.24, octave: 12 }), L.upright('0:2 7:2', { gain: 0.5, ring: 1.4 })] }),
  ],
  carsi: [
    jingle('carsi-j1', { bpm: 116, kit: 'march', key: 60, scale: SCALES.major, sections: one(['0:M', '4:M', '0:M'], '0:.5 0:.25 0:.25 2:.5 4:.5 7:1 4:1 | 6:.5 6:.25 6:.25 8:.5 6:.5 8:2 | 7:1 7:1 7:2'), drums: { j: ['K.S.SS.SK.S.SS.S', 'K.S.SS.SSSSSSSSS', 'K...K...K.......'] }, layers: [L.lead('brass', { gain: 0.36, octave: 12, double: -12 }), L.keys('brass', 'r:.5 T:.3 r:.7 T:.3 r:.7 T:.3 r:.7 T:.3 r:.2', { gain: 0.15 }), L.bass('0:1 7:1 0:1 7:1', { inst: 'tuba', gain: 0.45 })] }),
  ],
  gece: [
    jingle('gece-j1', { bpm: 84, kit: 'jazz', key: 62, scale: SCALES.dorian, swing: 0.3, sections: one(['1:m7', '4:7', '0:maj7'], '4:.5 5:.5 7:.5 8:.5 9:2 | 8:.5 6:.5 5:.5 3:.5 4:2 | 4:3 r:1'), drums: { j: ['Y..YY..YY..YY..Y', 'Y..YY..YY..YY.R.', 'Z...............'] }, layers: [L.lead('flute', { gain: 0.3, octave: 12, rev: 0.5 }), L.comp('rhodes', { gain: 0.3 }), L.upright('0:1 4:1 7:1 11:1', { gain: 0.5 })] }),
  ],
  trafik: [
    jingle('trf-j1', { bpm: 104, kit: 'bossa', key: 65, scale: SCALES.major, sections: one(['1:m7', '4:7', '0:maj7'], '4:.5 r:.5 4:.5 r:.5 8:1 6:1 | 7:.5 r:.5 6:.5 r:.5 5:1 4:1 | 4:3 r:1'), drums: { j: ['K..R..K.K.R...K.', 'K..R..K.K.R...K.', 'K...............'] }, layers: [L.lead('rhodes', { gain: 0.36, octave: 12, ring: 0.6 }), L.comp('guitar', { kind: 'chordPat', pattern: 'T:.75 T:.75 T:.5 T:1 T:1', gain: 0.24 }), L.bass('0:1.5 7:.5 0:1.5 7:.5', { gain: 0.4 })] }),
  ],
  kaset: [
    jingle('kas-j1', { bpm: 112, kit: 'eighty', key: 57, scale: SCALES.minor, sections: one(['5:M', '6:M', '0:M'], '7:.25 9:.25 11:.25 14:.25 r:.5 13:.5 11:2 | 8:.25 10:.25 12:.25 15:.25 r:.5 14:.5 13:2 | 14:3 r:1'), drums: { j: ['K...S...K.K.S...', 'K...S.T.T.W.W.SS', 'K...............'] }, drumRev: 0.35, layers: [L.lead('dx', { gain: 0.3, dly: 0.4 }), L.keys('synbrass', 'T:.75 T:.75 T:2 r:.5', { gain: 0.26 }), L.bass('0:.5 0:.5 0:.5 0:.5 0:.5 0:.5 0:.5 0:.5', { inst: 'synbass', gain: 0.42 }), L.pad({ gain: 0.14 })] }),
  ],
  dag: [
    jingle('dag-j1', { bpm: 120, kit: 'davul', key: 57, scale: SCALES.huseyni, sections: one(['0:5', '3:5', '0:5'], '4:.5 5:.5 4:.25 3:.25 2:.5 4:1 0:1 | 3:.5 4:.5 3:.25 2:.25 1:.5 3:1 1:1 | 0:3 r:1'), drums: { j: ['L.l.l.L.L.l.l.l.', 'L.l.l.L.LlLlLlLl', 'L...............'] }, layers: [L.lead('baglama', { gain: 0.38, octave: 12, ring: 0.6 }), L.lead('klarnet', { gain: 0.24, octave: 12 }), L.keys('saz', 'T:.5 T:.25 U:.25 T:.5 U:.5 T:.5 T:.25 U:.25 T:.5 U:.5', { gain: 0.16, ring: 0.5 }), L.bass('0:1 7:1 0:1 7:1', { gain: 0.42 })] }),
  ],
};
