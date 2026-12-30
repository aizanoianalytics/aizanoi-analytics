import { G, money } from '../../core/g.js';
import { day, isDefne } from './locations.js';

// Fictional asks and client budgets follow the Bursa/Nilüfer bands in r7 §1.10.
function listing(at, id, label, name, wish, rents, limits) {
  const period = () => day() >= Date.UTC(2026, 6, 1) ? 3 : day() >= Date.UTC(2026, 0, 1) ? 2 :
    day() >= Date.UTC(2025, 2, 1) ? 1 : 0;
  return { at, id, name,
    get title() { return `${label} · ${money(rents[period()])}/month`; },
    get wish() { return `${wish} ${money(limits[period()])} a month is my limit.`; },
  };
}

export const listings = [
  listing([-547, 365], 745, 'Fuzuli Caddesi · 5 floors · co-op', 'Aslı', 'The co-op on Fuzuli. Five floors at most.',
    [12250, 18250, 22000, 26000], [12500, 19000, 22500, 27000]),
  listing([146, 1205], 219, 'Büyük Sokak · 5 floors · apartment', 'Melih', 'Near the Beşevler market. I sell olives there and I start at six.',
    [14750, 22000, 25000, 30000], [15000, 22500, 26000, 31000]),
  listing([871, -103], 1586, 'Kıbrıs Sokak · 5 floors · apartment', 'Deniz', 'Kıbrıs Sokak, not by the market. Five floors is fine.',
    [13000, 20000, 23500, 28000], [13500, 21000, 24500, 29000]),
];

export default {
  id: 'rent', title: 'Room to Let', place: 'defne_office', brief: 'Match three clients to real blocks using their location, budget and floor preferences.',
  unlock: isDefne,
  async run(a) {
    const start = a.place('defne_office');
    const viewings = [];
    const listed = [...listings];
    for (const client of [listings[1], listings[2], listings[0]]) {
      await a.say(client.name, client.wish);
      const i = await a.choose(`${client.name} · Choose a viewing`, listed.map(({ title }) => title));
      const [picked] = listed.splice(i, 1);
      if (!G.world.buildings.some((b) => b.id === picked.id)) a.fail('That listing has been taken down.');
      viewings.push({ at: picked.at, text: `Show ${client.name} the building you chose.`, client, picked });
    }
    let score = 0;
    await a.trip(start, viewings, { speed: 10, dwell: 7 }, async ({ p, client, picked }) => {
      const { ped, remove } = a.ped('f_adult', a.near(p), client.name);
      const matches = client.id === picked.id;
      if (matches) score++;
      await a.say(ped, matches ? 'Yes. Send me the rent and the deposit in the same message, please.' : 'I think you sent me somebody else’s pin.');
      remove();
    });
    if (!score) a.fail('No client took a flat.');
    return { reward: score * 700, score, grade: score };
  },
};
