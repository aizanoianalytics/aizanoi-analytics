import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDatePicker, settle } from './fixtures/tableau-runtime.mjs';
import { connect, isNoHostError, isOwnPageHost } from '../frontend/analytics/tableau/igahranalytics_date_picker/core/host.js';

const SHEETS = [{ name: 'Headcount', caption: 'processing_time' }, { name: 'Exits', caption: 'exit_date' }];
const targets = (extra = {}) => JSON.stringify({ version: 1, locale: 'en-US', targets: [
  { worksheetId: 'Headcount', worksheetName: 'Headcount', fieldCaption: 'processing_time', fieldType: 'DATETIME', ...extra },
  { worksheetId: 'Exits', worksheetName: 'Exits', fieldCaption: 'exit_date', fieldType: 'DATE', ...extra },
] });
const badge = (page) => page.$('status-badge').dataset.state;
const sent = (page) => page.tableau.calls.filter((c) => c.verb === 'range-filter')
  .map((c) => [c.params['visual-id'].worksheet, c.params['filter-range-min'], c.params['filter-range-max']]);

async function apply(page, start, end) {
  page.$('start-input').value = start;
  page.$('end-input').value = end;
  page.$('start-input').dispatch('change');
  page.$('apply-btn').click();
  await settle();
}

test('Tableau receives exactly the chosen days in every time zone', async (t) => {
  if (!process.env.DATE_PICKER_TZ_CHILD) {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT; // the child is a test run of its own
    for (const zone of ['Europe/Istanbul', 'UTC', 'America/Los_Angeles', 'Pacific/Auckland']) {
      const child = spawnSync(process.execPath, ['--test', '--test-name-pattern', 'exactly the chosen days', import.meta.filename],
        { env: { ...env, TZ: zone, DATE_PICKER_TZ_CHILD: '1' }, encoding: 'utf8' });
      assert.equal(child.status, 0, `${zone}\n${child.stdout}`);
      assert.match(child.stdout, /pass 1/);
    }
    return;
  }
  t.diagnostic(process.env.TZ);
  const page = await loadDatePicker('app.js', { sheets: SHEETS, settings: targets() });
  await apply(page, '2025-01-01', '2025-03-31');
  assert.deepEqual(sent(page), [
    ['Headcount', '2025-1-1 0:0:0', '2025-3-31 23:59:59'],
    ['Exits', '2025-1-1 0:0:0', '2025-3-31 0:0:0'],
  ]);
  assert.equal(badge(page), 'applied');
  assert.match(page.$('result-list').innerHTML, /applied and verified/);
});

test('a page without Tableau shows the demo, although the SDK is loaded', async () => {
  const page = await loadDatePicker('app.js', { host: 'none' });
  assert.equal(badge(page), 'mock');
  assert.equal(page.$('mock-banner').hidden, false);
  const dialog = await loadDatePicker('config.js', { host: 'none' });
  assert.match(dialog.$('dlg-mocknote').textContent, /deneme/);
});

test('while Tableau is silent nothing can be applied, and a late answer still wins', async () => {
  const page = await loadDatePicker('app.js', { host: 'silent' });
  assert.equal(page.$('apply-btn').disabled, true);

  const seen = [];
  let answer;
  const done = connect({
    handshake: () => new Promise((resolve) => { answer = resolve; }),
    win: { __tableauDesktopDispatcher: {} }, slowAfter: 1,
    onConnected: () => seen.push('connected'), onStandalone: () => seen.push('demo'),
    onSlow: () => seen.push('slow'), onError: () => seen.push('error'),
  });
  await new Promise((resolve) => { setTimeout(resolve, 15); });
  answer();
  await done;
  assert.deepEqual(seen, ['slow', 'connected']);
  assert.equal(isNoHostError(new Error('internal-error: policy')), false);
  const crossOrigin = { self: 1, location: { origin: 'https://x' }, get parent() { return { get location() { throw new Error('blocked'); } }; } };
  assert.equal(isOwnPageHost(crossOrigin), false, 'another origin may be Tableau Server');
});

test('retry repeats the failed range, not a draft changed in the meantime', async () => {
  const page = await loadDatePicker('app.js', { sheets: SHEETS, settings: targets() });
  page.tableau.state.fail.add('Exits');
  await apply(page, '2025-01-01', '2025-03-31');
  assert.equal(badge(page), 'partial');
  page.tableau.state.fail.clear();
  page.$('start-input').value = '2024-06-01';
  page.$('start-input').dispatch('change');
  page.$('retry-btn').click();
  await settle();
  assert.deepEqual(sent(page).at(-1), ['Exits', '2025-1-1 0:0:0', '2025-3-31 0:0:0']);
  assert.equal(badge(page), 'applied');
  assert.match(page.$('status-badge').textContent, /2 of 2/, 'the sheets that already worked stay in the summary');
});

