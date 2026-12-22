/** Executes the real dialog, draft keeper and sound capability in a minimal DOM. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom, makeEvent, wait } from './fixtures/mini-dom.mjs';

installDom();
const { aizanoiDialog, aizanoiPrompt } = await import('../frontend/js/v3/workspace/dialog.js');
const { createDraftKeeper } = await import('../frontend/js/v3/workspace/drafts.js');
const dialogs = () => document.querySelectorAll('[data-az-app-dialog]');
const press = (key, init) => document.dispatchEvent(makeEvent('keydown', { key, ...init }));

test('two open questions: keys answer only the newest and the desktop is usable again afterwards', async () => {
  const { root } = installDom();
  const first = aizanoiDialog({ title:'First', confirmLabel:'Save', cancelLabel:'Cancel' });
  const second = aizanoiDialog({ title:'Second', confirmLabel:'Save', cancelLabel:'Cancel' });
  press('Escape');
  assert.equal(await second, 'cancel');
  assert.equal(dialogs().length, 1, 'Escape must not answer the question behind');
  assert.equal(root.inert, true);
  dialogs()[0].querySelector('[data-app-dialog-value="ok"]').click();
  assert.equal(await first, 'ok');
  assert.equal(root.inert, false);

  const older = aizanoiDialog({ title:'Older' }); const newer = aizanoiDialog({ title:'Newer' });
  dialogs()[0].querySelector('[data-app-dialog-value="ok"]').click(); await older;
  dialogs()[0].querySelector('[data-app-dialog-value="ok"]').click(); await newer;
  assert.equal(root.inert, false, 'answering the older one first must not freeze the desktop');
});

test('dragging a selection out of the name field does not dismiss the prompt; the backdrop does', async () => {
  installDom();
  const answer = aizanoiPrompt({ title:'Save', defaultValue:'My note' });
  const overlay = dialogs()[0], input = overlay.querySelector('[data-app-prompt-input]');
  input.dispatchEvent(makeEvent('pointerdown'));
  overlay.dispatchEvent(makeEvent('click'));
  await wait();
  assert.equal(dialogs().length, 1);
  overlay.dispatchEvent(makeEvent('pointerdown')); overlay.dispatchEvent(makeEvent('click'));
  assert.equal(await answer, null);
});

test('drafts are written after edits, guard leaving, and are gone after save, discard or close', async () => {
  const { window } = installDom();
  let draft = null;
  const keeper = createDraftKeeper({ key:'test', snapshot:() => draft });
  keeper.changed();
  assert.equal(window.listenerCount(), 0, 'a clean editor does not hold up page navigation');
  draft = { text:'typed' }; keeper.changed();
  const leave = makeEvent('beforeunload'); window.dispatchEvent(leave);
  assert.equal(leave.defaultPrevented, true);
  assert.equal(keeper.read().text, 'typed', 'leaving writes the draft at once');
  draft = null; keeper.changed();
  assert.equal(keeper.read(), null); assert.equal(window.listenerCount(), 0);
  draft = { text:'again' }; keeper.changed(); await wait(700);
  assert.equal(keeper.read().text, 'again');
  keeper.release();
  assert.equal(keeper.read(), null); assert.equal(window.listenerCount(), 0); assert.equal(document.listenerCount(), 0);
  sessionStorage.setItem('aizanoi-draft-test-v1', '{"text":5}'); assert.equal(keeper.read(), null);
  sessionStorage.setItem('aizanoi-draft-test-v1', '{broken'); assert.equal(keeper.read(), null);
});

test('muting system sounds in the shell also mutes sounds played by apps', async () => {
  const { window } = installDom();
  globalThis.matchMedia = () => ({ matches:false });
  let tones = 0;
  window.AudioContext = class {
    state = 'running'; currentTime = 0; destination = {};
    createOscillator() { tones += 1; return { frequency:{ setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect:(node) => node, start() {}, stop() {} }; }
    createGain() { return { gain:{ setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect:(node) => node }; }
  };
  const { resolveCapabilities } = await import('../frontend/js/v3/capabilities.js');
  const store = await import('../frontend/js/v3/store.js');
  const { sound } = await resolveCapabilities(['sound']);
  await sound.play('click'); assert.equal(tones, 1);
  store.setPreference('soundOn', false);
  await sound.play('click'); assert.equal(tones, 1);
  store.setPreference('soundOn', true);
  await sound.play('click'); assert.equal(tones, 2);
});
