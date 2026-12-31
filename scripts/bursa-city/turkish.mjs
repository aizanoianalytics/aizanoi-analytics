#!/usr/bin/env node
/**
 * What in Bursa City has no Turkish yet. Reads the game's sources and its data, asks the dictionary for every text a player
 * may read, and prints what comes back English, ready to be filled in:
 *
 *   node scripts/bursa-city/turkish.mjs          what is missing
 *   node scripts/bursa-city/turkish.mjs talk     both languages side by side (story, talk, air, press, play)
 *
 * Interface texts go into js/data/tr*.js under their English words, whole sentences into js/data/tr-story.js, -talk, -air,
 * -press and -play under mark(English). tests/bursa-city-turkish.test.mjs keeps it whole.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deed } from '../../frontend/arcade/bursa-city/js/game/guide.js';
import { dictionary, mark } from '../../frontend/arcade/bursa-city/js/ui/words.js';
import { TR } from '../../frontend/arcade/bursa-city/js/data/tr.js';

const JS = new URL('../../frontend/arcade/bursa-city/js/', import.meta.url);
export const HOLE = '\u0001';

/** Every text literal of a source: { at, text, call, prop }. A template's parts become HOLE. */
export function literals(src) {
  const found = [];
  const calls = []; // open brackets: the name called, or ''
  let last = ''; // the word or sign before
  let prop = '';
  const escape = (c, i) => {
    if (c === 'n') return ['\n', i];
    if (c === 'u') {
      const m = /^u(?:\{([\da-f]+)\}|([\da-f]{4}))/i.exec(src.slice(i, i + 10));
      return [String.fromCodePoint(parseInt(m[1] ?? m[2], 16)), i + m[0].length - 1];
    }
    return [c === '\n' ? '' : c, i];
  };
  const note = (at, text) => found.push({ at, text, call: calls.findLast((c) => c.name)?.name ?? '', prop });
  function code(i, end) {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') i = (src.indexOf('\n', i) + 1 || src.length) - 1;
      else if (c === '/' && src[i + 1] === '*') i = src.indexOf('*/', i) + 1;
      else if (c === '/' && !/[\w)\]$]$/.test(last) || c === '/' && /^(return|typeof|case)$/.test(last)) {
        for (let set = false; ++i < src.length;) {
          if (src[i] === '\\') i++;
          else if (src[i] === '[') set = true;
          else if (src[i] === ']') set = false;
          else if (src[i] === '/' && !set) break;
        }
        last = ')';
      } else if (c === '\'' || c === '"') {
        const at = i;
        let text = '';
        while (src[++i] !== c) {
          if (src[i] === '\\') {
            const [t, to] = escape(src[i + 1], i + 1);
            text += t;
            i = to;
          } else text += src[i];
        }
        if (last !== 'from' && last !== 'import') note(at, text);
        last = ')';
      } else if (c === '`') {
        const at = i;
        let text = '';
        while (src[++i] !== '`') {
          if (src[i] === '\\') {
            const [t, to] = escape(src[i + 1], i + 1);
            text += t;
            i = to;
          } else if (src[i] === '$' && src[i + 1] === '{') {
            const before = prop;
            last = '(';
            i = code(i + 2, '}');
            prop = before;
            text += HOLE;
          } else text += src[i];
        }
        note(at, text);
        last = ')';
      } else if (/[\w$]/.test(c)) {
        const m = /^[\w$]+/.exec(src.slice(i, i + 80))[0];
        i += m.length - 1;
        last = m;
        const next = /^\s*(:|\()/.exec(src.slice(i + 1, i + 6))?.[1];
        if (next === ':') prop = m;
      } else if (!/\s/.test(c)) {
        if (c === end && !depth) return i;
        if ('([{'.includes(c)) {
          depth++;
          calls.push({ name: c === '(' && /^[A-Za-z_$][\w$]*$/.test(last) && !/^(if|for|while|switch|return|of|in)$/.test(last) ? last : '' });
        } else if (')]}'.includes(c)) {
          depth--;
          calls.pop();
          prop = '';
        }
        last = c;
      }
      i++;
    }
    return i;
  }
  code(0, '');
  return found;
}

