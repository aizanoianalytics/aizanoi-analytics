/* Slow phones: a bot whose worker takes seconds to download must still play; a slow move still loses. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createWindow } from './fixtures/arcade-mini-dom.mjs';

const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

/** Loads an arena's real scripts with workers that answer `init` and calls after the given delays. */
function arena(name, { loadMs, replyMs, reply }) {
  const env = createWindow();
  env.window.crypto = globalThis.crypto;
  env.workers = [];
  env.window.Worker = class {
    constructor() { this.terminated = false; env.workers.push(this); }
    terminate() { this.terminated = true; }
    postMessage(message) {
      const init = message.type === 'init';
      env.window.setTimeout(() => { if (!this.terminated) this.onmessage?.({ data: init ? { type: 'ready' } : reply(message) }); }, init ? loadMs : replyMs);
    }
  };
  vm.createContext(env.window);
  for (const file of name === 'anatolian-pact' ? ['map-data.js', 'engine.js', 'runner.js'] : ['engine.js', 'runner.js']) {
    vm.runInContext(readFileSync(new URL(`../frontend/arcade/${name}/${file}`, import.meta.url), 'utf8'), env.window);
  }
  return env;
}

test('chess: three seconds of loading is not a forfeit, but a move over one second is', async () => {
  for (const [replyMs, expected] of [[900, 'move'], [1100, 'forfeit']]) {
    const env = arena('chess', { loadMs: 3000, replyMs, reply: (message) => ({ type: 'move', ply: message.state.ply, move: message.state.legalMoves[0] }) });
    const runner = env.window.ChessRunner.start({ white: { id: 'a' }, black: { id: 'b' }, seed: 1 });
    const turn = runner.next();
    env.clock.advance(3000); await settle();
    env.clock.advance(1200); await settle();
    assert.equal((await turn).type, expected);
    runner.stop();
    assert.ok(env.workers.every((worker) => worker.terminated));
  }
  const dead = arena('chess', { loadMs: 60000, replyMs: 1, reply: () => ({}) });
  const runner = dead.window.ChessRunner.start({ white: { id: 'a' }, black: { human: true }, seed: 1 });
  dead.clock.advance(5000); await settle();
  assert.match(runner.game.status().detail, /load failed: timed out \(5000 ms\)/);
});

test('anatolian-pact: a worker that needs three seconds to load stays in the match', async () => {
  const env = arena('anatolian-pact', { loadMs: 3000, replyMs: 5, reply: (message) => ({ type: 'answer', call: message.call, key: message.key, payload: null }) });
  assert.equal(typeof env.window.PactRunner, 'object');
  const powers = env.window.PactEngine.MAP.powers.map((power) => power.id);
  const match = env.window.PactRunner.start(Object.fromEntries(powers.map((id) => [id, { id: 'x' }])), { seed: 3, maxYears: 1 });
  env.clock.advance(3100); await settle();
  assert.equal(env.workers.length, powers.length);
  assert.ok(env.workers.every((worker) => !worker.terminated));
  match.stop();
});
