/** What one sees through a shop window. The kind of room goes into the facade cells, the shader draws it. */

const GOODS = 1, SALON = 2, FOOD = 3, TEA = 4, OFFICE = 5, CLOTHES = 6, MEDICINE = 7;
const TYRES = 8, PHONES = 9, SCREENS = 10, PRODUCE = 11, CLINIC = 12, FURNITURE = 13, FLOWERS = 14, GLASSES = 15;
const GRILL = 16, OUTDOOR = 17, MEAT = 18;

const ROOM = {
  grocer: GOODS, hardware: GOODS, stationery: GOODS, toys: GOODS, greengrocer: PRODUCE, florist: FLOWERS, tyre: TYRES,
  barber: SALON, hairdresser: SALON,
  bakery: FOOD, butcher: MEAT, patisserie: FOOD, kebab: GRILL, pide: GRILL,
  tea: TEA, cafe: TEA,
  internet: SCREENS, electronics: SCREENS, phone: PHONES,
  estate: OFFICE, driving: OFFICE, insurance: OFFICE, bank: OFFICE, lawyer: OFFICE, dentist: CLINIC, furniture: FURNITURE,
  clothes: CLOTHES, tailor: CLOTHES, sports: OUTDOOR, drycleaner: CLOTHES,
  pharmacy: MEDICINE, optician: GLASSES,
};

/**
 * A cell's second byte: bits 1-3 the kind of room, 4-7 which bay of how many: the pairs of one, two and three bays in
 * turn, and the same six again for the kinds from 8 on. The four numbers left over there hold, together with the kind's
 * three bits, the kinds from 16 on: six bays for each.
 */
export const roomBits = (type, bay, bays) => {
  const kind = ROOM[type] ?? GOODS;
  const pair = (bays * (bays - 1)) / 2 + bay;
  if (kind > 15) {
    const n = (kind - 16) * 6 + pair;
    return ((n & 7) << 1) | ((12 + (n >> 3)) << 4);
  }
  return ((kind & 7) << 1) | ((pair + (kind > 7 ? 6 : 0)) << 4);
};
/** The other way round: sets trade, within and units from bits. */
export const ROOM_BITS = /* glsl */ `
  float pair = float((bits >> 4) & 15), more = step(5.5, pair); pair -= 6. * more;
  trade = float((bits >> 1) & 7) + 8. * more;
  if (pair > 5.5) { float n = (pair - 6.) * 8. + trade - 8.; trade = 16. + floor(n / 6.); pair = mod(n, 6.); }
  units = pair < .5 ? 1. : pair < 2.5 ? 2. : 3.; within = pair - units * (units - 1.) * .5;`;

/** What a workshop has on its floor; 0 leaves it to chance. */
export const WORKS = { car: 1, machine: 2, goods: 3, boards: 4 };

