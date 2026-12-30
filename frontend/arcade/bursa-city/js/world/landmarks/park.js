/** Theme-park corner: ferris wheel, carousel, ticket booth and string lights. */
import * as THREE from '../../vendor/three.module.min.js';
import { seeded, clamp } from '../../core/g.js';
import { Mesher } from '../../gfx/mesher.js';
import {
  Kit, M, use, face, rod, bar, quadOut, triOut, findSpot, freeWalk, insideBuilding, solidBlocked,
} from './kit.js';
import { inCity } from '../bounds.js';

const GROUND = (world, x, z) => world.terrain(x, z) + (world.meta?.lift?.[world.surface(x, z)] ?? 0.08);
const WHEEL_R = 12;
const WHEEL_H = 13.7;

function localToWorld(cx, cz, heading, lx, lz) {
  const c = Math.cos(heading), s = Math.sin(heading);
  return [cx + c * lx + s * lz, cz - s * lx + c * lz];
}

function clearPad(world, x, z, r, occ) {
  if (!inCity(x, z, r + 4)) return false;
  for (const o of occ) if (Math.hypot(x - o.x, z - o.z) < o.r + r) return false;
  for (let dx = -r; dx <= r; dx += Math.max(2, r / 2))
    for (let dz = -r; dz <= r; dz += Math.max(2, r / 2)) {
      if (Math.hypot(dx, dz) > r) continue;
      const px = x + dx, pz = z + dz;
      const sf = world.surface(px, pz);
      if ([0, 4, 10].includes(sf) || insideBuilding(world, px, pz)) return false;
      if (solidBlocked(world, px, pz, GROUND(world, px, pz), 0.5)) return false;
    }
  return true;
}

function wheelMesh(mats) {
  const m = new Mesher({ extra: true });
  use(m, 'steel', 0xc8cdd0, 0.75);
  const seg = 28;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const p0 = [Math.sin(a0) * WHEEL_R, Math.cos(a0) * WHEEL_R, 0];
    const p1 = [Math.sin(a1) * WHEEL_R, Math.cos(a1) * WHEEL_R, 0];
    bar(m, p0, p1, 0.24, 0.24);
    bar(m, [p0[0] * 0.87, p0[1] * 0.87, 0], [p1[0] * 0.87, p1[1] * 0.87, 0], 0.12, 0.12);
  }
  use(m, 'steel', 0x9ea5a8, 0.85);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const p = [Math.sin(a) * WHEEL_R, Math.cos(a) * WHEEL_R, 0];
    rod(m, [0, 0, 0], p, 0.075, 0.075, 4);
    const a2 = ((i + 1) / 14) * Math.PI * 2;
    const q = [Math.sin(a2) * WHEEL_R * 0.87, Math.cos(a2) * WHEEL_R * 0.87, 0];
    bar(m, p, q, 0.055, 0.055);
  }
  use(m, 'iron', 0x555b5d, 0.8);
  rod(m, [0, 0, -0.75], [0, 0, 0.75], 0.55, 0.55, 10, true);
  // Rim lamps: green-white alternating.
  for (let i = 0; i < 28; i++) {
    const a = ((i + 0.5) / 28) * Math.PI * 2;
    const x = Math.sin(a) * (WHEEL_R + 0.12), y = Math.cos(a) * (WHEEL_R + 0.12);
    m.data = [0, 0.4, 0, 1];
    m.color = i % 2 ? [0.95, 0.92, 0.78] : [0.35, 0.9, 0.5];
    m.box(x, y, 0.16, 0.18, 0.18, 0.16);
    m.box(x, y, -0.16, 0.18, 0.18, 0.16);
  }
  const geo = m.build();
  const mat = mats.lmPlain;
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  group.add(mesh);
  // Gondolas hang level as the wheel turns.
  const cabins = [];
  const colors = [0xd63d32, 0xe0b326, 0x2e6fb0, 0x3f8c4d];
  const cabinGeos = colors.map((col) => {
    const cm = new Mesher({ extra: true });
    use(cm, 'paint', col, 0.9);
    cm.box(0, -0.6, 0, 1.45, 1.05, 1.25);
    use(cm, 'plain', 0xe9e5d8, 0.85);
    cm.box(0, -0.04, 0, 1.6, 0.12, 1.4);
    use(cm, 'glass', 0x3b5662, 0.85);
    cm.box(0, -0.52, 0.64, 1.05, 0.55, 0.04);
    cm.box(0, -0.52, -0.64, 1.05, 0.55, 0.04);
    cm.box(0.73, -0.52, 0, 0.04, 0.55, 1.05);
    cm.box(-0.73, -0.52, 0, 0.04, 0.55, 1.05);
    use(cm, 'steel', 0x8d9396, 0.85);
    cm.box(0, -0.12, 0, 0.08, 0.24, 0.08);
    return cm.build();
  });
  const gMat = mats.lmPlain;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const g = new THREE.Object3D();
    g.position.set(Math.sin(a) * WHEEL_R, Math.cos(a) * WHEEL_R, 0);
    const meshG = new THREE.Mesh(cabinGeos[i % cabinGeos.length], gMat);
    meshG.position.set(0, -1.35, 0);
    meshG.castShadow = true;
    meshG.receiveShadow = true;
    meshG.matrixAutoUpdate = false;
    meshG.updateMatrix();
    g.add(meshG);
    group.add(g);
    cabins.push(g);
  }
  group.userData.gondolas = cabins;
  return group;
}

