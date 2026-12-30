import { G } from '../../core/g.js';
import { gap, isDefne } from './locations.js';

export const notices = [
  { at: [-547, 365], levels: 5, style: 'coop', clue: 'Fuzuli Caddesi: five-storey co-op with a long frontage.' },
  { at: [-181, -94], levels: 4, style: 'coop', clue: 'Müjde Sokak: four-storey co-op just off the street.' },
  { at: [699, 934], levels: 6, style: 'apart', clue: 'Yıldırım Caddesi: six-storey apartment near Mertoğlu Sokak.' },
];

export const eastNotices = [
  { at: [2171, 236], levels: 5, style: 'apart', clue: 'Cami Sokak, İhsaniye: five-storey apartment block off the square.' },
  { at: [3227, 280], levels: 5, style: 'apart', clue: 'Kıyı Sokak, Karaman: five-storey apartment near the side lane.' },
  { at: [2856, 1314], levels: 4, style: 'coop', clue: 'Odunluk: four-storey co-op block just off the commercial strip.' },
];

export default {
  id: 'notice', title: 'The Right Block', place: 'defne_office', brief: 'Find three buildings in Ataevler or the eastern quarters. Photograph façades, not residents.',
  unlock: isDefne,
  async run(a) {
    const start = a.place('defne_office');
    const east = await a.choose('Survey register', ['West · Ataevler & Beşevler · 1,600 TL', 'East · İhsaniye, Karaman & Odunluk · 2,100 TL']) === 1;
    const list = east ? eastNotices : notices;
    const plan = [start, ...list.map(({ at }) => a.p(at))];
    const begin = a.elapsed;
    const cards = [];
    for (const { at, levels, style, clue } of list) {
      const [x, z] = at;
      const b = G.world.buildings.filter((entry) => entry.levels === levels && entry.style === style && gap(entry, { x, z }) < 45)
        .reduce((best, entry) => (best && gap(best, { x, z }) <= gap(entry, { x, z }) ? best : entry), null);
      if (!b) a.fail('The building entry no longer matches the register.');
      const p = a.p(at);
      await a.goto(p, { hidden: true, r: 16, vehicle: null, text: clue });
      await a.leave(G.player.vehicle, 'Step out to photograph the façade.');
      for (;;) {
        await a.action('Frame the façade, then take the photograph.', p, 21, 'camera');
        if (a.facing(b, 0.6)) break;
        a.help('Face the right block, not the adjoining one.');
      }
      const photo = await a.photo(b);
      cards.push([b.id, photo.size]);
    }
    a.recordCourse(plan, 10, 8, begin);
    return { reward: east ? 2100 : 1600, score: cards.length, cards, board: east ? 'east' : undefined };
  },
};
