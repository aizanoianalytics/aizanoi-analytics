// Runs the REAL Aizanoi runtime (index.html ids, bootstrap.js, main.js, every
// engine module, the shipped GLB kits) inside Node.
//
// Only the browser is replaced: a small DOM, a WebGL2 context that accepts every
// call and draws nothing, a file-backed fetch and a hand-cranked animation clock.
// Nothing in the world itself is stubbed, so a test that walks, tours, teleports
// or opens a dialog here exercises the code a visitor runs. What it cannot prove
// is pixels: that stays with the browser suites.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../../', import.meta.url);
const PAGE = new URL('frontend/worlds/aizanoi-225/index.html', ROOT);
const VOID = new Set(['meta', 'link', 'input', 'br', 'img', 'hr']);

/* ── DOM ──────────────────────────────────────────────────── */

class FakeEvent extends Event {
  constructor(type, init = {}) {
    super(type, { bubbles: init.bubbles ?? true, cancelable: init.cancelable ?? true });
    this.shim = { target: null };
    for (const [key, value] of Object.entries(init)) {
      if (key !== 'bubbles' && key !== 'cancelable') Object.defineProperty(this, key, { value, configurable: true });
    }
  }
}

class Node {
  constructor() { this.listeners = []; this.parentNode = null; }
  addEventListener(type, fn, opts) {
    const o = typeof opts === 'object' && opts ? opts : { capture: Boolean(opts) };
    if (this.listeners.some((l) => l.type === type && l.fn === fn)) return;
    this.listeners.push({ type, fn, once: Boolean(o.once), capture: Boolean(o.capture) });
  }
  removeEventListener(type, fn) { this.listeners = this.listeners.filter((l) => !(l.type === type && l.fn === fn)); }
  _run(event, capture) {
    for (const l of [...this.listeners]) {
      if (l.type !== event.type || l.capture !== capture) continue;
      if (l.once) this.removeEventListener(l.type, l.fn);
      (l.fn.handleEvent || l.fn).call(this, event);
      if (event.shim.immediate) return;
    }
  }
  dispatchEvent(raw) {
    const event = raw instanceof FakeEvent ? raw : new FakeEvent(raw.type, { ...raw, detail: raw.detail });
    Object.defineProperty(event, 'target', { value: this, configurable: true });
    event.stopImmediatePropagation = () => { event.shim.stop = true; event.shim.immediate = true; };
    event.stopPropagation = () => { event.shim.stop = true; };
    const path = [];
    for (let n = this; n; n = n.parentNode) path.push(n);
    if (this !== globalThis.window && this instanceof Element) path.push(globalThis.document, globalThis.window);
    else if (this === globalThis.document) path.push(globalThis.window);
    for (const n of [...path].reverse()) { (n._run || winRun).call(n, event, true); if (event.shim.stop) break; }
    if (!event.shim.stop) for (const n of event.bubbles ? path : [this]) { (n._run || winRun).call(n, event, false); if (event.shim.stop) break; }
    return !event.defaultPrevented;
  }
}
const winRun = Node.prototype._run;

