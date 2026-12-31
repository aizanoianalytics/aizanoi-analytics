/** When the film camera cuts, and to what: rules only, no scene, so tests can read them alone. */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Seconds a shot lasts at most, and at least before anything but a wall ends it. */
export const LASTS = { kerb: 7, low: 7, wheel: 5.5, side: 6.5, high: 7.5 };
/** Seconds out of sight after which it is cut, and metres past the camera at the kerb. */
export const HIDDEN = 0.4;
export const PAST = 40;
/** How often each comes, for whoever is driven, whoever steers himself, and on rails. By hand one has to see the road. */
const WEIGHT = {
  watch: { kerb: 5, low: 2, wheel: 2, side: 2, high: 2 },
  hand: { low: 4, wheel: 2, high: 4 },
  rail: { kerb: 5, side: 3, high: 2, wheel: 2 },
};
export const shots = ({ hand = false, rail = false } = {}) => WEIGHT[hand ? 'hand' : rail ? 'rail' : 'watch'];

/** The lens of the camera at the kerb: the car keeps its size in the picture while it comes nearer. Degrees. */
export const lens = (d, long = 4.4) => clamp((2 * Math.atan((3.2 * Math.max(1, long / 6)) / Math.max(1, d)) * 180) / Math.PI, 18, 55);

export class Cutter {
  constructor(random = Math.random) {
    this.random = random;
    this.reset();
  }
  reset() {
    this.kind = this.before = null;
    this.t = 0;
    this.hid = 0;
    this.seen = true;
    this.past = -1;
  }
  /** True when it is time for another shot. */
  tick(dt, { speed = 0, hand = false, rail = false } = {}) {
    if (!this.kind || !shots({ hand, rail })[this.kind]) return true;
    this.t += dt;
    this.hid = this.seen ? 0 : this.hid + dt;
    if (this.hid > HIDDEN) return true;
    if (this.kind === 'kerb') return this.past > PAST || this.t > LASTS.kerb && this.past > 12 || this.t > 14 && speed > 1;
    // At a red light nobody cuts about.
    return this.t > LASTS[this.kind] * (speed < 1 ? 2 : 1);
  }
  /** Tries the shots by lot, never the same twice running if there is another; `start` says whether one can be had here. */
  next(how, start) {
    const left = { ...shots(how) };
    // From the kerb one watches something that moves.
    if (how.speed < 4) delete left.kerb;
    const tries = [];
    while (Object.keys(left).length) {
      const names = Object.keys(left);
      const w = (k) => left[k] * (k === this.kind ? 0.001 : k === this.before ? 0.4 : 1);
      let r = this.random() * names.reduce((sum, k) => sum + w(k), 0);
      const pick = names.find((k) => (r -= w(k)) <= 0) ?? names.at(-1);
      delete left[pick];
      tries.push(pick);
    }
    for (const kind of tries) {
      if (!start(kind)) continue;
      this.before = this.kind;
      Object.assign(this, { kind, t: 0, hid: 0, seen: true, past: -1 });
      return true;
    }
    this.kind = null;
    return false;
  }
}
