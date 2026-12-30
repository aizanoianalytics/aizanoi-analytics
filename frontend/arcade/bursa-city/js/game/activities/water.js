import { G } from '../../core/g.js';
import { isKerem } from './locations.js';

const door = [-547, 365];
/** Seconds the hands hold at a walk. */
const GRIP = 75;
const words = {
  2: ['Kerem', 'Nineteen litres. Who counted? Who was that cruel?'],
  4: ['Fikret', 'One more! I can hear it sloshing!'],
};

export default {
  id: 'water', title: 'Nineteen Litres', place: 'grocer', brief: 'A carboy for a block without a lift. Make it upstairs before your grip gives out.',
  unlock: isKerem,
  async run(a) {
    const start = a.place('grocer', true);
    const v = a.car('dobla', start);
    await a.enter(v);
    a.protect(v);
    await a.trip(start, [{ at: [-548, 371], stop: true, text: 'Pull up near the apartment entrance.' }],
      { vehicle: v, speed: 10, dwell: 5 });
    await a.leave(v, 'Get out and unload the carboy.');
    await a.action('Lift the carboy from the van.', v.pos, 10);
    a.own(() => {
      G.player.load = null;
      G.player.play('idle', { loop: true });
    });
    G.player.load = 'carboy';
    G.player.play('walk_carry', { loop: true });
    await a.trip([-548, 371], [{ at: door, text: 'Carry the carboy to the door.' }],
      { vehicle: false, street: false, timed: false });
    const stairs = await a.stairs(door, { load: 'carboy' });
    const { x, z, y, heading } = stairs.flat(5, 1);
    const host = G.peds.spawn('m_old', { x, z, heading, name: 'Fikret' });
    host.pos.y = y;
    a.own(() => host.remove());
    a.help('Walk up with the carboy. Hurrying tires the hands sooner.');
    const bar = a.bar('Grip');
    const since = a.elapsed;
    let left = 1;
    const grip = a.tick((dt) => {
      left -= (dt / GRIP) * (G.player.speed > 2.2 ? 1.7 : 1);
      bar.set(Math.max(0, left));
      if (left <= 0) a.fail('You had to put the water down.');
    });
    for (let i = 1; i <= 5; i++) {
      await stairs.climb(i, `Carry the water up. Landing ${i} of 5.`);
      if (words[i]) G.ui.subtitle?.(...words[i], 3);
    }
    await a.action('Set the carboy down by the open door.', host.pos, 2);
    const took = a.elapsed - since;
    grip();
    bar.remove();
    stairs.drop();
    await a.say('Fikret', 'Bless your back. The last one left it on the third floor with a note.');
    await stairs.leave();
    return { reward: 850, grade: took < 38 ? 3 : took < 50 ? 2 : 1 };
  },
};
