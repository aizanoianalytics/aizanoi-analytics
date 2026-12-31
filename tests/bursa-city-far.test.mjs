import test from 'node:test';
import assert from 'node:assert/strict';
import { Far, atLeast, gridIndex, hazed } from '../frontend/arcade/bursa-city/js/gfx/far.js';

test('houses are cut off behind the last one large enough', () => {
  const sizes = Float32Array.from([30, 20, 12, 12, 7, 3]);
  assert.equal(atLeast(sizes, 0), 6);
  assert.equal(atLeast(sizes, 12), 4);
  assert.equal(atLeast(sizes, 12.5), 2);
  assert.equal(atLeast(sizes, 99), 0);
});

test('a coarser grid covers the same land, whatever the step', () => {
  const area = (w, h, step) => {
    const idx = gridIndex(w, h, step), grid = (w + 1) * (h + 1);
    let sum = 0;
    for (let k = 0; k < idx.length; k += 3) {
      const t = idx.slice(k, k + 3);
      if (t.some((v) => v >= grid)) continue;
      const p = t.map((v) => [v % (w + 1), Math.floor(v / (w + 1))]);
      const a = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
      assert.ok(a < 0, 'all turned the same way');
      sum -= a / 2;
    }
    return sum;
  };
  for (const [w, h] of [[54, 54], [55, 20], [7, 3]]) for (const step of [1, 2, 3]) assert.equal(area(w, h, step), w * h);
  const most = Math.max(...gridIndex(5, 4, 2));
  assert.ok(most < 6 * 5 + 2 * 6 + 2 * 5, 'the hem stays within its own corners');
});

test('sheets hide behind haze and under detailed tiles', () => {
  const geometry = { drawRange: { start: 0, count: Infinity }, setDrawRange(start, count) { this.drawRange = { start, count }; } };
  const mesh = { geometry, visible: true };
  const far = new Far();
  let covered = false;
  far.add(mesh, [0, 0, 100, 100], (d) => (d < 50 ? [0, 9] : [9, 3]), () => covered);
  far.update(50, 50, 0.0005);
  assert.deepEqual([mesh.visible, geometry.drawRange.count], [true, 9]);
  far.update(300, 50, 0.0005);
  assert.deepEqual(geometry.drawRange, { start: 9, count: 3 });
  covered = true;
  far.update(50, 50, 0.0005);
  assert.equal(mesh.visible, false);
  covered = false;
  far.update(100 + hazed(0.014) + 1, 50, 0.014);
  assert.equal(mesh.visible, false);
});
