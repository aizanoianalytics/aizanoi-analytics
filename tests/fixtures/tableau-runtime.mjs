/**
 * Runs the date picker's real modules without a browser: a small DOM stand-in
 * plus the vendored Tableau SDK talking to a fake Tableau. The SDK is not
 * mocked, so the text it writes to Tableau is the text asserted on.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const productDir = join(import.meta.dirname, '..', '..', 'frontend/analytics/tableau/igahranalytics_date_picker');
const sdkSource = readFileSync(join(productDir, 'vendor/tableau.extensions-1.10.0.min.js'), 'utf8');

class Element {
  constructor(doc, tag) {
    Object.assign(this, { doc, tag, children: [], parent: null, dataset: {}, attributes: {}, listeners: {}, style: {},
      hidden: false, disabled: false, tabIndex: 0, value: '', className: '', text: '', title: '' });
  }
  get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); }
  set textContent(value) { this.innerHTML = ''; this.text = String(value); }
  get innerHTML() { return this.html || ''; }
  set innerHTML(value) {
    if (this.contains(this.doc.activeElement) && this.doc.activeElement !== this) this.doc.activeElement = this.doc.body;
    for (const child of this.children) child.parent = null;
    this.children = []; this.text = ''; this.html = value;
  }
  get childElementCount() { return this.children.length; }
  appendChild(child) { child.parent = this; this.children.push(child); return child; }
  append(...items) { for (const item of items) this.appendChild(item); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) {
    if (name === 'tabindex') return String(this.tabIndex);
    return this.attributes[name] ?? null;
  }
  contains(other) { for (let el = other; el; el = el.parent) if (el === this) return true; return false; }
  descendants() { return this.children.flatMap((c) => [c, ...(c.descendants ? c.descendants() : [])]); }
  matches(selector) {
    if (selector.startsWith('#')) return this.tag === selector.slice(1);
    const [, classes, attribute, value] = /^((?:\.[\w-]+)*)(?:\[([\w-]+)="([^"]*)"\])?$/.exec(selector);
    const own = this.className.split(' ');
    if (!classes.split('.').filter(Boolean).every((name) => own.includes(name))) return false;
    if (!attribute) return true;
    if (attribute.startsWith('data-')) return this.dataset[attribute.slice(5)] === value;
    return this.getAttribute(attribute) === value;
  }
  querySelectorAll(selector) { return this.descendants().filter((el) => el.matches?.(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  closest(selector) { for (let el = this; el?.matches; el = el.parent) if (el.matches(selector)) return el; return null; }
  focus() { this.doc.activeElement = this; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  dispatch(type, init = {}) {
    const path = [];
    for (let el = this; el; el = el.parent) path.push(el);
    if (path.at(-1) !== this.doc) path.push(this.doc);
    const event = { type, target: this, preventDefault() {}, composedPath: () => path, ...init };
    for (const el of path) for (const fn of el.listeners?.[type] || []) fn(event);
  }
  click() { if (!this.disabled) { this.focus(); this.dispatch('click'); } }
}

function createDocument() {
  const doc = new Element(null, '#document');
  doc.doc = doc;
  doc.body = doc.appendChild(new Element(doc, 'body'));
  doc.head = new Element(doc, 'head');
  doc.activeElement = doc.body;
  doc.documentElement = new Element(doc, 'html');
  const byId = new Map();
  doc.getElementById = (id) => {
    if (!byId.has(id)) {
      // As in index.html, the cal-* parts live inside the calendar popover.
      const parent = id.startsWith('cal-') ? doc.getElementById('calendar-popover') : doc.body;
      byId.set(id, parent.appendChild(new Element(doc, id)));
    }
    return byId.get(id);
  };
  doc.createElement = (tag) => new Element(doc, tag);
  doc.createTextNode = (text) => ({ textContent: text });
  return doc;
}

/** A Tableau that stores exactly the strings the SDK sends. */
function createFakeTableau(sheets, settings) {
  const calls = [];
  const state = { settings, saveFails: false, fail: new Set() };
  const byName = new Map(sheets.map((sheet) => [sheet.name, { ...sheet }]));
  const execute = async (verb, p) => {
    calls.push({ verb, params: p });
    const sheet = byName.get(p['visual-id']?.worksheet);
    switch (verb) {
      case 'initialize-extension':
        return { result: {
          extensionInstance: { locator: { dashboardPath: { sheetName: 'D', isDashboard: true } } },
          extensionEnvironment: { extensionContext: 'desktop', extensionMode: 'authoring', platformVersion: { major: 1, minor: 126, fix: 0 } },
          extensionDashboardInfo: { name: 'D', size: { w: 1, h: 1 }, extensionZoneId: 1,
            zones: sheets.map((s, i) => ({ zoneType: 'worksheet', name: s.name, width: 1, height: 1, x: 0, y: 0, zoneId: i + 2 })) },
          extensionSettingsInfo: { settingsValues: { igahranalytics_date_picker: state.settings } },
        } };
      case 'range-filter':
        if (state.fail.has(sheet.name)) throw new Error('synthetic failure');
        sheet.min = p['filter-range-min']; sheet.max = p['filter-range-max'];
        return { result: {} };
      case 'clear-filter':
        if (state.fail.has(sheet.name)) throw new Error('synthetic failure');
        sheet.min = null; sheet.max = null;
        return { result: {} };
      case 'get-filters':
        return { result: [{ filterType: 'range', visualId: p['visual-id'], fieldCaption: sheet.caption, fieldName: 'id',
          min: { value: sheet.min ?? '2020-01-01 00:00:00', formattedValue: 'x' },
          max: { value: sheet.max ?? '2020-12-31 00:00:00', formattedValue: 'x' } }] };
      case 'save-extension-settings':
        if (state.saveFails) throw new Error('read only');
        state.settings = p['settings-values']?.igahranalytics_date_picker;
        return { result: { settingsValues: p['settings-values'] } };
      default:
        return { result: {} };
    }
  };
  const dispatcher = { execute, registerNotificationHandler() {}, unregisterNotificationHandler() {} };
  return { calls, state, sheets: byName, dispatcher };
}

let copy = 0;

/**
 * Load app.js or config.js. `host`: 'tableau', 'none' (opened directly) or
 * 'silent' (another page's frame, the handshake never answers).
 */
export async function loadDatePicker(file, { host = 'tableau', sheets = [], settings = '' } = {}) {
  const document = createDocument();
  const listeners = [];
  const win = { document, location: { origin: 'https://x', href: 'https://x/p/' }, postMessage() {},
    addEventListener: (type, fn) => listeners.push([type, fn]), removeEventListener() {}, history: { back() {} } };
  win.self = win.window = win;
  win.parent = host === 'silent' ? { location: { origin: 'https://x' }, postMessage() {} } : win;
  const tableau = createFakeTableau(sheets, settings);
  if (host === 'tableau') win.__tableauDesktopDispatcher = Promise.resolve(() => tableau.dispatcher);
  Function('window', 'self', 'document', sdkSource)(win, win, document);
  Object.assign(globalThis, { window: win, document, tableau: win.tableau });
  copy += 1;
  await import(`${pathToFileURL(join(productDir, file))}?copy=${copy}`);
  await settle();
  return { document, win, tableau, $: (id) => document.getElementById(id) };
}

/** Let the queued promises of the SDK and the page finish. */
export async function settle() {
  for (let i = 0; i < 12; i += 1) await new Promise((resolve) => { setImmediate(resolve); });
}
