import { G } from '../../core/g.js';

const tables = [
  ['Friendly table', 'Halil', 0, 0],
  ['Regulars · 250 TL a seat', 'Rıfat', 1, 250],
  ['Back room · 1,000 TL a seat', 'Cengiz', 2, 1000],
];

export default {
  id: 'okey', title: 'Fourth at the Table', place: 'club', brief: 'The supporters club is one player short for okey. Loser buys the tea.',
  unlock: () => { const h = G.sky?.hour ?? 12; return h >= 12 || h < 2; },
  async run(a) {
    const [, host, difficulty, stake] = tables[await a.choose('Which table?', tables.map(([name]) => name))];
    const names = [host, 'Meral', 'Suat'];
    const settle = stake ? a.stake(stake, 'Okey table stake') : null;
    const result = await a.minigame('okey', {
      opponent: host, opponents: names, difficulty, stake, short: true,
      onSettle: () => settle?.(),
    });
    settle?.();
    return { reward: result.won ? 450 + stake * 4 : stake ? 0 : 100, grade: result.won ? 3 : 1, score: result.score?.you ?? Number(result.won) };
  },
};