const files = (dir) => readdirSync(new URL(dir, JS), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}${f.name}/`) : f.name.endsWith('.js') ? [dir + f.name] : []));
/** What is written to the player by one of these is read, however short it is. */
/** Not read by anybody, or painted into the pixels of the old arcade screens, which stay English. */
const SILENT = /^(error|warn|Error|TypeError|RangeError|assert|matches|querySelector(All)?|closest|layer|setProperty|getContext|signCell|triggerHonk|fillText|strokeText)$/;
const SPOKEN = /^(help|objective|notify|banner|subtitle|choice|talk|say|prompt|fail|protect|timer)$/;
const FIELD = /^(prompt|label|title|sub|hint|help|goal|brief|note|desc|blurb|action|ask|offer|reward)$/;
/** Shader and style code, paths of SVG, selectors, class names. */
const CODE = /gl_|vec[234]|float |uniform |#include|void main|^M ?-?\d|rgba?\(|\dpx|\dv[wh]\b|sans-serif|^bc-|^\.|^#|https?:|\bease\b|=>|;|^\(|\]$|^\[|deg\)|^[\w-]+(\.[\w-]+)+$|\bbc-/;

/** Everything a player may read out of the sources: { file, line, text }. */
export function sources(dirs = ['game/', 'minigames/', 'ui/', 'world/', 'char/', 'veh/', 'core/', 'audio/radio.js']) {
  const out = [];
  for (const file of dirs.flatMap((d) => (d.endsWith('/') ? files(d) : [d]))) {
    if (file === 'ui/words.js') continue;
    const src = readFileSync(new URL(file, JS), 'utf8');
    const found = literals(src).flatMap((l) => (/^\s*<\w/.test(l.text) ? l.text.split(/<[^>]*>|\n/).filter((x) => x.trim()).map((text) => ({ ...l, text, prop: 'label' })) : [l]));
    for (const { at, text: raw, call, prop } of found) {
      const text = deed(raw.trim()) || raw.trim();
      if (!/[A-Za-z]{2}/.test(text) || CODE.test(text) || SILENT.test(call)) continue;
      const sentence = /[A-Za-zÇĞİÖŞÜçğıöşü’'_]{2,}[,.:!?…]? [A-Za-zÇĞİÖŞÜçğıöşü_“]/.test(text.replaceAll(HOLE, '__')) && /[a-z]{2}/.test(text);
      const read = (SPOKEN.test(call) || FIELD.test(prop)) && /^[A-Z]/.test(text) && !/^[A-Z][A-Z\d]+$/.test(text);
      // What hangs in the streets is Turkish already.
      if (read || sentence && !/^(world|veh)\//.test(file)) out.push({ file, line: src.slice(0, at).split('\n').length, text });
    }
  }
  return out;
}

/** Every line in the data somebody says or prints: { group, text }. */
export async function lines() {
  const out = [];
  const all = (group, value, skip) => {
    if (typeof value === 'string') out.push({ group, text: value });
    else if (value && typeof value === 'object') for (const k in value) if (!skip?.test(k)) all(group, value[k], skip);
  };
  const data = (name) => import(new URL(`data/${name}.js`, JS));
  for (const name of ['barks', 'street-lines', 'overheard', 'road-lines']) {
    const mod = await data(name);
    for (const k in mod) if (typeof mod[k] === 'object') all('talk', mod[k]);
  }
  for (const n of (await data('nooks')).NOOKS) out.push({ group: 'interface', text: n.name }, { group: 'interface', text: n.text });
  const { RADIO } = await data('radio');
  all('air', RADIO, /^(id|mission|flag|name|dj|hz|freq|frequency|kind|mood|music|colou?r|genre|track|cond.*|when|key|tags?)$/);
  const { PAPER } = await data('paper');
  for (const a of PAPER) for (const k of ['title', 'headline', 'lead', 'body', 'push']) if (a[k]) all('press', a[k]);
  const { POSTS, STORIES } = await data('posts');
  for (const p of [...POSTS, ...STORIES]) {
    for (const k of ['channel', 'text', 'caption']) if (p[k]) all('press', p[k]);
    if (p.photo) out.push({ group: 'press', text: p.photo.replace(/^Photo:\s*/i, '') });
    for (const r of p.replies ?? []) all('press', r.text);
  }
  return out.map((l) => ({ ...l, text: l.text.trim() })).filter((l) => /[A-Za-z]{2}/.test(l.text) && !/^[a-z_\d]+$/.test(l.text) && !/^@|^\d{4}-/.test(l.text));
}

export async function filed() {
  const all = {};
  for (const name of ['story', 'talk', 'air', 'press', 'play']) all[name] = (await import(new URL(`data/tr-${name}.js`, JS))).default;
  return all;
}

/** Names, and what is Turkish in both. */
const NAMES = new Set([
  'Klip', 'Tube', 'Bursa', 'Dust Street', 'Highway Taxi', 'Concrete Block', 'Tight Spot', 'Swallow SMG', 'Eagle Rifle', 'KlipTube', 'CİVCİV ARENA', 'Tight Spot · Ataevler',
  'Rıfat', 'Cengiz', 'Selma', 'Okey', 'Yek dü', 'Yek se', 'Yek çahar', 'Yek penç', 'Yek şeş', 'Dü bara', 'Dü çahar', 'Dü penç', 'Se se', 'Se çahar', 'Penc ü se', 'Şeş ü se',
  'Çahar çahar', 'Penc ü çahar', 'Şeş ü çahar', 'Penç penç', 'Şeş beş', 'Tavla',
  'Beşevler Caddesi', 'Bayraktepe Sokak', 'Tarihi Abdal Köprüsü', 'Mihraplı Parkı', 'Bursa Şehir Stadyumu', 'Çalık Halil Dede', 'Ata Bulvarı', 'Turgut Reis', 'Küçük Sanayi',
  'Fatih Sultan Mehmet', 'BursaRay', 'Fikret', 'Cazgır', 'En büyük asker bizim asker!', 'Âşık Veli', 'Ozan Dursun', 'Saz Hüseyin', 'Kerem Can', 'Rıza Dayı', 'Fehmi Dede',
  'Cevdet Amca', 'Hep yek', 'Dü se', 'Dü beş', 'Emine Teyze', 'Alper Bey', 'Timsah Orkun', 'Kornacı Nermin', 'Şoför Hülya', 'Şoför Nebi', 'Kornacı Hayri', 'Rıza Dede',
  'Nazım Dede', 'Hasan Dede', 'Simitçi Yaşar', 'Simitçi Mümin', 'Simitçi Ali Usta', 'Fatma Teyze', 'Sabri Bey', 'Perihan Hanım', 'Fehmi Usta', 'İsmail Amca', 'Hacer Teyze',
  'Hakkı Usta', 'İhsaniye Ocakbaşı', 'Barış Parkı', 'Hürriyet Parkı', 'Mehmetçik Parkı', 'Nilüfer - Orhaneli - Keles - Büyükorhan - Harmancık Yolu', 'Orhaneli Yolu',
  'Küçük Sanayi-Kayapa-Ata Bulvarı Kavşağı', 'Küçük Sanayi Kavşağı', 'Kültür Mahallesi – FSM', 'Nilüfer İstasyonu – Beşevler İstasyonu', 'Nilüfer İstasyonu',
  'Küçük Sanayi İstasyonu', 'Bursa City', 'Nilüfer Postası', 'Nilüfer Mobil', 'Kerem A.', 'Defne Y.', 'Fuzuli Caddesi, Ataevler', 'Bursa Sarı Taksi', 'Blok B', 'Rüzgar A54',
  'Kuzey Pro', 'YAŞAM & ALIŞVERİŞ MERKEZİ', 'NİLÜFER BELEDİYESİ', 'MAHALLE MUHTARLIĞI', 'NİLÜFER SANAT', 'NİLÜFER KÜTÜPHANELERİ', 'KAHVE · PASTA', 'KİTAP · KIRTASİYE',
  'GİYİM · AKSESUAR', 'ATAEVLER MEYDAN', 'AKARYAKIT · OTOGAZ', 'BÜFE · MARKET · 7/24', 'MARKET · HAVA · SU', 'LİTRE  00.00   TUTAR  000.00', 'Beşevler', 'Selam!',
  'Kolay gelsin!', 'Merhaba, hayırlı günler.', 'Günaydın!', 'İyi akşamlar!', 'Yavaaaaş!', 'Allah kolaylık versin.',
]);
/** Pieces of a sentence that is translated as a whole (the test puts a few of them together), code, key words. */
const PIECES = new Set([
  'Done. \u0001', 'Abi, \u0001', '\u0001 floor\u0001 finished at level \u0001. Not one balcony fell on a passer-by.',
  '\u0001 confirmed, flattened \u0001 time\u0001, $\u0001 left in the tin. Final score \u0001.', 'Çay \u0001 · Simit \u0001',
  '\u0001 km on the clock, \u0001 checkpoint\u0001, \u0001 near miss\u0001 tipped. The dispatcher is not impressed.',
  'Street \u0001: \u0001. \u0001 move\u0001 used, score \u0001.', '800 \u0001px Georgia, "Times New Roman", serif', '\u0001 finished.', 'mp-banner mp-show\u0001',
  ', \u0001 undoes', 'Choose a highlighted target\u0001.', 'Pick a checker that can move\u0001.', '· first to \u0001', ', with a mars worth double points',
  'You beat \u0001 \u0001\u0001. \u0001', '\u0001 wins \u0001–\u0001\u0001. \u0001',
  '\u0001 km/h', '\u0001 · \u0001 km', '\u0001 · \u0001 · \u0001 km', 'Your \u0001 waits · \u0001 m \u0001',
  'or \u0001', 'mini mini-\u0001', '\u0001 and \u0001', 'Hold \u0001 to climb. \u0001 to steer, \u0001 dives, \u0001 brakes.',
  'I have a \u0001, I have children, I have BLOOD PRESSURE!', 'and \u0001 more', '\u0001 gets you up.', '\u0001Hold \u0001 and the day goes by faster.', 'on \u0001',
  'in \u0001', 'A caller has just seen him \u0001. All cars there.', 'Got him again:', 'going \u0001 on', 'standing on', 'Your firearms were confiscated.',
  'Fine: \u0001.\u0001', 'some stamina', 'and some stamina', 'Restore \u0001\u0001.', '· \u0001 of \u0001', '\u0001 walks, \u0001 looks around. \u0001 \u0001 to run.',
  ', the wheel changes the weapon', 'Hold \u0001 to aim: the view turns to whoever comes at you. \u0001 fires, \u0001 changes the magazine\u0001.', '· first train at \u0001',
  'BursaRay is closed\u0001', 'is here', 'in \u0001 s', ', up the stairs', ', down the stairs', ', the last stop on the map', '\u0001 in \u0001 s\u0001',
  '\u0001\u0001#define MOUTH \u0001\n#define WALL \u0001', 'İstasyon: \u0001', '· pay \u0001 at the door', '· again to stop', 'forward left back right',
  'forward back left right', 'forward back', 'aim attack', 'block jump', '700 \u0001px Georgia, serif',
  'forward back left right sprint jump interact enter attack aim block crouch handbrake kick horn lights radio nearby gesture map phone photo keys camera switch pause up down ok cancel',
  '\u0001 mission\u0001 done', 'noopener noreferrer', '\u0001 unread \u0001', '· open lane', '· Protective case', 'translate(\u0001px, \u0001px)', 'touch-btn \u0001',
]);

/** What the dictionary does not know, in the order it was found. */
export async function untold() {
  const book = dictionary(TR, Object.values(await filed()));
  const known = (text) => {
    const tries = text.includes(HOLE) ? ['7', 'taxi', 'Xyz', '12:40', '7 TL'].map((v) => text.replaceAll(HOLE, v)) : [text];
    return tries.some((x) => {
      const to = book.say(x);
      // "Slot 1 · Fair": a row keeps the parts nobody knows; here they count.
      return (to !== x || !book.missing.has(x)) && (!x.includes(' · ') || to === x || x.split(' · ').every((p) => !/[a-z]{2} [a-z]/.test(p) || !to.split(' · ').includes(p)));
    });
  };
  const seen = new Set();
  return [...sources(), ...await lines()].filter(({ text }) => !NAMES.has(text) && !PIECES.has(text) && !seen.has(text) && seen.add(text) && !known(text));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const want = process.argv[2];
  if (want) {
    const book = (await filed())[want];
    const group = want === 'story' ? sources(['game/missions/']) : (await lines()).filter((l) => l.group === want);
    for (const { text } of group) if (book[mark(text)]) console.log(`${mark(text)}\n  ${text}\n  ${book[mark(text)]}`);
  } else for (const { file, line, group, text } of await untold()) console.log(`${file ? `${file}:${line}` : group}\t${mark(text)}\t${text.replaceAll(HOLE, '{}').replaceAll('\n', '\\n')}`);
}
