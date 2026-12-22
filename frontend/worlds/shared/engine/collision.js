/**
 * collision.js — Spatial Grid Collision System
 * Aizanoi Analytics unified worlds runtime
 *
 * One rule set for walls, steps, decks and roofs. The world is a set of upright
 * boxes read off the drawn geometry (addObject). For a standing visitor every
 * box they touch is one of three things:
 *   - underfoot: its top is no higher than one step up, so it carries them;
 *   - overhead:  its base is above their head, so it is ignored;
 *   - a wall:    anything else, and it blocks.
 * Because the same overlap test decides all three, there is no position where a
 * box neither carries nor blocks, which is what used to leave visitors stuck
 * inside an altar or walking through a theatre.
 */

import * as THREE from '../vendor/three.module.js';

/* ── Constants ────────────────────────────────────────────── */

const CELL_SIZE = 12;          // Grid cell size (world units)
const PLAYER_RADIUS = 0.5;     // Capsule radius
const PLAYER_HEIGHT = 1.7;     // Eye height
const SUBSTEP_SIZE = 0.16;     // Max movement per substep
const STEP_UP_MAX = 0.5;       // Tallest step walked up without jumping
const STEP_DOWN_MAX = 0.62;    // Tallest step walked down without falling
const GRAVITY = 30;            // Gravity acceleration (units/s²)
const GROUND_Y = 0;            // Default ground level
const MIN_SOLID = 0.75;        // Posts and shafts thinner than this never block
const RAIL_HEIGHT = 1.2;       // How far a parapet blocks above its drawn top
const WADE_DEPTH = 0.45;       // Below one step, so every bank can be climbed

const NO_BOXES = Object.freeze([]);

/* ── Spatial hash grid ────────────────────────────────────── */

class SpatialGrid {
  constructor(cellSize = CELL_SIZE) {
    this.cellSize = cellSize;
    this.cells = new Map();
  }

  // Numeric key: the grid is read several times per simulation step, and a
  // string key per read was the largest source of garbage while walking.
  _key(ix, iz) {
    return (ix + 32768) * 65536 + (iz + 32768);
  }

  /**
   * Insert a box, registered in every cell the player's radius can touch it
   * from. A query therefore only ever needs the player's own cell.
   * Box: { id, x, z, w, d, h, y?, rot? }; rot follows Object3D.rotation.y.
   */
  insert(box) {
    const rot = box.rot || 0;
    box.cos = Math.cos(rot);
    box.sin = Math.sin(rot);
    box.y = box.y || 0;
    box.top = box.y + box.h;
    const cos = Math.abs(box.cos);
    const sin = Math.abs(box.sin);
    const halfW = (box.w / 2) * cos + (box.d / 2) * sin + PLAYER_RADIUS;
    const halfD = (box.w / 2) * sin + (box.d / 2) * cos + PLAYER_RADIUS;
    const size = this.cellSize;
    for (let ix = Math.floor((box.x - halfW) / size); ix <= Math.floor((box.x + halfW) / size); ix++) {
      for (let iz = Math.floor((box.z - halfD) / size); iz <= Math.floor((box.z + halfD) / size); iz++) {
        const key = this._key(ix, iz);
        const cell = this.cells.get(key);
        if (cell) cell.push(box);
        else this.cells.set(key, [box]);
      }
    }
  }

  /** Boxes that may touch a player at this point. The array is live: read only. */
  query(x, z) {
    return this.cells.get(this._key(Math.floor(x / this.cellSize), Math.floor(z / this.cellSize))) || NO_BOXES;
  }

  clear() {
    this.cells.clear();
  }
}

/** Is the point within `pad` of the box, seen from above? */
function overlaps(box, x, z, pad) {
  const dx = x - box.x;
  const dz = z - box.z;
  const localX = dx * box.cos - dz * box.sin;
  const localZ = dx * box.sin + dz * box.cos;
  return Math.abs(localX) < box.w / 2 + pad && Math.abs(localZ) < box.d / 2 + pad;
}

