/**
 * Gamepads as one kind of thing: which one is in use, its buttons in the order of the standard layout, what is written on
 * them. Browsers sort the buttons of the usual controllers themselves; the few they do not know come as Linux counts them.
 */
export const FAMILY = [
  [/054c|sony|playstation|dualshock|dualsense|ps[345]/i, 'ps'],
  [/057e|nintendo|joy-?con|switch/i, 'switch'],
];
export const familyOf = (id = '') => FAMILY.find(([re]) => re.test(id))?.[1] ?? 'xbox';

const NAMES = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', '↑', '↓', '←', '→'],
  ps: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '↑', '↓', '←', '→'],
  switch: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS', '↑', '↓', '←', '→'],
};
export const padName = (button, family = 'xbox') => NAMES[family]?.[button] ?? '';

/** Buttons as evdev gives them: A B X Y LB RB View Menu Guide LS RS; triggers and the cross are axes. */
const EVDEV = [0, 1, 2, 3, 4, 5, null, null, 6, 7, 9, 10];
const press = (value) => ({ pressed: value > 0.35, value });
/** { axes: [4], buttons: [16+] } however the browser delivers them. */
export function standard(g) {
  if (g.mapping === 'standard' || g.axes.length < 8 || g.buttons.length < 11) return g;
  const half = (v) => press(((v ?? -1) + 1) / 2);
  const buttons = EVDEV.map((i) => g.buttons[i] ?? press(0));
  buttons[6] = half(g.axes[2]);
  buttons[7] = half(g.axes[5]);
  const [cx, cy] = [g.axes[6], g.axes[7]];
  buttons.push(press(-cy), press(cy), press(-cx), press(cx), g.buttons[8] ?? press(0));
  return { id: g.id, index: g.index, connected: g.connected, mapping: 'standard', axes: [g.axes[0], g.axes[1], g.axes[3], g.axes[4]], buttons };
}
const busy = (g) => g.buttons.some((b) => b?.pressed || b?.value > 0.35) || g.axes.slice(0, 4).some((v) => Math.abs(v) > 0.5);

/** Refused in a frame without the permission, and missing in some browsers. */
const all = () => {
  try {
    return globalThis.navigator?.getGamepads?.() ?? [];
  } catch {
    return [];
  }
};
let last = -1;
/** The one in the player's hands: whichever was touched last. Some mice and keyboards call themselves gamepads too. */
export function activePad(list = all()) {
  let first = null, kept = null;
  for (const raw of list) {
    if (!raw?.connected || raw.buttons.length < 8 || raw.axes.length < 2) continue;
    if (raw.index === last) kept = raw;
    first = first && (first.mapping === 'standard' || raw.mapping !== 'standard') ? first : raw;
    if (raw.index !== last && busy(standard(raw))) {
      last = raw.index;
      return { raw, pad: standard(raw) };
    }
  }
  const raw = kept ?? first;
  if (!raw) return null;
  last = raw.index;
  return { raw, pad: standard(raw) };
}

/** Shakes it: `strong` the heavy motor, `weak` the fine one, both 0 to 1. Firefox knows only the older way. */
export function shake(raw, strong, weak, ms) {
  const motor = raw?.vibrationActuator;
  if (motor?.playEffect) motor.playEffect('dual-rumble', { duration: ms, startDelay: 0, strongMagnitude: strong, weakMagnitude: weak })?.catch?.(() => {});
  else raw?.hapticActuators?.[0]?.pulse?.(Math.max(strong, weak), ms)?.catch?.(() => {});
}
