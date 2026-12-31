/**
 * The language of the interface. The game writes English into the page as ever; where another language is chosen, what
 * lands there is looked up in one dictionary (js/data/tr.js) and exchanged before it is painted. What people say, the radio,
 * the newspaper and the feed come after it, in the background (js/data/tr-story.js, -talk, -air, -press, -play): whole sentences,
 * filed under a short mark of the English one. `node scripts/bursa-city/turkish.mjs` lists what has no Turkish yet.
 */
import { address } from '../data/street-lines.js';

const TEXTS = new Set(['aria-label', 'title', 'placeholder', 'aria-valuetext']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CANVAS']);

/** The short mark (FNV-1a) a whole English sentence is filed under. */
export function mark(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** 1,200 and 4.5 as they are written in Turkish: 1.200 and 4,5. */
const figure = (p) => (/^\d{1,3}(,\d{3})+$/.test(p) ? p.replaceAll(',', '.') : /^\d+\.\d$/.test(p) ? p.replace('.', ',') : p);

/**
 * `words`: { English: other }. `{}` stands for a part of its own, which is looked up again; `{=}` for one that is left as
 * it is, `{#}` for a number. In the translation {1}, {2} … (or {} when there is only one) say where the parts go.
 * `filed`: lists of { mark: other } for whole sentences.
 */
export function dictionary(words, filed = []) {
  const exact = new Map(), shapes = [];
  for (const [from, to] of Object.entries(words)) {
    if (!from.includes('{')) {
      exact.set(from, to);
      continue;
    }
    const raw = [];
    // A part never reaches into the next sentence, nor over a dot unless the pattern has dots of its own.
    const hole = from.includes('·') ? '(.+?)' : '((?:[^·.!?]|[.!?](?! )|(?<![a-zığşçöü])[.!?])+?)';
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
    if (filed.length && text.length > 2) {
      const at = mark(text);
      for (const list of filed) if (list[at] !== undefined) return list[at];
    }
    const money = /^([+−-]?)([\d,]+)(\.\d+)? TL$/.exec(text);
    if (money) return `${money[1]}${money[2].replaceAll(',', '.')}${(money[3] ?? '').replace('.', ',')} TL`;
    if (/^\d+%$/.test(text)) return `%${text.slice(0, -1)}`;
    if (/^[\d.]+ k?m$/.test(text)) return text.replace('.', ',');
    if (!/[A-Za-z]/.test(text)) return text;
    if (deep < 4) for (const s of shapes) {
      if (!text.startsWith(s.head)) continue;
      const m = s.re.exec(text);
      if (!m) continue;
      let half = false;
      const parts = m.slice(1).map((p, i) => {
        const told = s.raw[i] ? null : look(p, deep + 1);
        half ||= told === null && /(^| )[a-z]+ [a-z]+ [a-z]+/.test(p);
        return told ?? figure(p);
      });
      // Half a sentence in either language helps nobody.
      if (half) continue;
      let n = 0;
      return s.to.replace(/\{(\d?)\}/g, (_, k) => parts[k ? k - 1 : n++] ?? '');
    }
    if (!/[A-Za-z]{2}/.test(text)) return text;
    if (text.endsWith(':')) {
      const name = look(text.slice(0, -1), deep);
      return name === null ? null : `${name}:`;
    }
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
    filed,
    /** Leave this as it is: it has been told already. */
    keep(text) { kept.set(text, text); return text; },
    /** More sentences have come: what was not known may be known now. */
    more(list) {
      filed.push(...list);
      kept.clear();
      missing.clear();
    },
    size: exact.size + shapes.length,
    /** The other language's words, or the text itself. */
    say(text) {
      if (!text) return text;
      let out = kept.get(text);
      if (out !== undefined) return out;
      const [, before, core, after] = /^(\s*)(.*?)(\s*)$/s.exec(text);
      let found = core ? look(core, 0) : core;
      if (found === null && /\b[Aa]bla\b|[Kk]ızım/.test(core)) {
        // Said to Defne what is written for Kerem.
        const his = look(core.replace(/\b([Aa])bla\b/g, '$1bi').replace(/Kızım/g, 'Oğlum').replace(/kızım/g, 'oğlum'), 0);
        if (his !== null) found = address(his, true);
      }
      if (found === null && missing.size < 30000) missing.add(core);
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
/** For a line that is put together after it was translated (the radio's {time}): nobody looks it up again. */
export const told = (text) => (book ? book.keep(text) : text);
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
/** What people say, fetched behind the game's back: nobody waits for it. */
async function speech(mine) {
  const list = await Promise.all(['story', 'talk', 'air', 'press', 'play'].map((name) => import(`../data/tr-${name}.js`).then((m) => m.default, () => null)));
  if (book !== mine) return;
  mine.more(list.filter(Boolean));
  into(document.body);
  dispatchEvent(new Event('bursa-speech'));
}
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
    speech(book);
  }
  document.documentElement.lang = next;
  dispatchEvent(new Event('bursa-language'));
}
