/**
 * The rules of the police, apart from anything that moves: what an offence is worth, how a chase cools down, how long an
 * arrest takes and what it costs. Pure functions, so tests can read them without a city around them.
 *
 * The shape of these rules (a light bump is only a warning, one star at a time, the arrest
 * clock that runs back, patrols that appear far off and out of the picture) is adapted from src/ai/wanted.ts of
 * istanbul-two-sides, Copyright (c) 2026 Muhammet Emin Akyüz, MIT. Licence text: js/vendor/ported.LICENSE.
 */

export const MAX_LEVEL = 5;
/** Below this closing speed (m/s) a collision is a scolding, not a crime. */
export const LIGHT_BUMP = 5;

/**
 * What the radio says, the most stars it can add up to, how far a passer-by notices it (m), and what it weighs. One star
 * takes a weight of 1, so nobody is hunted for the first shove or scrape; the police only come for a second one soon after.
 */
export const CRIMES = {
  assault: ['Assault', 2, 31, 0.6], theft: ['Vehicle theft', 2, 36, 0.6], collision: ['Dangerous driving', 2, 27, 0.4],
  speed: ['Speeding', 1, 0, 0.35], red: ['Running a red light', 1, 0, 0.35], weapon: ['Brandishing a weapon', 2, 25, 0.5],
  officer: ['Assault on an officer', 4, 40, 1.1], shot: ['Shots fired', 4, 75, 1], explosion: ['Explosion', 5, 110, 2.6],
  bang: ['Setting off bangers', 2, 38, 0.55], robbery: ['Armed robbery', 3, 60, 1.5],
  trespass: ['Trespassing', 2, 28, 0.5], snatch: ['Bag theft', 1, 32, 0.6],
};
/** Weight at which each star comes. */
export const STARS = [0, 1, 2.4, 4.4, 7, 10];
/** While no star is lit, what was reported is forgotten again: this much of it in a second. */
export const FORGET = 1 / 75;
/** Traffic offences are let off with a word the first time; another one within this many seconds is not. */
export const TRAFFIC = new Set(['speed', 'red']);
export const PATIENCE = 60;

/** After an offence somebody saw: the new weight and the stars it stands for; one offence lights at most one star more, an explosion two. */
export function report(level, heat, kind, strict = 1) {
  const [, most, , weight] = CRIMES[kind];
  const from = Math.max(heat, STARS[level]);
  const sum = from + weight * strict;
  let stars = level;
  while (stars < 5 && sum >= STARS[stars + 1] - 1e-6) stars++;
  const next = Math.max(level, Math.min(stars, most, level + (kind === 'explosion' ? 2 : 1)));
  // What goes past the most this kind of thing can lead to does not pile up.
  return { level: next, heat: next < 5 ? Math.min(sum, STARS[next + 1] - 0.01) : sum };
}

/** Seconds out of sight after which one star goes. */
export const dropAfter = (level) => 6 + 3 * level;
/** The clock of getting away runs fully only for somebody who has left the spot; who stays put is still looked for there. */
export const hidingPace = (far) => (far > 24 ? 1 : 0.35);
/** Cars that come at once: a single one up to two stars. */
export const carsFor = (level) => [0, 1, 1, 2, 3, 4][level] ?? 4;
/** From three stars on passers-by ring up about a car they know from the radio: after so many seconds unseen, and at most so often in one search. */
export const TIP = [Infinity, Infinity, Infinity, 13, 10, 8];
export const TIPS = 3;
/** Seconds unseen during which more cars are still sent out. */
export const reinforce = (level) => (level < 3 ? 7 : 22);
/** Seconds until the first car sets out, and between two of them. */
export const CALLOUT = [9, 5];
/** Seconds a passer-by needs on the telephone: time to leave, or to be talked to. */
export const CALL = 7;
/** Top speed of a pursuit (m/s): at one and two stars any car in town gets away from it. */
export const chaseSpeed = (level) => [0, 13, 16, 20, 25, 30][level] ?? 30;
/** From so many stars on it is a serious chase: cars come from ahead and hurry to where he was last seen. Below that he only has to leave. */
export const HOT = 3;
/** Seconds unseen during which they still know which way he went. */
export const WARM = 9;
/** How fast (m/s) one on a search drives, `far` metres from where he was last seen. */
export const searchSpeed = (level, far = 0) => (level >= HOT && far > 60 ? chaseSpeed(level) : Math.min(15, chaseSpeed(level)));
/** A runner on foot (sprint 6.2, jog 3.2 m/s) shakes off the officers of the first two stars. */
export const officerPace = (level) => (level <= 2 ? 3.7 : 4.4);
/** Seconds an officer runs before he has to get his breath back, and how long that takes: getting away on foot is a matter of nerve. */
export const breath = (level) => (level <= 1 ? [8, 5] : level === 2 ? [11, 4.5] : [24, 3]);
/** How far off (m) somebody is still made out: at one and two stars they are not looking that hard. */
export const sightRange = (level, { fog = false, low = false, riding = false } = {}) =>
  (fog ? 39 : level <= 1 ? (riding ? 52 : 40) : level === 2 ? (riding ? 58 : 48) : 66) * (low ? 0.55 : 1);
/** Metres from the player at which a unit may appear, always out of the picture. */
export const SPAWN = [90, 220];

/** Seconds of standing still beside the police until the handcuffs close. */
export const arrestSeconds = (riding) => (riding ? 4.5 : 3);
/** The arrest clock: it runs while the suspect stands still next to them, and quickly back when he does not. */
export const arrestTick = (t, close, speed, dt) => (close && speed < 0.65 ? t + dt : Math.max(0, t - 3 * dt));

/** A tenth of the wallet at one and two stars, a little more above, whole lira, never a debt. */
export function fineFor(level, wallet) {
  const share = [0, 0.1, 0.1, 0.12, 0.14, 0.16][level] ?? 0.16;
  return Math.max(0, Math.min(7500, Math.floor((wallet > 0 ? wallet : 0) * share)));
}
/** Firearms stay with the police from three stars on; nobody is searched for a bat. */
export const confiscated = (level, weapon) => level >= 3 && (weapon === 'pistol' || weapon === 'shotgun');

/** While they search they only see what is in front of them: half the angle (radians) of a car and of an officer, and how near (m) somebody is noticed from any side. */
export const LOOK = { car: 1.05, foot: 1.35, near: 11 };
/** Does somebody at (0, 0) who looks along `heading` make out what lies at (dx, dz)? */
export function looksAt(heading, dx, dz, foot = false) {
  const d = Math.hypot(dx, dz);
  if (d < (foot ? LOOK.near * 0.7 : LOOK.near)) return true;
  return (Math.sin(heading) * dx + Math.cos(heading) * dz) / d > Math.cos(foot ? LOOK.foot : LOOK.car);
}
/** Which way somebody goes, as it is said over the radio. In this city north is up the map, towards smaller z. */
export const compass = (h) => ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'][Math.round((((h % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
/** A colour in one word. rgb 0…1, linear. */
export function hue([r, g, b]) {
  const most = Math.max(r, g, b), least = Math.min(r, g, b);
  if (most < 0.03) return 'black';
  if (most - least < most * 0.28) return most > 0.55 ? 'white' : most > 0.2 ? 'silver' : 'grey';
  if (r === most) return g > b * 1.6 && g > r * 0.45 ? 'yellow' : g > b * 1.5 ? (most > 0.35 ? 'beige' : 'brown') : 'red';
  return g === most ? 'green' : 'blue';
}
