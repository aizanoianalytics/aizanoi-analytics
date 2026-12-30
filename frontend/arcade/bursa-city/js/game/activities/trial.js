import { G } from '../../core/g.js';
import { chapter, gap, isKerem, length, point, sweep } from './locations.js';

export const trials = [
  ['bicycle', 'Park and School', [[-102, 275], [-245, 219], [-241, 426], [72, 505], [143, 359], [-102, 275]], 5.4],
  ['scooter', 'Workshops Loop', [[-829, -798], [-818, -635], [-872, -314], [-669, -512], [-590, -768], [-829, -798]], 10],
  ['bicycle', 'Mihraplı Park Loop', [[3456, 1413], [3743, 1315], [3550, 1412], [3268, 1653], [3046, 1373], [3456, 1413]], 5.8],
  ['scooter', 'İhsaniye Civic Dash', [[2092, 385], [2425, 191], [2463, 551], [2117, 597], [1918, 472], [2092, 385]], 10],
  ['scooter', 'Hürriyet & Adalet Run', [[3654, -284], [3971, -98], [4193, -530], [3781, -778], [3439, -487], [3654, -284]], 10],
  ['bicycle', 'Çalı Village Lanes', [[-3459, 5732], [-3540, 5858], [-3697, 5804], [-3642, 5541], [-3503, 5568], [-3459, 5732]], 5.2],
  ['bicycle', 'Yaylacık Ridge Ride', [[-4846, 5298], [-4761, 5143], [-4645, 5166], [-4245, 5433], [-4566, 5548], [-4846, 5298]], 4.8],
  ['scooter', 'Factory Shift', [[-3140, 4666], [-2799, 4814], [-2602, 5142], [-2902, 5155], [-3002, 4907], [-3140, 4666]], 10],
];

const laps = new Map();
// Length of the course along the streets, for the menu.
const lapKm = ([, name, list]) => {
  if (!laps.has(name)) laps.set(name, (length(list.map(point), true) / 1000).toFixed(1));
  return laps.get(name);
};

export default {
  id: 'trial', title: 'Two Wheels, One Clock', place: 'park', brief: 'Eight bicycle and scooter time trials from Hürriyet to Yaylacık.',
  unlock: () => isKerem() && chapter(1),
  async run(a) {
    const [model, name, [at, ...stops], speed] = trials[await a.choose('Time trial', trials.map((t) => `${t[1]} · ${t[0]} · ${lapKm(t)} km`))];
    const start = a.p(at, true);
    await a.goto(start, { r: 12, text: `Go to the ${name} start.` });
    sweep(a, [start, ...stops.map((at) => a.p(at, true))]);
    // The ride faces the first gate, not whichever way the road is drawn.
    const first = a.p(stops[0], true);
    const lead = (G.world.routePoints(start.x, start.z, first.x, first.z) ?? []).find(([x, z]) => gap({ x, z }, start) > 6);
    const v = a.car(model, start, { heading: lead ? Math.atan2(lead[0] - start.x, lead[1] - start.z) : undefined });
    await a.enter(v);
    a.protect(v, `Trial over — the ${model} is wrecked.`);
    a.objective(`${name} · get ready`);
    await a.wait(2, 'countdown');
    G.audio?.ui?.('ok');
    await a.trip(start, stops.map((at, i) => ({ at, text: `${name} · gate ${i + 1}/${stops.length}`, r: 7 })), { vehicle: v, speed, chime: true });
    await a.halt(v);
    return { reward: model === 'bicycle' ? 600 : 900, score: 1000 - Math.round(a.timed / a.par * 600), board: `${model}:${name}` };
  },
};
