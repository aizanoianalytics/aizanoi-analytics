import { G } from '../../core/g.js';

export const photoSpots = [
  { id: 'viewpoint_konak', look: [2550, 644], title: 'Konak Ridge Overlook', prompt: 'Frame the wide Nilüfer skyline looking north from the hillside overlook.' },
  { id: 'clock_square', look: [2550, 644], title: 'Saat Kulesi Square', prompt: 'Frame the Ottoman stone clock tower rising above the roundabout.' },
  { id: 'acemler_bridge', look: [4538, 485], title: 'Tarihi Abdal Köprüsü', prompt: 'Frame the 1669 Ottoman stone arches crossing Nilüfer Creek.' },
  { id: 'mihrapli_park', look: [3600, 1380], title: 'Mihraplı Parkı', prompt: 'Frame the trees and open lawns of Mihraplı Parkı.' },
  { id: 'bursa_stadium', look: [4345, 1120], title: 'Bursa Şehir Stadyumu', prompt: 'Frame the green crocodile shell and East Gate entrance from the forecourt.' },
  { id: 'cali_square', look: [-3393, 5910], title: 'Çalı Square', prompt: 'Frame the silver dome of the mosque above the village roofs.' },
  { id: 'wrestling_ground', look: [-3190, 6190], title: 'Wrestling Ground', prompt: 'Frame the oval of grass where Çalı has wrestled since 1964.' },
  { id: 'founder_tomb', look: [-3455, 6150], title: 'Çalık Halil Dede', prompt: 'Frame the founder’s small marble tomb under the trees.' },
  { id: 'yaylacik_square', look: [-4796, 5280], title: 'Yaylacık Square', prompt: 'Frame the green dome beyond the old houses.' },
];

export const tours = [
  { name: 'Civic & Stadium · 3 spots · 1,100 TL', board: 'short', reward: 1100, picks: [1, 3, 4] },
  { name: 'Full East Panorama · 5 spots · 1,850 TL', board: 'full', reward: 1850, picks: [0, 1, 2, 3, 4] },
  { name: 'Çalı & Yaylacık · 4 spots · 1,600 TL', board: 'villages', reward: 1600, picks: [5, 6, 7, 8] },
];

export default {
  id: 'photos',
  title: 'City Postcards',
  place: 'clock_square',
  brief: 'Visit scenic landmarks across Nilüfer and Acemler, or in the villages of Çalı and Yaylacık, and shoot clear postcard frames.',
  unlock: () => true,
  async run(a) {
    const start = a.place('clock_square');
    const tour = tours[await a.choose('Photo walk', tours.map((t) => t.name))];
    const stops = tour.picks.map((i) => photoSpots[i]);
    const plan = [start, ...stops.map(({ id }) => a.place(id))];
    const begin = a.elapsed;
    const bar = a.bar('Postcards');
    const shots = [];
    for (let i = 0; i < stops.length; i++) {
      const spot = stops[i];
      const p = a.place(spot.id);
      bar.set(i / stops.length);
      await a.goto(p, { r: 12, text: `Photo ${i + 1}/${stops.length} · ${spot.title}` });
      await a.leave(G.player.vehicle, 'Step out on foot to frame the shot.');
      const target = { x: spot.look[0], z: spot.look[1] };
      for (;;) {
        await a.action(spot.prompt, p, 18, 'camera');
        if (a.facing(target)) break;
        a.help(`Turn toward ${spot.title} before pressing the shutter.`);
      }
      const blob = await a.photo(target);
      shots.push([spot.id, blob.size]);
      G.ui?.notify?.(`${spot.title} captured (${i + 1}/${stops.length}).`, { title: 'Postcards', seconds: 3 });
    }
    bar.set(1);
    bar.remove();
    a.recordCourse(plan, 11, 10, begin);
    return { reward: tour.reward, score: shots.length, board: tour.board };
  },
};
