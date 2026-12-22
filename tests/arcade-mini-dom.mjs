/* A small DOM for Arcade behaviour tests: enough HTML parsing, selectors, focus and event bubbling to
   run the real cabinet and arena scripts in Node. It does no layout: `hidden` stands for "not rendered". */
const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta', 'source', 'path', 'rect', 'circle', 'line', 'polygon']);
const FOCUSABLE = new Set(['button', 'select', 'input', 'textarea', 'summary']);
const camel = (name) => name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const kebab = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const decode = (text) => text.replace(/&(amp|lt|gt|quot|#39);/g, (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[n]));

export class MiniTarget {
  constructor() { this.handlers = new Map(); }
  addEventListener(type, fn, options) {
    const capture = options === true || Boolean(options?.capture);
    const list = this.handlers.get(type) || [];
    if (!list.some((item) => item.fn === fn && item.capture === capture)) list.push({ fn, capture, once: Boolean(options?.once) });
    this.handlers.set(type, list);
  }
  removeEventListener(type, fn, options) {
    const capture = options === true || Boolean(options?.capture);
    this.handlers.set(type, (this.handlers.get(type) || []).filter((item) => item.fn !== fn || item.capture !== capture));
  }
  listenerCount() { return [...this.handlers.values()].reduce((sum, list) => sum + list.length, 0); }
  invoke(event) {
    event.currentTarget = this;
    for (const item of [...(this.handlers.get(event.type) || [])]) {
      if (item.once) this.removeEventListener(event.type, item.fn, item.capture);
      if (typeof item.fn === 'function') item.fn.call(this, event); else item.fn.handleEvent(event);
      if (event.stoppedNow) return;
    }
    if (typeof this[`on${event.type}`] === 'function') this[`on${event.type}`](event);
  }
}

export class MiniText { constructor(data) { this.data = String(data); this.parentNode = null; } get textContent() { return this.data; } set textContent(value) { this.data = String(value); } }

function parseSelector(text) {
  return text.split(',').map((group) => {
    const parts = group.trim().replace(/\s*>\s*/g, ' >').split(/\s+(?![^[]*\])/);
    return parts.map((raw) => {
      const child = raw.startsWith('>');
      let rest = child ? raw.slice(1) : raw;
      const nots = [];
      rest = rest.replace(/:not\(((?:[^()]|\([^)]*\))*)\)/g, (_, inner) => { nots.push(parseSelector(inner)); return ''; });
      const tag = rest.match(/^[a-zA-Z][\w-]*/)?.[0].toLowerCase() || '';
      const id = rest.replace(/\[[^\]]*\]/g, '').match(/#([\w-]+)/)?.[1] || '';
      const classes = [...rest.replace(/\[[^\]]*\]/g, '').matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
      const attrs = [...rest.matchAll(/\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g)].map((m) => [m[1], m[2] ?? m[3] ?? m[4]]);
      return { child, tag, id, classes, attrs, nots };
    });
  });
}

export class MiniElement extends MiniTarget {
  constructor(document, tag) {
    super();
    this.ownerDocument = document; this.localName = tag; this.tagName = tag.toUpperCase();
    this.attributes = new Map(); this.childNodes = []; this.parentNode = null;
    const node = this;
    this.style = { setProperty(name, value) { this[name] = value; }, removeProperty(name) { delete this[name]; } };
    this.dataset = new Proxy({}, {
      get: (_, key) => node.getAttribute(`data-${kebab(String(key))}`) ?? undefined,
      set: (_, key, value) => { node.setAttribute(`data-${kebab(String(key))}`, value); return true; },
      deleteProperty: (_, key) => { node.removeAttribute(`data-${kebab(String(key))}`); return true; },
      has: (_, key) => node.hasAttribute(`data-${kebab(String(key))}`),
      ownKeys: () => [...node.attributes.keys()].filter((name) => name.startsWith('data-')).map((name) => camel(name.slice(5))),
      getOwnPropertyDescriptor: (_, key) => ({ enumerable: true, configurable: true, value: node.getAttribute(`data-${kebab(String(key))}`) }),
    });
    this.classList = {
      list: () => (node.getAttribute('class') || '').split(/\s+/).filter(Boolean),
      contains(name) { return this.list().includes(name); },
      add(...names) { node.setAttribute('class', [...new Set([...this.list(), ...names])].join(' ')); },
      remove(...names) { node.setAttribute('class', this.list().filter((name) => !names.includes(name)).join(' ')); },
      toggle(name, force) { const on = force ?? !this.contains(name); if (on) this.add(name); else this.remove(name); return on; },
    };
  }
  get id() { return this.getAttribute('id') || ''; } set id(value) { this.setAttribute('id', value); }
  get className() { return this.getAttribute('class') || ''; } set className(value) { this.setAttribute('class', value); }
  get type() { return this.getAttribute('type') || ''; } set type(value) { this.setAttribute('type', value); }
  get name() { return this.getAttribute('name') || ''; } set name(value) { this.setAttribute('name', value); }
  get hidden() { return this.hasAttribute('hidden'); } set hidden(value) { this.toggleAttribute('hidden', Boolean(value)); }
  get disabled() { return this.hasAttribute('disabled'); } set disabled(value) { this.toggleAttribute('disabled', Boolean(value)); }
  get tabIndex() { return Number(this.getAttribute('tabindex') ?? (FOCUSABLE.has(this.localName) ? 0 : -1)); }
  set tabIndex(value) { this.setAttribute('tabindex', value); }
  get width() { return Number(this.getAttribute('width') || 0); } set width(value) { this.setAttribute('width', value); }
  get height() { return Number(this.getAttribute('height') || 0); } set height(value) { this.setAttribute('height', value); }
  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  removeAttribute(name) { this.attributes.delete(name); }
  hasAttribute(name) { return this.attributes.has(name); }
  toggleAttribute(name, force) { const on = force ?? !this.hasAttribute(name); if (on) this.setAttribute(name, ''); else this.removeAttribute(name); return on; }
  get children() { return this.childNodes.filter((node) => node instanceof MiniElement); }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { return this.children.at(-1) || null; }
  get firstChild() { return this.childNodes[0] || null; }
  get parentElement() { return this.parentNode instanceof MiniElement ? this.parentNode : null; }
  get isConnected() { let node = this; while (node.parentNode) node = node.parentNode; return node === this.ownerDocument.documentElement; }
  get offsetParent() {
    if (!this.isConnected) return null;
    for (let node = this; node; node = node.parentNode) if (node.hidden || node.classList.contains('is-minimized')) return null;
    return this.ownerDocument.body;
  }
  get textContent() { return this.childNodes.map((node) => node.textContent).join(''); }
  set textContent(value) { this.replaceChildren(...(String(value ?? '') ? [String(value)] : [])); }
  get options() { return this.querySelectorAll('option'); }
  get value() {
    if (this.localName !== 'select') return this.rawValue ?? this.getAttribute('value') ?? '';
    const options = this.options; const chosen = this.rawValue ?? options.find((item) => item.hasAttribute('selected'))?.getAttribute('value') ?? options[0]?.getAttribute('value');
    return chosen ?? '';
  }
  set value(value) { this.rawValue = String(value); }
  detach(node) { if (node.parentNode) node.parentNode.childNodes = node.parentNode.childNodes.filter((item) => item !== node); node.parentNode = null; }
  insertAt(index, nodes) {
    const items = nodes.map((node) => (typeof node === 'object' ? node : new MiniText(node)));
    for (const node of items) { this.detach(node); }
    this.childNodes.splice(Math.min(index, this.childNodes.length), 0, ...items);
    for (const node of items) node.parentNode = this;
  }
  append(...nodes) { this.insertAt(this.childNodes.length, nodes); }
  prepend(...nodes) { this.insertAt(0, nodes); }
  appendChild(node) { this.append(node); return node; }
  insertBefore(node, before) { this.detach(node); this.insertAt(before ? this.childNodes.indexOf(before) : this.childNodes.length, [node]); return node; }
  replaceChildren(...nodes) {
    if (this.childNodes.some((node) => node instanceof MiniElement && node.contains(this.ownerDocument.activeElement))) this.ownerDocument.focused = null;
    for (const node of this.childNodes) node.parentNode = null;
    this.childNodes = []; this.append(...nodes);
  }
  remove() { if (this.contains(this.ownerDocument.activeElement)) this.ownerDocument.focused = null; this.detach(this); }
  contains(node) { for (let item = node; item; item = item.parentNode) if (item === this) return true; return false; }
  get innerHTML() { return this.markup ?? ''; }
  set innerHTML(html) { this.markup = String(html); this.replaceChildren(); parseInto(this, this.markup); }
  insertAdjacentHTML(_, html) { const holder = this.ownerDocument.createElement('div'); holder.innerHTML = html; this.append(...holder.childNodes.slice()); }
  matchesOne(step) {
    return (!step.tag || step.tag === this.localName) && (!step.id || step.id === this.id)
      && step.classes.every((name) => this.classList.contains(name))
      && step.attrs.every(([name, value]) => this.hasAttribute(name) && (value === undefined || this.getAttribute(name) === value))
      && !step.nots.some((groups) => groups.some((steps) => this.matchesSteps(steps)));
  }
  matchesSteps(steps) {
    if (!this.matchesOne(steps.at(-1))) return false;
    if (steps.length === 1) return true;
    for (let node = this.parentElement; node; node = node.parentElement) {
      if (node.matchesSteps(steps.slice(0, -1))) return true;
      if (steps.at(-1).child) return false;
    }
    return false;
  }
  matches(selector) { return parseSelector(selector).some((steps) => this.matchesSteps(steps)); }
  closest(selector) { for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node; return null; }
  *walk() { for (const node of this.children) { yield node; yield* node.walk(); } }
  querySelectorAll(selector) { const groups = parseSelector(selector); return [...this.walk()].filter((node) => groups.some((steps) => node.matchesSteps(steps))); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  getBoundingClientRect() { const width = this.width || 100, height = this.height || 100; return { left: 0, top: 0, x: 0, y: 0, right: width, bottom: height, width, height }; }
  setPointerCapture() {} releasePointerCapture() {} scrollIntoView() {} animate() { return { cancel() {}, finished: Promise.resolve() }; }
  focus() { if (this.isConnected && !this.disabled && (this.hasAttribute('tabindex') || FOCUSABLE.has(this.localName) || this.hasAttribute('href'))) this.ownerDocument.focused = this; }
  blur() { if (this.ownerDocument.focused === this) this.ownerDocument.focused = null; }
  getContext() { return this.context ||= miniContext(this); }
  dispatchEvent(event) { return dispatch(this, event); }
  click() { if (!this.disabled) dispatch(this, new MiniEvent('click')); }
}

function parseInto(root, html) {
  const stack = [root];
  const token = /<!--[\s\S]*?-->|<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>|[^<]+/g;
  for (const match of html.matchAll(token)) {
    const [text, close, open, attrs, selfClose] = match;
    const top = stack.at(-1);
    if (text.startsWith('<!--')) continue;
    if (close) { const at = stack.map((node) => node.localName).lastIndexOf(close.toLowerCase()); if (at > 0) stack.length = at; continue; }
    if (!open) { top.append(decode(text)); continue; }
    const node = root.ownerDocument.createElement(open.toLowerCase());
    for (const [, name, a, b, c] of (attrs || '').matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) node.setAttribute(name, decode(a ?? b ?? c ?? ''));
    top.append(node);
    if (!selfClose && !VOID.has(node.localName)) stack.push(node);
  }
}

/** A 2D context that swallows drawing and records the text it was asked to paint. */
function miniContext(canvas) {
  const gradient = { addColorStop() {} };
  const state = { canvas, texts: [], calls: 0 };
  return new Proxy(state, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'measureText') return (text) => ({ width: String(text).length * 7 });
      if (key === 'fillText') return (text) => { target.calls++; target.texts.push(String(text)); };
      if (/Gradient$|createPattern/.test(String(key))) return () => gradient;
      if (key === 'getImageData' || key === 'createImageData') return (x, y, w = x, h = y) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      return () => { target.calls++; };
    },
    set(target, key, value) { target[key] = value; return true; },
  });
}

