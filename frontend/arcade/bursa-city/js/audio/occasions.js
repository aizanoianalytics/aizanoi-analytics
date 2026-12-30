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
export const PLACE = { scops_owl: [24, 7], carpet_beat: [22, 6], shutter_roll: [16, 2], cutlery: [13, 5], ball_bounce: [24, 0], gutter_drip: [5, 1], moped_far: [55, 0] };