function carouselMesh(mats) {
  const m = new Mesher({ extra: true });
  use(m, 'plain', 0xd8d2c2, 0.95);
  m.tube(0, 0, 0, 5.0, 5.0, 0.32, 20, true);
  use(m, 'plain', 0xbfb7a5, 0.95);
  m.tube(0, 0.32, 0, 4.6, 4.6, 0.16, 20, false);
  use(m, 'plain', 0xc42b24, 0.85);
  m.tube(0, 0.3, 0, 0.4, 0.32, 4.0, 10, false);
  // Striped canopy roof.
  const seg = 16, R = 5.6, ey = 3.95, ty = 5.0;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const c = i % 2 ? [0.72, 0.12, 0.1] : [0.92, 0.89, 0.78];
    m.data = [0, 0.5, 0, 0];
    m.color = c;
    const p0 = [Math.sin(a0) * R, ey, Math.cos(a0) * R];
    const p1 = [Math.sin(a1) * R, ey, Math.cos(a1) * R];
    triOut(m, p0, p1, [0, ty, 0], 0, 1, 0);
    const p0b = [Math.sin(a0) * R, ey - 0.32, Math.cos(a0) * R];
    const p1b = [Math.sin(a1) * R, ey - 0.32, Math.cos(a1) * R];
    quadOut(m, p0b, p1b, p1, p0, Math.sin((a0 + a1) / 2), 0.2, Math.cos((a0 + a1) / 2));
  }
  use(m, 'gloss', 0xd7b249);
  m.sphere(0, ty + 0.3, 0, 0.34, 8, 5);
  rod(m, [0, ty + 0.55, 0], [0, ty + 1.2, 0], 0.05, 0.025, 5);
  // Horses on brass poles.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const px = Math.sin(a) * 3.45, pz = Math.cos(a) * 3.45;
    use(m, 'gloss', 0xd7b249);
    rod(m, [px, 0.32, pz], [px, 3.95, pz], 0.055, 0.055, 5);
    const hx = px, hz = pz;
    const y = 1.25 + (i % 2) * 0.25;
    use(m, 'plain', i % 2 ? 0xf2efe4 : 0xe8dcc0, 0.9);
    m.at(hx, y, hz, a + Math.PI / 2, () => {
      m.box(0, 0.2, 0, 0.95, 0.44, 0.34);
      m.box(0.4, 0.46, 0, 0.3, 0.44, 0.28);
      m.box(0.55, 0.66, 0, 0.32, 0.24, 0.22);
      for (const sx of [-0.32, 0.32]) for (const sz of [-0.11, 0.11]) m.box(sx, -0.06, sz, 0.09, 0.42, 0.09);
      use(m, 'plain', 0x8c3a26, 0.85);
      m.box(0, 0.46, 0, 0.38, 0.05, 0.38);
      m.box(0.68, 0.72, 0, 0.14, 0.18, 0.18);
    });
  }
  // Canopy lamps.
  for (let i = 0; i < seg; i++) {
    const a = ((i + 0.5) / seg) * Math.PI * 2;
    m.data = [0, 0.4, 0, 1];
    m.color = i % 2 ? [1, 0.86, 0.55] : [0.8, 0.95, 0.6];
    m.box(Math.sin(a) * (R - 0.1), ey - 0.28, Math.cos(a) * (R - 0.1), 0.15, 0.15, 0.15);
  }
  const obj = new THREE.Group();
  const mesh = new THREE.Mesh(m.build(), mats.lmPlain);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  obj.add(mesh);
  return obj;
}

