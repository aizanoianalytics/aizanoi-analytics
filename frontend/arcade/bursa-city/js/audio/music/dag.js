// Dağ — village squares and wedding halls round Uludağ: davul, clarinet, bağlama and the uneven steps of the west.

import { SCALES, FORM64, L } from './score.js';

const HUS = SCALES.huseyni, USS = SCALES.ussak, HIC = SCALES.hicaz;
const NIH = [0, 2, 3, 5, 7, 8, 11];
const ALL = ['intro', 'verse', 'chorus', 'solo', 'bridge', 'ending'];
const FORM = ['intro', 'verse', 'chorus', 'solo', 'verse', 'chorus', 'bridge', 'chorus', 'ending'];
const baglama = (o = {}) => L.lead('baglama', { gain: 0.34, rev: 0.25, dly: 0.04, octave: 0, sections: ALL, ring: 0.7, ...o });

export const DAG = [
  // 1 ── zeybek: nine slow beats, arms wide, one knee to the ground
  {
    id: 'dag-zeybek', title: 'Uludağ Zeybeği', artist: 'Keles Sazevi', bpm: 80, meter: [9, 4], steps: 18, kit: 'davul', key: 62, scale: HUS, form: ['intro', 'verse', 'chorus', 'verse', 'chorus', 'bridge', 'chorus', 'ending'], fills: false,
    sections: {
      intro: { chords: ['0:5', '3:5'], melody: '4:2 5:1 4:1 3:2 4:1 3:1 2:1 | 2:1 3:1 2:1 1:1 0:3 r:2' },
      verse: { chords: ['0:5', '0:5', '3:5', '0:5'], melody: '4:2 4:1 5:1 6:2 5:1 4:1 5:1 | 4:1 3:1 2:1 3:1 4:3 r:2 | 5:2 4:1 3:1 4:2 3:1 2:1 1:1 | 2:1 1:1 0:1 1:1 0:3 r:2' },
      chorus: { chords: ['0:5', '6:5', '3:5', '0:5'], melody: '7:2 7:1 8:1 9:2 8:1 7:1 6:1 | 6:1 7:1 6:1 5:1 4:3 r:2 | 5:1 6:1 7:1 6:1 5:2 4:1 3:1 4:1 | 3:1 2:1 1:1 2:1 0:3 r:2' },
      bridge: { chords: ['3:5', '0:5'], melody: '3:2 5:1 6:1 7:3 6:1 5:1 | 4:1 5:1 4:1 3:1 4:3 r:2' },
      ending: { chords: ['3:5', '0:5'], melody: '5:1 4:1 3:1 2:1 1:2 2:1 1:1 0:1 | 0:7 r:2' },
    },
    drums: { intro: 'L.....L.....L.l.l.', verse: 'L.l.L.l.L.l.L.l.l.', chorus: 'L.llL.l.L.llL.l.lJ', bridge: 'L...l...L...L...l.', ending: 'L.l.L.l.L.l.L.....' },
    drumGain: 0.8, drumRev: 0.22,
    layers: [baglama(), L.lead('keman', { gain: 0.22, octave: 0, rev: 0.4, sections: ['chorus', 'bridge', 'ending'] }), L.keys('saz', 'T:2 T:2 T:2 T:1 T:1 T:1', { gain: 0.2, octave: 12, ring: 1.4 }), L.upright('0:2 0:2 0:2 7:3', { gain: 0.42, sections: ['verse', 'chorus', 'bridge', 'ending'], ring: 1.2 }), L.lead('kaval', { gain: 0.16, octave: 12, rev: 0.5, sections: ['verse'], nth: 2 })],
  },
  // 2 ── nine quick eighths in twos and a three: the clarinet runs the wedding
  {
    id: 'dag-karsilama', title: 'Nilüfer Karşılaması', artist: 'Klarnetçi Sezai ve Ekibi', bpm: 128, meter: [9, 8], steps: 18, kit: 'darbuka', key: 62, scale: HIC, form: FORM, fills: false,
    sections: {
      intro: { chords: ['0:5', '0:5', '3:5', '0:5'], melody: '0:.5 1:.5 2:.5 1:.5 2:.5 3:.5 2:1 1:.5 | 1:.5 2:.5 1:.5 0:.5 1:.5 0:.5 0:1.5 | 3:.5 4:.5 5:.5 4:.5 3:.5 4:.5 3:1 2:.5 | 2:.5 1:.5 2:.5 1:.5 0:.5 1:.5 0:1.5' },
      verse: {
        chords: ['0:5', '0:5', '3:5', '0:5'],
        melody: '4:1 4:.5 3:.5 2:1 3:1 4:.5 | 3:.5 2:.5 1:.5 2:.5 1:1 0:1.5 | 3:1 3:.5 4:.5 5:1 4:1 3:.5 | 2:.5 3:.5 2:.5 1:.5 1:1 0:1.5 | 4:1 4:.5 5:.5 6:1 5:1 4:.5 | 5:.5 4:.5 3:.5 4:.5 3:1 2:1.5 | 3:.5 4:.5 3:.5 2:.5 1:1 3:1 2:.5 | 2:.5 1:.5 1:.5 0:.5 1:1 0:1.5',
      },
      chorus: {
        chords: ['0:5', '3:5', '1:5', '0:5'],
        melody: '7:1 7:1 6:.5 7:.5 8:1 7:.5 | 7:.5 6:.5 5:.5 6:.5 5:1 4:1.5 | 5:.5 4:.5 3:.5 4:.5 5:.5 6:.5 5:1 4:.5 | 4:.5 3:.5 2:.5 3:.5 4:1 4:1.5 | 7:1 7:1 8:.5 9:.5 8:1 7:.5 | 7:.5 6:.5 5:.5 4:.5 5:1 3:1.5 | 4:.5 5:.5 4:.5 3:.5 2:.5 3:.5 2:1 1:.5 | 2:.5 1:.5 1:.5 0:.5 1:1 0:1.5',
      },
      solo: {
        chords: ['0:5', '0:5', '0:5', '3:5'],
        melody: '4:.25 5:.25 4:.25 3:.25 4:1 7:.5 6:.5 5:.5 4:.5 5:.5 | 4:1.5 3:.5 4:1 2:1.5 | 2:.25 3:.25 4:.25 5:.25 6:.5 5:.5 4:.5 5:.5 4:.5 3:.5 2:.5 | 3:2 5:1 3:1.5 | 7:.25 8:.25 7:.25 6:.25 7:1 9:.5 8:.5 7:.5 6:.5 5:.5 | 6:.5 5:.5 4:.5 5:.5 4:2.5 | 5:.25 6:.25 5:.25 4:.25 3:.5 4:.5 3:.25 4:.25 3:.25 2:.25 1:.5 2:.5 1:.5 | 0:3 r:1.5',
      },
      bridge: { chords: ['3:5', '3:5', '1:5', '0:5'], melody: '3:2 5:1 4:1 3:.5 | 5:3 r:1.5 | 5:1 4:1 3:1 4:1 3:.5 | 2:1 1:1 0:1 0:1.5' },
      ending: { chords: ['0:5', '3:5', '1:5', '0:5'], melody: '4:1 3:.5 4:.5 5:1 4:1 3:.5 | 3:.5 4:.5 3:.5 2:.5 3:1 5:1.5 | 4:.5 3:.5 2:.5 1:.5 2:1 1:1.5 | 0:3 r:1.5' },
    },
    drums: { intro: 'D...E...D...E.E.E.', verse: 'D.Q.E.Q.D.Q.E.QQE.', chorus: 'D.QQE.Q.D.QQE.QQEQ', solo: 'D.Q.E.QQD.Q.E.QQE.', bridge: 'D...E...D...E.Q.E.', ending: 'D.Q.E.Q.D.Q.E.QQE.' },
    drumGain: 0.82, drumRev: 0.14,
    layers: [L.lead('klarnet', { gain: 0.32, octave: 0, rev: 0.28, dly: 0.08, sections: ALL }), L.lead('kanun', { gain: 0.17, octave: 12, rev: 0.3, sections: ['chorus', 'verse'], nth: 2, ring: 0.5 }), L.keys('akordeon', 'r:.5 T:.4 r:.6 T:.4 r:.6 T:.4 r:.6 T:.5 T:.5', { gain: 0.13, octave: 12, sections: ['verse', 'chorus', 'solo', 'ending'] }), L.bass('0:1 7:1 0:1 7:1 5:.5', { gain: 0.44, sections: ['verse', 'chorus', 'solo', 'ending'], octave: -12 }), L.arp('oud', 'c0:.5 c0:.5 c1:.5 c0:.5 c0:.5 c1:.5 c0:.5 c0:.5 c1:.5', { gain: 0.2, octave: 12, sections: ['intro', 'bridge', 'solo', 'verse'], ring: 0.35 })],
  },
  // 3 ── a line of people, little fingers hooked
  {
    id: 'dag-halay', title: 'Misi Köprüsü', artist: 'Gümüştepe Gençleri', bpm: 116, meter: [4, 4], steps: 16, kit: 'davul', key: 57, scale: USS, form: FORM64,
    sections: {
      intro: { chords: ['0:5', '0:5', '3:5', '0:5'], melody: '0:.5 1:.5 2:1 1:.5 2:.5 0:1 | 0:.5 1:.5 2:1 3:.5 2:.5 1:1 | 3:.5 4:.5 3:1 2:.5 3:.5 1:1 | 2:.5 1:.5 1:.5 0:.5 0:2' },
      verse: {
        chords: ['0:5', '0:5', '6:5', '0:5'],
        melody: '4:1 4:.5 3:.5 2:.5 3:.5 4:1 | 3:.5 2:.5 1:.5 2:.5 3:2 | 3:1 3:.5 2:.5 1:.5 2:.5 3:1 | 2:.5 1:.5 0:.5 1:.5 0:2 | 4:1 4:.5 5:.5 6:.5 5:.5 4:1 | 5:.5 4:.5 3:.5 4:.5 3:2 | 3:.5 4:.5 3:.5 2:.5 1:.5 2:.5 1:1 | 2:.5 1:.5 0:.5 1:.5 0:2',
      },
      chorus: {
        chords: ['3:5', '0:5', '6:5', '0:5'],
        melody: '7:.5 7:.5 7:.5 6:.5 5:.5 6:.5 7:1 | 6:.5 5:.5 4:.5 5:.5 4:2 | 6:.5 6:.5 6:.5 5:.5 4:.5 5:.5 6:1 | 5:.5 4:.5 3:.5 4:.5 4:2 | 7:.5 7:.5 7:.5 8:.5 9:.5 8:.5 7:1 | 6:.5 7:.5 6:.5 5:.5 4:2 | 3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:1 | 2:.5 1:.5 1:.5 0:.5 0:2',
      },
      solo: { chords: ['0:5', '0:5', '3:5', '0:5'], melody: '4:.25 5:.25 4:.25 3:.25 4:.5 4:.5 4:.25 5:.25 4:.25 3:.25 2:1 | 3:.25 4:.25 3:.25 2:.25 3:.5 3:.5 3:.25 4:.25 3:.25 2:.25 1:1 | 5:.5 4:.25 3:.25 5:.5 4:.25 3:.25 4:.5 3:.5 2:1 | 1:.5 2:.5 1:.5 0:.5 0:2 | 7:.25 8:.25 7:.25 6:.25 7:.5 7:.5 6:.25 7:.25 6:.25 5:.25 4:1 | 5:.25 6:.25 5:.25 4:.25 5:.5 5:.5 4:.25 5:.25 4:.25 3:.25 2:1 | 3:.5 4:.5 5:.5 4:.5 3:.5 2:.5 1:.5 2:.5 | 1:.5 0:3.5' },
      bridge: { chords: ['3:5', '6:5', '3:5', '0:5'], melody: '3:1 5:1 4:1 3:1 | 6:1 5:1 4:2 | 5:1 4:1 3:1 2:1 | 0:4 | 3:1 5:1 7:1 6:1 | 6:1 8:1 6:2 | 5:.5 4:.5 3:.5 4:.5 3:1 1:1 | 0:4' },
      ending: { chords: ['3:5', '6:5', '0:5', '0:5'], melody: '5:.5 4:.5 3:.5 4:.5 3:1 2:1 | 1:.5 2:.5 3:.5 2:.5 1:2 | 2:.5 1:.5 0:.5 1:.5 0:2 | 0:4' },
    },
    drums: { intro: 'L...l...L...l.l.', verse: 'L.l.l.L.L.l.l.l.', chorus: 'L.lll.L.L.l.l.ll', solo: 'L.l.l.L.L.l.l.l.', bridge: 'L.......L...l...', ending: 'L.l.l.L.L...L...' },
    drumGain: 0.82, drumRev: 0.18,
    layers: [L.lead('klarnet', { gain: 0.26, octave: 12, rev: 0.3, sections: ['chorus', 'bridge', 'ending'] }), baglama({ gain: 0.32, octave: 12, sections: ALL }), L.keys('saz', 'T:.5 T:.25 U:.25 T:.5 U:.5 T:.5 T:.25 U:.25 T:.5 U:.5', { gain: 0.17, octave: 12, ring: 0.5, sections: ALL }), L.bass('0:1 0:.5 7:.5 0:1 7:1', { gain: 0.42, sections: ['verse', 'chorus', 'solo', 'bridge', 'ending'] }), L.lead('kaval', { gain: 0.15, octave: 24, rev: 0.5, sections: ['verse'], nth: 2 })],
  },
  // 4 ── above the trees: a shepherd's pipe over one held note
  {
    id: 'dag-yayla', title: 'Yayla Dumanı', artist: 'Çoban Mehmet', bpm: 66, meter: [4, 4], steps: 16, kit: 'davul', key: 62, scale: USS, form: ['intro', 'verse', 'chorus', 'solo', 'verse', 'chorus', 'ending'], fills: false,
    sections: {
      intro: { chords: ['0:5', '0:5', '0:5', '0:5'], melody: '4:3 5:.5 4:.5 | 3:1 4:.5 3:.5 2:2 | 1:1 2:.5 1:.5 0:2 | 0:4' },
      verse: { chords: ['0:5', '0:5', '3:5', '0:5'], melody: '4:2 5:.5 6:.5 5:.5 4:.5 | 5:.5 4:.5 3:1 4:2 | 3:1 4:.5 5:.5 4:1 3:1 | 2:.5 3:.5 2:.5 1:.5 2:2 | 4:1.5 5:.5 6:1 7:1 | 6:.5 5:.5 4:1 5:2 | 3:1 2:.5 3:.5 2:.5 1:.5 2:.5 1:.5 | 0:4' },
      chorus: { chords: ['3:5', '0:5', '6:5', '0:5'], melody: '7:2 8:.5 7:.5 6:.5 7:.5 | 6:.5 5:.5 4:1 4:2 | 6:1.5 7:.5 6:.5 5:.5 4:.5 5:.5 | 4:3 r:1 | 7:1 9:.5 8:.5 7:1 6:1 | 5:.5 6:.5 5:.5 4:.5 4:2 | 3:.5 4:.5 3:.5 2:.5 1:1 2:1 | 0:4' },
      solo: { chords: ['0:5', '3:5', '6:5', '0:5'], melody: '0:.5 1:.5 2:.5 3:.5 4:1 3:1 | 5:.5 4:.5 3:.5 2:.5 3:2 | 3:.5 2:.5 1:.5 2:.5 3:1 1:1 | 2:.5 1:.5 0:3 | 4:.5 5:.5 6:.5 7:.5 8:1 7:1 | 7:.5 6:.5 5:.5 4:.5 5:2 | 6:.5 5:.5 4:.5 3:.5 4:.5 3:.5 2:.5 1:.5 | 0:4' },
      ending: { chords: ['0:5', '0:5', '0:5', '0:5'], melody: '4:2 3:1 2:1 | 1:1 2:.5 1:.5 0:2 | 0:4 | r:4' },
    },
    drums: { intro: '................', verse: 'N.......N.......', chorus: 'N.....N.N...N...', solo: 'N.......N...N...', ending: 'N...............' },
    drumGain: 0.7, drumRev: 0.4, delayBeats: 1,
    layers: [L.lead('kaval', { gain: 0.32, octave: 12, rev: 0.6, dly: 0.2, sections: ['intro', 'verse', 'chorus', 'ending'] }), baglama({ gain: 0.32, octave: 0, rev: 0.4, sections: ['solo'] }), L.pad({ gain: 0.13, rev: 0.6, sections: ALL }), L.arp('saz', 'c0:1 c1:.5 c0:.5 c1:1 c0:1', { gain: 0.18, octave: 12, ring: 1.6, rev: 0.4, sections: ['verse', 'chorus', 'solo'] }), L.strings({ gain: 0.12, octave: 12, rev: 0.6, sections: ['chorus', 'ending'] }), L.upright('0:4', { gain: 0.34, ring: 2.4, sections: ['chorus', 'solo', 'ending', 'verse'] })],
  },
  // 5 ── wooden spoons and quick feet
  {
    id: 'dag-kasik', title: 'Kaşık Havası', artist: 'Orhaneli Kaşık Takımı', bpm: 126, meter: [4, 4], steps: 16, kit: 'davul', key: 64, scale: NIH, form: FORM64,
    sections: {
      intro: { chords: ['0:m', '0:m', '4:M', '0:m'], melody: '0:.5 2:.5 4:.5 2:.5 3:.5 2:.5 1:1 | 0:.5 2:.5 4:.5 5:.5 4:2 | 4:.5 3:.5 2:.5 1:.5 2:.5 1:.5 -1:1 | 0:1 0:.5 0:.5 0:2' },
      verse: {
        chords: ['0:m', '0:m', '4:M', '0:m'],
        melody: '4:.5 4:.5 4:.5 5:.5 4:.5 3:.5 2:1 | 3:.5 3:.5 3:.5 4:.5 3:.5 2:.5 1:1 | 2:.5 2:.5 2:.5 3:.5 2:.5 1:.5 -1:1 | 0:.5 1:.5 2:.5 1:.5 0:2 | 4:.5 4:.5 4:.5 5:.5 4:.5 3:.5 2:1 | 5:.5 5:.5 5:.5 4:.5 3:.5 4:.5 3:1 | 4:.5 3:.5 2:.5 1:.5 2:.5 1:.5 -1:1 | 0:1 0:1 0:2',
      },
      chorus: {
        chords: ['3:m', '0:m', '4:M', '0:m'],
        melody: '7:1 7:.5 5:.5 7:1 5:1 | 4:.5 5:.5 4:.5 3:.5 4:2 | 6:1 6:.5 4:.5 6:1 4:1 | 7:.5 6:.5 5:.5 4:.5 4:2 | 7:1 7:.5 8:.5 9:1 7:1 | 4:.5 5:.5 4:.5 3:.5 2:1 4:1 | 3:.5 4:.5 3:.5 2:.5 1:.5 2:.5 1:1 | 0:1 0:1 0:2',
      },
      solo: { chords: ['0:m', '3:m', '4:M', '0:m'], melody: '7:.25 6:.25 7:.25 8:.25 7:.5 4:.5 2:.5 4:.5 7:1 | 5:.25 4:.25 5:.25 6:.25 5:.5 3:.5 5:.5 7:.5 5:1 | 4:.25 3:.25 4:.25 5:.25 6:.5 4:.5 8:.5 6:.5 4:1 | 7:.5 4:.5 2:.5 0:.5 2:.5 4:.5 7:1 | 9:.25 8:.25 9:.25 8:.25 7:.5 9:.5 8:.5 7:.5 4:1 | 5:.5 7:.5 5:.5 4:.5 3:.5 5:.5 3:1 | 4:.25 5:.25 4:.25 3:.25 2:.5 1:.5 3:.5 2:.5 1:1 | 0:1 0:.5 0:.5 0:2' },
      bridge: { chords: ['5:M', '3:m', '4:M', '4:M'], melody: '5:1 7:1 9:1 7:1 | 5:1 3:1 5:2 | 4:1 6:1 8:1 6:1 | 4:4 | 5:1 7:1 9:1 10:1 | 9:1 7:1 5:2 | 6:.5 5:.5 4:.5 3:.5 4:.5 3:.5 1:1 | 4:4' },
      ending: { chords: ['3:m', '0:m', '4:M', '0:m'], melody: '7:.5 5:.5 3:.5 5:.5 7:1 5:1 | 4:.5 2:.5 0:.5 2:.5 4:2 | 6:.5 4:.5 1:.5 4:.5 6:1 4:1 | 7:1 7:1 0:2' },
    },
    drums: { intro: 'X.X.XX.XX.X.XX.X', verse: 'LXlXL.lXLXlXL.lX', chorus: 'LXlXLXlXLXlXLXll', solo: 'LXlXL.lXLXlXL.lX', bridge: 'L.X.l.X.L.X.l.XX', ending: 'LXlXL.lXLXlXL...' },
    drumGain: 0.8, drumRev: 0.14,
    layers: [baglama({ gain: 0.3, octave: 0, sections: ALL }), L.lead('klarnet', { gain: 0.24, octave: 0, rev: 0.28, sections: ['chorus', 'solo', 'ending'] }), L.keys('akordeon', 'r:.5 T:.4 r:.6 T:.4 r:.6 T:.4 r:.6 T:.4 r:.1', { gain: 0.14, octave: 12, sections: ['verse', 'chorus', 'solo', 'bridge', 'ending'] }), L.keys('guitar', 'T:.5 U:.5 T:.5 U:.5 T:.5 U:.5 T:.5 U:.5', { gain: 0.14, octave: 12, ring: 0.3, sections: ['verse', 'chorus'], nth: 2 }), L.upright('0:1 7:1 0:1 7:1', { gain: 0.46, sections: ['verse', 'chorus', 'solo', 'bridge', 'ending'] })],
  },
];
