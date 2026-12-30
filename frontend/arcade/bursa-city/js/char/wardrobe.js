/**
 * What passers-by wear: the main colour of the upper and lower clothes of a body is found in its picture once, and each
 * person gets factors that turn it into another one. Shades and folds stay, skin, hair and shoes keep their colour.
 * Plain rules without imports, so that tests can run them. Colours are linear.
 */
const lin = (hex) => [16, 8, 0].map((s) => (((hex >> s) & 255) / 255) ** 2.2);

export const TOPS = {
  winter: [0x1b1c20, 0x26304a, 0x3a3c40, 0x5a2230, 0x3d4630, 0x5a4632, 0x7d6a52, 0x2c4a52, 0x8a8d90],
  mild: [0x26304a, 0x6b7f9a, 0x8c3a34, 0x4d6146, 0xb8a47e, 0x8a8d90, 0x3f6a72, 0xc9c4b8, 0x70506e, 0xb9793a],
  summer: [0xe4e2dc, 0x8fb2cf, 0xd8b9a8, 0xc9a24a, 0x6e9e86, 0xb0463c, 0x3d5f94, 0xd9d2b8, 0xa8b2ba, 0xc97f86],
  old: [0x3a3c40, 0x5c5548, 0x3d4630, 0x57606c, 0x8b8576, 0x4c3a34, 0x2c3650],
};
export const TROUSERS = [0x2a3850, 0x1d2126, 0x46566e, 0x5e5a50, 0x8a7d64, 0x33302e, 0x6c7f98];

/** Bodies whose clothes say what they do. */
const UNIFORM = /worker|police|guard|shop|^(kerem|defne|cengiz|nermin|rifat|baris|selma)$/;
export const plain = (model) => !UNIFORM.test(model);

/** Winter coats from November to March and in snow, light things on warm dry days. */
export function closet({ month, snow = 0, rain = 0, hour = 12 }, old = false) {
  if (old) return 'old';
  if (snow > 0.2 || month < 3 || month > 9) return 'winter';
  return month >= 5 && month <= 8 && rain < 0.15 && hour > 8 && hour < 20 ? 'summer' : 'mild';
}

const sum = (c) => c[0] + c[1] + c[2] + 0.02;
/** Close to the tone of skin: such cloth is left alone, or a face would change with the shirt. */
export function skinny(c) {
  const s = sum(c);
  return c[0] > 0.1 && Math.abs(c[0] / s - 0.52) + Math.abs(c[1] / s - 0.27) + Math.abs(c[2] / s - 0.17) < 0.16;
}

/** Factors from the colour in the picture to the wanted one, tamed so that dark cloth does not turn to noise. */
export function dye(key, want) {
  if (!key || skinny(key)) return [1, 1, 1];
  return want.map((w, i) => Math.min(3, Math.max(0.12, (w + 0.004) / (key[i] + 0.004))));
}

/** Clothes of one person: `keys` = {top, legs} of the body's picture. A third wear what the picture shows. */
export function dress(model, keys, season, random = Math.random) {
  const none = [1, 1, 1];
  if (!plain(model) || !keys) return { top: none, legs: none };
  const from = (list) => lin(list[Math.floor(random() * list.length)]);
  const top = random() < 0.3 ? none : dye(keys.top, from(TOPS[season] ?? TOPS.mild));
  const legs = random() < 0.45 ? none : dye(keys.legs, from(TROUSERS));
  return { top, legs };
}

/** The colour most of the samples [r, g, b, …] (linear) share. */
export function mainColour(samples) {
  const bins = new Map();
  for (let i = 0; i < samples.length; i += 3) {
    const [r, g, b] = [samples[i], samples[i + 1], samples[i + 2]];
    const s = r + g + b + 0.02;
    const id = `${Math.round((r / s) * 14)},${Math.round((g / s) * 14)},${Math.round(Math.log2(s) * 1.1)}`;
    const e = bins.get(id) ?? bins.set(id, [0, 0, 0, 0]).get(id);
    e[0] += r;
    e[1] += g;
    e[2] += b;
    e[3]++;
  }
  let best = null;
  for (const e of bins.values()) if (!best || e[3] > best[3]) best = e;
  return best && [best[0] / best[3], best[1] / best[3], best[2] / best[3]];
}

/** Girth −1 … 1: the young mostly slim, with the years a belly comes. */
export function girth(age, random = Math.random) {
  const middle = Math.min(0.45, Math.max(-0.35, (age - 34) * 0.018));
  return Math.min(1, Math.max(-1, middle + (random() + random() - 1) * 0.75));
}

/**
 * What somebody wears or carries besides: never more than two things. `can` lists what fits the body
 * (glasses, backpack, bag, beanie, cap).
 */
export function extras(model, { season = 'mild', sunny = false, age = 30 }, can, random = Math.random) {
  const out = [];
  const add = (what, share) => out.length < 2 && can.includes(what) && random() < share && out.push(what);
  const her = model[0] === 'f';
  add('beanie', season === 'winter' ? 0.4 : 0);
  if (!out.length && !her) add('cap', season === 'summer' ? 0.3 : 0.14);
  add('glasses', age > 55 ? 0.45 : sunny ? 0.3 : 0.13);
  if (her) add('bag', 0.6);
  else add('backpack', age < 35 ? 0.42 : 0.1);
  if (her && age < 30) add('backpack', 0.35);
  return out;
}
