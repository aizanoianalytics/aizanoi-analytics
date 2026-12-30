import { G } from '../../core/g.js';
import { chapter, clock, isKerem } from './locations.js';

const rounds = [
  [['m_worker', 'Orhan']], [['m_young2', 'Ferit']], [['m_worker', 'Tayfun'], ['m_young', 'İlker']],
];

export default {
  id: 'fight', title: 'Last Round', place: 'industry', brief: 'Three rounds, fists only, after the shutters come down.',
  unlock: () => isKerem() && chapter(2) && (clock() >= 19 || clock() < 2),
  async run(a) {
    const p = a.place('industry');
    if (G.player.vehicle) await a.leave(G.player.vehicle, 'Step out for the fight.');
    const combat = G.combat;
    const old = combat?.weapon;
    combat?.select?.('fists');
    a.own(() => { if (old) combat?.select?.(old); });
    for (let i = 0; i < rounds.length; i++) {
      await a.say('Timekeeper', `Round ${i + 1}. Keep it in the yard.`);
      const foes = rounds[i].map(([model, name], j) => a.ped(model, a.near(p, 6 + j * 3), name));
      await a.fight(p, foes.map((f) => f.ped), 32 + foes.length * 13);
      for (const { remove } of foes) remove();
      if (i < rounds.length - 1) await a.wait(3, 'corner');
    }
    return { reward: 1800 };
  },
};
