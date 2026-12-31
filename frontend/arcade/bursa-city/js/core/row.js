/**
 * Things in a row from west to east. Whoever asks for those near a point begins at `from(x − r)` and stops where `x[i]` is
 * past x + r, in place of asking all. Kept in order by insertion: from one frame to the next hardly any two change places.
 * No imports, so that tests can run it.
 */
export class Row {
  constructor() {
    this.on = [];
    this.x = new Float64Array(64);
    /** They have moved; somebody came or went. */
    this.stale = this.other = true;
  }

  /** `list`: all of them, with their `pos`. The row holds until `stale` is set. */
  sort(list) {
    if (!this.stale) return this;
    this.stale = false;
    const { on } = this;
    if (this.other || on.length !== list.length) {
      this.other = false;
      on.length = 0;
      for (const o of list) on.push(o);
    }
    if (this.x.length < on.length) this.x = new Float64Array(on.length * 2);
    const { x } = this;
    for (let i = 0; i < on.length; i++) {
      const o = on[i];
      const at = o.pos.x;
      let k = i - 1;
      while (k >= 0 && x[k] > at) {
        x[k + 1] = x[k];
        on[k + 1] = on[k];
        k--;
      }
      x[k + 1] = at;
      on[k + 1] = o;
    }
    return this;
  }
  /** The first one that stands at `x` or east of it. */
  from(at) {
    const { x, on } = this;
    let lo = 0;
    let hi = on.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (x[m] < at) lo = m + 1;
      else hi = m;
    }
    return lo;
  }
}
