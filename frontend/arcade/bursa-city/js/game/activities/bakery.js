import { clock, isKerem } from './locations.js';

const westDrops = [
  { at: [-645, 363], text: 'Two loaves for the porter.' },
  { at: [-548, 371], text: 'Three simits, still warm.' },
  { at: [-391, 417], text: 'Bread and simit for the early table.' },
];

const eastDrops = [
  { at: [2092, 391], text: 'Hot poğaça tray for the municipal security desk.' },
  { at: [2520, 610], text: 'Four simits and two loaves for the İhsaniye tea room.' },
  { at: [3219, 41], text: 'Fresh morning loaves for the Karaman corner grocer.' },
];

const villageDrops = [
  { at: [-3563, 5760], text: 'Two village loaves for the house with the blue gate.' },
  { at: [-3247, 5400], text: 'Simits for the early shift at the bus stop.' },
  { at: [-2998, 5253], text: 'Twelve loaves for the canteen by the industrial zone.' },
];

const rounds = [
  { from: 'bakery', drops: westDrops, reward: 600, board: 'west', speed: 8 },
  { from: 'bakery', drops: westDrops.toReversed(), reward: 600, board: 'west', speed: 8 },
  { from: 'karaman_bakery', drops: eastDrops, reward: 850, board: 'east', speed: 10, go: 'Head to Karaman Corner Bakery for the east ovens.' },
  { from: 'cali_bakery', drops: villageDrops, reward: 800, board: 'village', speed: 9, go: 'Head to the Stone Oven Bakery in Çalı.' },
];

export default {
  id: 'bakery', title: 'Before Breakfast', place: 'bakery', brief: 'Go online at dawn and deliver fresh bakery orders across Ataevler, Karaman or Çalı.',
  unlock: () => isKerem() && clock() >= 4.75 && clock() < 8,
  async run(a) {
    const order = await a.choose('Semt Kurye · Dawn bakery round', [
      'Ataevler · nearest stop first · 600 TL',
      'Ataevler · farthest stop first · 600 TL',
      'East · İhsaniye & Karaman · 850 TL',
      'Village · Çalı · 800 TL',
    ]);
    const { from, drops, reward, board, speed, go } = rounds[order];
    const start = a.place(from, true);
    if (go) await a.goto(start, { r: 12, text: go });
    await a.action('Pick up the sealed bags at the bakery.', start, 10);
    const v = a.car('scooter', start);
    await a.enter(v, 'Get on the bakery scooter.');
    a.protect(v);
    const route = drops.map((drop, i) =>
      ({ ...drop, stop: true, number: i + 1, text: `Order ${i + 1}/3 · ${drop.text}` }));
    await a.trip(start, route, { vehicle: v, speed, dwell: 12 }, async ({ p, number }) => {
      await a.leave(v, 'Park and take the order out of the box.');
      await a.action('Hand over the bakery order.', p, 12);
      await a.choose(`Semt Kurye · Order ${number}/3`, ['Mark delivered']);
      await a.enter(v, 'Get back on the scooter.');
    });
    return { reward, board };
  },
};
