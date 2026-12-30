/** Rules for the mood of the light through the day. No imports, so that tests can run them. */
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * How golden the light is, 0..1. `h`: sine of the sun's height; afternoons turn gold well before the sun is down, mornings
 * stay clearer and cooler, and under a closed sky there is none of it.
 */
export function golden(h, afternoon, cloud = 0) {
  const low = afternoon ? smooth(0.62, 0.16, h) : smooth(0.4, 0.06, h) * 0.6;
  return low * smooth(-0.1, 0.02, h) * (1 - 0.85 * smooth(0.55, 0.95, cloud));
}

/** Share of the flats with a light on, by the hour: supper time is the brightest, at four hardly anybody is up. */
const LIT = [[0, 0.2], [1.5, 0.09], [5, 0.07], [6.5, 0.26], [8, 0.2], [16, 0.16], [18.5, 0.42], [20, 0.62], [22, 0.6], [23, 0.4], [24, 0.2]];
export function litShare(hour) {
  const h = ((hour % 24) + 24) % 24;
  let i = 1;
  while (LIT[i][0] < h) i++;
  const [a, b] = [LIT[i - 1], LIT[i]];
  return a[1] + ((b[1] - a[1]) * (h - a[0])) / (b[0] - a[0]);
}

/** Exposure the eye settles at. A lit street at night should look like night: lamps bright, the space between them dark. */
export function exposureFor(night, cloud, gold) {
  const day = 0.78 + (0.98 - 0.78) * clamp(cloud);
  return (day + 0.05 * gold) * (1 - night) + 2.2 * night;
}

/** How much further the eye opens where no lamp stands: `lamp` 0..1 is the light on the ground around, wet asphalt swallows more. */
export const darkAdapted = (night, lamp, wet = 0) => 1 + clamp(night) * (1 - clamp(lamp * 5)) * (0.32 + 0.33 * clamp(wet));

/** Strength of a contact shadow: under a closed sky nothing else ties things to the ground, in the sun a little is enough. */
export const contact = (cloud, night) => 0.42 + 0.2 * clamp(cloud) + 0.1 * clamp(night);