export class MiniEvent {
  constructor(type, init = {}) {
    Object.assign(this, { bubbles: true, defaultPrevented: false, timeStamp: performance.now(), repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }, init);
    this.type = type;
  }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this.stopped = true; }
  stopImmediatePropagation() { this.stopped = true; this.stoppedNow = true; }
  composedPath() { return this.path || []; }
}

function dispatch(target, event) {
  if (!event.target) event.target = target;
  const document = target.ownerDocument;
  const path = [];
  for (let node = target; node; node = node.parentNode) path.push(node);
  if (document) path.push(document, document.defaultView);
  event.path = path;
  for (const node of path) { if (event.stopped) break; node.invoke(event); }
  return !event.defaultPrevented;
}

export function createWindow({ storage = {}, reducedMotion = false } = {}) {
  const window = new MiniTarget();
  const document = new MiniTarget();
  document.defaultView = window; document.hidden = false; document.visibilityState = 'visible';
  document.createElement = (tag) => new MiniElement(document, String(tag).toLowerCase());
  document.createElementNS = (_, tag) => document.createElement(tag);
  document.createTextNode = (text) => new MiniText(text);
  document.createDocumentFragment = () => document.createElement('fragment');
  document.documentElement = document.createElement('html');
  document.head = document.createElement('head'); document.body = document.createElement('body');
  document.documentElement.append(document.head, document.body);
  Object.defineProperty(document, 'activeElement', { get: () => (document.focused?.isConnected ? document.focused : document.body) });
  for (const name of ['querySelector', 'querySelectorAll', 'contains']) document[name] = (arg) => document.documentElement[name](arg);
  document.getElementById = (id) => document.querySelector(`#${id}`);
  const data = new Map(Object.entries(storage));
  const localStorage = {
    getItem: (key) => (data.has(key) ? data.get(key) : null), setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); }, clear: () => data.clear(), get length() { return data.size; },
  };
  // Manual clock: tests advance frames and timers, so nothing depends on wall time.
  let nextId = 1, now = 0; const frames = new Map(), timers = new Map();
  const clock = {
    get now() { return now; }, frames, timers,
    frame(ms = 1000 / 60) { clock.advance(ms); const due = [...frames.values()]; frames.clear(); for (const fn of due) fn(now); },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, item]) => item.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        const [id, item] = due; now = Math.max(now, item.at);
        if (item.every) item.at = now + Math.max(1, item.every); else timers.delete(id);
        item.fn();
      }
      now = end;
    },
  };
  class FakeDate extends Date { constructor(...args) { super(...(args.length ? args : [1.8e12 + now])); } static now() { return 1.8e12 + now; } }
  Object.assign(window, {
    window, self: window, document, localStorage, console, URL, AbortController, structuredClone, queueMicrotask, TextEncoder, TextDecoder,
    HTMLElement: MiniElement, Element: MiniElement, Node: MiniElement, Date: FakeDate, devicePixelRatio: 1, innerWidth: 1280, innerHeight: 800,
    navigator: { maxTouchPoints: 0, hardwareConcurrency: 4 }, location: { href: 'https://example.test/', search: '', hash: '', pathname: '/', origin: 'https://example.test' },
    performance: { now: () => now },
    matchMedia: (query) => ({ matches: reducedMotion && /reduce/.test(query), media: query, addEventListener() {}, removeEventListener() {} }),
    requestAnimationFrame: (fn) => { const id = nextId++; frames.set(id, fn); return id; }, cancelAnimationFrame: (id) => { frames.delete(id); },
    setTimeout: (fn, ms = 0) => { const id = nextId++; timers.set(id, { fn, at: now + ms }); return id; }, clearTimeout: (id) => { timers.delete(id); },
    setInterval: (fn, ms = 0) => { const id = nextId++; timers.set(id, { fn, at: now + ms, every: ms }); return id; }, clearInterval: (id) => { timers.delete(id); },
    getComputedStyle: () => ({ getPropertyValue: () => '' }), ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    CSS: { escape: (text) => String(text) }, Event: MiniEvent, KeyboardEvent: MiniEvent, PointerEvent: MiniEvent,
  });
  const fire = (target, type, init = {}) => { const event = new MiniEvent(type, { timeStamp: now, ...init }); if (target instanceof MiniElement) dispatch(target, event); else { event.target = target; target.invoke(event); } return event; };
  const key = (name, init = {}) => fire(document.activeElement, init.type || 'keydown', { ...init, key: name });
  return { window, document, clock, storage: data, fire, key };
}
export { camel };
