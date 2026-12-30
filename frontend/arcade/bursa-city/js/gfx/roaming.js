/** Birds wherever the player goes: a few flocks move house, out of sight, when he has left them behind. */
import { G, TAU } from '../core/g.js';
import { SURF } from '../world/data.js';

const FLOOR = new Set([SURF.walk, SURF.paved, SURF.lawn, SURF.yard, SURF.concrete, SURF.apron]);
/** kind, how far away it is given up, nearest and furthest new home, height over the ground */
const HOMES = [
  ['pigeon', 150, 38, 95, 0], ['pigeon', 170, 55, 120, 0],
  ['swift', 230, 20, 90, 36], ['gull', 380, 60, 200, 42],
];

/** A place for a flock on open ground; behind the camera, or so far that nobody sees it arrive. */
function home(eye, near, far, sky) {
  const d = G.camera.getWorldDirection(home.dir ??= G.camera.position.clone());
  const ahead = Math.atan2(d.x, d.z);
  for (let i = 0; i < 14; i++) {
    const r = near + Math.random() * (far - near);
    const a = r > 70 || sky ? Math.random() * TAU : ahead + Math.PI + (Math.random() - 0.5) * 3.4;
    const [x, z] = [eye.x + Math.sin(a) * r, eye.z + Math.cos(a) * r];
    if (sky || (FLOOR.has(G.world.surface(x, z)) && FLOOR.has(G.world.surface(x + 3, z + 3)) && (G.world.nearestRoad(x, z)?.d ?? 99) > 5)) return [x, z];
  }
  return null;
}

/** Called with the list the birds are drawn from (gfx/fx.js). */
export function roam(flocks, eye) {
  if (G.time < (roam.next ?? 0) || !G.world) return;
  roam.next = G.time + 1.5;
  const month = G.sky.month;
  for (const [i, [kind, leave, near, far, up]] of HOMES.entries()) {
    let f = flocks.find((o) => o.home === i);
    if (f && Math.hypot(f.x - eye.x, f.z - eye.z) < leave) continue;
    // Swifts come from Africa in April and are gone by September.
    const p = kind === 'swift' && (month < 3 || month > 7) ? null : home(eye, near, far, up > 0);
    if (!p) {
      if (f) f.x = 1e9;
      continue;
    }
    if (!f) flocks.push((f = make(kind, i)));
    [f.x, f.z] = p;
    if (up) f.base = G.world.height(...p) + up;
    else {
      Object.assign(f, { perch: true, lift: 0, rise: 0 });
      for (const b of f.birds) b.y = G.world.height(f.x + Math.sin(f.heading + b.a) * b.r, f.z + Math.cos(f.heading + b.a) * b.r);
    }
  }
}

function make(kind, i) {
  const f = { kind, home: i, x: 0, z: 0, heading: Math.random() * TAU };
  if (kind !== 'pigeon') return Object.assign(f, kind === 'swift' ? { r: 55, n: 11, base: 40 } : { r: 60, n: 5, base: 45 });
  return Object.assign(f, {
    perch: true, lift: 0, rise: 0,
    birds: Array.from({ length: 9 }, (_, k) => {
      const shade = 0.24 + Math.random() * 0.2;
      return { a: (k / 9) * TAU + Math.random() * 0.4, r: 0.6 + Math.random() * 3.4, h: Math.random() * 4 - 1.5, seed: Math.random() * TAU, face: Math.random() * TAU, y: 0, col: [shade, shade * 1.02, shade * 1.08] };
    }),
  });
}