test('retry after a failed reset clears again instead of applying a range', async () => {
  const page = await loadDatePicker('app.js', { sheets: SHEETS, settings: targets() });
  page.tableau.state.fail.add('Exits');
  page.$('reset-btn').click();
  await settle();
  page.tableau.state.fail.clear();
  page.$('retry-btn').click();
  await settle();
  assert.deepEqual(sent(page), []);
  assert.equal(page.tableau.calls.filter((c) => c.verb === 'clear-filter').length, 3);
  assert.equal(badge(page), 'cleared');
});

test('reset with nothing to reset ends in a readable state', async () => {
  const page = await loadDatePicker('app.js', { sheets: SHEETS, settings: targets({ resetEnabled: false }) });
  page.$('reset-btn').click();
  await settle();
  assert.equal(badge(page), 'idle');
  assert.match(page.$('status-message').textContent, /Nothing to clear/);
});

test('a range can be picked in the open calendar with two clicks and by keyboard', async () => {
  const page = await loadDatePicker('app.js', { sheets: SHEETS, settings: targets() });
  await apply(page, '2025-01-10', '2025-01-10');
  page.$('calendar-btn').click();
  const day = (n) => page.$('cal-grid').querySelector(`[data-day="${n}"]`);
  assert.match(page.$('cal-title').textContent, /January 2025/, 'opens on the chosen month');
  day(5).click();
  assert.equal(page.$('calendar-popover').hidden, false, 'stays open after the first click');
  day(20).click();
  const { draft } = page.win.__datePicker.getState();
  assert.deepEqual([draft.start, draft.end], ['2025-01-05', '2025-01-20']);
  assert.equal(page.document.activeElement.dataset.day, '20', 'focus stays on the picked day');
  assert.equal(page.$('cal-grid').querySelectorAll('.dp-calday').filter((el) => el.tabIndex === 0).length, 1);

  for (let i = 0; i < 2; i += 1) page.document.activeElement.dispatch('keydown', { key: 'ArrowDown' });
  assert.match(page.$('cal-title').textContent, /February 2025/);
  assert.equal(page.document.activeElement.dataset.day, '3');
  page.document.activeElement.dispatch('keydown', { key: 'PageUp' });
  assert.match(page.$('cal-title').textContent, /January 2025/);

  const preset = page.$('preset-row').querySelector('[data-preset="last-year"]');
  preset.click();
  assert.equal(page.document.activeElement, preset, 'a preset keeps focus');
  assert.equal(page.$('calendar-popover').hidden, true, 'a click outside closes the calendar');
});

test('configuration: a failed save says so, and a missing field blocks saving', async () => {
  const page = await loadDatePicker('config.js', { sheets: SHEETS, settings: targets() });
  page.tableau.state.saveFails = true;
  page.$('save-btn').click();
  await settle();
  assert.match(page.$('dlg-error').textContent, /Not saved/);
  assert.equal(page.tableau.calls.some((c) => c.verb === 'close-dialog'), false);

  page.tableau.state.saveFails = false;
  const row = page.$('mapping-list').querySelector('[data-sheet="Exits"]');
  const select = row.querySelector('[data-control="field"]');
  select.focus();
  select.value = '';
  select.dispatch('change');
  assert.equal(page.document.activeElement.dataset.control, 'field', 'focus survives the redraw');
  page.$('save-btn').click();
  await settle();
  assert.match(page.$('dlg-error').textContent, /Exits/);
  assert.equal(page.tableau.calls.some((c) => c.verb === 'close-dialog'), false);
});

test('configuration keeps mappings of a copied workbook and names the ones it lost', async () => {
  const settings = JSON.stringify({ version: 1, locale: 'en-US', targets: [
    { worksheetId: 'old-id', worksheetName: 'Exits', fieldCaption: 'exit_date', fieldType: 'DATE' },
    { worksheetId: 'gone', worksheetName: 'Removed sheet', fieldCaption: 'x', fieldType: 'DATE' },
  ] });
  const page = await loadDatePicker('config.js', { sheets: SHEETS, settings });
  const payload = JSON.parse(page.win.__datePickerConfig.getState().payload);
  assert.deepEqual(payload.targets.map((x) => x.fieldCaption), ['exit_date']);
  assert.match(page.$('mapping-list').textContent, /Removed sheet/);
});

test('the connectivity pilot recognises a plain browser by the SDK answer', () => {
  const js = readFileSync(join(import.meta.dirname, '../frontend/analytics/tableau/hello/app.js'), 'utf8');
  const sdk = readFileSync(join(import.meta.dirname, '../frontend/analytics/tableau/hello/vendor/tableau.extensions-1.10.0.min.js'), 'utf8');
  const pattern = new RegExp(/NO_HOST = \/(.*)\/i;/.exec(js)[1], 'i');
  assert.match(sdk, pattern);
  assert.doesNotMatch(js, /typeof tableau === 'undefined'\) \{\s*markDemo\(\);\s*return;\s*\}\s*initializeTableau\(\);\s*\}\);/);
});
