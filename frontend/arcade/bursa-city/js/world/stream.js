/** Heavy tiles are built when the camera comes near, and given up again far behind it; until then, and beyond their range, a plain version stands in. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { releaseGeometry } from '../gfx/release.js';

export const detail = () => ({ lowest: 0.5, low: 0.65, medium: 0.85, high: 1, ultra: 1.4 }[G.settings.quality] ?? 1);

/** One byte per tile that tells shaders whether the detailed version is on screen. */
export class Flags {
  constructor(world, size) {
    this.size = size;
    this.nx = Math.ceil((world.x1 - world.x0) / size);
    this.nz = Math.ceil((world.z1 - world.z0) / size);
    this.data = new Uint8Array(this.nx * this.nz);
    this.texture = new THREE.DataTexture(this.data, this.nx, this.nz, THREE.RedFormat);
    this.texture.unpackAlignment = 1;
    this.texture.needsUpdate = true;
  }
  set(i, on) {
    this.data[i] = on ? 255 : 0;
    this.texture.needsUpdate = true;
  }
}

/** Metres beyond its range at which a tile is given up. */
const GONE = 450;

export class Stream {
  constructor() {
    this.items = [];
    this.queue = [];
    /** metres the eye has come so far, and where it was; the share of the ranges that counted then */
    this.way = this.x = this.z = this.k = 0;
  }

  /** `build` returns the meshes of the tile, the same each time it is asked; `shown(on)` hears about every switch.
   *  `keep`: the meshes are there anyway, only to be shown and hidden. */
  add(x0, z0, x1, z1, range, build, shown = null, keep = false) {
    this.items.push({ x0, z0, x1, z1, range, build, shown, keep, meshes: null, on: false, d: 0, due: 0 });
  }

  look(x, z) {
    const k = detail();
    this.queue.length = 0;
    this.way += Math.hypot(x - this.x, z - this.z);
    [this.x, this.z] = [x, z];
    const all = k !== this.k;
    this.k = k;
    for (const t of this.items) {
      // Nothing can have changed for those farther off than one has gone since.
      if (this.way < t.due && !all) continue;
      const dx = Math.max(t.x0 - x, 0, x - t.x1), dz = Math.max(t.z0 - z, 0, z - t.z1);
      t.d = Math.sqrt(dx * dx + dz * dz);
      t.due = t.meshes ? 0 : this.way + t.d - t.range * k - 80;
      if (!t.meshes && t.d < t.range * k + 80) this.queue.push(t);
      if (t.meshes) this.show(t, t.d < t.range * k);
      if (t.meshes && !t.keep && t.d > t.range * k + GONE) this.forget(t);
    }
    this.queue.sort((a, b) => b.d - a.d);
  }
  /** Whoever crosses the whole city would otherwise carry all of it along. */
  forget(t) {
    for (const m of t.meshes) {
      m.geometry.dispose();
      m.removeFromParent();
    }
    t.meshes = null;
    t.due = 0;
  }
  show(t, on) {
    if (on === t.on) return;
    t.on = on;
    for (const m of t.meshes) m.visible = on;
    t.shown?.(on);
  }

  /** Works off the nearest tiles for `ms` milliseconds; those right in front of the eye may take longer. */
  run(ms) {
    if (!this.queue.length) return;
    const k = detail();
    const start = performance.now();
    while (this.queue.length) {
      const t = this.queue[this.queue.length - 1];
      if (performance.now() - start > (t.d < 160 ? ms * 5 : ms)) break;
      this.queue.pop();
      t.meshes = t.build();
      for (const m of t.meshes) {
        m.visible = false;
        releaseGeometry(m.geometry);
      }
      this.show(t, t.d < t.range * k);
      if (t.d < 350 && G.sky) G.sky.farAge = 1e9;
    }
  }
  /** Everything within `r` metres of a place, at once: before a scene opens. */
  flush(x, z, r) {
    this.look(x, z);
    this.queue = this.queue.filter((t) => t.d < r);
    this.run(1e9);
  }
}
