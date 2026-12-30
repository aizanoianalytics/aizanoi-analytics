/** Stations of BursaRay on and beyond the map, west to east (docs/research/r5-today-transport.md §1). */

/** M1 and M2 share the line from Bursaspor / Acemler to Arabayatağı. */
export const CENTRE = ['Bursaspor / Acemler', 'Paşaçiftliği', 'Sırameşeler / Kükürtlü', 'Kültürpark', 'Merinos', 'Osmangazi', 'Şehreküstü / Ulucami Hanlar Bölgesi', 'Demirtaşpaşa / Abdal', 'Gökdere', 'Yıldırım / Davutdede', 'Duaçınarı', '152 Evler', 'Arabayatağı / Yavuz Selim'];

/** What lies beyond the last stop of the map: M2 east, M2 west, M1 east, M1 west. */
export const BEYOND = [
  ['Odunluk', ...CENTRE, 'BTÜ / Mimar Sinan', 'Esenevler / Hacivat', 'Şirinevler / Yiğitler', 'Otosansit', 'Cumalıkızık / Değirmenönü', 'Gürsu', 'Kestel'],
  ['Altınşehir', 'Ertuğrul / Dörtçelik Çocuk Hastanesi', 'Özlüce / 29 Ekim', 'Yüzüncüyıl', 'Batıkent / 19 Mayıs', 'Uludağ Üniversitesi'],
  CENTRE,
  ['Hamitler / Fethiye', 'Organize Sanayi / Akpınar', 'Korupark', 'Emek', 'Geçit / Balat'],
];

export const M2 = [...[...BEYOND[1]].reverse(), 'Küçük Sanayi', 'Ataevler / 23 Nisan', 'Beşevler / Barış', 'Fatih Sultan Mehmet', 'Nilüfer', ...BEYOND[0]];
export const M1 = [...[...BEYOND[3]].reverse(), 'Bağlarbaşı', 'İhsaniye', 'Karaman'];
