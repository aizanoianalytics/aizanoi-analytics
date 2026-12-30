import { chapter, isKerem } from './locations.js';

export const routes = [
  {
    name: 'West · Ataevler & Beşevler',
    start: 'warehouse',
    board: 'west',
    reward: 1200,
    drops: [
      { at: 'station_ata', text: 'Stop at the station for the shopkeeper.' },
      { at: [-122, 58], text: 'A padded envelope for the caretaker.' },
      { at: 'school', text: 'Meet the customer by the school gate.' },
      { at: 'market', text: 'Last drop: meet the customer at the market entrance.' },
    ],
  },
  {
    name: 'East · Nilüfer to Stadyum',
    start: 'agora_bazaar',
    board: 'east',
    go: 'Ride to the eastern dispatch desk.',
    reward: 1650,
    drops: [
      { at: 'clock_square', text: 'Deliver the municipal courier pouch by the square.' },
      { at: 'station_nil', text: 'Hand off the boxed parcel outside Nilüfer Station.' },
      { at: 'karaman_bakery', text: 'Drop the café supplies next to Karaman Bakery.' },
      { at: 'bursa_stadium', text: 'Last drop: match-day kit delivery at the stadium forecourt.' },
    ],
  },
  {
    name: 'South-west · Üçevler to Yaylacık',
    start: 'ucevler_bakery',
    board: 'south',
    reward: 1900,
    go: 'Ride to the pick-up point beside the Üçevler bakery.',
    drops: [
      { at: [-1700, 4915], text: 'School books for the caretaker in Demirci.' },
      { at: 'cali_industry', text: 'A gearbox seal. The whole line is waiting for it.' },
      { at: 'cali_square', text: 'A new needle for the coffeehouse gramophone.' },
      { at: 'yaylacik_square', text: 'Last drop: seeds, signed for by somebody’s aunt.' },
    ],
  },
];

export default {
  id: 'parcel', title: 'Signed For', place: 'warehouse', brief: 'Accept a four-stop parcel route west, east or out to the villages and confirm each scooter delivery.',
  unlock: () => isKerem() && chapter(1),
  async run(a) {
    const pick = routes[await a.choose('Semt Kurye · Select parcel route',
      routes.map((r) => `${r.name} · 4 parcels · ${r.reward.toLocaleString('en-US')} TL`))];
    const start = a.place(pick.start, true);
    if (pick.go) await a.goto(start, { r: 12, text: pick.go });
    await a.action('Scan the labels and load the scooter box.', start, 10);
    const v = a.car('scooter', start);
    await a.enter(v, 'Get on the dispatch scooter.');
    a.protect(v);
    const route = pick.drops.map((drop, i) => ({ ...drop, stop: true, number: i + 1, text: `Parcel ${i + 1}/4 · ${drop.text}` }));
    await a.trip(start, route, { vehicle: v, speed: 11, dwell: 12 }, async ({ p, number }) => {
      await a.leave(v, 'Park and take the parcel out of the box.');
      await a.action('Hand over the parcel and get the delivery PIN.', p, 12);
      await a.choose(`Semt Kurye · Parcel ${number}/4`, ['Verify PIN and complete delivery']);
      await a.enter(v, 'Get back on the scooter.');
    });
    return { reward: pick.reward, board: pick.board };
  },
};