/* ── Collision system ─────────────────────────────────────── */

export class CollisionSystem {
  constructor() {
    this.grid = new SpatialGrid(CELL_SIZE);
    this.playerVelocityY = 0;
    this.onGround = true;
    this.bounds = null;             // { minX, maxX, minZ, maxZ }
    this.rivers = [];               // { points: [{x,z}], half }
    this.keepClear = [];            // { x, z, r }: trees, lamps
  }

  /* ── Build ────────────────────────────────────────────── */

  setBounds(bounds) {
    this.bounds = bounds;
  }

  /** River courses the visitor wades through instead of walking on the surface. */
  setRivers(waters) {
    this.rivers = (waters || [])
      .filter((w) => w.points?.length > 1)
      .map((w) => ({ points: w.points, half: w.width / 2 }));
  }

  /**
   * Register every solid mesh below `object` as a box, in the pose it is drawn
   * in. Meshes are upright, turned only about y, so the geometry's own bounds
   * under that turn are exact for blocks and tight for the rest.
   * @param {THREE.Object3D} object placed object (its world matrix is updated)
   * @param {string} id returned by raycast(), so Inspect can name the thing
   */
  addObject(object, id) {
    object.updateWorldMatrix(true, true);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const size = new THREE.Vector3();
    const centre = new THREE.Vector3();
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    const upright = new THREE.Matrix4();
    const bounds = new THREE.Box3();
    const added = [];
    object.traverse((mesh) => {
      if (!mesh.isMesh || mesh.isInstancedMesh || mesh.userData.noCollision) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      mesh.matrixWorld.decompose(position, quaternion, scale);
      const yaw = euler.setFromQuaternion(quaternion).y;
      // Bounds of the mesh in a frame that shares its yaw but stands upright.
      upright.makeRotationY(-yaw).multiply(mesh.matrixWorld);
      bounds.copy(mesh.geometry.boundingBox).applyMatrix4(upright);
      bounds.getSize(size);
      bounds.getCenter(centre);
      if (size.x < MIN_SOLID && size.z < MIN_SOLID) return;
      if (size.y < 0.02) return; // paving
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const box = {
        id,
        x: centre.x * cos + centre.z * sin,
        z: -centre.x * sin + centre.z * cos,
        w: size.x,
        d: size.z,
        y: bounds.min.y,
        h: size.y + (/^parapet/.test(mesh.name) ? RAIL_HEIGHT : 0),
        rot: yaw,
      };
      this.grid.insert(box);
      added.push(box);
    });
    return added;
  }

  /* ── Queries ──────────────────────────────────────────── */

  /** Would a visitor with their feet at footY be inside a wall here? */
  isBlocked(x, z, footY = GROUND_Y) {
    for (const box of this.grid.query(x, z)) {
      if (box.top <= footY + STEP_UP_MAX) continue;       // underfoot
      if (box.y >= footY + PLAYER_HEIGHT) continue;       // overhead
      if (overlaps(box, x, z, PLAYER_RADIUS)) return true;
    }
    return false;
  }

  /** Is the point in a river (and not on something that stands in it)? */
  inRiver(x, z) {
    for (const river of this.rivers) {
      for (let i = 0; i < river.points.length - 1; i++) {
        const a = river.points[i];
        const b = river.points[i + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < river.half) return true;
      }
    }
    return false;
  }

  /**
   * Height of what carries a visitor here, given where their feet are now.
   * Without footY: the lowest standing level, i.e. arriving at ground level.
   */
  getGroundLevel(x, z, footY = GROUND_Y) {
    let level = -Infinity;
    for (const box of this.grid.query(x, z)) {
      if (box.top > footY + STEP_UP_MAX || box.top <= level) continue;
      if (overlaps(box, x, z, PLAYER_RADIUS)) level = box.top;
    }
    if (level > GROUND_Y) return level;
    return this.inRiver(x, z) ? GROUND_Y - WADE_DEPTH : GROUND_Y;
  }

