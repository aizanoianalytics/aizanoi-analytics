// One Snake Royale duel between two shipped bots, on the main thread or as a worker.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';

const dir = path.resolve(import.meta.dirname, '../../frontend/arcade/snake-royale');
const load = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const engine = (() => { const m = { exports: {} }; vm.runInNewContext(load('engine.js'), { module: m, Math }); return m.exports; })();

function botFn(id, i, seed) {
  const sb = { module: { exports: {} }, console: { log() {} } };
  sb.exports = sb.module.exports; sb.globalThis = sb; sb.window = sb;
  const ctx = vm.createContext(sb);
  ctx.__r = engine.rng((seed * 31 + i) ^ 0x9e3779b9);
  vm.runInContext('Math.random = __r;', ctx);
  vm.runInContext(load('bots/' + id + '.js'), ctx, { timeout: 2000 });
  const e = ctx.module.exports;
  ctx.__fn = (typeof e === 'function' && e) || (e && e.move) || ctx.move;
  return ctx;
}
export function play(a, b, seed) {
  const g = engine.create([a, b], { seed }), ctx = [botFn(a, 0, seed), botFn(b, 1, seed)];
  while (!g.finished()) {
    const mv = {};
    g.snakes.forEach((s, i) => {
      if (!s.alive) return;
      ctx[i].__s = JSON.parse(JSON.stringify(g.botState(s.id)));
      try { mv[s.id] = vm.runInContext('__fn(__s)', ctx[i], { timeout: 1000 }); } catch { mv[s.id] = null; }
    });
    g.step(mv);
  }
  return g;
}

if (workerData?.duels) parentPort.on('message', ({ id, against, seed }) => {
  const game = play(id, against, seed);
  parentPort.postMessage({ id, turn: game.turn, cause: game.snakes[0].death?.cause ?? null });
});
