/** The real shell on a small DOM: restore, dragging, Settings and the desktop menu. Layout itself stays with the browser suites. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { MiniElement, installDom, makeEvent, until, wait } from './fixtures/mini-dom.mjs';

// Application entries are site paths ("/js/v3/apps/…"), as the browser sees them, and every page load gets its own store.
const site = new URL('../frontend/', import.meta.url).href;
registerHooks({
  resolve(name, context, next) {
    if (/^\/(?:js|analytics)\//.test(name)) return next(site + name.slice(1), context);
    const run = /\?run=\d+$/.exec(context.parentURL || '')?.[0];
    return next(run && name === './store.js' ? name + run : name, context);
  },
});

// The shell draws inline SVG icons; they carry no behaviour, so the small parser may skip them.
const html = Object.getOwnPropertyDescriptor(MiniElement.prototype, 'innerHTML');
Object.defineProperty(MiniElement.prototype, 'innerHTML', { ...html, set(value) { html.set.call(this, String(value).replace(/<svg[\s\S]*?<\/svg>/g, '')); } });
MiniElement.prototype.prepend = function prepend(node) { node.remove(); node.parentNode = this; this.childNodes.unshift(node); };
MiniElement.prototype.toggleAttribute = function toggleAttribute(name, on) { if (on) this.setAttribute(name, ''); else this.removeAttribute(name); };
MiniElement.prototype.insertAdjacentHTML = function insertAdjacentHTML(_, markup) { const holder = document.createElement('div'); holder.innerHTML = markup; this.append(...holder.children); };
MiniElement.prototype.scrollTo = () => {};
MiniElement.prototype.setPointerCapture = function capture(id) { this.captured = id; };

// The clock's one-minute timer must not keep the test process alive.
const later = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...rest) => { const timer = later(fn, ms, ...rest); if (ms > 5000) timer.unref(); return timer; };

let runs = 0;
async function boot({ width = 1440, height = 900, state = null, search = '' } = {}) {
  const page = installDom();
  document.title = 'Home title';
  const url = new URL(`https://example.test/${search}`);
  const set = (next) => { url.href = new URL(next, url).href; };
  Object.assign(globalThis, {
    innerWidth:width, innerHeight:height, location:url, matchMedia:() => ({ matches:false, addEventListener() {} }),
    history:{ pushState:(_, __, next) => set(next), replaceState:(_, __, next) => set(next) },
    cancelAnimationFrame:clearTimeout, CustomEvent:class { constructor(type, init) { Object.assign(this, makeEvent(type), init); } },
    MutationObserver:class { observe() {} }, getComputedStyle:() => ({ display:'block' }),
  });
  if (state) localStorage.setItem('aizanoi-os-state-v1', JSON.stringify(state));
  const styles = document.createElement('link');
  styles.setAttribute('data-az-app-styles', 'true'); styles.setAttribute('data-az-loaded', 'true');
  document.head.append(styles);
  runs += 1;
  const shell = await import(`../frontend/js/v3/shell.js?run=${runs}`);
  const api = shell.mountShell();
  const win = (id) => document.querySelector(`.az-window[data-app-id="${id}"]`);
  await wait(20); // the shell restores the last session one frame later
  return { page, shell, api, store:api.store, win, url };
}
const stored = (openApps, activeApp) => ({ version:3, openApps, activeApp, windowRects:{}, recents:[], activity:[] });

test('resizing at the minimum size never pushes the window away', async () => {
  const { shell } = await boot();
  const layer = { width:1440, height:780 }, start = { left:200, top:100, width:500, height:400 };
  assert.deepEqual(shell.resizeRect(start, 'w', 400, 0, layer), { left:280, top:100, width:420, height:400 });
  assert.deepEqual(shell.resizeRect(start, 'n', 0, 400, layer), { left:200, top:200, width:500, height:300 });
  assert.deepEqual(shell.resizeRect(start, 'se', 5000, 5000, layer), { left:200, top:100, width:1228, height:672 });
  assert.deepEqual(shell.resizeRect(start, 'nw', -5000, -5000, layer), { left:12, top:8, width:688, height:492 });
  assert.deepEqual(shell.resizeRect(start, 'e', 30, 99, layer), { left:200, top:100, width:530, height:400 });
});

test('a reload brings the visitor back to their app first and never moves focus or logs openings', async () => {
  const { store, win, url } = await boot({ state:stored(['forge', 'journal', 'calculator'], 'journal'), search:'?app=journal' });
  await until(() => win('forge') && win('calculator') && win('journal'), 'all windows');
  await wait(20);
  assert.equal(store.getState().activeApp, 'journal');
  assert.equal(url.searchParams.get('app'), 'journal');
  assert.ok(win('journal').contains(document.activeElement), 'focus stays in the app that was in front');
  const z = (id) => Number(win(id).style.zIndex);
  assert.ok(z('journal') > z('calculator') && z('calculator') > z('forge'), 'most recent on top');
  assert.deepEqual(store.getState().activity, [], 'restoring is not opening');
  assert.equal(document.title, 'Aizanoi Journal · Aizanoi Analytics');
});

test('on a phone the apps behind the visible one load when they are first shown', async () => {
  const { api, win } = await boot({ width:390, height:844, state:stored(['forge', 'journal'], 'journal') });
  await until(() => win('forge') && win('journal'), 'both windows');
  await wait(20);
  assert.equal(win('forge').querySelector('[data-app-body]').childElementCount, 0, 'Forge has not loaded yet');
  assert.ok(win('forge').inert);
  await api.openApp('forge');
  await until(() => win('forge').querySelector('[data-app-body]').childElementCount && !win('forge').querySelector('.az-skeleton'), 'Forge content');
  assert.equal(api.activeApp, 'forge');
});

test('everything minimized stays minimized after a reload, with Home in front', async () => {
  const { api, win } = await boot({ state:stored(['forge', 'journal'], null) });
  await until(() => win('forge') && win('journal'), 'both windows');
  await wait(20);
  assert.ok(win('forge').classList.contains('is-minimized') && win('journal').classList.contains('is-minimized'));
  assert.equal(api.activeApp, null);
  assert.equal(document.title, 'Home title');
});

test('dragging captures the pointer, follows only that pointer and saves where it was dropped', async () => {
  const { api, store, win } = await boot();
  await api.openApp('forge');
  const bar = win('forge').querySelector('[data-window-drag]');
  Object.assign(win('forge').style, { left:'100px', top:'50px', width:'600px', height:'400px' });
  const pointer = (type, x, y, pointerId = 7) => makeEvent(type, { clientX:x, clientY:y, pointerId, button:0 });
  bar.dispatchEvent(pointer('pointerdown', 200, 60));
  assert.equal(bar.captured, 7);
  document.dispatchEvent(pointer('pointermove', 260, 100));
  document.dispatchEvent(pointer('pointermove', 900, 100, 8));
  document.dispatchEvent(pointer('pointerup', 900, 100, 8));
  document.dispatchEvent(pointer('pointerup', 260, 100));
  assert.deepEqual(store.windowRect('forge'), { left:160, top:90, width:600, height:400 });
  document.dispatchEvent(pointer('pointermove', 900, 500));
  await wait(5);
  assert.equal(win('forge').style.left, '160px', 'nothing follows the pointer after the release');
});

test('Settings is reachable from search on every device', async () => {
  await boot({ width:390, height:844 });
  document.dispatchEvent(makeEvent('keydown', { key:'k', ctrlKey:true }));
  const input = document.getElementById('az-command-input');
  input.value = 'wallpaper';
  input.dispatchEvent(makeEvent('input'));
  assert.match(document.querySelector('.az-command-results [role="option"]').textContent, /^Settings/);
  document.dispatchEvent(makeEvent('keydown', { key:'Enter' }));
  assert.ok(document.getElementById('az-settings-overlay').classList.contains('is-open'));
  assert.ok(document.querySelector('[data-reset-workspace]'));
});

test('every launcher name contains the label people see', async () => {
  const { api } = await boot();
  const { installAizanoiOS } = await import(`../frontend/js/v3/aizanoi-os.js?run=${runs}`);
  const { installBrandPlatform } = await import(`../frontend/js/v3/brand-platform.js?run=${runs}`);
  const interval = globalThis.setInterval;
  globalThis.setInterval = () => 0;
  MiniElement.prototype.after = function after(node) { node.remove(); const list = this.parentNode.childNodes; node.parentNode = this.parentNode; list.splice(list.indexOf(this) + 1, 0, node); };
  const opened = [];
  try { installAizanoiOS(api); installBrandPlatform({ ...api, openApp:(id) => opened.push(id) }); } finally { globalThis.setInterval = interval; }
  const buttons = document.querySelectorAll('button[data-app]').filter((node) => node.getAttribute('aria-label'));
  assert.ok(buttons.length > 40);
  for (const button of buttons) {
    const label = button.querySelector('.az-desktop-label,.az-device-app-label,.az-dock-tooltip').textContent;
    assert.ok(button.getAttribute('aria-label').toLowerCase().includes(label.toLowerCase()), `${button.getAttribute('aria-label')} / ${label}`);
  }
  assert.equal(document.querySelector('.az-tablet-apps-button').getAttribute('aria-label'), null);

  document.querySelector('[data-context-action="aizanoi"]').click();
  await until(() => document.querySelector('.az-window[data-app-id="aizanoi"]'), 'Explore Aizanoi opens the app');
});
