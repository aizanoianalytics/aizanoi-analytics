import { G } from '../../core/g.js';
import { chapter, clock, isKerem, legal } from './locations.js';

const orders = [
  { id: 'kestrel', name: 'Kestrel estate', at: [-391, -116], color: '#8d8665' },
  { id: 'cloo', name: 'Cloo hatchback', at: [455, -277], color: '#2a5774' },
  { id: 'fluans', name: 'Fluans saloon', at: [689, 979], color: '#777b74' },
];

export default {
  id: 'theft', title: 'Special Order', place: 'scrapyard', brief: 'Find three marked cars on the scrapyard’s order sheet and deliver them intact.',
  unlock: () => isKerem() && chapter(3) && (clock() >= 21 || clock() < 5),
  async run(a) {
    const yard = a.place('scrapyard', true);
    const before = G.police?.level ?? 0;
    a.own(() => { if (!G.police?.booking) G.police?.set?.(before); });
    let health = 0;
    for (const [i, { id, name, at, color }] of orders.entries()) {
      await a.say('Yard keeper', `${i + 1}/3: ${name}. Park it at my gate.`);
      const p = a.p(at, true);
      const v = a.car(id, p, { color, locked: false });
      await a.goto(p, { r: 10, text: `Locate the ${name}.` });
      await a.enter(v);
      const unwatch = a.protect(v);
      // Whoever sells the car on has been seen: one star, or as many as there are already.
      G.police?.set?.(Math.max(1, G.police.level));
      if (G.police) {
        a.objective('Lose the police.');
        await a.until('escape', { level: 0 }, () => {
          if (G.police.level) return a.pending;
          return true;
        });
      }
      if (G.player.vehicle !== v) await a.enter(v, `Get back into the ${name}.`);
      const road = G.world?.nearestRoad?.(v.pos.x, v.pos.z);
      const from = legal(v.pos, true) ? { x: v.pos.x, z: v.pos.z } : (road && legal(road, true) ? { x: road.x, z: road.z } : p);
      await a.trip(from, [{ at: yard, stop: true, text: `Deliver the ${name} to the yard.` }], { vehicle: v, speed: 12, dwell: 6 });
      health += v.health;
      await a.leave(v, 'Leave the car for the yard keeper.');
      unwatch();
      a.releaseCar(v);
    }
    return { reward: Math.round(health * 0.55) * 25, grade: health >= 285 ? 3 : health >= 245 ? 2 : 1 };
  },
};
