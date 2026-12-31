/** Heavy tiles are built when the camera comes near, and given up again far behind it; until then, and beyond their range, a plain version stands in. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { releaseGeometry } from '../gfx/release.js';
import { showed } from '../gfx/seen.js';

export const detail = () => ({ lowest: 0.5, low: 0.65, medium: 0.85, high: 1, ultra: 1.4 }[G.settings.quality] ?? 1);

/**
 * What is painted first within the solid things: people, cars, trees and street furniture, then the costly walls and
 * ground, at last what lies behind everything. Whatever is hidden by then costs nothing.
 */
export const ORDER = { walls: 1, ground: 2, far: 3, hills: 4, sky: 5 };

/** One byte per tile that tells shaders whether the detailed version is on screen. */
export class Flags {
  constructor(world, size) {
    this.size = size;
    [this.x0, this.z0] = [world.x0, world.z0];
    this.nx = Math.ceil((world.x1 - world.x0) / size);
    this.nz = Math.ceil((world.z1 - world.z0) / size);
    this.data = new Uint8Array(this.nx * this.nz);
    this.texture = new THREE.DataTexture(this.data, this.nx, this.nz, THREE.RedFormat);
    this.texture.unpackAlignment = 1;
    this.texture.needsUpdate = true;
  }
  /** Answers whether the detailed version covers a whole stretch of land. */
  covers(x0, z0, x1, z1) {
    const list = [];
    for (let j = Math.floor((z0 - this.z0) / this.size + 1e-6); j * this.size + this.z0 < z1 - 1e-6; j++)
      for (let i = Math.floor((x0 - this.x0) / this.size + 1e-6); i * this.size + this.x0 < x1 - 1e-6; i++) list.push(j * this.nx + i);
    return () => list.every((i) => this.data[i]);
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

  /** `build` returns the meshes of the tile, the same each time it is asked, at once or as a generator; `shown(on)` hears about every switch.
   *  `keep`: the meshes are there anyway, only to be shown and hidden. `ready`: whether what it is built from has arrived. */
  add(x0, z0, x1, z1, range, build, shown = null, { keep = false, ready = null } = {}) {
    this.items.push({ x0, z0, x1, z1, range, build, shown, keep, ready, meshes: null, job: null, on: false, d: 0, due: 0 });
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
      if (!t.meshes && t.d < t.range * k + 80 && (!t.ready || t.ready())) this.queue.push(t);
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
    showed();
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
      // A large tile is built in several goes: `build` may be a generator that stops here and there.
      t.job ??= t.build();
      if (t.job.next) {
        let step = t.job.next();
        while (!step.done && performance.now() - start < ms) step = t.job.next();
        if (!step.done) break;
        t.job = step.value;
      }
      this.queue.pop();
      t.meshes = t.job;
      t.job = null;
      for (const m of t.meshes) {
        m.visible = false;
        releaseGeometry(m.geometry);
      }
      this.show(t, t.d < t.range * k);
      // The coarse shadow map wants to know, but not once for every tile of a new street.
      if (t.d < 350 && G.sky) G.sky.farAge = Math.max(G.sky.farAge, 2.1);
    }
  }
  /** Everything within `r` metres of a place, at once: before a scene opens. */
  flush(x, z, r) {
    this.look(x, z);
    this.queue = this.queue.filter((t) => t.d < r);
    this.run(1e9);
    if (G.sky) G.sky.farAge = 1e9;
  }
}
