import { G, money } from '../../core/g.js';
import { day, isKerem } from './locations.js';

const stops = [
  { at: 'station_ata', name: 'Ataevler', board: 9, off: 0, note: 'From the station, all the way to Beşevler, abi.' },
  { at: [-660, 1071], name: 'Bayraktepe Sokak', board: 11, off: 0, note: 'The four behind can take the next one. There is no room.' },
  { at: [-190, 1120], name: 'Beşevler Caddesi', board: 4, off: 5, note: 'Müsait bir yerde — anywhere safe along here, please.' },
  { at: 'station_bes', name: 'Beşevler', board: 0, off: 8, note: 'End of the line. Check the back seat.' },
];

export default {
  id: 'minibus', title: 'Somewhere Suitable', place: 'depot', brief: 'Run Ataevler–Beşevler, make change and mind the seats.',
  unlock: isKerem,
  async run(a) {
    const start = a.place('depot', true);
    const v = a.car('minibus', start, { color: '#3c6993', plate: '16 M 1247' });
    await a.enter(v);
    a.protect(v);
    const date = day();
    // The fictional route follows the short urban fare anchors in r5 §6.
    const fare = date >= Date.UTC(2026, 9, 1) ? 50 : date >= Date.UTC(2025, 6, 1) ? 35 :
      date >= Date.UTC(2025, 1, 1) ? 30 : date >= Date.UTC(2024, 7, 1) ? 25 : 19.50;
    let aboard = 0, right = 0;
    const route = stops.map((s) => ({ ...s, stop: true, text: `${s.name} · pull over and stop`, r: 9 }));
    await a.trip(start, route, { vehicle: v, speed: 9, dwell: 12 }, async ({ board, off, note, p }) => {
      aboard = Math.max(0, aboard - off);
      const line = a.ped('m_adult', a.near(p), 'Passenger');
      await a.say(line.ped, note);
      if (board) {
        const accepted = Math.min(board, 16 - aboard);
        aboard += accepted;
        if (accepted < board) G.ui.notify(`${board - accepted} waiting for the next minibus. Full: 16/16.`);
        const tender = fare >= 50 ? 100 : 50;
        const change = tender - fare;
        const answer = await a.choose(`${money(tender)} handed forward · Fare ${money(fare)}`,
          [change - 5, change, change + 5].map(money));
        if (answer === 1) right++;
        else G.ui.notify(`The passenger asks for ${money(change)} back. Your bonus takes the difference.`);
        await a.say('Passenger', 'Pass the change back, abi. I’m by the window.');
      }
      line.remove();
    });
    return { reward: 550 + right * 75, grade: right === 3 ? 3 : right === 2 ? 2 : 1 };
  },
};
