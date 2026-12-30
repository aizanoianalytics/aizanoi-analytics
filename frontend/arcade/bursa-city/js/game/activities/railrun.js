import { G } from '../../core/g.js';
import { clock, gap } from './locations.js';

export const railStations = [
  ['station_kuc', 'Küçük Sanayi'],
  ['station_ata', 'Ataevler / 23 Nisan'],
  ['station_bes', 'Beşevler / Barış'],
  ['station_fsm', 'Fatih Sultan Mehmet'],
  ['station_nil', 'Nilüfer'],
  ['station_kar', 'Karaman'],
  ['station_ihs', 'İhsaniye'],
  ['station_bag', 'Bağlarbaşı'],
];

const riding = () => G.transit?.ride?.kind === 'rail';
/** Aboard a train that has called at this station: places say station_ata, the railway ata. */
const aboard = (id) => riding() && [id, id.replace('station_', '')].includes(G.transit.ride.stop?.id);

/** The train rolls past the entrance before it stands: then the stamp waits for the platform. False for somebody on foot. */
async function stamped(a, id) {
  while (riding() && !aboard(id)) await a.wait(0.2);
  return aboard(id);
}

export default {
  id: 'railrun',
  title: 'Eight-Station Stamp',
  place: 'station_kuc',
  brief: 'Visit all eight BursaRay stations across M2 and M1 and stamp your card before the clock runs down.',
  unlock: () => clock() >= 6 || clock() < 0.5,
  async run(a) {
    const start = a.place('station_kuc');
    const dir = await a.choose('BursaRay eight-station challenge', [
      'Eastbound M2 → M1 · Küçük Sanayi to Bağlarbaşı · 2,150 TL',
      'Return loop · Start at Bağlarbaşı, finish at Küçük Sanayi · 2,150 TL',
    ]);
    const list = dir ? railStations.toReversed() : railStations;
    const points = list.map(([id]) => a.place(id));
    const begin = a.elapsed;
    const bar = a.bar('Stations stamped');
    for (let i = 0; i < list.length; i++) {
      const [id, name] = list[i];
      const p = points[i];
      bar.set(i / list.length);
      const label = `Station ${i + 1}/${list.length} · ${name}`;
      const there = !aboard(id) && await a.goto(p, { r: 18, text: `${label} · ride BursaRay or reach the entrance`, or: () => aboard(id) }) && !await stamped(a, id);
      if (!there) {
        G.audio?.ui?.('ok');
        G.ui?.notify?.(`Stamped aboard train · ${name} (${i + 1}/${list.length}).`, { title: 'BursaRay', seconds: 3 });
        continue;
      }
      if (G.player.vehicle) await a.leave(G.player.vehicle, `Step out to stamp at ${name}.`);
      await a.action(`Stamp your BursaKart card at ${name} (${i + 1}/${list.length}).`, p, 22);
      G.audio?.ui?.('ok');
      G.ui?.notify?.(`Stamped · ${name} (${i + 1}/${list.length}).`, { title: 'BursaRay', seconds: 3 });
      if (i === (dir ? 2 : 4)) {
        const nextName = list[i + 1][1];
        G.ui?.help?.(`Switch lines toward ${nextName} to complete the second branch.`, 4);
      }
    }
    bar.set(1);
    bar.remove();
    a.recordCourse([start, ...points], 14, 12, begin);
    const total = points.reduce((acc, p, i) => acc + (i ? gap(points[i - 1], p) : 0), 0);
    return { reward: 2150, score: Math.round(total), board: dir ? 'westbound' : 'eastbound' };
  },
};
