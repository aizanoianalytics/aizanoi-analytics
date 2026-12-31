/** The dog that stays: names and numbers only, so tests can read them without a street. */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Names by coat: dark, brown, light. */
export const DOGS = [['Karabaş', 'Zeytin', 'Duman'], ['Çomar', 'Fındık', 'Tarçın'], ['Pamuk', 'Paşa', 'Simit']];
/** What he answers to. rgb 0 … 1. */
export function dogName([r, g, b], random = 0) {
  const light = r * 0.3 + g * 0.59 + b * 0.11;
  const list = DOGS[light < 0.36 ? 0 : light < 0.62 ? 1 : 2];
  return list[Math.min(list.length - 1, Math.floor(random * list.length))];
}
/** How fast he runs, `d` metres behind somebody who does `speed`: he catches up with a runner, not with a car. */
export const paceOf = (d, speed, called = false) => clamp(speed * 0.9 + (d - 1.6) * 0.8, 1.3, called ? 9 : 7.6);
/** Is this a moment for a scent? Only on a quiet walk. */
export const wants = ({ riding, speed, stars, busy }) => !riding && !stars && !busy && speed < 4;
