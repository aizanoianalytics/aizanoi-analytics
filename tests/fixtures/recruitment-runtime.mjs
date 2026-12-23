// Runs the real Recruitment page script (Excel reader included) in a VM with a
// small DOM stub, so tests can call its functions and read what it would show.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const DIR = new URL('../../frontend/analytics/dashboards/new-hr-collection/recruitment-analytics/', import.meta.url);

function element(id = '') {
  const attrs = {};
  const classes = new Set();
  const node = {
    id, attrs, value: '', textContent: '', innerHTML: '', hidden: false, checked: false, disabled: false, style: {}, dataset: {}, children: [], options: [],
    selectedOptions: [], isConnected: true, className: '',
    classList: { toggle: (n, on = !classes.has(n)) => (on ? classes.add(n) : classes.delete(n)), add: (n) => classes.add(n), remove: (n) => classes.delete(n), contains: (n) => classes.has(n) },
    setAttribute: (n, v) => { attrs[n] = String(v); }, getAttribute: (n) => attrs[n] ?? null, removeAttribute: (n) => { delete attrs[n]; },
    addEventListener() {}, replaceChildren(...nodes) { node.children = nodes; node.innerHTML = ''; }, append(...nodes) { node.children.push(...nodes); }, appendChild(n) { node.children.push(n); return n; },
    insertBefore() {}, remove() {}, focus() {}, click() {}, closest: () => element(), querySelector: () => element(), querySelectorAll: () => [], contains: () => false, scrollIntoView() {},
  };
  return node;
}

export function loadRecruitment({ html = readFileSync(new URL('index.html', DIR), 'utf8'), storage = {} } = {}) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script\s*>/gi)].map((m) => m[1]);
  const main = scripts.at(-1);
  const end = main.lastIndexOf('}());');
  const embedded = html.match(/<script id="igatsEmbeddedData"[^>]*>([\s\S]*?)<\/script>/)[1];
  const elements = {};
  const byId = (id) => (elements[id] ??= element(id));
  byId('igatsEmbeddedData').textContent = embedded;
  const downloads = [];
  const document = {
    getElementById: byId, querySelector: (s) => (/^#[\w-]+$/.test(s) ? byId(s.slice(1)) : null), querySelectorAll: () => [],
    addEventListener() {}, createElement: () => element(), body: element('body'), documentElement: element('html'), contains: () => true, activeElement: null, title: '',
  };
  const context = {
    console, Intl, setTimeout: () => 0, clearTimeout() {}, TextEncoder, TextDecoder, document,
    localStorage: { getItem: (k) => storage[k] ?? null, setItem: (k, v) => { storage[k] = v; } },
    navigator: {}, addEventListener() {}, matchMedia: () => ({ matches: false }), scrollTo() {}, innerWidth: 1200,
    Blob: class { constructor(parts) { this.parts = parts; } },
    URL: Object.assign(class extends URL {}, { createObjectURL: (blob) => { downloads.push(blob.parts[0]); return 'blob:'; }, revokeObjectURL() {} }),
  };
  context.window = context; context.self = context; context.top = context;
  vm.createContext(context);
  vm.runInContext(readFileSync(new URL('university.js', DIR), 'utf8'), context);
  vm.runInContext(`${scripts.find((s) => s.includes('make_xlsx_lib'))}\n;window.XLSX = XLSX;`, context);
  vm.runInContext(`${main.slice(0, end)}\n globalThis.run = (code) => eval(code);\n${main.slice(end)}`, context);
  return { run: context.run, context, elements, byId, downloads, storage, XLSX: context.XLSX };
}
