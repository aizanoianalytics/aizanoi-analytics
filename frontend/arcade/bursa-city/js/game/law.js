/**
 * The rules of the police, apart from anything that moves: what an offence is worth, how a chase cools down, how long an
 * arrest takes and what it costs. Pure functions, so tests can read them without a city around them.
 *
 * The shape of these rules (a light bump is only a warning, one star at a time after 8 + 4 x level seconds, the arrest
 * clock that runs back, patrols that appear far off and out of the picture) is adapted from src/ai/wanted.ts of
 * istanbul-two-sides, Copyright (c) 2026 Muhammet Emin Akyüz, MIT. Licence text: js/vendor/ported.LICENSE.
 */

export const MAX_LEVEL = 5;
/** Below this closing speed (m/s) a collision is a scolding, not a crime. */
export const LIGHT_BUMP = 5;

/** What the radio says, the least level it leads to, the most it can add up to, and how far a passer-by notices it (m). */
export const CRIMES = {
  assault: ['Assault', 1, 2, 31], theft: ['Vehicle theft', 1, 2, 36], collision: ['Dangerous driving', 1, 2, 27],
  speed: ['Speeding', 1, 1, 0], red: ['Running a red light', 1, 1, 0], weapon: ['Brandishing a weapon', 1, 2, 25],
  officer: ['Assault on an officer', 2, 4, 40], shot: ['Shots fired', 2, 4, 75], explosion: ['Explosion', 3, 5, 110],
  trespass: ['Trespassing', 1, 2, 28],
};
/** Traffic offences are let off with a word the first time; another one within this many seconds is not. */
export const TRAFFIC = new Set(['speed', 'red']);
export const PATIENCE = 60;

/** The level after an offence somebody saw: straight to its own least, one more for a repeat, never past its most. */
export function raise(level, kind) {
  const [, least, most] = CRIMES[kind];
  return level < least ? least : Math.max(level, Math.min(most, level + 1));
}

/** Seconds out of sight after which one star goes. */
export const dropAfter = (level) => 8 + 4 * level;
/** The clock of getting away runs fully only for somebody who has left the spot; who stays put is still looked for there. */
export const hidingPace = (far) => (far > 24 ? 1 : 0.35);
/** Cars that come at once. */
export const carsFor = (level) => Math.min(4, Math.max(0, level));
/** Top speed of a pursuit (m/s): at one and two stars any car in town gets away from it. */
export const chaseSpeed = (level) => [0, 13, 16, 20, 25, 30][level] ?? 30;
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
