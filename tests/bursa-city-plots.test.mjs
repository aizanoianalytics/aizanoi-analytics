import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Plots } from '../frontend/arcade/bursa-city/js/world/plots.js';

const dir = new URL('../frontend/arcade/bursa-city/data/world/', import.meta.url);
const { meta } = JSON.parse(readFileSync(new URL('world.json', dir)));
const asked = [];
const get = async (name) => {
  asked.push(name);
  const b = readFileSync(new URL(name, dir));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const open = () => new Plots(get, { x0: meta.rect[0], z0: meta.rect[1], tile: meta.tile }).open();

test('the start asks for a small part of the ground only', async () => {
  asked.length = 0;
  const p = await open();
  await p.near(-40, 330, 700);
  const sum = asked.reduce((n, f) => n + readFileSync(new URL(f, dir)).length, 0);
  assert.ok(asked.length <= 6 && sum < 4e6, `${asked.length} files, ${sum} bytes`);
  assert.equal([...p.tiles()].length, 2767);
});

test('tiles cover their square, and their triangles look up', async () => {
  const p = await open();
  await p.near(-40, 330, 700);
  const [i, j] = [Math.floor((-40 - meta.rect[0]) / meta.tile), Math.floor((330 - meta.rect[1]) / meta.tile)];
  assert.equal(p.ready(i, j), true);
  const { xz, index, sid } = p.read(i, j);
  let area = 0;
  for (let k = 0; k < index.length; k += 3) {
    const [a, b, c] = [index[k], index[k + 1], index[k + 2]].map((v) => [xz[v * 2] / 100, xz[v * 2 + 1] / 100]);
    const s = ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])) / 2;
    assert.ok(s > -0.01);
    area += s;
  }
  assert.ok(Math.abs(area - meta.tile ** 2) < 5, `${area}`);
  assert.ok(sid.every((s) => s < meta.surfaces.length));
  assert.ok(index.every((v) => v < sid.length));
});

test('a tile whose square is missing sends for it and says so', async () => {
  const p = await open();
  assert.equal(p.ready(0, 50), false);
  const plot = p.at(0, 50);
  await plot.busy;
  assert.equal(p.ready(0, 50), true);
});