  /* ── Per-step movement ────────────────────────────────── */

  /**
   * Move the player by delta, resolving collisions.
   * @param {THREE.Vector3} position - eye position (modified in place)
   * @param {THREE.Vector3} delta - desired horizontal movement
   * @param {number} dt - seconds
   */
  moveAndSlide(position, delta, dt) {
    // Something put the visitor inside a wall (a cancelled tour flight, a
    // landmark jump, a bad save). Set them free instead of pinning them there.
    if (this.isBlocked(position.x, position.z, position.y - PLAYER_HEIGHT)) this._setFree(position);

    if (!this.onGround) this.playerVelocityY -= GRAVITY * dt;
    const heightBefore = position.y;
    position.y += this.playerVelocityY * dt;
    // Head against a balcony or a bridge arch: stop rising instead of ending up
    // inside it.
    if (this.playerVelocityY > 0 && this.isBlocked(position.x, position.z, position.y - PLAYER_HEIGHT)) {
      position.y = heightBefore;
      this.playerVelocityY = 0;
    }
    this._land(position);

    const length = Math.hypot(delta.x, delta.z);
    if (length > 0.0001) {
      const steps = Math.ceil(length / SUBSTEP_SIZE);
      const stepX = delta.x / steps;
      const stepZ = delta.z / steps;
      for (let i = 0; i < steps; i++) {
        const { x, y, z } = position;
        const foot = y - PLAYER_HEIGHT;
        if (!this.isBlocked(position.x + stepX, position.z + stepZ, foot)) {
          position.x += stepX;
          position.z += stepZ;
        } else if (stepX && !this.isBlocked(position.x + stepX, position.z, foot)) {
          position.x += stepX;
        } else if (stepZ && !this.isBlocked(position.x, position.z + stepZ, foot)) {
          position.z += stepZ;
        } else {
          break;
        }
        // Follow the ground inside the step loop: a stair is several treads long
        // and the next tread is only a step once the feet are on this one.
        this._land(position);
        // No headroom on the higher step: it is not a step but a wall.
        if (position.y > y && this.isBlocked(position.x, position.z, position.y - PLAYER_HEIGHT)) {
          position.set(x, y, z);
          break;
        }
      }
    }

    if (this.bounds) {
      position.x = Math.max(this.bounds.minX + PLAYER_RADIUS, Math.min(this.bounds.maxX - PLAYER_RADIUS, position.x));
      position.z = Math.max(this.bounds.minZ + PLAYER_RADIUS, Math.min(this.bounds.maxZ - PLAYER_RADIUS, position.z));
    }
    return { position, onGround: this.onGround };
  }

  /** Settle the feet: step up, step down, touch down, or keep falling. */
  _land(position) {
    const foot = position.y - PLAYER_HEIGHT;
    const ground = this.getGroundLevel(position.x, position.z, foot);
    const rising = this.playerVelocityY > 0;
    if (foot <= ground && !rising) {
      position.y = ground + PLAYER_HEIGHT;
    } else if (this.onGround && foot - ground <= STEP_DOWN_MAX) {
      position.y = ground + PLAYER_HEIGHT;
    } else {
      this.onGround = false;
      return;
    }
    this.playerVelocityY = 0;
    this.onGround = true;
  }

  _setFree(position) {
    const foot = position.y - PLAYER_HEIGHT;
    for (let radius = 0.5; radius <= 24; radius += 0.5) {
      const spokes = Math.max(8, Math.ceil(radius * 6));
      for (let i = 0; i < spokes; i++) {
        const angle = (i / spokes) * Math.PI * 2;
        const x = position.x + Math.sin(angle) * radius;
        const z = position.z + Math.cos(angle) * radius;
        if (!this._insideBounds(x, z) || this.isBlocked(x, z, foot)) continue;
        position.x = x;
        position.z = z;
        return true;
      }
    }
    return false;
  }

