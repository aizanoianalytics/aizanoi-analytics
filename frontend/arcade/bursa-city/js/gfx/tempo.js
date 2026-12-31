/** Which quality a machine starts with, and when the picture gives up or gets back some of it. No imports, so that tests can run it. */

const ORDER = ['lowest', 'low', 'medium', 'high', 'ultra'];
const atMost = (a, b) => (ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b);

/** `gpu`: what the driver calls itself, '' when the browser keeps it to itself; `memory` in GB, undefined likewise. */
export function firstQuality({ coarse = false, memory, cores, gpu = '' } = {}) {
  if (/swiftshader|llvmpipe|softpipe|basic render/i.test(gpu)) return 'lowest';
  let q = coarse ? 'low' : 'high';
  // The small graphics units inside older processors and in telephones; the newer ones do a step better.
  if (/mali|adreno|powervr|videocore|intel.*(hd|uhd) graphics|intel.*\bgma\b/i.test(gpu)) q = atMost(q, 'low');
  else if (/intel.*(iris|xe\b)|radeon(\(tm\)|™)? (vega|graphics|r[2-7]\b)/i.test(gpu)) q = atMost(q, 'medium');
  if (memory <= 4) q = atMost(q, 'low');
  if (coarse && (memory <= 3 || cores <= 4)) q = 'lowest';
  return q;
}

const LOW = 0.55;
/** Longer than this, and a screen of sixty pictures a second does not get them all; for that alone up to this much is given up. */
const AIM = 18.4, GOOD = 0.72;
const FEWER = { high: 'medium', medium: 'low', low: 'lowest' };

/** Watches how long frames take. `step` answers null or what is to be drawn with from now on: {auto, quality}. */
export class Tempo {
  constructor() {
    /** share of the resolution */
    this.auto = 1;
    this.ms = 16;
    this.slow = 0;
    this.time = 0;
    /** longer than this is too long */
    this.limit = 25;
    /** how patient it is before it tries for more again */
    this.wait = 1;
    this.rose = -1e9;
    this.first = null;
    /** how long it has been just short of smooth, what was tried against it, and whether pixels are not the reason */
    this.drag = 0;
    this.trial = null;
    this.stuck = false;
  }

  step(ms, quality, picked = false) {
    // A pause, a tab in the background, a first picture: not what the machine can do.
    if (ms > 200) return null;
    this.time += ms;
    this.ms += (ms - this.ms) * (1 - Math.exp((-1.5 * ms) / 1000));
    this.slow += this.ms > this.limit ? ms : this.ms < 17.4 ? -ms * 0.35 : -this.slow * 0.02;
    const crawl = this.ms > this.limit * 1.8;
    if (this.slow > (crawl ? 900 : 1800)) return this.less(quality, picked, crawl);
    if (this.slow < -9000 * this.wait) {
      this.slow = 0;
      if (this.auto >= 1) return null;
      this.auto = Math.min(1, this.auto + 0.05);
      this.rose = this.time;
      return { auto: this.auto, quality };
    }
    return this.smoother(ms, quality);
  }

  /** Fast enough to play, too slow for sixty a second: fewer pixels, if they are what takes the time. */
  smoother(ms, quality) {
    if (this.stuck) return null;
    if (this.ms <= AIM || this.ms > this.limit) {
      this.drag = Math.max(0, this.drag - ms * 0.5);
      if (this.ms <= AIM && !this.drag) this.trial = null;
      return null;
    }
    this.drag += ms;
    if (this.drag < 3500) return null;
    this.drag = 0;
    const { trial } = this;
    if (trial && this.ms > trial.ms * 0.96) {
      // Nothing gained: the processor is the slow one, or the screen shows no more. The pixels come back for good.
      this.stuck = true;
      this.trial = null;
      this.auto = trial.auto;
      return { auto: this.auto, quality };
    }
    if (this.auto <= GOOD) return null;
    if (this.time - this.rose < 20000) this.wait = Math.min(16, this.wait * 2);
    this.trial = { auto: this.auto, ms: this.ms };
    this.auto = Math.max(GOOD, this.auto - 0.1);
    return { auto: this.auto, quality };
  }

  less(quality, picked, crawl) {
    this.slow = 0;
    // The last try for more was one too many: the next comes much later, or the picture would pump for ever.
    if (this.time - this.rose < 20000) this.wait = Math.min(16, this.wait * 2);
    this.first ??= { auto: this.auto, quality, ms: this.ms };
    const { first } = this;
    // Half the pixels are gone and it still takes exactly two beats of the screen: a phone saving its battery, not a slow one.
    if ((first.quality !== quality || this.auto <= 0.7) && Math.abs(this.ms - 33.3) < 1.2 && Math.abs(first.ms - 33.3) < 1.2) {
      this.limit = 38;
      this.auto = first.auto;
      this.first = null;
      return { auto: this.auto, quality: first.quality };
    }
    const fewer = picked ? null : FEWER[quality];
    if (fewer && (crawl || this.auto <= (fewer === 'lowest' ? LOW : 0.75))) {
      this.auto = Math.min(1, this.auto + 0.2);
      return { auto: this.auto, quality: fewer };
    }
    if (this.auto <= LOW) return null;
    this.auto = Math.max(LOW, this.auto - (crawl ? 0.2 : 0.1));
    return { auto: this.auto, quality };
  }
}
