/** Executes the real Web Editor on the real Workspace core, and the real preview runner in a separate realm. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { openPage } from './fixtures/app-harness.mjs';
import { MiniElement, makeEvent, until, wait } from './fixtures/mini-dom.mjs';
import { mount } from '../frontend/js/v3/apps/web-editor/src/index.js';
import { mergeLegacySources } from '../frontend/js/v3/apps/web-editor/src/app.js';

const SOURCE = '[data-web-source]', STATUS = '[data-web-status]', PREVIEW = '[data-web-preview]';
const start = (page, options) => mount({ container:page.container, capabilities:page.capabilities, options });
const editorFolder = (page) => page.fs.ensureFolder({ name:'Editor', parent:page.fs.ROOT_ID });
const add = (page, parent, name, body) => page.fs.createFile({ name, parent, blob:new Blob([body], { type:'text/html' }), mime:'text/html' });
const content = async (page, id) => (await page.fs.readFileBlob(id)).text();
const saved = (page) => until(() => /· saved/.test(page.find(STATUS).textContent), 'saved status');

test('saving, conflict and copy keep both versions of a page', async () => {
  const page = await openPage(); const folder = await editorFolder(page); const file = await add(page, folder.id, 'site.html', '<p>start</p>');
  await start(page, { fileId:file.id });
  assert.equal(page.find(SOURCE).value, '<p>start</p>');
  page.input(SOURCE, '<p>mine</p>');
  await page.fs.updateFileContent(file.id, new Blob(['<p>theirs</p>'], { type:'text/html' }));
  page.click('[data-web-action="save"]'); await page.answer('secondary'); await saved(page);
  const files = await page.fs.childrenOf(folder.id);
  assert.deepEqual(files.map((node) => node.name).sort(), ['site (2).html', 'site.html']);
  assert.equal(await content(page, file.id), '<p>theirs</p>');
});

test('recovered code is shown but not run, because it may be what froze the page', async () => {
  const page = await openPage(); await start(page);
  page.input(SOURCE, '<script>while(true){}</script>'); page.click('[data-web-action="run"]'); // draft is stored before running
  const again = await openPage({ fake:page.fake, storage:sessionStorage }); await start(again);
  assert.equal(again.find(SOURCE).value, '<script>while(true){}</script>');
  assert.equal(again.find(PREVIEW).hasAttribute('src'), false);
  assert.match(again.find('[data-web-preview-state]').textContent, /Press Run/);
});

test('a failed save while closing is explained and the window stays', async () => {
  const page = await openPage(); const folder = await editorFolder(page); const file = await add(page, folder.id, 'a.html', 'a');
  const app = await start(page, { fileId:file.id }); page.input(SOURCE, 'b');
  page.fake.control.failPut = () => new DOMException('', 'QuotaExceededError');
  const closing = app.beforeClose(); await page.answer('ok');
  assert.equal(await closing, false); assert.match(page.notices.at(-1).body, /storage is full/i);
});

test('a page inside an ordinary Editor subfolder opens as itself; a three-file project is merged', async () => {
  const page = await openPage(); const folder = await editorFolder(page);
  const site = await page.fs.createFolder({ name:'site', parent:folder.id });
  await add(page, site.id, 'index.html', '<h1>home</h1>'); const about = await add(page, site.id, 'about.html', '<h1>about</h1>');
  const app = await start(page, { fileId:about.id });
  assert.equal(page.find(SOURCE).value, '<h1>about</h1>');
  await page.fs.createFile({ name:'script.js', parent:site.id, blob:new Blob(['go("$&", "$$")']) });
  app.onOpen({ fileId:(await page.fs.childrenOf(site.id)).find((node) => node.name === 'index.html').id });
  await until(() => page.find(SOURCE).value.includes('<h1>home</h1>'));
  assert.match(page.find(SOURCE).value, /go\("\$&", "\$\$"\)/);
});

test('merging an old project keeps every dollar sign of the author\'s CSS and JavaScript', () => {
  const css = '.a::after{content:"$& $\' $` $$ $1"}', js = 'const price = `$${1}`; "$\'".replace("$&", "$$");';
  const merged = mergeLegacySources('<html><head></head><body></body></html>', css, js);
  assert.ok(merged.includes(css)); assert.ok(merged.includes(js));
  assert.equal(merged.match(/<\/body>/g).length, 1);
});

test('a missing file opens a usable editor with a reason', async () => {
  const page = await openPage(); await start(page, { fileId:'gone' });
  assert.match(page.notices[0].body, /no longer exists/);
  assert.match(page.find(PREVIEW).src, /web-editor-preview/);
});

test('only the preview frame of the current run can write to the console', async () => {
  const page = await openPage(); await start(page);
  const frame = page.find(PREVIEW); const sent = []; frame.contentWindow = { postMessage:(message, origin) => sent.push({ message, origin }) };
  const post = (source, data) => page.window.dispatchEvent(makeEvent('message', { source, data }));
  const runId = Number(frame.src.split('run=')[1]); const line = { type:'aizanoi-web-editor-console', runId, level:'log', args:['<b>x</b>'] };
  post({}, line); post(frame.contentWindow, { ...line, runId:runId + 9 });
  assert.equal(page.container.querySelectorAll('.az-web-editor-console-line').length, 0);
  post(frame.contentWindow, line);
  const [entry] = page.container.querySelectorAll('.az-web-editor-console-line');
  assert.match(entry.textContent, /<b>x<\/b>/); assert.equal(entry.querySelector('b'), null, 'preview text is never markup');
  post(frame.contentWindow, { type:'aizanoi-web-editor-ready' });
  assert.deepEqual(Object.keys(sent[0].message.source), ['html']);
});

test('Tab indents through the undoable insertion when the browser has one, and works without it', async () => {
  const page = await openPage(); await start(page); const source = page.find(SOURCE);
  page.input(SOURCE, 'ab'); source.selectionStart = source.selectionEnd = 1;
  assert.equal(page.key(SOURCE, 'Tab').defaultPrevented, true); assert.equal(source.value, 'a  b');
  const commands = []; page.document.execCommand = (...args) => { commands.push(args); return true; };
  page.key(SOURCE, 'Tab'); assert.deepEqual(commands, [['insertText', false, '  ']]); assert.equal(source.value, 'a  b', 'never inserted twice');
  page.key(SOURCE, 'Escape'); assert.equal(page.key(SOURCE, 'Tab').defaultPrevented, false, 'Escape then Tab leaves the editor');
});

test('closing removes every listener', async () => {
  const page = await openPage(); const app = await start(page); page.input(SOURCE, 'x'); app.cleanup();
  assert.equal(page.container.listenerCount() + page.window.listenerCount() + page.document.listenerCount(), 0);
});

/* ---- Preview runner ---- */
function runnerRealm({ origin = 'null', framed = true } = {}) {
  const page = new MiniElement('#document', null); page.ownerDocument = page;
  const messages = [], order = [];
  const parent = { postMessage:(data) => messages.push(data) };
  const context = vm.createContext({ console:{ log() {}, info() {}, debug() {}, warn() {}, error() {} }, setTimeout, setInterval, Element:MiniElement, HTMLScriptElement:class {}, HTMLLinkElement:class {} });
  const window = vm.runInContext('globalThis', context);
  const listeners = {};
  window.window = window; window.origin = origin; window.parent = framed ? parent : window; if (!framed) window.postMessage = parent.postMessage;
  window.addEventListener = (type, fn) => { (listeners[type] ||= []).push(fn); };
  const documentListeners = {};
  window.document = {
    readyState:'complete', addEventListener:(type, fn) => { (documentListeners[type] ||= []).push(fn); },
    open() { order.push('open'); for (const type of Object.keys(listeners)) delete listeners[type]; },
    write(html) {
      order.push('write');
      for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script\s*>/gi)) {
        try { vm.runInContext(code, context); } catch (error) { for (const fn of listeners.error || []) fn({ target:window, error, message:String(error) }); }
      }
    },
    close() { order.push('close'); for (const fn of documentListeners.DOMContentLoaded || []) fn(); },
  };
  vm.runInContext(readFileSync('frontend/web-editor-preview/runner.js', 'utf8'), context);
  const send = (html, source = parent, runId = 1) => { for (const fn of listeners.message || []) fn({ source, data:{ type:'aizanoi-web-editor-run', runId, source:{ html } } }); };
  return { messages, order, send, context, listeners };
}
const kinds = (messages) => messages.map((message) => message.type.replace('aizanoi-web-editor-', ''));

