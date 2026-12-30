import { G, clamp, money } from '../../core/g.js';
import { clock, day, gap, isKerem } from './locations.js';

// r5 §6.2: Bursa centre; the two 08:00 starts use the game clock.
const rates = [
  [Date.UTC(2026, 9, 11), 65, 55, 190, 7.17],
  [Date.UTC(2026, 2, 15, 8), 52, 45, 150, 5.75],
  [Date.UTC(2025, 6, 20, 8), 45, 40, 140, 5],
  [Date.UTC(2025, 1, 9), 36, 36, 115, 0],
  [Date.UTC(2024, 7, 11), 30, 30, 90, 0],
  [Date.UTC(2024, 0, 30), 23, 22, 70, 5.73],
  [-Infinity, 18, 16, 50, 1.50],
];
const rateAt = (date) => rates.find(([at]) => +date >= at) ?? rates.at(-1);

export function tariff(date) {
  return rateAt(date).slice(1, 3);
}

const shifts = [
  {
    name: 'West · Ataevler & Beşevler',
    start: 'station_ata',
    plate: '16 T 2412',
    fares: [
      ['f_adult', 'Aylin', 'I can walk the last bit. The bags are the problem.', 'market'],
      ['m_old', 'Suat', 'There is a bench at the far end. Drop me by that side.', 'park'],
      ['m_worker', 'Levent', 'The next shift can wait. My daughter has the house keys.', 'fsm'],
    ],
  },
  {
    name: 'East · Nilüfer, Mihraplı & Stadyum',
    start: 'taxi_nilufer',
    plate: '16 T 4816',
    fares: [
      ['f_young', 'Seda', 'Mihraplı Parkı, please — my family already found a table under the trees.', 'mihrapli_park'],
      ['m_fan', 'Bora', 'Straight to the stadium forecourt, abi. Kick-off is in twenty minutes.', 'bursa_stadium'],
      ['f_old', 'Gülten', 'Hürriyet Parkı side, slowly over the junctions.', 'hurriyet_park'],
    ],
  },
];

export default {
  id: 'taxi', title: 'Meter Running', place: 'station_ata', brief: 'Take fares from Ataevler or Nilüfer Square. Smooth driving earns tips.',
  unlock: isKerem,
  async run(a) {
    const pick = shifts[await a.choose('Taxi shift', shifts.map((s) => s.name))];
    const start = a.place(pick.start, true);
    if (pick.start !== 'station_ata') await a.goto(start, { r: 12, text: 'Report to Nilüfer Square Taxi Rank.' });
    const v = a.car('lineo', start, { color: '#e0b72c', plate: pick.plate });
    await a.enter(v);
    a.protect(v);
    let at = start, reward = 400;
    for (const [model, name, line, to] of pick.fares) {
      const now = Math.floor(day() / 86400000) * 86400000 + clock() * 3600000;
      const [effective, opening, rate, minimum, waiting] = rateAt(now);
      const { ped, remove } = a.ped(model, a.near(at), name);
      const dispatched = a.elapsed;
      await a.say(ped, line);
      await a.passenger(ped, v);
      const keepPed = a.protect(ped, 'The passenger left the cab.');
      let stopped = effective >= Date.UTC(2026, 2, 15, 8) ? a.elapsed - dispatched : 0;
      let m = 0, rough = 0, last = { ...v.pos }, speed = v.speed;
      const meterFare = (metres) => Math.max(minimum, opening + rate * metres / 1000 + waiting * stopped / 60);
      const meter = a.bar('Passenger comfort');
      const stopMeter = a.tick((dt) => {
        if (G.player?.vehicle !== v) return;
        m += Math.min(gap(last, v.pos), (Math.abs(v.speed) + 5) * dt);
        if (Math.abs(v.speed) < 0.5) stopped += dt;
        last = { x: v.pos.x, z: v.pos.z };
        rough += Math.max(0, Math.abs(v.speed - speed) - 5 * dt) * 0.011 + (v.slip ?? 0) * dt * 0.035;
        speed = v.speed;
        meter.set(clamp(1 - rough, 0, 1));
        a.objective(`Taxi meter ${money(meterFare(m))} · ${name}'s stop`);
      });
      const offCrash = a.own(G.on('crash', (ev) => { if (ev?.vehicle === v) rough += 0.28; }));
      const dest = a.place(to, true);
      const metres = await a.trip(at, [{ at: dest, stop: true }], { vehicle: v, speed: 10, dwell: 4 });
      stopMeter(); offCrash(); meter.remove(); keepPed();
      ped.leave(); remove();
      const tip = rough < 0.2 ? 50 : rough < 0.5 ? 20 : 0;
      const fare = meterFare(Math.min(m, metres * 1.5));
      reward += Math.round((fare + tip) * 100) / 100;
      await a.say(name, tip ? `Keep ${money(tip)} for yourself.` : 'Right here is fine, thanks.');
      at = dest;
    }
    return { reward, board: pick.start === 'station_ata' ? undefined : 'east' };
  },
};