function ticketBooth(k, world, mats, x, z, heading) {
  const m = k.plain();
  const y = GROUND(world, x, z);
  const w = 2.9, d = 2.2, h = 2.5;
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const loc = (lx, lz) => [x + cos * lx + sin * lz, z - sin * lx + cos * lz];
  m.at(x, y, z, heading, () => {
    use(m, 'plain', 0xe2d9c4, 0.95);
    m.box(0, 0.06, 0, w + 0.3, 0.12, d + 0.3);
    m.box(0, h / 2, -d / 2, w, h, 0.14);
    m.box(-w / 2, h / 2, 0, 0.14, h, d);
    m.box(w / 2, h / 2, 0, 0.14, h, d);
    m.box(0, 0.55, d / 2, w, 1.1, 0.14);
    m.box(0, h - 0.35, d / 2, w, 0.7, 0.14);
    use(m, 'glass', 0x6e8c98, 0.9);
    m.box(0, 1.55, d / 2, w - 0.5, 1.0, 0.04);
    use(m, 'plain', 0xc42b24, 0.85);
    for (let i = 0; i < 6; i++) m.box(-w / 2 + 0.2 + i * ((w - 0.4) / 5), 0.55, d / 2 + 0.75, 0.38, 0.06, 1.45);
    for (const sx of [-w / 2, w / 2]) rod(m, [sx, 0, d / 2 + 1.35], [sx, 2.2, d / 2 + 1.35], 0.035, 0.035, 4);
    use(m, 'lamp', 0xfff0c8);
    m.data = [0, 0.4, 0, 0.8];
    m.color = [1, 0.92, 0.74];
    m.box(0, h - 0.12, 0.1, 1.2, 0.07, 0.24, '+y');
  });
  const sign = k.map();
  sign.at(x, y, z, heading, () => face(sign, 2.15, 0.5, h - 0.38, d / 2 + 0.1, mats.uv('bilet'), false));
  k.plain();
  const pA = loc(-w / 2, -d / 2), pB = loc(w / 2, -d / 2), pC = loc(w / 2, d / 2), pD = loc(-w / 2, d / 2);
  const seg = (a, b) => world.solid.addSeg(a[0], a[1], b[0], b[1], y - 1, y + h, 'ticket-booth');
  seg(pA, pB); seg(pA, pD); seg(pB, pC); seg(pD, pC);
}

function stringLights(k, world, center, heading, occ) {
  const m = k.plain();
  const poles = [];
  for (const [lx, lz] of [[-10, -9], [10, -9], [10, 9], [-10, 9]]) {
    const q = localToWorld(center.x, center.z, heading, lx, lz);
    let x = q[0], z = q[1];
    if ([0, 4, 10].includes(world.surface(x, z)) || insideBuilding(world, x, z)) {
      const p = findSpot(world, x * 0.6 + center.x * 0.4, z * 0.6 + center.z * 0.4, 12, (ax, az) => freeWalk(world, ax, az, 0.6));
      if (!p) continue;
      x = p.x; z = p.z;
    }
    const gy = GROUND(world, x, z);
    use(m, 'steel', 0x5d6466, 0.85);
    m.tube(x, gy - 0.4, z, 0.075, 0.06, 4.9, 6, false);
    m.box(x, gy + 0.15, z, 0.4, 0.3, 0.4);
    world.solid.addPost(x, z, 0.14, gy - 1, gy + 4.6, 'light-pole');
    poles.push({ x, z, y: gy + 4.5 });
  }
  const cols = [[1, 0.86, 0.55], [1, 0.35, 0.28], [0.45, 0.9, 0.5], [0.4, 0.64, 1]];
  for (let i = 0; i < poles.length; i++) {
    const a = poles[i], b = poles[(i + 1) % poles.length];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(6, Math.round(L / 1.1));
    let prev = null;
    for (let q = 0; q <= n; q++) {
      const t = q / n;
      const sag = 4 * t * (1 - t) * 1.1;
      const p = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag, a.z + (b.z - a.z) * t];
      if (prev) {
        use(m, 'iron', 0x2b2e2f, 0.85);
        rod(m, prev, p, 0.018, 0.018, 4);
      }
      if (q > 0 && q < n) {
        m.data = [0, 0.4, 0, 1];
        m.color = cols[(q + i) % cols.length];
        m.box(p[0], p[1] - 0.12, p[2], 0.14, 0.16, 0.14);
      }
      prev = p;
    }
  }
}

