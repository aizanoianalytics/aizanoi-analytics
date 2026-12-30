import { G } from '../../core/g.js';
import { clock } from './locations.js';

/** What the plain grows, by month: pears in autumn, saplings in the cold, alfalfa in between. */
export function crop(month) {
  if (month >= 7 && month <= 10) return { name: 'pears', load: 'crates of Deveci pears', unit: 'crate' };
  if (month >= 11 || month <= 2) return { name: 'saplings', load: 'bundles of bare-root saplings', unit: 'bundle' };
  return { name: 'alfalfa', load: 'bales of alfalfa', unit: 'bale' };
}

export const rounds = [
  { name: 'Yaylacık fields', board: 'yaylacik', reward: 1100, start: 'yaylacik_square', stops: [
    { load: true, at: 'field_ridge', text: 'the ridge plot' },
    { load: true, at: 'field_plain', text: 'the lower plot' },
    { at: 'yaylacik_square', text: 'the scales on Yaylacık square' }] },
  { name: 'Plain to the Çalı grocer', board: 'cali', reward: 1700, start: 'yaylacik_square', stops: [
    { load: true, at: 'field_plain', text: 'the lower plot' },
    { load: true, at: 'field_east', text: 'the long strip by the stream' },
    { at: 'cali_grocer', text: 'the Village Square Grocer in Çalı' },
    { at: 'cali_industry', text: 'the canteen of the industrial zone' }] },
];

export default {
  id: 'harvest',
  title: 'Slow Food',
  place: 'yaylacik_square',
  brief: 'Take the old tractor round the fields between Yaylacık and Çalı, load what the season gives and bring it in unbruised.',
  unlock: () => clock() >= 6 && clock() < 20,
  async run(a) {
    const pick = rounds[await a.choose('Yaylacık Growers’ Union', rounds.map((r) => `${r.name} · ${r.reward.toLocaleString('en-US')} TL`))];
    const goods = crop(G.sky.date?.getUTCMonth?.() ?? 9);
    const start = a.place(pick.start, true);
    a.objective('Listen to Nazmi.');
    await a.say('Nazmi the Grower', `Today it is ${goods.name}. The tractor does thirty-four. If it does more, you are falling off something.`);
    const v = a.car('tractor', start);
    await a.enter(v, 'Climb onto the tractor.');
    a.protect(v, 'The tractor is wrecked, and it was older than you.');
    const bar = a.bar(`Load · ${goods.name}`);
    const full = pick.stops.filter((s) => s.load).length;
    let loaded = 0;
    let whole = 1;
    let last = v.health;
    // Every knock bruises the load.
    const watch = a.tick(() => {
      if (loaded && v.health < last - 0.5) {
        whole = Math.max(0, whole - Math.min(0.2, (last - v.health) / 120));
        a.help('Careful! The load is bouncing about.');
      }
      last = v.health;
      bar.set(loaded / full * whole);
    });
    const stops = pick.stops.map((s, i) => ({ ...s, stop: true, r: 9, number: i + 1, text: `${s.load ? 'Load at' : 'Deliver to'} ${s.text}` }));
    await a.trip(start, stops, { vehicle: v, speed: 7, dwell: 14 }, async (stop) => {
      await a.leave(v, 'Pull the handbrake and climb down.');
      await a.action(stop.load ? `Lift the ${goods.load} aboard.` : `Hand over the ${goods.load}.`, stop.p, 12);
      await a.hold(stop.load ? `Loading ${goods.load}…` : `Unloading ${goods.load}…`, 3, stop.load ? 'pick_up' : 'interact');
      if (stop.load) loaded++;
      await a.enter(v, 'Back onto the tractor.');
    });
    watch();
    bar.remove();
    await a.say('Nazmi the Grower', whole > 0.9 ? 'Not one bruise. You drive like my late uncle, and he had oxen.' : 'We will sell the flat ones as jam.');
    return { reward: Math.round(pick.reward * (0.6 + 0.4 * whole) / 10) * 10, score: Math.round(whole * 100), board: pick.board };
  },
};
