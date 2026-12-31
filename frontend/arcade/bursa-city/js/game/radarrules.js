/** The speed cameras of the city: where they stand, from when on they flash, and what is remembered. Rules only. */
/** x, z: on the street; dir: 1 for those who drive as the street is drawn, −1 for the others; limit in km/h. */
export const RADARS = [
  { id: 'yil75', name: '75. Yıl Bulvarı', x: -744, z: -173, dir: 1, limit: 50 },
  { id: 'demirci', name: 'Demirci Yolu Caddesi', x: -1908, z: 3584, dir: 1, limit: 50 },
  { id: 'ertugrul', name: 'Ertuğrul Caddesi', x: -1079, z: 1514, dir: 1, limit: 50 },
  { id: 'sonmez', name: 'Sönmez Caddesi', x: 3690, z: -495, dir: -1, limit: 50 },
  { id: 'biltekin', name: 'Ömer Biltekin Bulvarı', x: -2997, z: 4809, dir: 1, limit: 50 },
  { id: 'akpinar', name: 'Akpınar Caddesi', x: 3307, z: 1513, dir: 1, limit: 50 },
  { id: 'fsm', name: 'Fatih Sultan Mehmet Bulvarı', x: 1710, z: -588, dir: 1, limit: 70 },
  { id: 'alaaddinbey', name: 'Alaaddinbey Köy Yolu Caddesi', x: -3597, z: 2099, dir: -1, limit: 50 },
  { id: 'besevler', name: 'Beşevler Caddesi', x: 273, z: 1046, dir: 1, limit: 50 },
  { id: 'hurriyet', name: '1. Hürriyet Caddesi', x: 2816, z: -1056, dir: 1, limit: 70 },
  { id: 'ciftlik', name: 'Çiftlik Caddesi', x: -2937, z: 1055, dir: 1, limit: 50 },
  { id: 'turkuaz', name: 'Turkuaz Cadde', x: -959, z: -1271, dir: 1, limit: 50 },
];
/** A little is let pass, as everywhere. */
export const flashes = (kmh, limit) => kmh > limit * 1.1;
/** {id: best km/h}; anything else in an old save is left out. */
export function radarBook(saved) {
  const out = {};
  for (const { id } of RADARS) if (Number.isFinite(saved?.[id]) && saved[id] > 0) out[id] = Math.round(saved[id]);
  return out;
}
/** Writes a figure down; true when this one had never flashed before. */
export function radarNote(book, id, kmh) {
  const first = !book[id];
  book[id] = Math.max(book[id] ?? 0, Math.round(kmh));
  return first;
}
