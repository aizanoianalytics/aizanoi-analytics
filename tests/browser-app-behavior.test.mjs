/** Executes the real Browser app in a minimal DOM. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installDom, makeEvent } from './fixtures/mini-dom.mjs';
import { mountBrowser, resolveBrowserInput } from '../frontend/js/v3/apps/browser/src/app.js';

function open() {
  const page = installDom(); page.window.origin = 'https://example.test'; globalThis.location = page.window.location;
  const opened = []; page.window.open = (url, target, features) => { opened.push({ url, features }); return null; };
  const app = mountBrowser({ container:page.container });
  const find = (name) => page.container.querySelector(`[data-browser-${name}]`);
  const go = (value) => { find('address').value = value; find('form').dispatchEvent(makeEvent('submit')); };
  return { ...page, app, find, go, opened, frame:find('frame'), status:() => find('status').textContent };
}

test('addresses with a port or non-Latin letters open as addresses; scripts and data never do', () => {
  const cases = {
    'example.com:8443/a?b#c':'https://example.com:8443/a?b#c', 'müze.gov.tr':'https://xn--mze-hoa.gov.tr/', 'xn--mze-hoa.xn--p1ai':'https://xn--mze-hoa.xn--p1ai/',
    '192.168.1.1:8080':'https://192.168.1.1:8080/', 'EXAMPLE.com':'https://example.com/',
  };
  for (const [input, expected] of Object.entries(cases)) assert.equal(resolveBrowserInput(input), expected);
  for (const hostile of ['javascript:alert(document.domain)', ' JaVaScRiPt://example.com/%0aalert(1)', 'data:text/html,<script>1</script>', 'blob:https://x/1', 'file:///etc/passwd', 'vbscript:x', 'about:blank', 'view-source:https://x.com', 'https://']) {
    assert.equal(new URL(resolveBrowserInput(hostile)).origin, 'https://www.google.com', hostile);
  }
});

test('history: back, forward, a new branch, home and reload', () => {
  const page = open(); const { find, go, frame } = page;
  go('a.com'); go('b.com'); find('back').click();
  assert.equal(frame.src, 'https://a.com/'); assert.equal(find('address').value, 'https://a.com/');
  find('forward').click(); assert.equal(frame.src, 'https://b.com/');
  find('back').click(); go('c.com'); assert.equal(find('forward').disabled, true);
  find('home').click(); assert.equal(frame.hidden, true); assert.equal(find('reload').disabled, true);
  frame.dispatchEvent(makeEvent('load')); assert.equal(page.status(), 'Ready', 'the emptied frame does not claim a page loaded');
  find('back').click(); assert.equal(frame.src, 'https://c.com/'); frame.dispatchEvent(makeEvent('load')); assert.match(page.status(), /^Loaded/);
});

test('an http address explains itself instead of showing a blank frame, and opens externally', () => {
  const page = open(); page.go('http://old.example/'); assert.equal(page.frame.hasAttribute('src'), false); assert.match(page.status(), /open in a tab/i); assert.notEqual(page.container.querySelector('.az-browser-lock').textContent, '🔒');
  page.find('external').click(); assert.deepEqual(page.opened, [{ url:'http://old.example/', features:'noopener,noreferrer' }]);
  page.window.location.protocol = 'http:'; page.go('localhost:4173'); assert.equal(page.frame.src, 'http://localhost:4173/', 'local development keeps working');
  page.find('address').value = 'typed.example'; page.find('external').click(); assert.equal(page.opened[1].url, 'https://typed.example/');
  page.app.cleanup();
  assert.equal(page.container.listenerCount() + page.frame.listenerCount() + page.find('address').listenerCount(), 0);
  assert.equal(document.querySelector('link[data-az-browser-css]'), null);
});

test('pages of this site are offered in a tab, because without their origin they would appear unstyled', () => {
  const page = open(); page.go('aizanoianalytics.com/tv/');
  assert.equal(page.frame.hasAttribute('src'), false); assert.equal(page.frame.hidden, true);
  assert.equal(page.find('refused').hidden, false); assert.match(page.find('refused-text').textContent, /tab of their own/);
  page.find('refused').querySelector('[data-browser-external]').click();
  assert.equal(page.opened[0].url, 'https://aizanoianalytics.com/tv/');
  page.go('example.com'); assert.equal(page.find('refused').hidden, true); assert.equal(page.frame.hidden, false);
  page.go('http://old.example/'); assert.equal(page.find('refused').hidden, false);
  page.find('home').click(); assert.equal(page.find('refused').hidden, true, 'home does not show two panels');
  page.app.cleanup();
});