export function buildThemePark(world, mats, parent) {
  const center = { x: 530, z: -475 };
  const occ = [];
  const wheelSpot = findSpot(world, center.x, center.z, 42, (x, z) => clearPad(world, x, z, 11.5, occ), 2.5) ??
    findSpot(world, center.x, center.z, 55, (x, z) => clearPad(world, x, z, 8.5, occ), 2.5) ?? center;
  occ.push({ x: wheelSpot.x, z: wheelSpot.z, r: 12 });
  const road = world.nearestRoad(wheelSpot.x, wheelSpot.z);
  const heading = road ? Math.atan2(road.tx, road.tz) : 0;
  const k = new Kit('theme_park');
  const m = k.plain();
  const gy = world.terrain(wheelSpot.x, wheelSpot.z);
  // Static wheel supports.
  for (const side of [-1, 1]) {
    const zoff = side * 1.65;
    for (const sx of [-1, 1]) {
      const A = localToWorld(wheelSpot.x, wheelSpot.z, heading, sx * 5.4, zoff);
      const B = localToWorld(wheelSpot.x, wheelSpot.z, heading, 0, zoff);
      const ay = world.terrain(A[0], A[1]);
      use(m, 'steel', 0x9da4a7, 0.85);
      bar(m, [A[0], ay - 0.4, A[1]], [B[0], gy + WHEEL_H, B[1]], 0.3, 0.3);
      use(m, 'plain', 0x9e9c94, 0.95);
      m.box(A[0], ay + 0.3, A[1], 1.4, 0.8, 1.4);
      world.solid.addPost(A[0], A[1], 0.55, ay - 1, ay + 3, 'ferris');
    }
    const A0 = localToWorld(wheelSpot.x, wheelSpot.z, heading, -5.4, zoff);
    const A1 = localToWorld(wheelSpot.x, wheelSpot.z, heading, 5.4, zoff);
    use(m, 'steel', 0x8d9497, 0.85);
    bar(m, [A0[0], world.terrain(A0[0], A0[1]) + 2.2, A0[1]], [A1[0], world.terrain(A1[0], A1[1]) + 2.2, A1[1]], 0.16, 0.16);
  }
  for (const side of [-1, 1]) {
    const c = localToWorld(wheelSpot.x, wheelSpot.z, heading, 0, side * 1.65);
    use(m, 'steel', 0x8d9497, 0.85);
    rod(m, [c[0], gy + WHEEL_H, c[1]], [c[0], gy + WHEEL_H + 0.55, c[1]], 0.32, 0.26, 10, true);
  }
  // Rotating parts.
  const wheel = wheelMesh(mats);
  wheel.position.set(wheelSpot.x, gy + WHEEL_H, wheelSpot.z);
  wheel.rotation.y = heading;
  wheel.name = 'ferris_wheel';
  parent.add(wheel);
  world.wheel = wheel;
  // Carousel.
  const carSpot = findSpot(world, center.x, center.z + 4, 45, (x, z) => clearPad(world, x, z, 6.2, occ), 2.5) ?? { x: center.x + 14, z: center.z + 14 };
  occ.push({ x: carSpot.x, z: carSpot.z, r: 6.5 });
  const car = carouselMesh(mats);
  car.position.set(carSpot.x, GROUND(world, carSpot.x, carSpot.z), carSpot.z);
  car.name = 'carousel';
  parent.add(car);
  world.carousel = car;
  // Booth and lights on the remaining free ground.
  const boothSpot = findSpot(world, center.x, center.z, 38, (x, z) => clearPad(world, x, z, 2.8, occ), 2) ?? { x: center.x + 8, z: center.z + 8 };
  occ.push({ x: boothSpot.x, z: boothSpot.z, r: 3 });
  const bh = Math.atan2(center.x - boothSpot.x, center.z - boothSpot.z);
  ticketBooth(k, world, mats, boothSpot.x, boothSpot.z, bh);
  stringLights(k, world, { x: (wheelSpot.x + carSpot.x) / 2, z: (wheelSpot.z + carSpot.z) / 2 }, heading, occ);
  k.flush(parent, mats, { range: 460 });
  world.theme = { x: center.x, z: center.z, wheel: { x: wheelSpot.x, z: wheelSpot.z }, carousel: { x: carSpot.x, z: carSpot.z }, booth: { x: boothSpot.x, z: boothSpot.z } };
}
