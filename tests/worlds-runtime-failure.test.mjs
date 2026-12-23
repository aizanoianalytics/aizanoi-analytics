// What a visitor sees when the world cannot start. Each case needs a page of its
// own, so each runs in a child process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const HARNESS = new URL('./fixtures/world-runtime-harness.mjs', import.meta.url).href;

function inFreshPage(body) {
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { enterWorld, installBrowser } from ${JSON.stringify(HARNESS)};
    console.error = console.warn = () => {};
    const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });
    ${body}
    console.log('DONE');
    process.exit(0);
  `], { encoding: 'utf8', timeout: 40000 });
  assert.match(run.stdout, /DONE/, run.stderr.slice(0, 2000) || 'the page never settled');
}

test('one missing model costs that model, not the world', () => {
  inFreshPage(`
    const b = await enterWorld({ failing: /tholos|domus/ });
    assert.equal(b.world.player.controlsEnabled, true);
  `);
});

test('a model that fails once is asked for again', () => {
  inFreshPage(`
    const b = await enterWorld({ failingOnce: /temple_of_zeus/ });
    assert.equal(b.world.player.controlsEnabled, true);
    assert.equal(b.requests.filter((r) => r.includes('temple_of_zeus')).length, 2);
  `);
});

test('no models at all: the reason, a retry and a way out, at once and to stay', () => {
  inFreshPage(`
    await assert.rejects(enterWorld({ failing: /[.]glb/ }), /could not be downloaded/);
    const screen = document.getElementById('loading-screen');
    assert.match(screen.textContent, /could not start/);
    assert.ok(!document.body.classList.contains('pre-entry'), 'pre-entry hides the loading screen and its message');
    assert.equal(document.activeElement.id, 'btn-retry-entry');
    assert.equal(screen.querySelector('.loading-exit').getAttribute('href'), '/worlds/');
    assert.doesNotMatch(screen.innerHTML, /style=/, 'the CSP discards inline styles');
  `);
});

test('no WebGL 2: said immediately, not after a 30 second wait', () => {
  inFreshPage(`
    const started = Date.now();
    await assert.rejects(enterWorld({ webgl2: false }), /WebGL 2/);
    assert.ok(Date.now() - started < 8000);
    assert.match(document.getElementById('loading-screen').textContent, /needs WebGL 2/);
    assert.ok(!document.body.classList.contains('pre-entry'));
  `);
});

test('leaving goes back to the desktop only for visitors who came from it', () => {
  for (const [referrer, home] of [['http://localhost/', '/'], ['http://localhost/worlds/', '/worlds/'], ['https://example.org/', '/worlds/'], ['', '/worlds/']]) {
    inFreshPage(`
      const b = await enterWorld({ stopBeforeEnter: true, referrer: ${JSON.stringify(referrer)} });
      b.el('btn-world-exit').click();
      assert.deepEqual(b.navigations, [${JSON.stringify(home)}]);
    `);
  }
});

test('Escape on the entry card goes straight to the city, once', () => {
  inFreshPage(`
    const entering = enterWorld({ skipIntro: false });
    // Press it the moment the runtime reports ready, before Enter is replayed.
    while (!globalThis.__WORLD_DEBUG__?.ready) await pause(1);
    document.dispatchEvent(Object.assign(new Event('keydown', { key: 'Escape', code: 'Escape' })));
    const b = await entering;
    b.frames(5);
    assert.equal(b.world.player.controlsEnabled, true, 'the replayed click started the flyover over again');
    assert.ok(document.getElementById('intro-modal').classList.contains('hidden'));
  `);
});
