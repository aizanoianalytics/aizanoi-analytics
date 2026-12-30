const games = ['blocks', 'lanes', 'counter'];
const boards = ['Building Site', 'Night Cab', 'The Counter'];

import { G } from '../../core/g.js';

export default {
  id: 'arcade', title: 'Top of the Board', place: 'netcafe', brief: 'Pick a game at the gaming lounge and set a personal high score. Four floors, two checkpoints or a won match earn the full prize.',
  unlock: () => { const h = G.sky?.hour ?? 12; return h >= 9 || h < 1; },
  async run(a) {
    const n = await a.choose('Which game?', boards);
    const game = games[n];
    const result = await a.minigame('arcade', { game, difficulty: 1 });
    const score = result.score;
    if (!Number.isFinite(score) || score < 0) a.fail('No score was posted.');
    if (!result.won) a.help(['Four finished floors earn the full prize.', 'Two checkpoints earn the full prize.', 'Win the match for the full prize.'][n]);
    return { reward: result.won ? 600 : 150, grade: result.won ? 3 : 1, score, board: game };
  },
};
