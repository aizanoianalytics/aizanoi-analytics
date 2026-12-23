import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const script = read('frontend/js/theme.js');

function page({ dark = false, saved = null, blocked = false } = {}) {
  const store = new Map(saved ? [['aizanoi-appearance', saved]] : []);
  const device = { matches:dark, addEventListener:(_, run) => { device.run = run; } };
  const meta = { content:'#dbe7f3', dataset:{} }, listeners = {};
  const refuse = () => { throw new Error('blocked'); };
  const window = { matchMedia:() => device, addEventListener:(type, run) => { listeners[type] = run; } };
  const root = { dataset:{} };
  const context = {
    window,
    document:{ documentElement:root, querySelectorAll:() => [meta], querySelector:() => null, addEventListener() {}, dispatchEvent() {} },
    CustomEvent:class {},
    localStorage:blocked ? { getItem:refuse, setItem:refuse, removeItem:refuse } : {
      getItem:(key) => store.get(key) ?? null, setItem:(key, value) => store.set(key, value), removeItem:(key) => store.delete(key),
    },
  };
  vm.runInNewContext(script, context);
  return { root, device, meta, store, listeners, theme:window.AizanoiTheme };
}

test('without a choice the page follows the device, also when it changes', () => {
  const night = page({ dark:true });
  assert.equal(night.root.dataset.theme, 'dark');
  night.device.matches = false; night.device.run();
  assert.equal(night.root.dataset.theme, 'light');
  assert.equal(night.meta.content, '#dbe7f3', 'the browser bar returns to the page colour');
});

test('a choice wins over the device, is remembered, and Automatic forgets it', () => {
  const site = page({ dark:true });
  site.theme.set('light');
  assert.equal(site.root.dataset.theme, 'light');
  assert.equal(site.store.get('aizanoi-appearance'), 'light');
  assert.equal(page({ dark:true, saved:'light' }).root.dataset.theme, 'light');
  site.theme.set('auto');
  assert.equal(site.root.dataset.theme, 'dark');
  assert.equal(site.store.size, 0);
  assert.equal(page({ saved:'<b>' }).root.dataset.theme, 'light', 'a damaged value means automatic');
});

test('with storage blocked the choice still holds for the open page', () => {
  const site = page({ blocked:true });
  site.theme.set('dark');
  assert.equal(site.root.dataset.theme, 'dark');
  assert.equal(site.theme.choice(), 'dark');
});

test('text tokens keep AA contrast on the solid surfaces of both themes', () => {
  const css = read('frontend/styles/tokens.css');
  const tokens = (block) => Object.fromEntries([...block.matchAll(/(--az-[\w-]+):\s*(#[0-9a-f]{6});/g)].map(([, name, value]) => [name, value]));
  const light = tokens(css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {'))));
  const start = css.indexOf(':root[data-theme="dark"] {\n    color-scheme'), dark = { ...light, ...tokens(css.slice(start, css.indexOf('}', start))) };
  const luminance = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + .05) / (lo + .05); };
  for (const [name, theme] of [['light', light], ['dark', dark]]) {
    for (const text of ['--az-text', '--az-text-2', '--az-text-3', '--az-accent-ink', '--az-danger-ink']) {
      for (const surface of ['--az-surface-solid', '--az-raise', '--az-canvas-soft', '--az-accent-wash']) {
        if (text === '--az-danger-ink' && surface === '--az-accent-wash') continue;
        const ratio = contrast(theme[text], theme[surface]);
        assert.ok(ratio >= 4.5, `${name}: ${text} on ${surface} is ${ratio.toFixed(2)}`);
      }
    }
  }
});

test('every page that uses the shared sheets sets the theme before its styles', () => {
  for (const path of ['index.html', '404.html', 'news/index.html', 'tv/index.html', 'journal/index.html', 'labs/index.html', 'forge/index.html', 'arcade/index.html', 'worlds/index.html', 'analytics/index.html', 'privacy/index.html', 'analytics/markets/index.html']) {
    const html = read(`frontend/${path}`);
    const at = html.indexOf('<script src="/js/theme.js"></script>');
    assert.ok(at > 0 && at < html.indexOf('<link rel="stylesheet"'), path);
  }
});
