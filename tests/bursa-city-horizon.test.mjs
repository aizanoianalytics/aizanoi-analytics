import test from 'node:test';
import assert from 'node:assert/strict';
import { Horizon } from '../frontend/arcade/bursa-city/js/gfx/horizon.js';

const box = (x0, z0, x1, z1, top, base = 0) => ({ pts: [x0, z0, x1, z0, x1, z1, x0, z1], n: 4, base, top });

test('a house hides what is lower and behind it, and nothing else', () => {
  const h = new Horizon([box(-15, 30, 15, 42, 12)]);
  h.look(0, 1.7, 0);
  assert.equal(h.hides(0, 80, 3, 5), true, 'a tree behind');
  assert.equal(h.hides(0, 80, 3, 40), false, 'a tower behind');
  assert.equal(h.hides(0, 20, 1, 2), false, 'a car before it');
  assert.equal(h.hides(0, -80, 3, 5), false, 'behind the back');
  assert.equal(h.hides(60, 80, 3, 5), false, 'beside it');
  assert.equal(h.hides(0, 36, 2, 5), false, 'inside it');
});

test('from inside a house nothing is hidden by it', () => {
  const h = new Horizon([box(-15, -10, 15, 10, 12)]);
  h.look(0, 1.7, 0);
  for (let a = 0; a < 6.28; a += 0.1) assert.equal(h.hides(Math.sin(a) * 60, Math.cos(a) * 60, 1, 1), false);
});

/** Whether the line from e to p is blocked, worked out house by house. */
function blocked(houses, e, p) {
  for (const b of houses) {
    const n = b.n;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [ax, az, bx, bz] = [b.pts[i * 2], b.pts[i * 2 + 1], b.pts[j * 2], b.pts[j * 2 + 1]];
      const [dx, dz, ex, ez] = [p[0] - e[0], p[2] - e[2], bx - ax, bz - az];
      const c = dx * ez - dz * ex;
      if (Math.abs(c) < 1e-9) continue;
      const t = ((ax - e[0]) * ez - (az - e[2]) * ex) / c, u = ((ax - e[0]) * dz - (az - e[2]) * dx) / c;
      if (t > 0 && t < 1 && u >= -1e-6 && u <= 1 + 1e-6 && e[1] + (p[1] - e[1]) * t < b.top) return true;
    }
  }
  return false;
}

test('nothing that can be seen is ever left out, wherever the eye strays within its slack', () => {
  let seed = 5;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let hidden = 0, asked = 0;
  for (let round = 0; round < 40; round++) {
    const houses = [];
    for (let i = 0; i < 60; i++) {
      const [x, z, w, d, a] = [(rnd() - 0.5) * 500, (rnd() - 0.5) * 500, 6 + rnd() * 25, 6 + rnd() * 16, rnd() * 3];
      const at = (u, v) => [x + Math.cos(a) * u * w - Math.sin(a) * v * d, z + Math.sin(a) * u * w + Math.cos(a) * v * d];
      const pts = i % 5 ? [at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5)] : [at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0), at(0, 0), at(0, 0.5), at(-0.5, 0.5)];
      houses.push({ pts: pts.flat(), n: pts.length, base: 0, top: 3 + rnd() * 18 });
    }
    const h = new Horizon(houses);
    const slack = round % 2 ? 2 : 0;
    h.look(0, 1.6, 0, slack);
    for (let i = 0; i < 300; i++) {
      const [a, d, r, top] = [rnd() * 6.283, 20 + rnd() * 280, 0.5 + rnd() * 5, rnd() * 9];
      const [x, z] = [Math.sin(a) * d, Math.cos(a) * d];
      asked++;
      if (!h.hides(x, z, r, top)) continue;
      hidden++;
      for (let k = 0; k < 12; k++) {
        const [b, s, c, t] = [rnd() * 6.283, Math.sqrt(rnd()) * r, rnd() * 6.283, Math.sqrt(rnd()) * slack];
        const eye = [Math.sin(c) * t, 1.6, Math.cos(c) * t];
        assert.ok(blocked(houses, eye, [x + Math.sin(b) * s, rnd() * top, z + Math.cos(b) * s]), `round ${round}, ${x | 0} ${z | 0}`);
      }
    }
  }
  assert.ok(hidden > asked * 0.3, `${hidden} of ${asked} hidden`);
});
