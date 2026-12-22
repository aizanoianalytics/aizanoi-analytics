/** Executes the real calculator engine and its keyboard handling. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCalculator, formatNumber } from '../frontend/js/v3/apps/calculator/src/engine.js';
import { mount } from '../frontend/js/v3/apps/calculator/src/index.js';
import { installDom, makeEvent } from './fixtures/mini-dom.mjs';

/** "5 + 9 sqrt =" → display. Numbers are typed digit by digit. */
function run(keys) {
  const calculator = createCalculator();
  for (const token of keys.trim().split(/\s+/)) for (const key of /^[\d.]+$/.test(token) ? token : [token]) calculator.press(key);
  return calculator.display;
}

const CASES = [
  ['0.1 + 0.2 =', '0.3'], ['0.1 + 0.2 - 0.3 =', '0'], ['1 ÷ 3 × 3 =', '1'], ['2 sqrt × 2 sqrt =', '2'],
  ['2 + 3 × 4 =', '20'],
  ['5 + 3 = = =', '14'], ['2 × 3 = =', '18'], ['10 - 3 = 5 =', '2'],
  ['3 s c 5 + r + 2 =', '10'], ['5 + 9 sqrt + 1 =', '9'], ['5 + neg + 1 =', '1'],
  ['5 + - 3 =', '2'], ['5 + =', '10'], ['1234567890123 + 1 =', '1234567890124'], ['123456789012.34 + 0 =', '123456789012.34'],
  ['999999999999999 + 1 =', '1000000000000000'], ['99999999999999999999', '999999999999999'],
  ['999999999999999 × 999999999999999 =', '1e+30'], ['1 ÷ 999999999 =', '1.000000001e-9'],
  ['8 ÷ 0 =', 'Error'], ['8 ÷ 0 = 5', 'Error'], ['8 ÷ 0 = c 5 + 1 =', '6'], ['8 ÷ 0 = ce 7', '7'], ['4 neg sqrt', 'Error'],
  ['5 neg back', '0'], ['12 back 3', '13'], ['0.5 neg neg', '0.5'], ['0 neg', '0'], ['1 . 5 . 5', '1.55'],
  ['0.1 s 0.2 p r', '0.3'], ['5 s 3', '3'], ['7 = back', '0'], ['8 + 2 ce 3 =', '11'], ['1 + 2 = 4', '4'],
];
for (const [keys, expected] of CASES) test(`calculator: ${keys} → ${expected}`, () => assert.equal(run(keys), expected));

test('number formatting never drops digits of whole numbers or shows a negative zero', () => {
  assert.equal(formatNumber(-0), '0'); assert.equal(formatNumber(-123456789012345), '-123456789012345'); assert.equal(formatNumber(1e21), '1e+21');
});

test('keyboard: decimal comma, Delete, tabbed Enter and other windows', async () => {
  const { container, document } = installDom();
  const windowEl = document.createElement('div'); windowEl.className = 'az-window is-active'; container.parentNode.append(windowEl); windowEl.append(container);
  const app = await mount({ container, capabilities:{ sound:{ play() {} } } });
  const display = container.querySelector('[data-calc-display]');
  const type = (...keys) => keys.map((key) => { const event = makeEvent('keydown', { key }); document.activeElement.dispatchEvent(event); return event; });
  type('1', ',', '5', '+', '1', 'Enter'); assert.equal(display.textContent, '2.5');
  type('9', 'Delete'); assert.equal(display.textContent, '0');
  const seven = container.querySelector('[data-calc="7"]');
  type('Tab'); seven.focus();
  const [enter] = type('Enter'); assert.equal(enter.defaultPrevented, false, 'Enter presses the key a keyboard user is on'); seven.click();
  assert.equal(display.textContent, '7');
  type('+', '1', 'Enter'); assert.equal(display.textContent, '8', 'typing a sum makes Enter mean equals again');
  document.activeElement = document.body; windowEl.className = 'az-window';
  const [digit] = type('4'); assert.equal(digit.defaultPrevented, false); assert.equal(display.textContent, '8', 'an inactive window ignores typing');
  const named = container.querySelectorAll('[data-calc]').filter((key) => !/^\d$/.test(key.textContent)).every((key) => key.getAttribute('aria-label'));
  assert.ok(named, 'every symbol key has a spoken name');
  app.cleanup(); assert.equal(document.listenerCount() + container.listenerCount(), 0);
});
