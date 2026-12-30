import { G } from '../../core/g.js';
import { chapter, isKerem } from './locations.js';

const calls = [
  { at: 'park', text: 'A dizzy patient at the park entrance.', name: 'Füsun', model: 'f_old', line: 'I stood up much too fast, that’s all.' },
  { at: 'industry', text: 'A worker with a hurt ankle is waiting by the gate.', name: 'Kemal', model: 'm_worker', line: 'I told them not to ring my mother.' },
];

export default {
  id: 'ambulance', title: 'Clear the Way', place: 'hospital', brief: 'Respond to two calls and transport the patients safely.',
  unlock: () => isKerem() && chapter(2),
  async run(a) {
    const start = a.place('hospital', true);
    const v = a.car('ambulans', start);
    await a.enter(v);
    a.protect(v);
    v.siren = true;
    const siren = a.own(() => { v.siren = false; });
    let comfort = 1;
    const off = a.own(G.on('crash', (ev) => { if (ev?.vehicle === v) comfort -= 0.22; }));
    const bar = a.bar('Ride stability');
    a.tick(() => {
      bar.set(Math.max(0, comfort));
      if (comfort <= 0) a.fail('Dispatch has sent another crew.');
    });
    for (const call of calls) {
      const p = a.place(call.at, true);
      await a.trip(start, [{ ...call, at: p, stop: true }], { vehicle: v, speed: 14, dwell: 5 });
      const { ped, remove } = a.ped(call.model, a.near(p), call.name);
      await a.say(ped, call.line);
      await a.passenger(ped, v);
      const unwatch = a.protect(ped, 'Dispatch has sent another crew.');
      await a.trip(p, [{ at: start, stop: true, text: 'Return to the hospital entrance.' }], { vehicle: v, speed: 12, dwell: 6 });
      unwatch(); ped.leave(); remove();
    }
    off(); bar.remove(); siren();
    return { reward: 1700, grade: comfort > 0.9 ? 3 : comfort > 0.6 ? 2 : 1 };
  },
};
