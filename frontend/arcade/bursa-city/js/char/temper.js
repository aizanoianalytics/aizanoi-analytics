/**
 * What sort of person somebody is, from the number he was born with: how he answers a gesture, and what he does when it
 * bangs. Plain rules, so tests can read them without a street around them.
 *
 * That everybody has a temper of his own, the same every time, and that fright differs by it (one freezes, one runs, one
 * goes down, one helps) follows src/sim/panic.ts and crowd.ts of Tengs-Fan/gta7 (MIT) in idea; the rules here are our own.
 */
const frac = (v) => v - Math.floor(v);
/** 0 ... 1 from the number of a person; `k` for different questions. */
export const die = (uid, k = 0) => frac(Math.sin(uid * 12.9898 + k * 78.233 + 4.1) * 43758.5453);

/** warm: glad of everybody; shy: nods and hurries on; gruff: no time; joker: always a word; hot: looks for trouble. */
export function temperOf(uid, model = '') {
  const u = die(uid, 1);
  if (/old/.test(model)) return u < 0.46 ? 'warm' : u < 0.78 ? 'gruff' : 'joker';
  if (/young|hoodie|fan/.test(model)) return u < 0.3 ? 'warm' : u < 0.45 ? 'shy' : u < 0.58 ? 'gruff' : u < 0.86 ? 'joker' : model[0] === 'f' ? 'shy' : 'hot';
  return u < 0.38 ? 'warm' : u < 0.58 ? 'shy' : u < 0.76 ? 'gruff' : u < 0.92 ? 'joker' : model[0] === 'f' ? 'gruff' : 'hot';
}

/** What the player can say with his hands. clip: once; loop: until he moves; near: how far it is noticed (m). */
export const GESTURES = [
  { id: 'greet', name: 'Greet', clip: 'wave', near: 9 },
  { id: 'heart', name: 'Eyvallah', clip: 'heart', near: 8 },
  { id: 'clap', name: 'Clap', loop: 'idle_clap', near: 11 },
  { id: 'halay', name: 'Start a halay', loop: 'halay', near: 15 },
  { id: 'point', name: 'Point', clip: 'point', near: 12 },
  { id: 'whistle', name: 'Whistle', clip: 'whistle', near: 22 },
  { id: 'squat', name: 'Squat', loop: 'squat', near: 6 },
  { id: 'temper', name: 'What is it?!', clip: 'temper', near: 8 },
];

/**
 * How somebody answers. `mind`: what he thinks of the player, below 0 badly (streetlife.js opinion); `dice` 0 ... 1.
 * { clip: what he does, line: kind of words or null, mood: what he thinks of him afterwards, join, leave, fight }.
 */
export function answer(id, temper, mind = 0, dice = 0.5) {
  const angry = mind < -0.6;
  const kind = mind > 0.8;
  switch (id) {
    case 'greet':
      if (angry) return { clip: 'refuse', line: 'cold', mood: 0.3 };
      if (temper === 'gruff' && !kind) return dice < 0.5 ? { clip: 'yes', line: 'gruff', mood: 0 } : { clip: null, line: null, mood: 0 };
      if (temper === 'hot' && !kind) return { clip: 'temper', line: 'what', mood: 0 };
      if (temper === 'shy') return { clip: 'yes', line: null, mood: 0.2 };
      return { clip: dice < 0.6 ? 'wave' : 'heart', line: temper === 'joker' ? 'joke' : 'hello', mood: 0.4 };
    case 'heart':
      // One hand on the heart settles most things.
      return { clip: angry && dice < 0.35 ? 'refuse' : 'heart', line: angry ? (dice < 0.35 ? 'cold' : 'peace') : temper === 'gruff' || temper === 'shy' ? null : 'thanks', mood: angry ? 1.5 : 0.7 };
    case 'clap':
      if (temper === 'gruff' || angry) return { clip: null, line: dice < 0.4 ? 'why' : null, mood: 0 };
      return { clip: 'idle_clap', join: temper !== 'shy' || dice < 0.5, line: dice < 0.45 ? 'why' : null, mood: 0.1 };
    case 'halay':
      if (angry || (temper === 'gruff' && dice < 0.75) || (temper === 'hot' && dice < 0.4)) return { clip: null, line: dice < 0.4 ? 'nohalay' : null, mood: 0 };
      if (temper === 'shy' && dice < 0.6) return { clip: 'idle_clap', join: false, line: null, mood: 0.2 };
      return { clip: 'halay', join: true, line: dice < 0.5 ? 'halay' : null, mood: 0.5 };
    case 'point':
      return { clip: null, look: true, line: temper === 'joker' ? 'wherejoke' : temper === 'gruff' ? null : 'where', mood: 0 };
    case 'whistle':
      return { clip: null, look: true, line: temper === 'gruff' ? 'nowhistle' : temper === 'hot' ? 'what' : null, mood: temper === 'gruff' ? -0.2 : 0 };
    case 'squat':
      return { clip: null, look: true, line: temper === 'warm' ? 'cold_stone' : temper === 'joker' ? 'squatjoke' : null, mood: 0 };
    case 'temper':
      if (temper === 'hot') return { clip: 'temper', line: 'fight', mood: -1, fight: true };
      if (temper === 'gruff') return { clip: 'insult', line: 'back', mood: -1 };
      if (temper === 'joker') return { clip: null, line: 'cool', mood: -0.4 };
      return { clip: null, leave: true, line: temper === 'warm' ? 'ayip' : null, mood: -0.8 };
    default:
      return { clip: null, line: null, mood: 0 };
  }
}

/** The places in the line of a halay beside the one who began it: right, left, right …, each a step further out. */
export const inLine = (n, step = 0.66) => (Math.floor(n / 2) + 1) * step * (n % 2 ? -1 : 1);

/**
 * What somebody does when it bangs near him. `gun`: shots, else a crash or a blow; metres to it; `hurt`: somebody lies there.
 * run, freeze (hands up, then runs), cower (down where he stands), film, help, look.
 */
export function nerve(uid, model, { metres = 10, gun = true, hurt = false } = {}) {
  const temper = temperOf(uid, model);
  const u = die(uid, 7);
  if (gun) {
    if (metres < 5) return u < 0.45 ? 'cower' : u < 0.62 ? 'freeze' : 'run';
    if (metres < 18) return /old/.test(model) ? (u < 0.6 ? 'cower' : 'run') : u < (temper === 'shy' ? 0.55 : 0.28) ? 'cower' : 'run';
    if (metres > 34 && (temper === 'joker' || temper === 'hot') && u < 0.6) return 'film';
    return 'run';
  }
  if (hurt && (temper === 'warm' || (temper === 'gruff' && u < 0.4))) return 'help';
  if (metres < 6 && u < 0.5) return 'run';
  return temper === 'joker' || (temper === 'hot' && u < 0.7) ? 'film' : temper === 'shy' ? 'run' : 'look';
}
