/**
 * Match nights: which evenings, against whom, how it goes. Rules only, the same evening always ends the same way.
 * That a stadium has its evenings with light, roar and fans before the gates is an idea of Nitesh-Pant/GTA-Bengaluru (no
 * licence, src/game/systems/MatchSystem.ts: idea only); the code is our own.
 */
export const HOME = 'Yeşilova';
/** Invented clubs, every one. */
export const GUESTS = ['Körfez İdman', 'Kaleiçi Gücü', 'Sarıçam Spor', 'Boğaz Gençlik', 'Yayla Demir', 'Anıttepe Birlik', 'Liman 1919', 'Karaköy Ticaret'];
export const DAYS = new Set([0, 3, 5, 6]);
export const KICKOFF = 20;
export const BREAK = [20.8, 21];
export const END = 21.8;
/** The gates fill from here on, and the last horns are heard until here. */
export const OPEN = 17.5;
export const QUIET = 23.4;

const dayOf = (date) => Math.floor(date / 864e5);
const noise = (n) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
export const isMatch = (date) => DAYS.has(date.getUTCDay());

/** null, or 'before' | 'play' | 'break' | 'after'. */
export function phase(date, hour) {
  if (!isMatch(date) || hour < OPEN || hour >= QUIET) return null;
  if (hour < KICKOFF) return 'before';
  if (hour >= END) return 'after';
  return hour >= BREAK[0] && hour < BREAK[1] ? 'break' : 'play';
}

/** The evening: { guest, goals: [{ hour, home }] } in order. At home one wins more often than not. */
export function evening(date) {
  const d = dayOf(date);
  const count = (seed, most) => Math.floor(noise(d * 3 + seed) ** 1.35 * (most + 1));
  const [us, them] = [count(1, 4), count(2, 3)];
  const goals = [];
  for (let i = 0; i < us + them; i++) {
    const t = noise(d * 17 + i * 5 + 3) * 1.53;
    goals.push({ hour: KICKOFF + 0.04 + (t < 0.75 ? t : t + 0.21), home: i < us });
  }
  return { guest: GUESTS[Math.floor(noise(d * 7 + 4) * GUESTS.length)], goals: goals.sort((a, b) => a.hour - b.hour) };
}
export function score(goals, hour) {
  let [us, them] = [0, 0];
  for (const g of goals) if (g.hour <= hour) g.home ? us++ : them++;
  return [us, them];
}
/** How loud the ground is, 0 … 1, `d` metres from the middle: full at the walls, gone in the next quarter but one. */
export const heard = (d) => Math.max(0, Math.min(1, 1 - (d - 110) / 640)) ** 1.7;
