/** The roofs one can stand on: nobody asks about them who is on the ground, so they are only looked up from high above it. */
const CELL = 24;
const key = (x, z) => Math.floor((x + 8000) / CELL) * 4096 + Math.floor((z + 8000) / CELL);

export class Roofs {
  constructor(buildings) {
    this.cells = new Map();
    for (const b of buildings) {
      if (b.own || b.style === 'canopy') continue;
      for (let i = Math.floor((b.x0 + 8000) / CELL); i <= Math.floor((b.x1 + 8000) / CELL); i++)
        for (let j = Math.floor((b.z0 + 8000) / CELL); j <= Math.floor((b.z1 + 8000) / CELL); j++) {
          const k = i * 4096 + j;
          const list = this.cells.get(k);
          if (list) list.push(b);
          else this.cells.set(k, [b]);
        }
    }
  }
  /** The house under a spot, the highest where one stands within another, and how far the spot is from its nearest wall, or null. */
  at(x, z) {
    const list = this.cells.get(key(x, z));
    if (!list) return null;
    let best = null;
    for (const b of list) {
      if ((best && b.top <= best.b.top) || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      let inside = false;
      let near = Infinity;
      const { pts, n } = b;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ax = pts[i * 2], az = pts[i * 2 + 1], bx = pts[j * 2], bz = pts[j * 2 + 1];
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
        const L = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
        const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L));
        near = Math.min(near, (x - ax - (bx - ax) * t) ** 2 + (z - az - (bz - az) * t) ** 2);
      }
      if (inside) best = { b, near: Math.sqrt(near) };
    }
    return best;
  }
  /** Height of the roof at a spot: flat, or up its slope as the tiles are laid (world/dressing.js). */
  height(x, z) {
    const q = this.at(x, z);
    if (!q) return -Infinity;
    const { b, near } = q;
    if (b.roof) return b.top + 0.42 * (near + 0.55);
    // A flat one has a low wall round it, to be climbed before one falls off.
    return b.top + (near < 0.3 ? { industrial: 0.5, construction: 0.03 }[b.style] ?? 0.85 : 0.03);
  }
}
