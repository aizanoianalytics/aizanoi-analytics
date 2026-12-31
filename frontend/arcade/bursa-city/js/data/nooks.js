/**
 * Corners one finds on foot. id (kept in the save as nook_<id>), name, what is noted when one gets there, and where to
 * look for room: world/nooks.js takes the nearest place that suits.
 */
export const NOOKS = [
  { id: 'loft', kind: 'roof', name: 'The Pigeon Loft', at: [-230, 300], text: 'Somebody keeps tumblers up here and pretends the ladder is for the chimney sweep.' },
  { id: 'boulevard', kind: 'roof', name: 'Roof over the Boulevard', at: [1905, -1000], text: 'Two chairs, one crate, the whole of FSM below. The best table on the street has no waiter.' },
  { id: 'cinema', kind: 'roof', name: 'Rooftop Cinema', at: [560, 1000], text: 'A bedsheet, a projector and thirty films nobody returned. Showing tonight at half past nine.' },
  { id: 'garden', kind: 'roof', name: 'Tomatoes in the Sky', at: [2600, 560], text: 'Six olive oil tins and a stubborn pensioner: the highest vegetable garden in Karaman.' },
  { id: 'tower', kind: 'tower', name: 'Watchman’s Tower', at: [-4405, 5428], text: 'Built against wild boar. From the top you can count the minarets as far as the ring road.' },
  { id: 'ridge', kind: 'view', name: 'The Bench above Çalı', at: [-4040, 6130], text: 'The village at your feet, the whole plain behind it. The telescope has eaten coins since 1997.' },
  { id: 'cats', kind: 'cats', name: 'Cat Village', at: [-356, 1650], text: 'Seven houses, eleven residents, no rent. The mayor is the one asleep on the roof.' },
  { id: 'wishes', kind: 'wishes', name: 'The Wishing Tree', at: [-3262, 6120], text: 'A rag for every wish: exams, visas, a son who calls. Yours is not the smallest.' },
  { id: 'fountain', kind: 'fountain', name: 'The Dry Fountain', at: [-3440, 5785], text: 'Built in 1287 by the old calendar. It stopped the summer the mains came, and nobody turned it off.' },
  { id: 'wreck', kind: 'wreck', name: 'Grandfather’s Shaheen', at: [-1100, 430], text: 'It only wants a battery, he said. The thistles have been waiting with it for eleven years.' },
  { id: 'mural', kind: 'mural', name: 'The Sleeping Cat of Beşevler', at: [820, 1180], text: 'Painted in one night. The housing committee voted twice to cover it, and lost twice.' },
  { id: 'library', kind: 'library', name: 'The Library without a Door', at: [-189, 1988], text: 'Take one, leave one. Page 90 of the detective novel is missing; ask at the tea garden.' },
  // Built by world/sights.js, last of all, with room looked for in the same way.
  { id: 'clef', kind: 'clef', name: 'The Stage in Müzik Parkı', at: [1569, -222], text: 'Open to anybody with a guitar until ten. After ten, open to anybody with a quiet guitar.' },
  { id: 'lily', kind: 'lily', name: 'The Water Lily', at: [2008, 18], text: 'Nilüfer means water lily. This one never closes, never wilts, and is cleaned every second Tuesday.' },
  { id: 'shadow', kind: 'shadow', name: 'Karagöz Behind the Sheet', at: [939, 1650], text: 'Two leather men have been arguing here since the fourteenth century. After dark you can see who is winning.' },
  { id: 'terrace', kind: 'terrace', name: 'The Uludağ Terrace', at: [2572, 1784], text: 'The board names every peak. On clear mornings the mountain moves in next door; by noon it has gone back.' },
  { id: 'bazaar', kind: 'bazaar', name: 'The Thursday Market', at: [1102, -204], text: 'It is always Thursday here. Tomatoes by the kilo, advice for nothing.' },
  { id: 'gables', kind: 'gables', name: 'Paint on a Blind Wall', at: [1300, 500], text: 'One gable, forty tins of paint, no permission. There are more of them; look up where the windows stop.' },
  { id: 'wagon', kind: 'wagon', name: 'Wagon No. 12', at: [2489, 1126], text: 'Retired from the line, now serving tea. The doors still close on whoever dawdles.' },
  { id: 'skate', kind: 'skate', name: 'The Little Half-Pipe', at: [770, -440], text: 'Built by the municipality, tested by grandchildren, feared by grandmothers. Bicycles and scooters welcome.' },
  { id: 'cocoon', kind: 'cocoon', name: 'The Cocoon', at: [3640, 1310], text: 'One cocoon, a kilometre of thread. Bursa dressed sultans with it, and still will not tell what the worm was paid.' },
  { id: 'stork', kind: 'stork', name: 'The Stork Who Stayed', at: [-3230, 2300], text: 'All the others leave for Africa in August. He looked at the prices and stayed.' },
  { id: 'anchor', kind: 'anchor', name: 'An Anchor, 25 km from the Sea', at: [2370, 319], text: 'A present from the shipyards of Nikolayev, the sister city. Nobody asked how it got up the hill.' },
  { id: 'lights', kind: 'lights', name: 'Lights in the Lime Trees', at: [2724, 262], text: 'Switched on at dusk by a man who says he does not know who switches them on.' },
];
export const nookKey = (id) => `nook_${id}`;
/** Those the save has found, for the map. */
export const foundNooks = (list, collected) => (list ?? []).filter((n) => collected?.[nookKey(n.id)] === true);
