/* Football paints every animation frame: one full paint per frame, interpolated between two steps. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createWindow } from './fixtures/arcade-mini-dom.mjs';

function renderer() {
  const env = createWindow();
  vm.createContext(env.window);
  vm.runInContext(readFileSync(new URL('../frontend/arcade/football/renderer.js', import.meta.url), 'utf8'), env.window);
  const canvas = env.document.createElement('canvas');
  canvas.width = 900; canvas.height = 460;
  const context = canvas.getContext('2d');
  const arcs = [];
  let paints = 0;
  context.arc = (x, y, r) => arcs.push([x, y, r]);
  context.shadow = null;
  const save = context.save;
  context.save = () => { paints++; save(); };
  return { api: env.window.FootballRenderer.create(canvas), balls: () => arcs.filter(([, , r]) => r === 10), arcs, paints: () => paints };
}
const state = (step, x) => ({ step, phase: 'play', kickoffTeam: 'red', ball: { x, y: 0 }, players: [{ id: 'r1', team: 'red', x: x - 50, y: 10 }] });

test('a frame is painted once, between the two steps it was given', () => {
  const view = renderer();
  view.api.draw(state(8, 60), [], { alpha: 0.25, from: state(7, 20) });
  assert.deepEqual(view.balls(), [[30, 0, 10]]);
  assert.ok(view.arcs.some(([x, y, r]) => x === -20 && y === 10 && r === 15), 'players move with the same share');
  const once = view.paints();
  view.api.draw(state(8, 60), [], { alpha: 0.75, from: state(7, 20) });
  assert.equal(view.paints(), 2 * once);
  assert.deepEqual(view.balls().at(-1), [50, 0, 10]);
  view.api.destroy();
});

test('without a given step the last drawn one is the start, and a new match does not slide in', () => {
  const view = renderer();
  view.api.draw(state(3, 10), []); view.api.draw(state(4, 30), [], { alpha: 0.5 });
  assert.deepEqual(view.balls().at(-1), [20, 0, 10]);
  view.api.draw(state(0, 0), [], { alpha: 0.5 });
  assert.deepEqual(view.balls().at(-1), [0, 0, 10]);
});
