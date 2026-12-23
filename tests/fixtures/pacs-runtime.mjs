// Runs the real PACS page scripts (Excel reader included) in a VM with a small
// DOM stub, so tests can read the figures the page would show.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export const PACS_URL = new URL('../../frontend/analytics/dashboards/new-hr-collection/pacs/index.html', import.meta.url);
const DATASET_ATTR = /data-([a-z-]+)="([^"]*)"/g;

function element(id = '', attrs = {}) {
  const listeners = {};
  const classes = new Set();
  const node = {
    id, attrs, listeners, value: '', textContent: '', innerHTML: '', hidden: false, disabled: false, style: {}, dataset: {},
    selectedOptions: [], scrollLeft: 0, files: [], clicks: 0, isConnected: true,
    classList: {
      toggle: (name, on = !classes.has(name)) => (on ? classes.add(name) : classes.delete(name)),
      add: (name) => classes.add(name), remove: (name) => classes.delete(name), contains: (name) => classes.has(name),
    },
    addEventListener: (type, fn) => (listeners[type] ??= []).push(fn),
    setAttribute: (name, value) => { attrs[name] = String(value); },
    removeAttribute: (name) => { delete attrs[name]; },
    getAttribute: (name) => attrs[name] ?? null,
    querySelectorAll: () => [], querySelector: () => null, closest: () => null, appendChild() {}, remove() {}, focus() {},
    click() { node.clicks += 1; },
    fire(type, event = {}) { for (const fn of listeners[type] ?? []) fn({ target: node, stopPropagation() {}, preventDefault() {}, ...event }); },
  };
  return node;
}

export function loadPacs({ html = readFileSync(PACS_URL, 'utf8'), storage = {} } = {}) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script\s*>/gi)].map((m) => m[1]);
  const packed = html.match(/<script id="pacsData" type="application\/json">([\s\S]*?)<\/script>/)[1];
  const elements = {};
  const byId = (id) => (elements[id] ??= element(id));
  byId('pacsData').textContent = packed;
  const groups = {};
  for (const [selector, attribute] of [['.view-tab', 'view'], ['.js-fill-mode [data-fill-mode]', 'fill-mode'], ['.js-matrix-mode [data-matrix-mode]', 'matrix-mode']]) {
    groups[selector] = [...html.matchAll(DATASET_ATTR)].filter((m) => m[1] === attribute && !m[2].includes('$')).map((m) => {
      const node = element();
      node.dataset[attribute.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = m[2];
      return node;
    });
  }
  const downloads = [];
  const prompts = [];
  const context = {
    console, Intl, setTimeout, clearTimeout,
    confirm: (text) => { prompts.push(text); return true; },
    window: { confirm: (text) => { prompts.push(text); return true; }, addEventListener() {} },
    location: { hash: '' }, history: { replaceState() {} },
    localStorage: { getItem: (key) => storage[key] ?? null, setItem: (key, value) => { storage[key] = value; } },
    Blob: class { constructor(parts) { this.text = parts.join(''); } },
    URL: { createObjectURL: (blob) => { downloads.push(blob.text); return 'blob:'; }, revokeObjectURL() {} },
    document: {
      getElementById: byId, querySelectorAll: (selector) => groups[selector] ?? [], addEventListener() {}, removeEventListener() {},
      createElement: () => element(), body: element('body'),
      documentElement: {
        cloneNode() {
          const slot = { textContent: '' };
          return {
            querySelectorAll: () => [],
            querySelector: (selector) => (selector === '#pacsData' ? slot : { textContent: '' }),
            get outerHTML() { return html.replace(/^<!doctype html>\s*/i, '').replace(packed, () => slot.textContent); },
          };
        },
      },
    },
  };
  vm.createContext(context);
  vm.runInContext(`${scripts[0]}\n;this.XLSX = XLSX;`, context);
  vm.runInContext(`${scripts[1]}\n;this.api = { STATE, processExcelWorkbook, packData, unpackData, foldText, swipeStatus,
    parseExcelTimeFraction, parseExcelDateStr, handlePDKSExcelUpload, exportDashboardCsv, exportOrganizationCsv,
    downloadPortablePACS, preparedPersons, showView, get DATA() { return DATA; } };`, context);
  const kpis = (id) => Object.fromEntries([...elements[id].innerHTML.matchAll(/<div class="label">([^<]*)<\/div><div class="value">([^<]*)<\/div>/g)].map((m) => [m[1], m[2]]));
  return { ...context.api, get DATA() { return context.api.DATA; }, XLSX: context.XLSX, context, byId, elements, groups, downloads, prompts, kpis, html };
}

export function pacsWorkbook(pacs, rows) {
  const sheet = pacs.XLSX.utils.aoa_to_sheet(rows);
  return { SheetNames: ['Sheet1'], Sheets: { Sheet1: sheet } };
}
