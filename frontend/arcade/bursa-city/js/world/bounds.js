/** The playable land as boxes x0, z0, x1, z1 in metres on the 120 m tile grid. Same list as PARTS in tools/build_world.py. */
export const PARTS = [
  [-1200, -1320, 4800, 1800], // Ataevler, Beşevler, İhsaniye, Karaman
  [-4080, 720, -1200, 4080], // Alaaddinbey, Üçevler west
  [-1200, 1800, 240, 3120], // Üçevler
  [-1200, 3120, -720, 5160], // Demirci
  [-6000, 4080, -1200, 5160], // Bursa Yolu
  [-6000, 5160, -2280, 5760], // Yaylacık, Çalı
  [-4680, 5760, -2280, 6240], // Çalı
];

/** The rectangle around all of it. */
export const CITY = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...PARTS.map((b) => b[k])));

const within = (x, z, m) => {
  for (const b of PARTS) if (x >= b[0] + m && x <= b[2] - m && z >= b[1] + m && z <= b[3] - m) return true;
  return false;
};

/** Is the place at least `margin` metres inside the playable land (or, below zero, at most that far outside)? */
export const inCity = (x, z, margin = 0) =>
  within(x, z, margin) ||
  (margin > 0 && within(x - margin, z - margin, 0) && within(x + margin, z - margin, 0) && within(x - margin, z + margin, 0) && within(x + margin, z + margin, 0));

/** Way to the nearest edge of the land, in metres; negative outside. */
export const edgeOf = (x, z, most = 400) => {
  if (!inCity(x, z)) return -1;
  let [lo, hi] = [0, most];
  while (hi - lo > 2) {
    const m = (lo + hi) / 2;
    if (inCity(x, z, m)) lo = m;
    else hi = m;
  }
  return lo;
};