function parseSelector(selector) {
  return selector.split(',').map((group) => group.trim().split(/\s+/).map((compound) => {
    const tests = [];
    let rest = compound;
    let m;
    while (rest) {
      if ((m = /^:not\(([^)]*)\)/.exec(rest))) { const inner = parseSelector(m[1]); tests.push((el) => !matches(el, inner)); }
      else if ((m = /^#([\w-]+)/.exec(rest))) { const v = m[1]; tests.push((el) => el.id === v); }
      else if ((m = /^\.([\w-]+)/.exec(rest))) { const v = m[1]; tests.push((el) => el.classList.contains(v)); }
      else if ((m = /^\[([\w-]+)(?:="([^"]*)")?\]/.exec(rest))) { const [, k, v] = m; tests.push((el) => el.hasAttribute(k) && (v === undefined || el.getAttribute(k) === v)); }
      else if ((m = /^\*|^[\w-]+/.exec(rest))) { const v = m[0]; tests.push((el) => v === '*' || el.tagName === v.toUpperCase()); }
      else throw new Error(`harness: unsupported selector ${selector}`);
      rest = rest.slice(m[0].length);
    }
    return (el) => tests.every((t) => t(el));
  }));
}
function matches(el, groups) {
  return groups.some((chain) => {
    let i = chain.length - 1;
    if (!chain[i](el)) return false;
    for (let n = el.parentNode; i > 0; n = n.parentNode) {
      if (!(n instanceof Element)) return false;
      if (chain[i - 1](n)) i -= 1;
    }
    return true;
  });
}

const camel = (s) => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());

class Element extends Node {
  constructor(tag) {
    super();
    this.tagName = tag.toUpperCase();
    this.attrs = new Map();
    this.childNodes = [];
    this.style = { setProperty(k, v) { this[k] = v; } };
    this.value = '';
    const self = this;
    this.classList = {
      list: () => (self.attrs.get('class') || '').split(/\s+/).filter(Boolean),
      contains(c) { return this.list().includes(c); },
      add(...cs) { self.attrs.set('class', [...new Set([...this.list(), ...cs])].join(' ')); },
      remove(...cs) { self.attrs.set('class', this.list().filter((c) => !cs.includes(c)).join(' ')); },
      toggle(c, on = !this.contains(c)) { this[on ? 'add' : 'remove'](c); return on; },
    };
    this.dataset = new Proxy({}, {
      get: (_, k) => self.attrs.get(`data-${String(k).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`),
      set: (_, k, v) => { self.attrs.set(`data-${String(k).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, String(v)); return true; },
    });
  }
  get id() { return this.attrs.get('id') || ''; } set id(v) { this.attrs.set('id', v); }
  get className() { return this.attrs.get('class') || ''; } set className(v) { this.attrs.set('class', v); }
  get children() { return this.childNodes.filter((n) => n instanceof Element); }
  get firstElementChild() { return this.children[0] || null; }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  get textContent() { return this.childNodes.map((n) => (n instanceof Element ? n.textContent : n.data)).join(''); }
  set textContent(v) { this.replaceChildren(); if (v !== '') this.childNodes.push({ data: String(v) }); }
  get innerHTML() { return this._html || ''; }
  set innerHTML(v) { this._html = v; this.replaceChildren(); parseInto(this, v); }
  append(...nodes) { for (const n of nodes) { if (n instanceof Element) { n.remove(); n.parentNode = this; this.childNodes.push(n); } else this.childNodes.push({ data: String(n) }); } }
  appendChild(n) { this.append(n); return n; }
  replaceChildren(...nodes) { for (const c of this.children) c.parentNode = null; this.childNodes = []; this.append(...nodes); }
  remove() { if (!this.parentNode) return; this.parentNode.childNodes = this.parentNode.childNodes.filter((n) => n !== this); this.parentNode = null; }
  contains(n) { for (let c = n; c; c = c.parentNode) if (c === this) return true; return false; }
  *walk() { for (const c of this.children) { yield c; yield* c.walk(); } }
  querySelectorAll(s) { const g = parseSelector(s); return [...this.walk()].filter((el) => matches(el, g)); }
  querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  matches(s) { return matches(this, parseSelector(s)); }
  closest(s) { const g = parseSelector(s); for (let n = this; n instanceof Element; n = n.parentNode) if (matches(n, g)) return n; return null; }
  _focusable() {
    if (this.disabled || !document.documentElement.contains(this)) return false;
    for (let n = this; n instanceof Element; n = n.parentNode) if (n.inert || n.hasAttribute('inert') || n.classList.contains('hidden') || n.style.display === 'none' || n.hidden) return false;
    return ['BUTTON', 'INPUT', 'A', 'TEXTAREA', 'SELECT'].includes(this.tagName) || this.hasAttribute('tabindex');
  }
  focus() { if (this._focusable()) document.activeElement = this; }
  blur() { if (document.activeElement === this) document.activeElement = document.body; }
  /** What a real pointer or keyboard activation does: nothing on a disabled or inert control. */
  click() { if (!this.disabled) this.dispatchEvent(new FakeEvent('click', { detail: 1 })); }
  setPointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 }; }
  get offsetWidth() { return 120; } get offsetHeight() { return 120; }
}
for (const name of ['disabled', 'hidden', 'type', 'href', 'title', 'src', 'target', 'rel']) {
  Object.defineProperty(Element.prototype, name, {
    get() { return ['disabled', 'hidden'].includes(name) ? this.attrs.has(name) : this.attrs.get(name) || ''; },
    set(v) { if (['disabled', 'hidden'].includes(name)) { if (v) this.attrs.set(name, ''); else this.attrs.delete(name); } else this.attrs.set(name, String(v)); },
  });
}
class InputElement extends Element {}
class Canvas extends Element {
  constructor() { super('canvas'); this.width = 300; this.height = 150; this.lockRequests = 0; }
  getContext(kind) { return kind === '2d' ? (this._2d ||= fake2d(this)) : (this._gl ||= fakeGl(this)); }
  requestPointerLock() {
    this.lockRequests += 1;
    if (document.pointerLockRefused) return Promise.reject(new Error('The user has exited the lock before this request was completed.'));
    document.pointerLockElement = this;
    document.dispatchEvent(new FakeEvent('pointerlockchange'));
    return Promise.resolve();
  }
}

function create(tag) {
  const t = tag.toLowerCase();
  if (t === 'canvas') return new Canvas();
  if (t === 'input') return new InputElement('input');
  return new Element(t);
}
const decode = (s) => s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
function parseInto(parent, html) {
  const stack = [parent];
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>|([^<]+)/gi)) {
    const top = stack[stack.length - 1];
    if (m[2] === undefined && m[5] === undefined) continue; // comment or doctype
    if (m[5] !== undefined) { if (m[5].trim()) top.append(decode(m[5])); continue; }
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    const el = create(m[2]);
    for (const a of m[3].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g)) {
      el.attrs.set(a[1], decode(a[2] ?? a[3] ?? ''));
      if (a[1] === 'style') for (const d of (a[2] || '').split(';')) { const [k, v] = d.split(':'); if (v) el.style[camel(k.trim())] = v.trim(); }
    }
    top.append(el);
    if (!m[4] && !VOID.has(el.tagName.toLowerCase())) stack.push(el);
  }
}

/* ── Graphics and audio that accept everything ───────────── */

function fake2d(canvas) {
  const gradient = { addColorStop() {} };
  return new Proxy({ canvas }, {
    get(t, k) {
      if (k in t) return t[k];
      if (/Gradient$/.test(String(k))) return () => gradient;
      if (k === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
      if (k === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
      if (k === 'measureText') return () => ({ width: 10 });
      return () => {};
    },
  });
}

function fakeGl(canvas) {
  const consts = new Map();
  let next = 1;
  const target = {
    canvas,
    drawCalls: 0,
    drawingBufferWidth: 1280,
    drawingBufferHeight: 720,
    getContextAttributes: () => ({ antialias: true }),
    getExtension: (name) => (name === 'WEBGL_lose_context' ? { loseContext() {}, restoreContext() {} } : {}),
    getSupportedExtensions: () => [],
    getParameter(p) {
      const name = [...consts].find(([, v]) => v === p)?.[0];
      if (name === 'VERSION') return 'WebGL 2.0 (harness)';
      if (name === 'SHADING_LANGUAGE_VERSION') return 'WebGL GLSL ES 3.00';
      if (name === 'SCISSOR_BOX' || name === 'VIEWPORT') return [0, 0, 1280, 720];
      if (/TEXTURE_IMAGE_UNITS/.test(name || '')) return 16;
      return 4096;
    },
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getProgramParameter: (_, p) => (p === target2('ACTIVE_UNIFORMS') || p === target2('ACTIVE_ATTRIBUTES') ? 0 : true),
    getShaderParameter: () => true,
    getProgramInfoLog: () => '', getShaderInfoLog: () => '', getShaderSource: () => '',
    getError: () => 0, isContextLost: () => false,
    checkFramebufferStatus: () => target2('FRAMEBUFFER_COMPLETE'),
    getUniformBlockIndex: () => 0, getAttribLocation: () => 0,
    drawArrays() { this.drawCalls += 1; }, drawElements() { this.drawCalls += 1; },
    drawArraysInstanced() { this.drawCalls += 1; }, drawElementsInstanced() { this.drawCalls += 1; },
  };
  const target2 = (name) => { if (!consts.has(name)) consts.set(name, next++); return consts.get(name); };
  const proxy = new Proxy(target, {
    get(t, k) {
      if (k in t) return typeof t[k] === 'function' ? t[k].bind(t) : t[k];
      if (typeof k !== 'string') return undefined;
      if (/^[A-Z0-9_]+$/.test(k)) return target2(k);
      if (/^create/.test(k)) return () => ({ kind: k });
      return () => null;
    },
  });
  return proxy;
}

export class FakeAudioContext {
  static instances = [];
  constructor() { this.state = 'suspended'; this.currentTime = 0; this.sampleRate = 800; this.destination = this._node('destination'); this.nodes = []; this.live = 0; FakeAudioContext.instances.push(this); }
  _node(kind) {
    const ctx = this;
    const param = () => ({ value: 0, setValueAtTime(v) { this.value = v; }, setTargetAtTime(v) { this.value = v; }, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} });
    const node = { kind, connect() {}, disconnect() {}, start() { ctx.live += 1; }, stop() { ctx.live -= 1; } };
    for (const p of ['gain', 'frequency', 'Q', 'pan', 'threshold', 'knee', 'ratio', 'attack', 'release', 'detune', 'playbackRate']) node[p] = param();
    this.nodes?.push(node);
    return node;
  }
  createBuffer(channels, length) { const data = Array.from({ length: channels }, () => new Float32Array(length)); return { length, getChannelData: (i) => data[i] }; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
}
for (const kind of ['Gain', 'Oscillator', 'BiquadFilter', 'BufferSource', 'Convolver', 'DynamicsCompressor', 'StereoPanner']) {
  FakeAudioContext.prototype[`create${kind}`] = function make() { return this._node(kind); };
}

/* ── Boot ─────────────────────────────────────────────────── */

export function installBrowser({
  userAgent = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140', maxTouchPoints = 0, innerWidth = 1280, innerHeight = 720,
  reducedMotion = false, storage = {}, session = {}, devicePixelRatio = 1, webgl2 = true,
  referrer = '', failing = null, failingOnce = null,
} = {}) {
  const clock = { now: 1000 };
  const requests = [];
  const failedOnce = new Set();
  const navigations = [];
  let frames = [];
  let frameId = 0;

  const doc = new Node();
  Object.assign(doc, {
    documentElement: null, activeElement: null, pointerLockElement: null, hidden: false, visibilityState: 'visible', referrer,
    createElement: create, createElementNS: (_, t) => create(t), createTextNode: (d) => ({ data: d }),
    getElementById: (id) => doc.documentElement.querySelector(`#${id}`),
    querySelector: (s) => (matches(doc.documentElement, parseSelector(s)) ? doc.documentElement : doc.documentElement.querySelector(s)),
    querySelectorAll: (s) => doc.documentElement.querySelectorAll(s),
    exitPointerLock() { doc.pointerLockElement = null; doc.dispatchEvent(new FakeEvent('pointerlockchange')); },
  });
  const root = create('html');
  root.parentNode = null;
  const html = readFileSync(PAGE, 'utf8');
  doc.documentElement = root;
  parseInto(root, /<html[^>]*>([\s\S]*)<\/html>/.exec(html)[1]);
  Object.defineProperty(doc, 'body', { get: () => root.children.find((c) => c.tagName === 'BODY') });
  Object.defineProperty(doc, 'head', { get: () => root.children.find((c) => c.tagName === 'HEAD') });
  doc.activeElement = doc.body;

  const store = (seed) => { const m = new Map(Object.entries(seed)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), map: m }; };
  const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  set('window', globalThis); set('self', globalThis); set('document', doc);
  globalThis.listeners = [];
  for (const m of ['addEventListener', 'removeEventListener', 'dispatchEvent']) set(m, Node.prototype[m]);
  set('Event', FakeEvent); set('CustomEvent', FakeEvent); set('ProgressEvent', FakeEvent);
  set('HTMLElement', Element); set('HTMLInputElement', InputElement);
  set('HTMLSelectElement', class extends Element {}); set('HTMLTextAreaElement', class extends Element {});
  set('HTMLButtonElement', class { static [Symbol.hasInstance](el) { return el?.tagName === 'BUTTON'; } });
  set('HTMLCanvasElement', Canvas);
  set('navigator', { userAgent, maxTouchPoints, hardwareConcurrency: 8, deviceMemory: 8 });
  set('innerWidth', innerWidth); set('innerHeight', innerHeight); set('devicePixelRatio', devicePixelRatio);
  if (maxTouchPoints) set('ontouchstart', null);
  set('matchMedia', (q) => ({ matches: /reduce/.test(q) ? reducedMotion : /coarse/.test(q) ? maxTouchPoints > 0 : false, addEventListener() {}, addListener() {} }));
  set('localStorage', store(storage)); set('sessionStorage', store(session));
  set('location', { href: 'http://localhost/worlds/aizanoi-225/', origin: 'http://localhost', pathname: '/worlds/aizanoi-225/', assign(u) { navigations.push(u); }, replace(u) { navigations.push(u); }, reload() { navigations.push('reload'); } });
  set('AudioContext', FakeAudioContext);
  set('getComputedStyle', (el) => ({ display: el.classList.contains('hidden') ? 'none' : el.style.display || 'block' }));
  set('requestAnimationFrame', (fn) => { frames.push({ id: ++frameId, fn }); return frameId; });
  set('cancelAnimationFrame', (id) => { frames = frames.filter((f) => f.id !== id); });
  performance.now = () => clock.now;
  const realFetch = globalThis.fetch;
  set('fetch', async (input) => {
    const url = String(input.url || input);
    requests.push(url.replace(/^.*\/frontend/, ''));
    if (!url.startsWith('file:')) return realFetch(input);
    if (failing?.test(url) || (failingOnce?.test(url) && !failedOnce.has(url))) {
      failedOnce.add(url);
      throw new TypeError('Failed to fetch');
    }
    const body = readFileSync(fileURLToPath(url));
    return new Response(body, { status: 200, headers: { 'Content-Length': String(body.length) } });
  });
  const RealRequest = globalThis.Request;
  set('Request', class { constructor(url, init) { if (!String(url).startsWith('file:')) return new RealRequest(url, init); this.url = String(url); } });
  if (!webgl2) Canvas.prototype.getContext = function none(kind) { return kind === '2d' ? fake2d(this) : null; };

  return {
    clock, requests, navigations, document: doc,
    el: (id) => doc.getElementById(id),
    pendingFrames: () => frames.length,
    /** Advance the display by `count` frames of `ms` each. */
    frames(count = 1, ms = 1000 / 60) {
      for (let i = 0; i < count; i++) {
        clock.now += ms;
        for (const ctx of FakeAudioContext.instances) ctx.currentTime = clock.now / 1000;
        const batch = frames; frames = [];
        for (const f of batch) f.fn(clock.now);
      }
    },
    key(type, code, key = '', init = {}) {
      const target = doc.activeElement || doc.body;
      const event = new FakeEvent(type, { code, key, ...init });
      const notPrevented = target.dispatchEvent(event);
      // Browsers turn Space/Enter on a focused button into a click unless prevented.
      if (type === 'keydown' && target.tagName === 'BUTTON' && ['Space', 'Enter'].includes(code) && notPrevented) target.click();
      return event;
    },
    fire: (target, type, init) => { const e = new FakeEvent(type, init); target.dispatchEvent(e); return e; },
  };
}

/** Load the page, press Enter and wait for the real runtime. */
export async function enterWorld(options = {}) {
  const browser = installBrowser(options);
  await import(new URL('frontend/js/worlds-entry-net.js', ROOT).href).catch(() => {});
  if (!globalThis.__WORLDS_ENTRY_NET__) throw new Error('entry net did not install');
  await import(new URL('frontend/worlds/aizanoi-225/js/bootstrap.js', ROOT).href);
  if (options.stopBeforeEnter) return browser;
  browser.el('btn-enter').focus();
  browser.el('btn-enter').click();
  const deadline = Date.now() + 30000;
  while (globalThis.__WORLD_BOOTSTRAP__.loading || !globalThis.__WORLD_BOOTSTRAP__.started) {
    if (globalThis.__WORLD_BOOTSTRAP__.lastError || Date.now() > deadline) throw new Error(`world did not start: ${globalThis.__WORLD_BOOTSTRAP__.lastError}`);
    await new Promise((done) => { setTimeout(done, 5); });
  }
  if (options.skipIntro !== false) {
    browser.frames(2);
    browser.key('keydown', 'Escape', 'Escape');
    browser.key('keyup', 'Escape', 'Escape');
    browser.frames(2);
  }
  browser.world = globalThis.__WORLD_DEBUG__;
  return browser;
}
