import { G, money } from '../../core/g.js';
import { chapter, clock, empty, gap, isKerem, length, point, sweep } from './locations.js';

// No checkpoint lies down a side road: its way out never doubles back along its way in.
export const circuits = [
  ['Ormanlar–Kahverengi', [[-846, -271], [-597, -426], [-451, -106], [-716, -147]]],
  ['Ata Bulvarı', [[-555, 188], [-574, 370], [-444, 379], [-284, 220]]],
  ['Akkılıç Loop', [[-134, 85], [74, 151], [94, 325], [-165, 252]]],
  ['Turgut Reis', [[591, -111], [455, -279], [572, -397], [721, -436]]],
  ['Barış Nights', [[688, 978], [850, 1059], [876, 1179], [828, 1219], [561, 1205]]],
  ['Tanay Return', [[-140, 1110], [-417, 1081], [-644, 1168], [-844, 1158]]],
  ['İhsaniye Boulevard', [[1833, 85], [2165, -112], [2395, 40], [2287, 460], [1874, 432]]],
  ['Karaman Circuit', [[2842, 124], [3222, 127], [3391, 414], [3155, 631], [2742, 521]]],
  ['Mihraplı & Odunluk', [[2832, 1172], [3340, 1126], [3721, 1345], [3147, 1615], [2804, 1453]]],
  ['Stadyum & Hürriyet', [[3871, 131], [4323, 368], [4355, 1212], [3897, 1208], [3679, 400]]],
  ['Üçevler Blocks', [[-1356, 2019], [-1005, 2031], [-742, 2284], [-996, 2652], [-1235, 2535]]],
  ['Demirci Hill Run', [[-1551, 3135], [-1918, 3647], [-1884, 4095], [-1713, 4690], [-1492, 4151], [-1383, 3505]]],
  ['Çalı Loop', [[-3395, 5556], [-3191, 5391], [-2964, 5516], [-3105, 5725], [-3408, 5776]]],
  ['Plain Road', [[-2604, 3645], [-3525, 4344], [-3908, 4608], [-3630, 4955], [-3149, 4705]]],
];
const bets = [250, 500, 1000];
// Average m/s the medals are timed at. The rivals' own driver manages about 8 over a whole lap, 14 on clear stretches.
const PAR_SPEED = 11;
const laps = new Map();
// The lap length along the streets, so the menu says how long each circuit is.
const lapKm = ([name, list]) => {
  if (!laps.has(name)) laps.set(name, (length([...list, list[0]].map(point), true) / 1000).toFixed(1));
  return laps.get(name);
};

export default {
  id: 'race', title: 'After Hours', place: 'roundabout', brief: 'Fourteen night circuits from Acemler to Çalı. Pick a bet and beat the field.',
  unlock: () => isKerem() && chapter(2) && (clock() >= 21 || clock() < 4),
  async run(a) {
    const circuit = await a.choose('Tonight’s circuit', circuits.map((c) => `${c[0]} · ${lapKm(c)} km`));
    const [name, list] = circuits[circuit];
    const start = a.p(list[0], true);
    await a.goto(start, { r: 12, text: `Meet at the ${name} starting line.` });
    const bet = bets[await a.choose('Your stake · first place pays triple, second gets it back', bets.map(money))];
    const settle = a.stake(bet, 'Street race stake');
    const grid = list.slice(1).map((at) => a.p(at, true));
    grid.push(start);
    // The cars face the first checkpoint, not whichever way the road happens to be drawn.
    const lead = (G.world.routePoints(start.x, start.z, grid[0].x, grid[0].z) ?? []).find(([x, z]) => gap({ x, z }, start) > 8);
    const heading = lead ? Math.atan2(lead[0] - start.x, lead[1] - start.z) : undefined;
    sweep(a, [start, ...grid]);
    // and off the lane behind the line, where the rivals wait
    empty(a, start.x - Math.sin(heading ?? 0) * 18, start.z - Math.cos(heading ?? 0) * 18, 12);
    const v = a.car('civik', start, { heading });
    await a.enter(v);
    const watch = a.protect(v, 'Race over — your Civik is out of service.');
    const rivals = ['bavyer', 'fyesta'].map((id, i) => {
      const back = heading ?? 0;
      const lane = { x: start.x - Math.sin(back) * (10 + i * 8), z: start.z - Math.cos(back) * (10 + i * 8) };
      let pos;
      try { pos = a.p(lane, true); } catch { pos = a.p(list.at(-1 - i), true); }
      const car = a.car(id, pos, { heading });
      const marshal = a.ped('m_young', a.near(pos), ['Erol', 'Alp'][i]);
      return { car, marshal, next: 0, done: null, seen: { x: car.pos.x, z: car.pos.z, at: 0 } };
    });
    a.objective('Wait for the marshals to take their places.');
    for (const { car, marshal } of rivals) { await a.passenger(marshal.ped, car, 0); car.stop(); }
    for (const n of [3, 2, 1]) { a.objective(`${name} · ${n}`); G.audio?.ui?.('move'); await a.wait(1, 'countdown'); }
    a.objective('Go!');
    // From here on the stake is on the table.
    settle();
    G.audio?.ui?.('ok');
    a.help('Take every checkpoint in turn and finish at the start. Crashes bring the police.');
    const began = a.elapsed;
    for (const { car } of rivals) car.drive({ to: grid[0], speed: 15, style: 'fast' });
    // A rival that has not moved for a few seconds is set down a little further along its route.
    const unstick = (r) => {
      const { car, seen } = r;
      if (gap(car.pos, seen) > 3) { Object.assign(seen, { x: car.pos.x, z: car.pos.z, at: a.elapsed }); return; }
      if (a.elapsed - began < 3 || a.elapsed - seen.at < 4) return;
      const ahead = (G.world.routePoints(car.pos.x, car.pos.z, grid[r.next].x, grid[r.next].z, { heading: car.heading }) ?? [])
        .find(([x, z]) => gap({ x, z }, car.pos) > 14);
      seen.at = a.elapsed;
      if (!ahead) return;
      Object.assign(car.pos, { x: ahead[0], y: G.world.height(ahead[0], ahead[1], car.pos.y + 2), z: ahead[1] });
      car.heading = Math.atan2(ahead[0] - seen.x, ahead[1] - seen.z);
      car.settle?.();
      car.drive({ to: grid[r.next], speed: 15 + r.next % 3, style: 'fast' });
    };
    const race = a.tick(() => {
      // Night marshals have the speed cameras and signals covered; crashes still bring the police.
      for (const kind of ['speed', 'red']) G.police?.recent?.set(kind, (G.police.clock ?? 0) + 1);
      for (const r of rivals) {
        if (r.done === null) unstick(r);
        if (r.done !== null || gap(r.car.pos, grid[r.next]) > 12) continue;
        r.next++;
        if (r.next === grid.length) { r.done = a.elapsed - began; r.car.drive({ to: grid[0], speed: 9, style: 'calm' }); }
        else r.car.drive({ to: grid[r.next], speed: 15 + r.next % 3, style: 'fast' });
      }
    });
    await a.trip(start, grid.map((at, i) => ({ at, r: 9, text: `${name} · checkpoint ${i + 1}/${grid.length}` })),
      { vehicle: v, speed: PAR_SPEED, chime: true });
    race();
    watch();
    const place = rivals.filter((r) => r.done !== null).length + 1;
    await a.halt(v);
    if (place > 2) a.fail('You came in last. The stake is gone.');
    return { board: `${circuit}:${name}`, score: 4 - place, reward: place === 1 ? 3 * bet : place === 2 ? bet : 0, grade: 4 - place };
  },
};
