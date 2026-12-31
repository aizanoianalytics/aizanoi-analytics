/** Puts the city together, in the order the parts need each other, and keeps far things switched off. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { World } from './data.js';
import { buildGround } from './ground.js';
import { buildBuildings } from './buildings.js';
import { buildEstates } from './estates.js';
import { buildTrees, season, tuneTrees } from './trees.js';
import { buildDressing, stopFaces } from './dressing.js';
import { buildLandmarks, updateLandmarks } from './landmarks.js';
import { buildGreenery, updateGreenery } from './greenery.js';
import { buildClutter } from './clutter.js';
import { buildScenery } from './scenery.js';
import { holdStairs } from './landmarks/rail.js';
import { buildStreets } from './streets.js';
import { tidy } from './tidy.js';
import { buildLife } from './life.js';
import { dressUp } from './sights.js';
import { buildMaps } from '../gfx/maps.js';
import { loadTextures } from '../gfx/textures.js';
import { Field } from '../gfx/field.js';
import { buildHorizon, hall, showed } from '../gfx/seen.js';
import { Stream, detail } from './stream.js';
import { Far } from '../gfx/far.js';
import { still } from '../gfx/moved.js';
import { releaseTexture, releaseTree } from '../gfx/release.js';
import { U } from '../gfx/shading.js';

const box = new THREE.Box3();
const near = new THREE.Vector3();
/** Groups whose geometry nobody reads or changes once it is built. */
const STILL = new Set(['ground', 'buildings', 'estates', 'dressing', 'landmarks', 'streets', 'life', 'stops']);

/** The small steps get the large sheets at half size, a quarter of the memory: phones have little, and draw fewer pixels anyway. */
async function halve() {
  const all = new Set();
  const see = (o) => {
    for (const m of [o.material].flat()) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (m?.[k]) all.add(m[k]);
  };
  for (const g of G.scene.children) if (STILL.has(g.name)) g.traverse(see);
  for (const k of G.field.kinds.values()) k.lods.forEach(see);
  await Promise.all([...all].map(async (t) => {
    const { image } = t, bitmap = !!image?.close && !t.flipY;
    if (!(bitmap || image?.getContext) || t.version === 0 || Math.max(image.width, image.height) < 2048) return;
    const [w, h] = [image.width >> 1, image.height >> 1];
    if (bitmap) t.image = await createImageBitmap(image, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
    else {
      t.image = Object.assign(document.createElement('canvas'), { width: w, height: h });
      t.image.getContext('2d').drawImage(image, 0, 0, w, h);
    }
    t.needsUpdate = true;
    if (bitmap) image.close();
    else image.width = image.height = 1;
  }));
}

/** What was painted for the city while it was built is never painted over. */
function painted() {
  const users = new Map();
  const see = (o) => {
    for (const { map } of [o.material].flat()) if (map?.isCanvasTexture) users.set(map.image, (users.get(map.image) ?? new Set()).add(map));
  };
  for (const g of G.scene.children) if (STILL.has(g.name)) g.traverse((o) => o.isMesh && see(o));
  for (const k of G.field.kinds.values()) k.lods.forEach(see);
  for (const list of users.values()) if (list.size === 1) for (const t of list) releaseTexture(t);
}

export class City {
  way = 0;
  /** `way` at which one of the ranged things has to be asked again. */
  due = 0;
  eye = new THREE.Vector3();
  async load(progress = () => {}) {
    const world = (this.world = new World());
    await Promise.all([world.load((p) => progress(p * 0.25)), loadTextures((p) => progress(0.25 + p * 0.35))]);
    G.world = world;
    const breathe = () => new Promise((r) => setTimeout(r));
    G.field = new Field(G.scene);
    G.stream = new Stream();
    G.far = new Far();
    G.scene.add(buildGround(world));
    progress(0.7);
    await breathe();
    G.scene.add(buildBuildings(world));
    G.scene.add(buildEstates(world));
    progress(0.85);
    await breathe();
    buildMaps(world);
    await buildTrees(world);
    G.scene.add(await buildDressing(world));
    G.scene.add(await buildLandmarks(world));
    const greenery = await buildGreenery(world);
    G.scene.add(greenery);
    G.scene.add(await buildClutter(world));
    await buildScenery(world);
    G.scene.add(buildStreets(world));
    greenery.userData.hedges();
    tidy(world);
    holdStairs(world);
    G.scene.add(buildLife(world));
    G.scene.add(stopFaces(world));
    tuneTrees();
    buildHorizon(world);
    G.field.settle();
    world.facades.cells = world.facades.map.image.data; // the same bytes the graphics card reads: millions of windows need no second list
    progress(0.95);
    await breathe();
    if (/low/.test(G.settings.quality)) await halve();
    for (const m of G.ranged) m.userData.box = box.setFromObject(m).clone();
    // From here on everything stands where it stands: what was only needed to find the places goes.
    world.settle();
    world.facades.settle();
    for (const g of G.scene.children) if (STILL.has(g.name)) {
      releaseTree(g);
      // Thousands of tiles that lie where their numbers say: nobody needs to ask them every picture whether they have moved.
      if (g.name !== 'landmarks') {
        g.updateMatrixWorld = still;
        hall(g);
      }
      // A big wheel, a carousel, a barrier: whatever else stands there is asked now and then whether it has begun to move.
      else g.userData.seldom = true;
    }
    for (const u of [U.uLampMap, U.uHeadMap, U.uHeightMap]) releaseTexture(u.value, { exact: true });
    painted();
    progress(1);
  }

  update(dt) {
    const eye = G.camera.position;
    if (Math.hypot(eye.x - this.x, eye.z - this.z) < 150) {
      if (G.frame % 10 === 5) G.stream.look(eye.x, eye.z);
    } else {
      const { x, z } = eye;
      G.stream.flush(x, z, 260);
      // Somewhere else all at once: the ground there may still be on its way.
      const { plots } = this.world;
      if (!plots.has(x, z, 260)) void plots.near(x, z, 260).then(() => Math.hypot(this.x - x, this.z - z) < 260 && G.stream.flush(this.x, this.z, 260), () => {});
    }
    [this.x, this.z] = [eye.x, eye.z];
    G.stream.run(4);
    if (G.frame % 10 === 0) {
      season(G.sky.date);
      dressUp(G.sky.date);
      tuneTrees();
      const k = detail();
      if (G.far.update(eye.x, eye.z, U.uFogA.value.w)) showed();
      // Each is asked again once one has come far enough for the answer to change.
      this.way += this.eye.distanceTo(eye);
      this.eye.copy(eye);
      if (k !== this.k) this.way += 1e5;
      this.k = k;
      if (this.way < this.due) return this.rest(dt);
      this.due = Infinity;
      for (const m of G.ranged) {
        const u = m.userData;
        if (this.way < u.due) {
          if (u.due < this.due) this.due = u.due;
          continue;
        }
        const spare = u.box.clampPoint(eye, near).distanceTo(eye) - u.range * k;
        if (m.visible !== spare < 0) showed();
        m.visible = spare < 0;
        u.due = this.way + Math.abs(spare);
        if (u.due < this.due) this.due = u.due;
      }
    }
    this.rest(dt);
  }
  rest(dt) {
    updateLandmarks(dt);
    updateGreenery(dt);
    G.field.update();
  }
}
