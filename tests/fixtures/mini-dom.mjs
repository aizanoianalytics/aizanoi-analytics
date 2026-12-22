/**
 * Minimal DOM for executing AizanoiOS app modules in Node: well-formed HTML parsing, simple selectors,
 * bubbling/capturing events, focus and the few element properties the utility apps use. No layout, no CSS,
 * no network: anything visual still belongs to the browser suites.
 */
const VOID = new Set(['input', 'img', 'br', 'hr', 'meta', 'link']);
const ENTITIES = { amp:'&', lt:'<', gt:'>', quot:'"', '#39':"'" };
const decode = (value) => value.replace(/&(amp|lt|gt|quot|#39);/g, (_, name) => ENTITIES[name]);
const encode = (value) => String(value).replace(/[&<>"]/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const kebab = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

class Target {
  #listeners = [];
  addEventListener(type, fn, options) {
    const capture = options === true || Boolean(options?.capture);
    if (this.#listeners.some((item) => item.type === type && item.fn === fn && item.capture === capture)) return;
    this.#listeners.push({ type, fn, capture, once:Boolean(options?.once) });
  }
  removeEventListener(type, fn, options) {
    const capture = options === true || Boolean(options?.capture);
    this.#listeners = this.#listeners.filter((item) => !(item.type === type && item.fn === fn && item.capture === capture));
  }
  listenerCount(type) { return this.#listeners.filter((item) => !type || item.type === type).length; }
  dispatchEvent(event) {
    event.target ??= this;
    const path = [];
    for (let node = this; node; node = node.parentNode || (node.documentElement ? node.defaultView : null)) path.push(node);
    const run = (node, capture) => {
      if (event.stopped) return;
      event.currentTarget = node;
      for (const item of node.listenersFor(event.type)) {
        if (item.capture !== capture && node !== this) continue;
        if (item.once) node.removeEventListener(item.type, item.fn, item.capture);
        item.fn.call(node, event);
      }
    };
    for (const node of [...path].reverse()) run(node, true);
    for (const node of path.slice(1)) if (event.bubbles) run(node, false);
    return !event.defaultPrevented;
  }
  listenersFor(type) { return this.#listeners.filter((item) => item.type === type); }
}

export function makeEvent(type, init = {}) {
  return {
    type, bubbles:true, defaultPrevented:false, stopped:false, ctrlKey:false, metaKey:false, altKey:false, shiftKey:false, ...init,
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this.stopped = true; },
  };
}

export class MiniElement extends Target {
  constructor(tag, document) {
    super();
    this.tagName = tag.toUpperCase(); this.ownerDocument = document; this.childNodes = []; this.parentNode = null;
    this.attributes = new Map(); this.scrollTop = 0; this.scrollHeight = 0; this.style = {};
    this.dataset = new Proxy({}, {
      get:(_, key) => (typeof key === 'string' ? this.attributes.get(`data-${kebab(key)}`) : undefined),
      set:(_, key, value) => { this.attributes.set(`data-${kebab(key)}`, String(value)); return true; },
      deleteProperty:(_, key) => { this.attributes.delete(`data-${kebab(key)}`); return true; },
    });
    this.classList = {
      list:() => (this.attributes.get('class') || '').split(/\s+/).filter(Boolean),
      contains:(name) => this.classList.list().includes(name),
      toggle:(name, force) => { const on = force ?? !this.classList.contains(name); this.className = [...this.classList.list().filter((item) => item !== name), ...(on ? [name] : [])].join(' '); return on; },
      add:(name) => this.classList.toggle(name, true), remove:(name) => this.classList.toggle(name, false),
    };
    this.selectionStart = 0; this.selectionEnd = 0;
  }
  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  removeAttribute(name) { this.attributes.delete(name); }
  hasAttribute(name) { return this.attributes.has(name); }
  get children() { return this.childNodes.filter((node) => node instanceof MiniElement); }
  get childElementCount() { return this.children.length; }
  get firstElementChild() { return this.children[0] || null; }
  get isConnected() { let node = this; while (node.parentNode) node = node.parentNode; return node === this.ownerDocument; }
  get textContent() { return this.childNodes.map((node) => (typeof node === 'string' ? node : node.textContent)).join(''); }
  set textContent(value) { this.#clear(); if (String(value)) this.childNodes = [String(value)]; }
  #clear() { for (const node of this.children) node.parentNode = null; this.childNodes = []; }
  set innerHTML(html) { this.#clear(); parseInto(this, html); }
  get innerHTML() { return this.childNodes.map((node) => (typeof node === 'string' ? encode(node) : node.outerHTML)).join(''); }
  get outerHTML() {
    const tag = this.tagName.toLowerCase();
    const attrs = [...this.attributes].map(([name, value]) => ` ${name}="${encode(value)}"`).join('');
    return VOID.has(tag) ? `<${tag}${attrs}>` : `<${tag}${attrs}>${this.innerHTML}</${tag}>`;
  }
  append(...nodes) { for (const node of nodes) { if (typeof node !== 'string') { node.remove(); node.parentNode = this; } this.childNodes.push(node); } }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { this.#clear(); this.append(...nodes); }
  remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((node) => node !== this); this.parentNode = null; }
  contains(node) { for (let cursor = node; cursor; cursor = cursor.parentNode) if (cursor === this) return true; return false; }
  *descendants() { for (const child of this.children) { yield child; yield* child.descendants(); } }
  matches(selector) { return selector.split(',').some((part) => matchesChain(this, part.trim())); }
  closest(selector) { for (let node = this; node instanceof MiniElement; node = node.parentNode) if (node.matches(selector)) return node; return null; }
  querySelectorAll(selector) { return [...this.descendants()].filter((node) => node.matches(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  focus() { if (this.disabled || !this.isConnected) return; this.ownerDocument.activeElement = this; this.dispatchEvent(makeEvent('focusin')); }
  select() { this.selectionStart = 0; this.selectionEnd = this.value.length; }
  click() { if (!this.disabled) this.dispatchEvent(makeEvent('click')); }
  getClientRects() { return this.isConnected ? [{}] : []; }
  getBoundingClientRect() { return { left:0, top:0, right:0, bottom:0, width:0, height:0 }; }
  scrollIntoView() {}
  setRangeText(text, start, end) { this.value = this.value.slice(0, start) + text + this.value.slice(end); this.selectionStart = this.selectionEnd = start + text.length; }
  get value() { return this.currentValue ?? (this.tagName === 'TEXTAREA' ? this.textContent : this.getAttribute('value') ?? ''); }
  set value(value) { this.currentValue = this.tagName === 'TEXTAREA' ? String(value).replace(/\r\n?/g, '\n') : String(value); }
  get checked() { return this.currentChecked ?? this.hasAttribute('checked'); }
  set checked(value) { this.currentChecked = Boolean(value); }
}
for (const name of ['hidden', 'disabled', 'inert']) {
  Object.defineProperty(MiniElement.prototype, name, {
    get() { return this.hasAttribute(name); },
    set(value) { if (value) this.setAttribute(name, ''); else this.removeAttribute(name); },
  });
}
for (const [property, attribute] of [['id', 'id'], ['className', 'class'], ['src', 'src'], ['href', 'href'], ['alt', 'alt'], ['title', 'title'], ['type', 'type'], ['download', 'download'], ['rel', 'rel']]) {
  Object.defineProperty(MiniElement.prototype, property, {
    get() { return this.getAttribute(attribute) || ''; },
    set(value) { this.setAttribute(attribute, value); },
  });
}

function matchesChain(node, selector) {
  const parts = selector.split(/\s+/);
  if (!matchesSimple(node, parts.pop())) return false;
  let cursor = node.parentNode;
  while (parts.length) {
    const part = parts.pop();
    while (cursor instanceof MiniElement && !matchesSimple(cursor, part)) cursor = cursor.parentNode;
    if (!(cursor instanceof MiniElement)) return false;
    cursor = cursor.parentNode;
  }
  return true;
}
function matchesSimple(node, selector) {
  let rest = selector.replace(/:not\([^)]*\)/g, '');
  if ([...selector.matchAll(/:not\(([^)]*)\)/g)].some(([, inner]) => matchesSimple(node, inner))) return false;
  const tag = /^[a-z][a-z0-9]*/i.exec(rest)?.[0];
  if (tag && node.tagName !== tag.toUpperCase()) return false;
  rest = rest.slice(tag?.length || 0);
  for (const [token, id, className, attr, , value] of rest.matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(="([^"]*)")?\]/g)) {
    if (id && node.id !== id) return false;
    if (className && !node.classList.contains(className)) return false;
    if (attr && (!node.hasAttribute(attr) || (value !== undefined && token.includes('=') && node.getAttribute(attr) !== value))) return false;
  }
  return true;
}
function parseInto(root, html) {
  let current = root;
  for (const [token, closing, tag, attrs] of String(html).matchAll(/<!--[\s\S]*?-->|<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|[^">])*)>|[^<]+/gi)) {
    if (token.startsWith('<!--')) continue;
    if (!tag) { current.childNodes.push(decode(token)); continue; }
    if (closing) { if (current.tagName !== tag.toUpperCase()) throw new Error(`mini-dom: unexpected </${tag}> inside <${current.tagName.toLowerCase()}>`); current = current.parentNode; continue; }
    const node = new MiniElement(tag, root.ownerDocument);
    for (const [, name, , value] of attrs.matchAll(/([^\s=/]+)(="([^"]*)")?/g)) node.setAttribute(name, decode(value || ''));
    current.append(node);
    if (!VOID.has(tag.toLowerCase())) current = node;
  }
  if (current !== root) throw new Error(`mini-dom: <${current.tagName.toLowerCase()}> is not closed`);
}

function memoryStorage() {
  const items = new Map();
  return { getItem:(key) => (items.has(key) ? items.get(key) : null), setItem:(key, value) => { items.set(key, String(value)); }, removeItem:(key) => { items.delete(key); }, clear:() => items.clear(), get length() { return items.size; } };
}

/** Install a fresh page into globalThis. @returns {{ document, window, container, revoked:string[], created:string[] }} */
export function installDom() {
  const document = new MiniElement('#document', null);
  document.ownerDocument = document;
  document.documentElement = new MiniElement('html', document);
  document.head = new MiniElement('head', document);
  document.body = new MiniElement('body', document);
  document.append(document.documentElement);
  document.documentElement.append(document.head, document.body);
  document.createElement = (tag) => new MiniElement(tag, document);
  document.getElementById = (id) => document.querySelector(`#${id}`);
  document.activeElement = document.body;
  document.visibilityState = 'visible';
  const window = new Target();
  document.defaultView = window;
  Object.assign(window, { innerWidth:1280, innerHeight:800, location:{ origin:'https://example.test', protocol:'https:', href:'https://example.test/' }, open:() => null });
  const created = [], revoked = [];
  URL.createObjectURL = () => { const url = `blob:mini/${created.length + 1}`; created.push(url); return url; };
  URL.revokeObjectURL = (url) => { revoked.push(url); };
  const root = document.createElement('div'); root.id = 'az-root';
  const container = document.createElement('div');
  document.body.append(root); root.append(container);
  Object.assign(globalThis, {
    document, window, HTMLElement:MiniElement, Element:MiniElement, getComputedStyle:() => ({ display:'block' }),
    localStorage:memoryStorage(), sessionStorage:memoryStorage(), requestAnimationFrame:(fn) => setTimeout(fn, 0),
    Event:class { constructor(type, init) { Object.assign(this, makeEvent(type, { bubbles:false, ...init })); } },
  });
  return { document, window, root, container, created, revoked };
}

export const wait = (ms = 0) => new Promise((resolve) => { setTimeout(resolve, ms); });
export async function until(check, message = 'condition') {
  for (let turn = 0; turn < 200; turn += 1) { const value = await check(); if (value) return value; await wait(5); }
  throw new Error(`Timed out waiting for ${message}`);
}