  _insideBounds(x, z) {
    const b = this.bounds;
    return !b || (x >= b.minX + PLAYER_RADIUS && x <= b.maxX - PLAYER_RADIUS
      && z >= b.minZ + PLAYER_RADIUS && z <= b.maxZ - PLAYER_RADIUS);
  }

  /** The visitor was placed by hand: no leftover fall speed, feet settled. */
  settle() {
    this.playerVelocityY = 0;
    this.onGround = true;
  }

  /** @returns {boolean} whether the visitor actually left the ground */
  jump(impulse) {
    if (!this.onGround) return false;
    this.playerVelocityY = impulse;
    this.onGround = false;
    return true;
  }

  /* ── Sight ────────────────────────────────────────────── */

  /**
   * First box along a ray, at the height the ray really has there.
   * @returns {{ id: string, distance: number } | null}
   */
  raycast(origin, direction, maxDist = 60, ignoreId = null) {
    const step = 0.5;
    for (let t = 0; t < maxDist; t += step) {
      const x = origin.x + direction.x * t;
      const y = origin.y + direction.y * t;
      const z = origin.z + direction.z * t;
      for (const box of this.grid.query(x, z)) {
        if (box.id === ignoreId || y < box.y || y > box.top) continue;
        if (overlaps(box, x, z, 0)) return { id: box.id, distance: t };
      }
    }
    return null;
  }

  /* ── Arrival point ────────────────────────────────────── */

  /**
   * Standing places around a target, best first: nearest ring, preferred
   * approach, then fanning out symmetrically so a nearby collider does not throw
   * the visitor onto the landmark's least readable side.
   *
   * Angles share the engine's yaw convention with clearViewAzimuth and
   * landmarkYaw (atan2(x, z): 0 faces +z, PI/2 faces +x). A cos/sin mix-up here
   * once rotated every teleport arrival 90 degrees from the occlusion-tested
   * azimuth, landing Aizanoi's temple arrival on the temple's blank short end.
   */
  *standingPlaces(targetX, targetZ, maxRadius, minDistance, preferredAngle) {
    for (let radius = Math.max(6, minDistance); radius < maxRadius; radius += 4) {
      for (let step = 0; step < 16; step++) {
        const direction = step % 2 === 1 ? 1 : -1;
        const angle = preferredAngle + Math.ceil(step / 2) * (Math.PI / 8) * direction;
        const place = this.standingPlace(targetX + Math.sin(angle) * radius, targetZ + Math.cos(angle) * radius);
        if (place) yield place;
      }
    }
  }

  /** This spot as an arrival point, or null: walls, water, or a tree in the face. */
  standingPlace(x, z) {
    if (!this._insideBounds(x, z) || this.isBlocked(x, z, GROUND_Y) || this.inRiver(x, z)) return null;
    if (this.keepClear.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) return null;
    return { x, z, y: this.getGroundLevel(x, z) };
  }

  /** Nearest collision-free standing place around a target. */
  findSafeSpawn(targetX, targetZ, maxRadius = 160, minDistance = 0, preferredAngle = 0) {
    // Never demand a stand-off beyond the search ring, or no candidate qualifies
    // and the visitor lands on the (indoor) centre point.
    const nearest = Math.min(minDistance, maxRadius - 20);
    if (nearest <= 0 && !this.isBlocked(targetX, targetZ, GROUND_Y)) {
      return { x: targetX, z: targetZ, y: this.getGroundLevel(targetX, targetZ) };
    }
    for (const place of this.standingPlaces(targetX, targetZ, maxRadius, nearest, preferredAngle)) return place;
    return { x: targetX, z: targetZ, y: this.getGroundLevel(targetX, targetZ) };
  }
}

/* ── Export constants ──────────────────────────────────────── */
export { PLAYER_RADIUS, PLAYER_HEIGHT, STEP_UP_MAX, GRAVITY, GROUND_Y };