test('runner: scripts share one global scope and may reuse any name, as in a normal page', async () => {
  const realm = runnerRealm();
  realm.send('<script>const send=1; let failed=2; function render(){return "mine";} var total=send+failed;</script><script>console.info(render(), total);</script>');
  await wait(20);
  assert.deepEqual(realm.order, ['open', 'write', 'close']);
  assert.deepEqual(kinds(realm.messages), ['ready', 'console', 'done']);
  assert.deepEqual([...realm.messages[1].args], ['mine', '3']);
  assert.equal(vm.runInContext('render()', realm.context), 'mine', 'inline handlers can reach page functions');
});

test('runner: an error is reported once and is not hidden by "done"', async () => {
  const realm = runnerRealm(); realm.send('<script>missing();</script>'); await wait(20);
  assert.deepEqual(kinds(realm.messages), ['ready', 'console', 'error']);
  assert.match(realm.messages[2].message, /missing is not defined/);
});

test('runner: runs nothing outside the sandbox, from other senders, or a second time', async () => {
  for (const options of [{ origin:'https://aizanoianalytics.com' }, { framed:false }]) {
    const realm = runnerRealm(options); assert.equal(realm.listeners.message, undefined); assert.deepEqual(realm.messages, []);
  }
  const realm = runnerRealm(); realm.send('<script>var a=1</script>', {}); await wait(5);
  assert.deepEqual(realm.order, []);
  realm.send('<p>one</p>'); realm.send('<p>two</p>'); await wait(20);
  assert.deepEqual(realm.order, ['open', 'write', 'close']);
});
