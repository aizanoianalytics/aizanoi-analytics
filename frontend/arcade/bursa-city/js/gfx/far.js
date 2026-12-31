/**
 * What stands in for the city beyond the detailed tiles: sheets of ground and of bare houses. Each sheet is drawn only as
 * finely as anybody can make it out from here, and not at all where the detailed tiles cover it or the haze has taken it.
 * No imports, so that tests can run it.
 */

/** How many of the things sorted from large to small are at least `size`. */
export function atLeast(sizes, size) {
  let a = 0, b = sizes.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (sizes[m] >= size) a = m + 1;
    else b = m;
  }
  return a;
}

/** Metres after which less than a hundredth of a thing shines through haze of this density. */
export const hazed = (density) => 4.6 / Math.max(density * 0.75, 1e-5);

/** Triangles of a grid of w by h squares that leaves out all but every `step`th row, with a hem of depth `drop` for the seams.
 *  The hem's corners follow the grid's own: one more ring, walked round clockwise. */
export function gridIndex(w, h, step, out = []) {
  const at = (i, j) => j * (w + 1) + i;
  const cut = (n) => {
    const l = [];
    for (let i = 0; i < n; i += step) l.push(i);
    l.push(n);
    return l;
  };
  const xs = cut(w), zs = cut(h);
  for (let b = 1; b < zs.length; b++)
    for (let a = 1; a < xs.length; a++) {
      const [p, q, r, s] = [at(xs[a - 1], zs[b - 1]), at(xs[a], zs[b - 1]), at(xs[a - 1], zs[b]), at(xs[a], zs[b])];
      out.push(p, r, q, q, r, s);
    }
  if (step === 1) return out;
  const rim = (w + 1) * (h + 1);
  const hem = (list, top, low) => {
    for (let k = 1; k < list.length; k++) {
      const [a, b] = [list[k - 1], list[k]];
      out.push(top(a), top(b), low(a), top(b), low(b), low(a), top(a), low(a), top(b), top(b), low(a), low(b));
    }
  };
  hem(xs, (i) => at(i, 0), (i) => rim + i);
  hem(xs, (i) => at(i, h), (i) => rim + w + 1 + i);
  hem(zs, (j) => at(0, j), (j) => rim + 2 * (w + 1) + j);
  hem(zs, (j) => at(w, j), (j) => rim + 2 * (w + 1) + h + 1 + j);
  return out;
}

export class Far {
  constructor() {
    this.sheets = [];
  }

  /** `level(d)`: [first, how many] of the index to draw from `d` metres away. `cover()`: whether detailed tiles lie over all of it. */
  add(mesh, [x0, z0, x1, z1], level, cover) {
    this.sheets.push({ mesh, x0, z0, x1, z1, level, cover });
  }

  /** True when a sheet came or went. */
  update(x, z, density) {
    const end = hazed(density);
    let changed = false;
    for (const s of this.sheets) {
      const d = Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1));
      const { drawRange } = s.mesh.geometry;
      const [start, count] = s.level(d);
      const on = d < end && count > 0 && !s.cover();
      if (on !== s.mesh.visible) changed = true;
      s.mesh.visible = on;
      if (drawRange.start !== start || drawRange.count !== count) s.mesh.geometry.setDrawRange(start, count);
    }
    return changed;
  }
}
