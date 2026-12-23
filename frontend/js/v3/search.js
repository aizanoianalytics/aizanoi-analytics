/**
 * Ranking for the one global search surface (Cmd/Ctrl+K). Pure functions, no DOM.
 *
 * A row is { type, id, label, description, keywords } — the shape shared by apps,
 * shell actions and STATIC_SEARCH_ENTRIES. Rows are matched word by word: every
 * word of the query has to be found, and where it is found decides the order.
 */

const LETTERS = { 'ı':'i', 'ø':'o', 'ł':'l', 'đ':'d', 'ð':'d', 'ß':'ss', 'æ':'ae', 'œ':'oe', 'þ':'th' };

/** Case, accents and Turkish letters do not matter: "Beşiktaş", "besiktas" and "BEŞİKTAŞ" are one word. */
export function foldText(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/\p{M}+/gu, '')
    .replace(/[ıøłđðßæœþ]/g, (letter) => LETTERS[letter])
    // O'Neill, Atlético's and "Hold'em" keep their word together.
    .replace(/(?<=\p{L})['’](?=\p{L})/gu, '');
}

const splitWords = (value) => foldText(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const prepared = new WeakMap();
function prepare(row) {
  let entry = prepared.get(row);
  if (!entry) {
    const label = splitWords(row.label);
    entry = { label, labelText:label.join(' '), keywords:splitWords((row.keywords || []).join(' ')), description:splitWords(row.description) };
    prepared.set(row, entry);
  }
  return entry;
}

/** Damerau–Levenshtein distance (a swap of neighbours counts once), capped at `limit + 1`. */
export function typoDistance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let beforePrevious = [], previous = Array.from({ length:b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      let cost = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, beforePrevious[j - 2] + 1);
      current[j] = cost;
      if (cost < best) best = cost;
    }
    if (best > limit) return limit + 1;
    beforePrevious = previous;
    previous = current;
  }
  return previous[b.length];
}

/** Lower is better: whole word, word start, inside a word; Infinity when absent. */
function wordRank(words, token) {
  let best = Infinity;
  for (const word of words) {
    if (word === token) return 0;
    if (word.startsWith(token)) best = 1;
    else if (best > 1 && token.length > 2 && word.includes(token)) best = 2;
  }
  return best;
}

function typoRank(words, token) {
  const limit = token.length >= 8 ? 2 : token.length >= 4 ? 1 : 0;
  if (!limit) return Infinity;
  let best = Infinity;
  for (const word of words) {
    if (word.length < 4 || (word[0] !== token[0] && word[0] !== token[1])) continue;
    // Also compare with the start of a longer word, so a typo is forgiven while still typing.
    const distance = Math.min(typoDistance(token, word, limit), word.length > token.length ? typoDistance(token, word.slice(0, token.length), limit) : Infinity);
    if (distance <= limit && distance < best) best = distance;
  }
  return best;
}

/** Score of one row for a folded, split query; lower is better, Infinity is "no match". */
function scoreRow(row, tokens, phrase, forgiveTypos) {
  const { label, labelText, keywords, description } = prepare(row);
  let total = 0;
  for (const token of tokens) {
    let score = Math.min(wordRank(label, token), 3 + wordRank(keywords, token), 6 + wordRank(description, token));
    if (score === Infinity && forgiveTypos) score = 10 + Math.min(typoRank(label, token), 2 + typoRank(keywords, token));
    if (score === Infinity) return Infinity;
    total += score;
  }
  total /= tokens.length;
  if (labelText === phrase) return total - 3;
  if (labelText.startsWith(phrase)) return total - 2;
  if (labelText.includes(phrase)) return total - 1;
  return total;
}

/**
 * Best rows first, kept together by type so the palette can group them.
 * Apps and actions are few and always listed when they match; content fills the
 * remaining places. Equal scores keep the input order (News is stored newest first).
 * An empty query returns the first `limit` rows unchanged.
 */
export function searchRows(rows, query, { limit = 18 } = {}) {
  const tokens = [...new Set(splitWords(query))];
  // "!!" is not an empty query: there is something to look for and nothing that matches it.
  if (!tokens.length) return String(query ?? '').trim() ? [] : rows.slice(0, limit);
  const phrase = splitWords(query).join(' ');
  const match = (forgiveTypos) => rows.map((row) => ({ row, score:scoreRow(row, tokens, phrase, forgiveTypos) })).filter(({ score }) => score < Infinity).sort((a, b) => a.score - b.score);
  let hits = match(false);
  if (!hits.length) hits = match(true);
  const others = hits.filter(({ row }) => row.type !== 'content').slice(0, limit);
  const kept = new Set([...others, ...hits.filter(({ row }) => row.type === 'content').slice(0, limit - others.length)]);
  const groups = new Map();
  for (const hit of hits) {
    if (!kept.has(hit)) continue;
    // Typing the name of an app or action means "open it": that group goes above headlines using the same word.
    if (!groups.has(hit.row.type)) groups.set(hit.row.type, { best:hit.row.type !== 'content' && hit.score <= 1 ? hit.score - 10 : hit.score, rows:[] });
    groups.get(hit.row.type).rows.push(hit.row);
  }
  return [...groups.values()].sort((a, b) => a.best - b.best).flatMap(({ rows:list }) => list);
}
