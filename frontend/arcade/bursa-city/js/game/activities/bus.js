import { G } from '../../core/g.js';
import { chapter, clock, isKerem, length } from './locations.js';

const stops = [
  { at: 'station_ata', text: 'Ataevler' },
  { at: [-190, 1120], text: 'Beşevler Caddesi' },
  { at: [394, 1168], text: 'Barış' },
  { at: 'station_bes', text: 'Beşevler terminal' },
].map((s) => ({ ...s, stop: true, r: 10 }));
const speed = 8;
const time = (hour) => {
  const min = Math.round(hour * 60) % 1440;
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
};

export default {
  id: 'bus', title: 'B/8 Relief Shift', place: 'depot', brief: 'Run the playable section of the B/8 and stick to the stop board.',
  unlock: () => isKerem() && chapter(2) && clock() >= 6.5,
  async run(a) {
    const start = a.place('depot', true);
    const v = a.car('citybus', start);
    await a.enter(v);
    a.protect(v);
    const hour = clock();
    const peak = (hour < 9 || (hour >= 16 && hour < 19));
    const headway = peak ? 10 : 20;
    const wait = Math.min(8, Math.ceil((hour * 60 - 30) / headway) * headway + 30 - hour * 60);
    if (wait > 0.2) {
      a.objective(`Hold at the stand until ${time(hour + wait / 60)}.`);
      const keep = a.tick(() => { if (G.player.vehicle !== v) a.fail('Stay with the bus.'); });
      try { await a.wait(wait, 'departure'); } finally { keep(); }
    }
    const departure = clock();
    let prev = start, due = 0, late = 0;
    const board = stops.map((stop) => {
      const p = a.p(stop.at, true);
      due += length([prev, p]) / speed + 5;
      prev = p;
      return { ...stop, at: p, due, text: `${time(departure + due / 60)} · ${stop.text}` };
    });
    await a.trip(start, board, { vehicle: v, speed, dwell: 5 }, async ({ due, text }, elapsed) => {
      if (elapsed < due) {
        a.objective(`Early at ${text} · holding for schedule…`);
        await a.wait(Math.min(due - elapsed, 8), 'timetable');
      }
      late += Math.max(0, elapsed - due);
      G.ui.notify(`${text} · ${elapsed > due + 6 ? 'late' : 'on time'}`);
      a.objective(`${text} · boarding passengers…`);
      const doors = () => G.audio?.play?.('bus_doors', { at: v.pos, volume: 0.58 });
      doors();
      await a.wait(2, 'doors');
      doors();
    });
    return { reward: 1050 + 25 * Math.max(0, 16 - Math.floor(late / 3)), grade: late > 30 ? 1 : late > 12 ? 2 : 3 };
  },
};
