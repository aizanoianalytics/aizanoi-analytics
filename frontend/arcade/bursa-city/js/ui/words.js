/**
 * The language of the interface. The game writes English into the page as ever; where another language is chosen, what
 * lands there is looked up in one dictionary (js/data/tr.js) and exchanged before it is painted. What the dictionary does
 * not know stays English: dialogues, the radio, the newspaper.
 */
const TEXTS = new Set(['aria-label', 'title', 'placeholder', 'aria-valuetext']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CANVAS']);

/**
 * `words`: { English: other }. `{}` stands for a part of its own, which is looked up again; `{=}` for one that is left as
 * it is, `{#}` for a number. In the translation {1}, {2} … (or {} when there is only one) say where the parts go.
 */
export function dictionary(words) {
  const exact = new Map(), shapes = [];
  for (const [from, to] of Object.entries(words)) {
    if (!from.includes('{')) {
      exact.set(from, to);
      continue;
    }
    const raw = [];
    // A part never reaches into the next sentence, nor over a dot unless the pattern has dots of its own.
    const hole = from.includes('·') ? '(.+?)' : '((?:(?![a-zığşçöü][.!?] )[^·])+?)';
    const re = from.split(/(\{[=#]?\})/).map((s) => {
      if (s === '{#}') {
        raw.push(true);
        return '([\\d.,]+)';
      }
      if (s === '{}' || s === '{=}') {
        raw.push(s === '{=}');
        return hole;
      }
      return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
    shapes.push({ head: from.slice(0, from.indexOf('{')), size: from.replace(/\{[=#]?\}/g, '').length, re: new RegExp(`^${re}$`, 's'), raw, to });
  }
  // The most particular sentence first.
  shapes.sort((a, b) => b.size - a.size);
  const kept = new Map();
  const missing = new Set();

  function look(text, deep) {
    const hit = exact.get(text);
    if (hit !== undefined) return hit;
    const money = /^([+−-]?)([\d,]+)(\.\d+)? TL$/.exec(text);
    if (money) return `${money[1]}${money[2].replaceAll(',', '.')}${(money[3] ?? '').replace('.', ',')} TL`;
    if (/^[\d.]+ k?m$/.test(text)) return text.replace('.', ',');
    if (!/[A-Za-z]/.test(text)) return text;
    if (deep < 4) for (const s of shapes) {
      if (!text.startsWith(s.head)) continue;
      const m = s.re.exec(text);
      if (!m) continue;
      const parts = m.slice(1).map((p, i) => (s.raw[i] ? p : look(p, deep + 1) ?? p));
      let n = 0;
      return s.to.replace(/\{(\d?)\}/g, (_, k) => parts[k ? k - 1 : n++] ?? '');
    }
    if (!/[A-Za-z]{2}/.test(text)) return text;
    // Rows of small things: "Slot 1 · Fair · 12:40". A sentence is never put together from halves.
    if (deep < 4) for (const mark of [' · ', ': ', ', ']) {
      if (!text.includes(mark)) continue;
      const parts = text.split(mark);
      const found = parts.map((p) => look(p, deep + 1));
      const good = mark === ' · ' ? found.some((p, i) => p !== null && p !== parts[i]) : mark === ': ' ? found[0] !== null && text.length < 60 : found.every((p) => p !== null);
      if (good) return found.map((p, i) => p ?? parts[i]).join(mark);
      if (mark === ' · ') break;
    }
    return null;
  }
  return {
    missing,
    size: exact.size + shapes.length,
    /** The other language's words, or the text itself. */
    say(text) {
      if (!text) return text;
      let out = kept.get(text);
      if (out !== undefined) return out;
      const [, before, core, after] = /^(\s*)(.*?)(\s*)$/s.exec(text);
      const found = core ? look(core, 0) : core;
      if (found === null && missing.size < 3000) missing.add(core);
      out = found === null ? text : before + found + after;
      if (kept.size > 4000) kept.clear();
      kept.set(text, out);
      return out;
    },
  };
}

let book = null;
let now = 'en';
/** For what is painted instead of written: names on the map, texts on a canvas. */
export const t = (text) => (book ? book.say(text) : text);
export const spoken = () => now;
/** Texts nobody has translated yet, for whoever goes on with the dictionary. */
export const untold = () => [...(book?.missing ?? [])];

const source = new WeakMap(); // text node: { from, to }
const named = new WeakMap(); // element: { attribute: { from, to } }

function swap(node) {
  const old = source.get(node);
  const value = node.nodeValue;
  if (old && value === old.to) return;
  if (SKIP.has(node.parentNode?.tagName) || node.parentNode?.closest?.('[data-raw]')) return;
  // In capitals a Turkish i keeps its dot; the name of the game does not want one.
  if (value === 'Bursa City') node.parentNode.lang = 'en';
  const to = book.say(value);
  if (to === value) return;
  source.set(node, { from: value, to });
  node.nodeValue = to;
}
function name(el, attribute) {
  const value = el.getAttribute(attribute);
  if (!value) return;
  const all = named.get(el) ?? {};
  if (all[attribute]?.to === value) return;
  const to = book.say(value);
  if (to === value) return;
  all[attribute] = { from: value, to };
  named.set(el, all);
  el.setAttribute(attribute, to);
}
function tree(root, text, element) {
  if (root.nodeType === 3) return text(root);
  if (root.nodeType !== 1 || SKIP.has(root.tagName) && root.tagName !== 'CANVAS') return;
  element(root);
  for (const n of root.childNodes) tree(n, text, element);
}
const into = (root) => tree(root, swap, (el) => { for (const a of TEXTS) if (el.hasAttribute(a)) name(el, a); });
const back = (root) => tree(root, (n) => {
  const old = source.get(n);
  if (old && n.nodeValue === old.to) n.nodeValue = old.from;
  source.delete(n);
}, (el) => {
  const all = named.get(el);
  for (const a in all ?? {}) if (el.getAttribute(a) === all[a].to) el.setAttribute(a, all[a].from);
  named.delete(el);
});

const watch = globalThis.MutationObserver && new MutationObserver((list) => {
  if (!book) return;
  for (const m of list) {
    if (m.type === 'characterData') swap(m.target);
    else if (m.type === 'attributes') name(m.target, m.attributeName);
    else for (const n of m.addedNodes) into(n);
  }
});
/** 'auto', 'en' or 'tr'. The dictionary is only fetched by whoever reads it. */
export async function language(want = 'auto') {
  const next = want === 'auto' ? (/^tr\b/i.test(navigator.language ?? '') ? 'tr' : 'en') : want;
  if (next === now) return;
  now = next;
  if (next === 'en') {
    watch.disconnect();
    back(document.body);
    book = null;
  } else {
    const { TR } = await import('../data/tr.js');
    if (now !== next) return;
    book = dictionary(TR);
    into(document.body);
    watch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...TEXTS] });
  }
  document.documentElement.lang = next;
  dispatchEvent(new Event('bursa-language'));
}
