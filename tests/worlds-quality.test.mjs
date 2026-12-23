import test from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveResolution } from '../frontend/worlds/shared/engine/quality.js';
import { FrameMetrics, GameLoop } from '../frontend/worlds/shared/engine/loop.js';

/** A device whose frame time depends on the pixel ratio, on a 60 Hz display. */
function run(costAt, { seconds, ratio = 1.5, maxRatio = 1.5, minRatio = 0.6 }) {
  const renderer = { value: ratio, setPixelRatio(v) { this.value = v; }, getPixelRatio() { return this.value; } };
  const metrics = new FrameMetrics();
  const governor = new AdaptiveResolution(renderer, metrics, { minRatio, maxRatio });
  const history = [];
  for (let now = 0; now < seconds * 1000;) {
    // The display only ever shows whole refreshes.
    const ms = Math.ceil(costAt(renderer.value, now) / (1000 / 60)) * (1000 / 60);
    now += ms;
    metrics.record(ms);
    governor.update(now);
    if (history.at(-1) !== renderer.value) history.push(renderer.value);
  }
  return { ratio: renderer.value, history };
}

test('a slow device settles where it is fast enough, not at the floor', () => {
  const { ratio } = run((r) => 24 * r ** 2, { seconds: 60 });
  assert.ok(ratio > 0.75 && ratio < 1, `settled at ${ratio.toFixed(2)}`);
});

test('a slow moment does not blur the rest of the visit on a 60 Hz display', () => {
  // Five seconds of trouble (a download, a warm phone), then smooth again.
  const { ratio, history } = run((r, now) => (now < 5000 ? 40 : 6 * r ** 2), { seconds: 90 });
  assert.ok(Math.min(...history) < 1.5, 'it must have reacted');
  assert.equal(ratio, 1.5, 'full sharpness must come back');
});

test('a borderline device is not flipped between two sizes for ever', () => {
  const { history } = run((r) => 15.5 * r ** 2, { seconds: 300, maxRatio: 1.2, ratio: 1.2 });
  assert.ok(history.length < 16, `${history.length} changes in five minutes`);
});

test('a hidden tab is not a slow frame', () => {
  const metrics = new FrameMetrics();
  const loop = new GameLoop({ step() {}, render() {}, metrics });
  for (let i = 0; i < 100; i++) loop.frame(i * 16);
  loop.frame(600000);
  assert.ok(metrics.summary().max < 20);
});
