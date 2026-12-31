/**
 * What can be made easier, bigger, calmer or slower: the settings with their choices, and the sums behind sticks,
 * triggers, tilting and steering help. Rules only, no page and no scene, so tests can read them alone.
 *
 * What is offered follows the Game Accessibility Guidelines and the Xbox Accessibility Guidelines (101 text, 102 contrast,
 * 107 input, 111 difficulty, 117 motion). The follow-me stick is an idea of nipplejs (MIT), written anew.
 */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** name: [what it is at first, its choices or [least, most, step]]. */
export const COMFORT = {
  lang: ['auto', ['auto', 'en', 'tr']],
  // how hard it is
  police: ['normal', ['calm', 'normal', 'strict']],
  fights: ['normal', ['easy', 'normal', 'hard']],
  aimpad: ['normal', ['off', 'light', 'normal', 'strong']],
  steerhelp: ['auto', ['auto', 'off', 'light', 'strong']],
  speed: [1, [0.5, 1, 0.05]],
  tips: [true],
  pausefocus: [true],
  // what is seen
  textsize: [1, [0.8, 2, 0.1]],
  hudsize: [1, [0.8, 1.6, 0.05]],
  hud: ['full', ['full', 'quiet', 'off']],
  markers: ['standard', ['standard', 'safe']],
  shake: [1, [0, 1, 0.1]],
  motion: ['auto', ['auto', 'full', 'reduced']],
  // hands
  rawmouse: [false],
  invertX: [false],
  sensaim: [1, [0.2, 2, 0.05]],
  sprintmode: ['hold', ['hold', 'toggle']],
  aimmode: ['hold', ['hold', 'toggle']],
  senspad: [1, [0.2, 3, 0.05]],
  deadzone: [0.14, [0, 0.5, 0.02]],
  padswap: [false],
  rumble: [0.8, [0, 1, 0.1]],
  senstouch: [1, [0.2, 3, 0.05]],
  touchsteer: ['stick', ['stick', 'buttons', 'tilt']],
  autogas: [false],
  touchsize: [1, [0.75, 1.5, 0.05]],
  touchfade: [0.8, [0.3, 1, 0.05]],
  lefty: [false],
};

/** Every one of them, the saved value where it is a sensible one. */
export function comfortFrom(saved) {
  const out = {};
  for (const [name, [first, may]] of Object.entries(COMFORT)) {
    const v = saved?.[name];
    const good = typeof v === typeof first && (typeof first === 'string' ? may.includes(v) : typeof first === 'number' ? Number.isFinite(v) && v >= may[0] && v <= may[1] : true);
    out[name] = good ? v : first;
  }
  return out;
}

// ---- how hard it is -------------------------------------------------------------------------------------------------
/** What one offence weighs, how fast a star goes again, and what a blow does to the player. */
export const POLICE = { calm: { weight: 0.55, cool: 0.6 }, normal: { weight: 1, cool: 1 }, strict: { weight: 1.5, cool: 1.35 } };
export const FIGHTS = { easy: 0.5, normal: 1, hard: 1.5 };
export const policeOf = (settings) => POLICE[settings?.police] ?? POLICE.normal;
export const harmOf = (settings) => FIGHTS[settings?.fights] ?? 1;
/** How near the cross has to be (cosine) for the shot to find somebody, and how much of the way it is led. */
export const AIM = { off: null, light: { near: 0.985, pull: 0.5 }, normal: { near: 0.974, pull: 0.76 }, strong: { near: 0.94, pull: 0.94 } };

// ---- colours --------------------------------------------------------------------------------------------------------
/** Of any marker colour the nearest in meaning that red-green and blue-yellow blind eyes tell apart (after Okabe and Ito). */
export function safe(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return hex;
  const [r, g, b] = m.slice(1).map((v) => parseInt(v, 16) / 255);
  const most = Math.max(r, g, b), d = most - Math.min(r, g, b);
  if (d < 0.08) return hex;
  const h = 60 * (most === r ? ((g - b) / d + 6) % 6 : most === g ? (b - r) / d + 2 : (r - g) / d + 4);
  return h < 22 || h >= 340 ? '#d55e00' : h < 70 ? '#f0e442' : h < 165 ? '#009e73' : h < 200 ? '#56b4e9' : h < 250 ? '#0072b2' : '#cc79a7';
}

// ---- sticks ---------------------------------------------------------------------------------------------------------
const EDGE = 0.96; // worn sticks do not reach the rim
/** A stick measured from its middle in every direction at once, so that slow slanting steps stay slanting. */
export function stick(x, y, dead = 0.14) {
  const l = Math.hypot(x, y);
  if (!(l > dead)) return { x: 0, y: 0, push: 0 };
  const push = clamp((l - dead) / (EDGE - dead), 0, 1);
  return { x: (x / l) * push, y: (y / l) * push, push };
}
/** Fine in the middle, full at the rim. */
export const bend = (v, power = 1.7) => Math.sign(v) * Math.abs(v) ** power;
/** A trigger rests a hair above zero. */
export const trigger = (v) => clamp(((v ?? 0) - 0.05) / 0.9, 0, 1);

/** The base of the stick follows a thumb that goes on, so it can be turned round at once. */
export function follow(base, x, y, reach) {
  const dx = x - base.x, dy = y - base.y, l = Math.hypot(dx, dy);
  if (l > reach) {
    base.x = x - (dx / l) * reach;
    base.y = y - (dy / l) * reach;
  }
  return base;
}

/** The phone as a steering wheel: degrees it is tipped, seen from however it is held. */
export function tilted({ beta = 0, gamma = 0 }, angle = 0) {
  const a = ((angle % 360) + 360) % 360;
  const deg = a === 90 ? beta : a === 270 ? -beta : a === 180 ? -gamma : gamma;
  return bend(clamp((Math.abs(deg) < 2 ? 0 : deg - Math.sign(deg) * 2) / 24, -1, 1), 1.25);
}

// ---- steering help --------------------------------------------------------------------------------------------------
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const helpOf = (settings, device) => {
  const want = settings?.steerhelp ?? 'auto';
  return want === 'auto' ? (device === 'keys' ? 'off' : 'light') : want;
};
/**
 * How much the wheel is turned for whoever lets go of it: along the road (`way`, radians) and, for the strong help, back
 * into the right lane (`off`: metres to the right of where the car should be). The hands always win: `steer` fades it out.
 */
export function steering({ steer, speed, heading, way, off = 0, width = 6 }, kind) {
  if (kind === 'off' || !(speed > 4) || Math.abs(steer) > 0.55) return steer;
  let d = wrap(way - heading);
  if (Math.abs(d) > Math.PI / 2) d = wrap(d + Math.PI);
  if (Math.abs(d) > 0.6 || Math.abs(off) > width) return steer; // a corner, a square, a car across the road
  const strong = kind === 'strong';
  // Headings grow to the left, the wheel to the right.
  const lane = strong ? clamp(-off * 0.05, -0.16, 0.16) : 0;
  const ask = clamp(-(d * (strong ? 2.4 : 1.5)) + lane, -0.5, 0.5);
  return clamp(steer + ask * (1 - Math.abs(steer) / 0.55), -1, 1);
}
