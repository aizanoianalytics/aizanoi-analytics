/**
 * Small sounds that belong to an hour and a kind of place: what one hears of the neighbours without seeing them.
 * No imports, so that tests can run the rules.
 */

/** name, how often against the others, when: `h` hour 0..24, `a` area, `month` 1..12, `wet` 0..1, `rain`, `night` 0..1, `car` */
const OCCASIONS = [
  // Scops owls whistle from the planes of Bursa on warm nights.
  ['scops_owl', 3, (o) => !o.rain && o.night > 0.7 && o.month >= 4 && o.month <= 9 && ['park', 'yard', 'courtyard', 'field'].includes(o.a)],
  ['carpet_beat', 2, (o) => !o.rain && o.wet < 0.2 && o.h >= 9.5 && o.h < 14 && o.a === 'yard'],
  ['shutter_roll', 3, (o) => (o.shop && ((o.h >= 7.5 && o.h < 9.5) || (o.h >= 20.5 && o.h < 22.5)))],
  ['cutlery', 2, (o) => !o.rain && o.a === 'yard' && ((o.h >= 7 && o.h < 9) || (o.h >= 18.5 && o.h < 21.5)) && o.month >= 4 && o.month <= 10],
  ['ball_bounce', 2, (o) => !o.rain && o.wet < 0.4 && o.h >= 15.5 && o.h < 20.5 && ['yard', 'park'].includes(o.a)],
  ['gutter_drip', 4, (o) => !o.rain && o.wet > 0.35 && ['yard', 'courtyard', 'market', 'road'].includes(o.a)],
  // Somebody loses patience two streets on; somebody else has it worse.
  ['horn_far', 1.6, (o) => (o.h >= 7.5 && o.h < 10) || (o.h >= 16.5 && o.h < 20)],
  ['siren_far', 0.35, (o) => o.h >= 7 || o.h < 2],
  // One dog barks, another answers from the next street.
  ['dogs_answer', 2.2, (o) => o.night > 0.6 && ['yard', 'field', 'park', 'night'].includes(o.a)],
  ['cats_quarrel', 1.2, (o) => !o.rain && o.night > 0.5 && ['yard', 'courtyard', 'night', 'market'].includes(o.a)],
  ['bicycle_bell', 1, (o) => !o.rain && o.h >= 9 && o.h < 20 && ['park', 'yard'].includes(o.a)],
  ['building_site', 1.3, (o) => !o.rain && o.h >= 8.5 && o.h < 17 && ['yard', 'road'].includes(o.a)],
  ['gas_truck', 0.9, (o) => o.h >= 9 && o.h < 18.5 && ['yard', 'market'].includes(o.a)],
  ['moped_far', 1.4, (o) => !o.rain && (o.h >= 8 || o.h < 1) && ['yard', 'park', 'night', 'field'].includes(o.a)],
];
export const NAMES = OCCASIONS.map(([name]) => name);

/** One of the sounds that fit, or null; `last` is not repeated while there is another. `dice`: two numbers 0..1. */
export function occasion(o, last, [often, which]) {
  if (o.car || often > 0.5) return null;
  let fit = OCCASIONS.filter(([, , when]) => when(o));
  if (fit.length > 1) fit = fit.filter(([name]) => name !== last);
  let k = which * fit.reduce((s, [, w]) => s + w, 0);
  for (const [name, w] of fit) if ((k -= w) <= 0) return name;
  return null;
}

/** How far off each is heard, in metres, and how high up. */
export const PLACE = { scops_owl: [24, 7], carpet_beat: [22, 6], shutter_roll: [16, 2], cutlery: [13, 5], ball_bounce: [24, 0], gutter_drip: [5, 1], moped_far: [55, 0], gas_truck: [60, 2], horn_far: [85, 1], siren_far: [150, 2], dogs_answer: [30, 0], cats_quarrel: [16, 1], bicycle_bell: [18, 1], building_site: [75, 6] };

/** What some of them are made of: [sound, seconds later, how loud, how far to the side in metres]. */
export const PARTS = {
  gas_truck: [['gas_truck', 0, 1, 0], ['gas_truck', 4.6, 0.85, 14], ['gas_truck', 9.2, 0.6, 34]],
  horn_far: [['car_horn', 0, 1, 0], ['car_horn', 0.42, 0.9, 0], ['car_horn', 1.9, 0.7, 40]],
  siren_far: [['siren', 0, 1, 0]],
  dogs_answer: [['dogs', 0, 1, 0], ['dogs', 0.9, 0.9, 0], ['dogs', 2.3, 0.7, 55], ['dogs', 3.1, 0.6, 55]],
  cats_quarrel: [['cats', 0, 1, 0], ['cats', 1.3, 0.8, 4], ['cats', 2.1, 1, 2]],
  building_site: [['hammer', 0, 1, 0], ['hammer', 2.4, 0.9, 0], ['drill', 5.2, 0.35, 8]],
};
