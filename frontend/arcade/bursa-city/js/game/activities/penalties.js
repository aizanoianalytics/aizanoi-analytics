import { G } from '../../core/g.js';

export default {
  id: 'penalties', title: 'From the Spot', place: 'stadium_pitch', brief: 'Play two league fixtures from the penalty spot under the floodlights.',
  unlock: () => { const h = G.sky?.hour ?? 12; return h >= 9 && h < 23; },
  async run(a) {
    let points = 0, goals = 0;
    for (const [opponent, difficulty] of [['Barış XI', 0.9], ['Yeşilova Five', 1.2]]) {
      const result = await a.minigame('penalties', { opponent, difficulty });
      const { home = 0, away = 0 } = result.score ?? {};
      points += result.won ? 3 : home === away ? 1 : 0;
      goals += home;
    }
    return { reward: 200 + points * 150, grade: points === 6 ? 3 : points >= 3 ? 2 : 1, score: goals, points };
  },
};