export const STORE = /* glsl */ `
/** Where a ray enters the box from a to b, 1e3 if it misses; n is the axis it comes in by. */
float hitBox(vec3 p, vec3 d, vec3 a, vec3 b, out int n){
  vec3 v = 1. / (d + vec3(1e-4) * (step(0., d) * 2. - 1.)), t0 = (a - p) * v, t1 = (b - p) * v, lo = min(t0, t1), hi = max(t0, t1);
  float t = max(lo.x, max(lo.y, lo.z)); n = t == lo.x ? 0 : t == lo.y ? 1 : 2;
  return t > 0. && t < min(hi.x, min(hi.y, hi.z)) ? t : 1e3;
}
/** A workshop behind its raised shutter: tools along the walls, and on the floor what kind (WORKS) says. */
vec3 workshop(vec3 p, vec3 d, vec3 size, float h, float kind, out float lampy){
  vec3 inv = 1. / (abs(d) + 1e-4); lampy = 0.;
  vec3 far3 = vec3(d.x > 0. ? size.x - p.x : p.x, d.y > 0. ? size.y - p.y : p.y, size.z) * inv;
  float t = min(far3.x, min(far3.y, far3.z)); vec3 q = p + d * t, c;
  if (t == far3.y) {
    if (d.y > 0.) { c = vec3(.4, .4, .38); vec2 f = vec2(abs(q.x - size.x * .5), abs(fract(q.z / 2.4) - .5)); lampy = step(f.x, .75) * step(f.y, .03); }
    else c = vec3(.27, .265, .25) * mix(.35, 1.05, smoothstep(.28, .6, bcNoise(q.xz * 1.3 + h * 40.)));
  } else {
    float a = t == far3.x ? q.z + 9. : q.x, y = q.y, i = floor(a / 1.5), f = fract(a / 1.5) * 1.5, g = bcHash(vec2(i, h * 47.));
    c = y < 1.4 ? (h < .4 ? vec3(.16, .26, .33) : h < .7 ? vec3(.2, .3, .22) : vec3(.36, .34, .3)) : vec3(.6, .58, .52);
    c *= mix(.6, 1., bcNoise(vec2(a, y) * 1.7 + h * 9.));
    if (g < .3) { // tool board over a bench
      if (y > 1.15 && y < 2.15 && f > .1 && f < 1.4) {
        vec2 s = vec2(f / .13, (y - 1.15) / .33), e = abs(fract(s) - .5); float u = bcHash(floor(s) + g * 70.);
        c = e.x < .1 + .22 * step(.7, u) && e.y < .15 + .3 * u ? vec3(.62, .62, .6) : vec3(.1, .2, .32);
      } else if (y < .92) c = y > .84 ? vec3(.36, .25, .15) : f < .12 || f > 1.38 ? vec3(.2) : vec3(.07);
    } else if (g < .52) { // red roller cabinet, cans on it
      if (f > .3 && f < 1.1 && y < 1.02) c = y < .12 ? vec3(.04) : fract((y - .12) / .15) < .1 ? vec3(.12, .02, .01) : vec3(.52, .05, .03);
      else if (f > .4 && f < 1. && y < 1.27 && fract(f / .15) < .8) c = mix(vec3(.6, .45, .05), vec3(.1, .2, .45), step(.5, bcHash(vec2(floor(f / .15), i))));
    } else if (g < .8 && y < 2.3) { // shelves with parts
      vec2 s = vec2(a / .24, y / .57); float u = bcHash(floor(s) + h * 21.), v = fract(s.y);
      c = v < .07 || f < .05 ? vec3(.28, .3, .34) : v < .25 + .6 * u && fract(s.x) > .08 ? (u < .4 ? vec3(.38, .27, .16) : u < .7 ? vec3(.2, .2, .21) : u < .85 ? vec3(.1, .24, .5) : vec3(.5, .13, .05)) : vec3(.07);
    }
  }
  if (kind < .5) kind = h < .78 ? 1. : 3.; else if (kind < 1.5) h *= .78;
  if (kind > 3.5) { // long stock on trestles, sheets leaning behind it
    int n, m; vec3 dye = h < .35 ? vec3(.5, .36, .2) : h < .7 ? vec3(.62, .63, .64) : vec3(.7, .69, .65);
    float t1 = hitBox(p, d, vec3(.6, .5, 2.7), vec3(size.x - .9, .85 + h * .7, 3.7), n), t2 = hitBox(p, d, vec3(1.2, 0., 5.6), vec3(3.6, 2.2, 5.9), m);
    float t3 = (3. - p.z) / d.z; vec3 q3 = p + d * t3;
    if (t2 < t) { t = t2; q = p + d * t; c = dye * (.75 + .15 * bcHash(vec2(floor(q.x / .8), h * 9.))) * (fract(q.x / .8) < .03 ? .4 : 1.); }
    if (t3 < t && q3.y < .5 && abs(abs(q3.x - size.x * .5) - size.x * .28) < .05) { t = t3; q = q3; c = vec3(.1, .16, .3); }
    if (t1 < t) { t = t1; q = p + d * t; float v = q.y / .09; c = dye * (n == 1 ? 1. : fract(v) < .16 ? .3 : .7 + .35 * bcHash(vec2(floor(v), n == 0 ? 3. : floor(q.x / 1.7)))); }
  } else if (kind > 1.5 && kind < 2.5) { // a machine tool, its door with a window, the panel beside it
    int n, m; vec3 dye = h < .4 ? vec3(.2, .33, .27) : h < .7 ? vec3(.6, .6, .56) : vec3(.16, .26, .4);
    float t1 = hitBox(p, d, vec3(.9, 0., 2.6), vec3(3.4, 1.9, 4.3), n), t2 = hitBox(p, d, vec3(3.5, .8, 2.5), vec3(3.95, 1.75, 2.75), m);
    if (t1 < t) {
      t = t1; q = p + d * t; vec2 e = q.xy - vec2(1.95, 1.2);
      c = dye * (n == 1 ? 1.1 : n == 0 ? .65 : .9) * (q.y < .3 ? .4 : 1.);
      if (n == 2) {
        if (abs(e.x) < .62 && abs(e.y) < .42) c = abs(e.x) > .57 || abs(e.y) > .37 ? vec3(.08) : vec3(.05, .07, .07) + vec3(.16, .15, .1) * smoothstep(.4, 0., length(e - vec2(.1, .1)));
        else if (abs(e.x - .72) < .025 && abs(e.y) < .2) c = vec3(.55);
        else if (q.y > 1.72) c = vec3(.75, .5, .04);
      }
    }
    if (t2 < t) { t = t2; q = p + d * t; c = m == 2 && q.y > 1.4 && q.y < 1.68 && abs(q.x - 3.72) < .16 ? vec3(.1, .3, .4) : m == 2 && length(q.xy - vec2(3.72, 1.)) < .05 ? vec3(.6, .03, .02) : vec3(.42, .42, .4); }
  } else if (kind < 1.5) { // the car, its tail to the street
    float up = h < .3 ? 1.45 : 0., x = size.x * .5 + (h - .4) * .9; int n, m;
    vec3 paint = h < .12 ? vec3(.62) : h < .3 ? vec3(.07, .13, .28) : h < .45 ? vec3(.42, .04, .03) : h < .6 ? vec3(.3, .32, .33) : vec3(.66, .65, .6);
    float t1 = hitBox(p, d, vec3(x - .86, .3 + up, 2.1), vec3(x + .86, .95 + up, 6.2), n), t2 = hitBox(p, d, vec3(x - .72, .95 + up, 2.5), vec3(x + .72, 1.45 + up, 4.9), m);
    if (min(t1, t2) < t) {
      bool cab = t2 < t1; t = min(t1, t2); q = p + d * t; int s = cab ? m : n; vec2 e = vec2(abs(q.x - x), q.y - up);
      c = paint * (s == 1 ? (d.y > 0. ? .15 : 1.15) : s == 0 ? .7 : .9);
      if (cab && s != 1 && e.y > 1.02 && e.y < 1.39 && (s == 0 ? abs(q.z - 3.7) < 1. && abs(q.z - 3.7) > .04 : e.x < .62)) c = vec3(.035, .045, .05);
      if (!cab && s == 2) {
        if (e.x > .62 && e.x < .82 && e.y > .68 && e.y < .88) c = vec3(.5, .03, .02);
        else if (e.x < .26 && abs(e.y - .62) < .06) c = vec3(.75);
        else if (e.y < .45) c = vec3(.06);
      }
      if (!cab && s == 0 && min(length(vec2(q.z - 2.95, e.y - .32)), length(vec2(q.z - 5.4, e.y - .32))) < .33) c = vec3(.04);
    } else { // its tyres
      float t3 = (2.12 - p.z) / d.z; vec3 q3 = p + d * t3; vec2 e = vec2(abs(q3.x - x), q3.y - up);
      if (t3 < t && e.x > .6 && e.x < .82 && e.y > .02 && e.y < .32) { c = vec3(.035); q = q3; t = t3; }
    }
    if (up > 0.) { // the posts of the lift
      float t4 = (3.6 - p.z) / d.z; vec3 q4 = p + d * t4;
      if (t4 < t && abs(abs(q4.x - x) - 1.12) < .09 && q4.y < 3.) { c = vec3(.55, .38, .03); q = q4; }
    }
  } else { // sacks and boards on pallets
    int n; float t1 = hitBox(p, d, vec3(.7, 0., 2.6), vec3(2.6, .7 + h, 4.), n);
    if (t1 < t) {
      q = p + d * t1; float v = fract(q.y / .19);
      c = q.y < .13 ? vec3(.3, .2, .11) : n == 1 ? vec3(.5, .42, .3) : vec3(.48, .38, .25) * (v < .12 ? .35 : .8 + .3 * bcHash(vec2(floor(q.y / .19), floor((q.x + q.z) / .6))));
    }
  }
  return c * mix(1.1, .5, clamp(q.z / size.z, 0., 1.));
}
/** Trades that show their goods in a way of their own; c is the bare wall. */
vec3 tradeWall(float k, float a, float y, float h, vec3 c){
  if (k < 8.5) { // tyres standing in racks
    vec2 s = vec2(a / .72, y / .72), i = floor(s), f = fract(s); float r = length(f - vec2(.5, .49));
    if (y < 2.16) {
      c = vec3(.13, .13, .14);
      if (f.y > .96 || f.y < .025) c = vec3(.5, .16, .05);
      else if (r < .46 && bcHash(i + h * 9.) > .08) c = r > .27 ? vec3(.035) + .035 * step(.5, fract(r * 14.)) : r > .24 ? vec3(.3) : vec3(.07);
    }
  } else if (k < 9.5) { // telephones on lit panels, posters over them
    c = vec3(.72, .73, .74); vec2 s = vec2(a / .17, y / .3), i = floor(s), f = abs(fract(s) - .5); float g = bcHash(i + h * 23.);
    if (y > .9 && y < 1.8 && f.x < .22 && f.y < .36 && g > .15) c = f.x < .18 && f.y < .31 ? (g < .5 ? vec3(.06, .09, .16) : g < .75 ? vec3(.12, .36, .62) : vec3(.6, .3, .22)) : vec3(.03);
    else if (y > 1.95 && y < 2.65 && abs(fract(a / 1.5) - .5) < .4) c = mix(vec3(.75, .1, .08), vec3(.06, .22, .55), step(.5, bcHash(vec2(floor(a / 1.5), h * 41.))));
    else if (y < .8) c = vec3(.3, .31, .33);
  } else if (k < 10.5) { // screens in a row, half of them on
    c = vec3(.2, .22, .27); float i = floor(a / .8), f = abs(fract(a / .8) - .5) * .8, g = bcHash(vec2(i, floor(y / .95) + h * 19.)), v = fract(y / .95) * .95;
    if (y > .8 && y < 1.9 && f < .31 && v > .2 && v < .58) c = f < .29 && v > .22 && v < .56 ? (g < .2 ? vec3(.02) : mix(vec3(.1, .4, .85), vec3(.25, .7, .45), step(.6, g)) * (.6 + .9 * bcNoise(vec2(a, y) * 9. + g * 60.))) : vec3(.015);
    else if (y > .7 && y < .76) c = vec3(.4, .3, .2);
    else if (y < .7 && f > .37) c = vec3(.1);
  } else if (k < 11.5) { // fruit and vegetables heaped in crates
    if (y < 1.7) {
      vec2 s = vec2(a / .5, y / .42), i = floor(s), f = fract(s); float g = bcHash(i + h * 37.);
      vec3 item = g < .2 ? vec3(.62, .07, .03) : g < .38 ? vec3(.75, .32, .03) : g < .5 ? vec3(.7, .6, .08) : g < .72 ? vec3(.12, .32, .05) : g < .84 ? vec3(.2, .05, .16) : vec3(.38, .24, .1);
      vec2 q = fract(vec2(a / .085 + .5 * mod(floor(y / .075), 2.), y / .075)) - .5;
      c = f.y < .36 ? vec3(.42, .28, .14) * mix(1., .55, step(.28, abs(f.y - .18) * 2.4)) : f.y < .92 ? item * (1.15 - 1.5 * dot(q, q)) : vec3(.08, .06, .04);
      if (f.x < .03) c = vec3(.25, .16, .08);
    }
  } else if (k < 12.5) { // a practice: white, a coloured band, cupboards, a diploma
    c = vec3(.74, .77, .77); if (abs(y - 1.05) < .05) c = vec3(.1, .45, .47);
    float i = floor(a / 1.3), f = abs(fract(a / 1.3) - .5), g = bcHash(vec2(i, h * 11.));
    if (g < .45 && y < .95) c = f > .485 || abs(fract(y / .32) - .5) > .47 ? vec3(.4) : vec3(.66, .69, .7);
    if (g > .4 && f < .22 && abs(y - 1.75) < .26) c = f < .2 && abs(y - 1.75) < .235 ? mix(vec3(.75, .74, .66), vec3(.35, .5, .6), step(.72, g)) : vec3(.2, .13, .07);
  } else if (k < 13.5) { // sofas, pictures, standing lamps
    float w = 2.4, i = floor(a / w), f = abs(fract(a / w) - .5) * w, g = bcHash(vec2(i, h * 29.)); vec3 cloth = g < .35 ? vec3(.36, .33, .29) : g < .6 ? vec3(.09, .2, .22) : g < .8 ? vec3(.4, .16, .08) : vec3(.5, .47, .42);
    if (f < .95 && y > .1 && y < .88) { bool arm = f > .78; if (!arm || y < .64) c = cloth * (y < .44 ? .75 : 1.) * (fract(f / .4) < .04 && !arm ? .6 : 1.); }
    else if (f > 1.06 && y > 1.3 && y < 1.62) c = vec3(1.1, .9, .6);
    else if (f > 1.17 && y < 1.3) c = vec3(.1, .08, .06);
    else if (f < .5 && abs(y - 1.6) < .32) c = f < .47 && abs(y - 1.6) < .29 ? mix(vec3(.5, .42, .3), vec3(.2, .3, .36), bcNoise(vec2(a, y) * 3. + g * 30.)) : vec3(.08);
  } else if (k < 14.5) { // bunches in buckets on steps
    if (y < 1.9) {
      vec2 s = vec2(a / .27, y / .62), i = floor(s), f = fract(s); float g = bcHash(i + h * 13.), b = bcHash(floor(vec2(a, y) / .05) + g * 7.);
      vec3 petal = g < .3 ? vec3(.6, .03, .05) : g < .5 ? vec3(.75, .3, .4) : g < .68 ? vec3(.78, .74, .62) : g < .84 ? vec3(.75, .5, .05) : vec3(.36, .14, .5);
      if (f.y < .36) c = abs(f.x - .5) < .3 ? vec3(.3, .33, .34) : vec3(.12, .13, .1);
      else c = length((f - vec2(.5, .68)) * vec2(1., 1.5)) < .46 ? mix(vec3(.07, .2, .05), petal, step(.42, b)) : vec3(.1, .13, .08);
    }
  } else { // spectacles on lit shelves
    c = vec3(.7, .7, .69); vec2 s = vec2(a / .19, y / .21), i = floor(s), f = fract(s) - .5;
    if (y > .84 && y < 2.1) {
      c = vec3(.82, .83, .84); if (f.y < -.42) c = vec3(.5);
      float r = length(vec2(abs(f.x) * .19 - .036, f.y * .21) * vec2(.9, 1.2)), g = bcHash(i + h * 51.);
      if (r < .032) c = r > .024 || g > .6 ? vec3(.04, .035, .04) : vec3(.6, .64, .66);
    } else if (y < .8) c = vec3(.45, .43, .4);
  }
  return c;
}
/** Garments side by side on a rail, their shoulders at y = 0; x runs along it, w is the width of one. */
vec4 garment(float x, float y, float w, float h){
  float i = floor(x / w), f = abs(fract(x / w) - .5) * 2., g = bcHash(vec2(i, h)), hem = -.55 - .4 * bcHash(vec2(floor(i / 4.), h + 3.));
  vec3 cloth = g < .2 ? vec3(.07, .08, .12) : g < .38 ? vec3(.55, .52, .47) : g < .5 ? vec3(.36, .1, .1) : g < .66 ? vec3(.16, .24, .36) : g < .8 ? vec3(.42, .33, .22) : g < .9 ? vec3(.13, .2, .13) : vec3(.6, .42, .45);
  float in_ = step(y, -.02 - .1 * f * f) * step(hem, y) * step(f, .97);
  float fold = f > .7 ? .62 : .82 + .18 * sin(f * 9. + g * 6.); // the sleeve hangs in the shade
  if (f < .05 && g > .45) fold *= .6; // buttons or a zip
  return vec4(cloth * fold, in_);
}
/** The kinds from 16 on: a grill room, outdoor gear, a butcher's. */
vec3 lateWall(float k, float a, float y, float h, vec3 c){
  if (k < 16.5) { // brick and copper-coloured boards with pictures of the dishes
    vec2 b = vec2(a / .24 + .5 * mod(floor(y / .075), 2.), y / .075), f = abs(fract(b) - .5);
    c = vec3(.34, .15, .09) * (.75 + .5 * bcHash(floor(b) + h)) * mix(1., .55, step(.44, max(f.x * .97, f.y * .9)));
    if (y > 2.05 && y < 2.7) {
      vec2 s = vec2(a / .62, (y - 2.375) / .65), q = abs(fract(vec2(s.x, .5)) - .5); float g = bcHash(vec2(floor(s.x), h * 5.));
      if (q.x < .46) { float r = length(vec2((fract(s.x) - .5) * .62, y - 2.4)); c = r < .2 ? (r > .17 ? vec3(.75) : mix(vec3(.4, .13, .05), g < .5 ? vec3(.16, .3, .06) : vec3(.72, .55, .3), step(.55, bcNoise(vec2(a, y) * 22.)))) : vec3(.12, .03, .02); }
      else c = vec3(.45, .22, .08);
    }
  } else if (k < 17.5) {
    float i = floor(a / 1.5), f = fract(a / 1.5) * 1.5, g = bcHash(vec2(i, h * 43.));
    c = vec3(.5, .42, .31) * (.86 + .2 * bcNoise(vec2(a * .7, y * 9.))); // boarding
    if (y < .92) { // boots over their boxes
      vec2 s = vec2(a / .34, y / .46), e = fract(s); float b = bcHash(floor(s) + h * 7.);
      vec3 hide = b < .4 ? vec3(.24, .14, .07) : b < .7 ? vec3(.07, .07, .07) : vec3(.2, .22, .12);
      c = e.y < .07 ? vec3(.3, .21, .13) : vec3(.12, .1, .08);
      if (y < .46) { if (e.y > .07 && e.y < .75 && e.x > .04) c = b < .5 ? vec3(.5, .34, .12) : vec3(.14, .24, .17); }
      else if (abs(e.x - .5) < .4 && e.y > .07 && e.y < (e.x < .5 ? .82 : .42)) c = e.y < .14 ? vec3(.02) : hide * (.7 + .6 * e.x);
    } else if (y < 2.3) {
      if (g < .36) { // fishing rods in a rack, their reels in a row
        float r = abs(fract(f / .125) - .5) * .125, u = bcHash(vec2(floor(f / .125), i));
        if (abs(y - 1.) < .03 || abs(y - 1.95) < .025) c = vec3(.2, .12, .06);
        if (r < .009 && y < 2.05 + .25 * u) c = u < .5 ? vec3(.03) : vec3(.32, .06, .03);
        if (length(vec2(r, y - 1.2 - .06 * u)) < .036) c = vec3(.6, .6, .58);
      } else if (g < .7) { // rucksacks on hooks
        vec2 s = vec2(f / .5, (y - .92) / .69), e = abs(fract(s) - .5); float b = bcHash(floor(s) + i * 3.);
        vec3 sack = b < .25 ? vec3(.55, .2, .03) : b < .5 ? vec3(.07, .16, .3) : b < .75 ? vec3(.2, .24, .11) : vec3(.1, .1, .11);
        float up = fract(s.y);
        if (length(max(vec2(e.x, abs(up - .47)) - vec2(.24, .3), 0.)) < .11) c = sack * (up < .42 && e.x < .24 ? (up > .38 ? .45 : 1.2) : up > .68 ? .75 : 1.) * (abs(e.x - .16) < .02 ? .5 : 1.);
      } else { // weatherproof jackets
        if (abs(y - 2.12) < .012) c = vec3(.6);
        vec4 q = garment(f, y - 2.1, .3, h + i); if (q.w > .5) c = mix(q.rgb, vec3(.17, .22, .1), .5);
      }
    }
  } else { // white tiles; halves of lamb on a steel rail
    vec2 f = abs(fract(vec2(a, y) / .2) - .5); c = vec3(.74, .74, .72) * mix(1., .84, step(.46, max(f.x, f.y)));
    if (abs(y - 2.28) < .02) c = vec3(.5);
    float i = floor(a / .46), g = bcHash(vec2(i, h * 17.)), x = (fract(a / .46) - .5) * .46;
    if (g > .22 && y < 2.28 && y > 1.12) {
      float w = .06 + .07 * sin(clamp((2.2 - y) / 1.05, 0., 1.) * 3.14) + .035 * step(y, 1.9) * step(1.35, y);
      if (y > 2.18) { if (abs(x) < .008) c = vec3(.45); }
      else if (abs(x) < w) c = mix(vec3(.5, .17, .13), vec3(.66, .43, .36), smoothstep(.2, .85, bcNoise(vec2(a * 60., y * 9.)))) * (1. - .5 * abs(x) / w);
    }
  }
  return c;
}
/** The back or side wall of a shop of kind k: a along it, y above the floor, h a number of the shop's own. */
vec3 storeWall(float k, float a, float y, float h){
  vec3 c = mix(vec3(.66, .63, .57), vec3(.58, .62, .62), step(.5, h));
  if (k > 15.5) return lateWall(k, a, y, h, c);
  if (k > 7.5) return tradeWall(k, a, y, h, c);
  if (k < 1.5 || k > 6.5) { if (y <= 2.15) { // goods on shelves, in blocks of one kind; small white boxes at the chemist's
    bool med = k > 6.5; vec2 s = vec2(a / (med ? .09 : .115), y / (med ? .29 : .37)), i = floor(s), f = fract(s);
    float g = bcHash(vec2(floor(i.x / 4.), i.y) + h * 91.), r = bcHash(i + h * 17.); vec3 item;
    if (med) item = g < .55 ? vec3(.72, .74, .72) : g < .7 ? vec3(.3, .5, .47) : g < .82 ? vec3(.6, .36, .3) : vec3(.42, .53, .66);
    else item = g < .16 ? vec3(.4, .09, .06) : g < .34 ? vec3(.52, .4, .2) : g < .46 ? vec3(.1, .19, .33) : g < .58 ? vec3(.16, .27, .13) : g < .8 ? vec3(.55, .52, .45) : vec3(.3, .2, .13);
    item = mix(item, vec3(.68, .66, .6), step(abs(f.y - .34), .09) * .55) * (.62 + .45 * r);
    float full = step(.07, f.x) * step(.1, f.y) * step(f.y, .62 + .22 * g) * step(.06, r);
    vec3 back = med ? vec3(.6, .62, .62) : vec3(.2, .18, .15);
    c = mix(mix(back, back * 1.4, step(f.y, .1)), item, full);
  } } else if (k < 2.5) { // mirrors with lamps between them, a shelf and a chair before each
    float f = abs(fract(a / 1.35) - .5) * 1.35; c = mix(c, vec3(.74, .7, .66), .6);
    if (y > .95 && y < 2.05 && f < .42) c = mix(vec3(.4, .44, .47), vec3(.62, .66, .68), smoothstep(.95, 2.05, y));
    if (f < .5 && y > .84 && y < .92) c = vec3(.75);
    if (f < .27 && ((y > .36 && y < .5) || (y > .5 && y < 1.02 && f < .22))) c = vec3(.05, .04, .045);
    if (f > .47 && f < .52 && y > .95 && y < 2.05) c = vec3(.95, .86, .7);
  } else if (k < 3.5) { // white tiles, a menu above
    vec2 f = abs(fract(vec2(a, y) / .2) - .5); c = vec3(.7, .69, .65) * mix(1., .82, step(.46, max(f.x, f.y)));
    if (y > 2.05 && y < 2.75) {
      float m = fract(a / 1.1), line = step(.62, fract(y / .11)) * step(.2, m) * step(m, .45 + .35 * bcHash(vec2(floor(y / .11), h)));
      c = m > .05 && m < .95 ? vec3(.09, .07, .06) + vec3(.5, .42, .28) * line : vec3(.3, .2, .12);
    }
  } else if (k < 4.5) { // panelling and framed pictures
    c = y < 1.15 ? vec3(.26, .15, .08) * mix(1., .7, step(.93, fract(a / .14))) : vec3(.62, .5, .36);
    vec2 f = abs(vec2(fract(a / 1.5) - .5, y - 1.75)); float g = bcHash(vec2(floor(a / 1.5), h * 9.));
    if (f.x < .2 && f.y < .3) c = f.x < .17 && f.y < .26 ? mix(vec3(.3, .34, .3), vec3(.5, .42, .3), g) : vec3(.12, .07, .04);
  } else if (k < 5.5) { // folders in cupboards, posters
    float f = fract(a / 1.6), g = bcHash(vec2(floor(a / 1.6), h * 31.));
    if (g < .4 && y < 2.) {
      vec2 s = vec2(a / .065, y / .4); float b = bcHash(floor(s) + 3.), v = fract(s.y);
      c = v < .1 ? vec3(.35, .25, .17) : v < .82 && b > .15 ? mix(vec3(.1, .13, .2), vec3(.5, .5, .48), step(.6, b)) : vec3(.16, .12, .09);
    } else if (g < .8 && y > 1.2 && y < 2.1 && abs(f - .5) < .24)
      c = abs(f - .5) < .225 && y > 1.22 && y < 2.08 ? mix(vec3(.75, .74, .7), vec3(.25, .4, .52), step(.5, bcNoise(vec2(a, y) * 4. + g * 40.)) * .7) : vec3(.15);
  } else { // two rows of garments on rails
  float row = step(1.2, y), yy = y - row * 1.2 - 1.03;
  if (abs(yy) < .013) c = vec3(.55);
  // Some hang with their shoulder to the room, a few of the upper ones face it.
  float face = row * step(.5, bcHash(vec2(floor(a / 1.44), h * 7.)));
  vec4 q = garment(a, yy, face > .5 ? .48 : .12, row + h * 13.); if (q.w > .5) c = q.rgb;
  }
  return c;
}
/** The whole shop behind its windows: walls, floor, ceiling lamps, and a counter or tables standing in the room. */
vec3 store(vec3 p, vec3 d, vec3 size, float k, float h, out float lampy){
  vec3 inv = 1. / (abs(d) + 1e-4);
  vec3 far3 = vec3(d.x > 0. ? size.x - p.x : p.x, d.y > 0. ? size.y - p.y : p.y, size.z) * inv;
  float t = min(far3.x, min(far3.y, far3.z)); vec3 q = p + d * t, c; lampy = 0.;
  bool grill = k > 15.5 && k < 16.5, meat = k > 17.5, food = grill || meat || (k > 2.5 && k < 3.5), tea = k > 3.5 && k < 4.5;
  if (t == far3.y) {
    if (d.y > 0.) { c = vec3(.72); vec2 f = abs(fract(vec2(q.x / 1.6, q.z / 1.4)) - .5); lampy = step(f.x, .36) * step(f.y, .05); }
    else { vec2 f = abs(fract(q.xz / .6) - .5); c = (tea ? vec3(.3, .2, .13) : vec3(.52, .5, .46)) * mix(1., .8, step(.485, max(f.x, f.y))); }
  } else c = storeWall(k, t == far3.x ? q.z + 7. : q.x, q.y, h);
  float zc = tea ? 1.5 : food ? 1.9 : 2.7, high = food ? 1.25 : .98, t2 = zc / d.z; vec3 q2 = p + d * t2;
  if (k > 12.5 && k < 13.5) t2 = 0.; // a furniture shop's floor is full enough
  else if (tea) {
    float f = fract(q2.x / .95), y = q2.y;
    bool chair = f < .42 && (abs(y - .45) < .03 || (y > .74 && y < .88) || (y > .46 && y < .88 && fract(f * 12.) < .4));
    bool table = f > .5 && f < .98 && abs(y - .74) < .025;
    bool leg = y < .75 && (abs(f - .03) < .03 || abs(f - .39) < .03 || abs(f - .74) < .025);
    if (t2 < t && (chair || table || leg)) { c = vec3(.2, .11, .055); q = q2; }
  } else {
    float x0 = food ? .2 : h < .5 ? .3 : size.x * .45, x1 = food ? size.x - .9 : h < .5 ? size.x * .62 : size.x - .3;
    float t3 = (p.y - high) / max(-d.y, 1e-3); vec3 q3 = p + d * t3;
    if (d.y < 0. && t3 < t && q3.z > zc && q3.z < zc + .6 && q3.x > x0 && q3.x < x1) { c = vec3(.6, .57, .52); q = q3; }
    if (t2 < t && q2.y < high && q2.x > x0 && q2.x < x1) {
      q = q2; c = k > 4.5 && k < 5.5 ? vec3(.34, .23, .15) : mix(vec3(.5, .48, .45), vec3(.3, .2, .14), step(.6, h));
      if (food && q2.y > .5) { // trays behind glass
        vec2 s = vec2(q2.x / .16, (q2.y - .5) / .36), f = fract(s) - vec2(.5, .3);
        float g = bcHash(floor(s) + h * 5.), tray = bcHash(vec2(floor(s.x / 3.), floor(s.y)) + h);
        c = mix(vec3(.55, .54, .5), mix(vec3(.5, .27, .1), vec3(.62, .46, .24), tray) * (.7 + .5 * g), step(length(f * vec2(.9, 1.3)), .42));
        if (grill) { // skewers side by side: meat, pepper, tomato
          float lean = (q2.x + (q2.y - .85) * .14) / .15, i = floor(lean), u = bcHash(vec2(floor(i / 4.), h)); vec2 e = vec2((fract(lean) - .5) * .15, (q2.y - .7) / .07 + .3 * bcHash(vec2(i, h)));
          float v = bcHash(vec2(i, floor(e.y))), n = bcNoise(q2.xy * 60.), r = length(vec2(e.x / .03, (fract(e.y) - .5) * 1.9)); bool minced = u < .4;
          c = vec3(.2, .205, .21) * (.8 + .4 * smoothstep(.5, 1.2, q2.y));
          if (q2.y > .7 && q2.y < 1.17 && (minced ? abs(e.x) < .024 + .003 * sin(q2.y * 90.) : r < 1.))
            c = (minced ? vec3(.36, .13, .07) : v < .6 ? vec3(.45, .12, .07) : v < .8 ? vec3(.13, .26, .06) : vec3(.6, .13, .05)) * (.75 + .5 * n) * (1.1 - .5 * abs(e.x) / .03);
          else if (abs(e.x) < (q2.y < .66 ? .009 : .004) && q2.y > .54 && q2.y < 1.2) c = vec3(.72);
        } else if (meat) { // cuts and mince in steel trays, parsley between them
          vec2 e = vec2(q2.x / .42, (q2.y - .5) / .36), i = floor(e); float u = bcHash(i + h * 3.), n = bcNoise(q2.xy * vec2(30., 44.) + u * 40.);
          c = u < .35 ? vec3(.5, .1, .08) * (.7 + .6 * n) : u < .7 ? mix(vec3(.42, .06, .05), vec3(.72, .5, .44), smoothstep(.55, .7, n)) : mix(vec3(.55, .2, .14), vec3(.7, .56, .46), n);
          if (fract(e.x) < .1) c = vec3(.09, .24, .05) * (.6 + .8 * n);
        }
        if (!grill) c = mix(c, vec3(.7), step(abs(fract(s.y) - .04), .04)); lampy = .12;
      }
    }
  }
  if (grill) { // behind the counter: the charcoal under a copper hood
    float m = size.x * .5, w = min(size.x * .36, 1.3); int n1, n2; float T = dot(q - p, d) / dot(d, d);
    float t4 = hitBox(p, d, vec3(m - w, 1.72, 3.5), vec3(m + w, 2.5, 4.7), n1), t5 = hitBox(p, d, vec3(m - w, .2, 3.6), vec3(m + w, 1.42, 4.6), n2);
    if (min(t4, t5) < T) {
      bool hood = t4 < t5; q = p + d * min(t4, t5);
      if (hood) c = vec3(.5, .24, .1) * (.8 + .35 * bcNoise(vec2(q.x * 2., q.y * 14.))) * (q.y < 1.77 || q.y > 2.45 ? 1.5 : 1.) * (n1 == 1 ? .25 : 1.);
      else if (n2 == 1 || q.y > 1.3) { float e = bcNoise(q.xz * 24.); c = mix(vec3(.05, .04, .04), vec3(1.5, .42, .06), smoothstep(.45, .75, e)); lampy = .25 * smoothstep(.45, .75, e); if (fract(q.x / .11) < .3) c = vec3(.33, .13, .07); }
      else c = vec3(.4, .41, .42);
    }
  }
  return c * mix(1.05, .6, clamp(q.z / size.z, 0., 1.));
}`;
