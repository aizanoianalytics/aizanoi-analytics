import { G } from '../../core/g.js';

export default {
  id: 'tavla', title: 'First to Three', place: 'teahouse', brief: 'Take a seat at the teahouse for a three-point tavla league fixture.',
  unlock: () => { const h = G.sky?.hour ?? 12; return h >= 6 && h < 23; },
  async run(a) {
    const choice = await a.choose('Who has the board?', ['Rıfat', 'Halil', 'Meral']);
    const result = await a.minigame('tavla', { opponent: ['Rıfat', 'Halil', 'Meral'][choice], difficulty: choice, points: 3 });
    return { reward: result.won ? 550 : 100, grade: result.won ? 3 : 1, score: result.score?.you ?? Number(result.won) };
  },
};
