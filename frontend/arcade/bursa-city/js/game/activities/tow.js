import { G } from '../../core/g.js';
import { chapter, isKerem } from './locations.js';

const breakdown = [-599, -427];

export default {
  id: 'tow', title: 'On the Hook', place: 'garage', brief: 'Recover a stopped Taurus and bring it back to Zafer without another scrape.',
  unlock: () => isKerem() && chapter(2),
  async run(a) {
    const start = a.place('garage', true);
    const truck = a.car('kamyon', start);
    const dead = a.car('taurus', breakdown, { locked: true });
    dead.stop();
    await a.enter(truck);
    a.protect(truck); a.protect(dead);
    await a.trip(start, [{ at: breakdown, stop: true, r: 12, text: 'Pull up just ahead of the stopped car.' }],
      { vehicle: truck, speed: 10, dwell: 6 });
    await a.action('Hook up the stopped car.', dead.pos, 14);
    G.audio?.play?.('handbrake', { at: dead.pos, volume: 0.8 });
    await a.wait(2, 'hook');
    const tow = a.tick((dt) => {
      if (G.player.vehicle !== truck) return;
      const x = truck.pos.x - 6.7 * Math.sin(truck.heading);
      const z = truck.pos.z - 6.7 * Math.cos(truck.heading);
      const k = Math.min(1, dt * 7);
      dead.pos.x += (x - dead.pos.x) * k;
      dead.pos.z += (z - dead.pos.z) * k;
      dead.pos.y = G.world.height(dead.pos.x, dead.pos.z, truck.pos.y);
      dead.heading = truck.heading;
    });
    await a.trip(breakdown, [{ at: start, stop: true, text: 'Bring the recovery truck back to Zafer.' }],
      { vehicle: truck, speed: 7, dwell: 4 });
    tow();
    await a.action('Unhook the car in the yard.', start, 9);
    G.audio?.play?.('door_close', { at: dead.pos, volume: 0.7 });
    return { reward: 1350, grade: dead.health >= 95 ? 3 : dead.health >= 75 ? 2 : 1 };
  },
};
