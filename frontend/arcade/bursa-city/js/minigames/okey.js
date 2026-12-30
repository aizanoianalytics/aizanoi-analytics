/**
 * Okey at the teahouse: four players, 106 tiles, a two-row wooden rack and a
 * glass of çay. The pure game lives at the top of this file with no imports,
 * so Node can import and test it without a browser.
 *
 * Tile codes: 0..51 are the 52 normal faces (colour * 13 + number - 1), with
 * two copies of every face in the set; code 52 is a false joker (sahte joker,
 * two copies). The indicator is a normal tile; okey is indicator + 1 in the
 * same colour, wrapping 13 -> 1. A false joker represents that face;
 * only real okey tiles are wild.
 */

export const COLORS = ['red', 'black', 'blue', 'yellow'];
export const COLOR_NAMES = ['Red', 'Black', 'Blue', 'Yellow'];
export const FALSE_JOKER = 52;
export const HAND_SIZE = 14;
export const SEATS = 4;
export const START_POINTS = 20;
export const SHORT_POINTS = 6;
export const LOSS_PER_HAND = 2;
export const INDICATOR_BONUS = 1;
export const SEAT_STYLES = ['human', 'pairs', 'quick', 'watches'];

export function codeFrom(c, n) {
  return c * 13 + n - 1;
}

export function tileCode(t) {
  if (typeof t === 'number') return t;
  if (!t) return -1;
  return t.c >= 4 ? FALSE_JOKER : t.c * 13 + t.n - 1;
}

export function codeColor(code) {
  return code >= 52 ? 4 : Math.floor(code / 13);
}

export function codeNumber(code) {
  return code >= 52 ? 0 : (code % 13) + 1;
}

export function tileName(t) {
  const code = tileCode(t);
  if (code === FALSE_JOKER) return 'False joker';
  if (code < 0) return '';
  return `${COLOR_NAMES[codeColor(code)]} ${codeNumber(code)}`;
}

export function okeyCodeOf(okey) {
  if (typeof okey === 'number') return okey;
  if (!okey) return -1;
  if (typeof okey.code === 'number') return okey.code;
  if (typeof okey.c === 'number' && okey.c < 4) return codeFrom(okey.c, okey.n);
  return -1;
}

export function okeyFromIndicator(ind) {
  const c = ind.c;
  const n = ind.n === 13 ? 1 : ind.n + 1;
  return { c, n, code: codeFrom(c, n) };
}

export function isWildCode(code, okeyCode) {
  return code >= 0 && code < FALSE_JOKER && code === okeyCode;
}

function faceCode(code, oc) {
  return code === FALSE_JOKER && oc >= 0 ? oc : code;
}

/* ------------------------------------------------------------------ */
/* Exact solver: sets, runs and seven pairs, with wild tiles           */
/* ------------------------------------------------------------------ */

const RUN_WINDOWS = Array.from({ length: 52 }, () => []);
for (let c = 0; c < 4; c++) {
  for (let len = 3; len <= 13; len++) {
    for (let start = 1; start + len - 1 <= 13; start++) {
      const win = [];
      for (let k = 0; k < len; k++) win.push(c * 13 + start - 1 + k);
      for (const code of win) RUN_WINDOWS[code].push(win);
    }
  }
  for (let start = 2; start <= 12; start++) {
    const run = Array.from({ length: 15 - start }, (_, i) => codeFrom(c, (start + i - 1) % 13 + 1));
    for (const code of run) RUN_WINDOWS[code].push(run);
  }
}

const MELD_MEMO = new Map();
const SKIP_MEMO = new Map();
const COVER_MEMO = new Map();
const MEMO_CAP = 600000;

function takeCodes(items, picked) {
  if (!picked.length) return items;
  const rem = picked.length === 1 ? picked : picked.slice().sort((a, b) => a - b);
  const out = [];
  let j = 0;
  for (let i = 0; i < items.length; i++) {
    if (j < rem.length && items[i] === rem[j]) j++;
    else out.push(items[i]);
  }
  return out;
}

// A joker can fill an occupied slot, freeing its natural tile for another meld.
function tryRun(items, wild, run, anchor, visit) {
  const picked = [];
  function walk(i, left) {
    if (i === run.length) return visit(picked, left);
    const code = run[i];
    if (items.includes(code)) {
      picked.push(code);
      const done = walk(i + 1, left);
      picked.pop();
      if (done) return true;
    }
    return left > 0 && code !== anchor && walk(i + 1, left - 1);
  }
  return walk(0, wild);
}

function allWildsMeldable(wild) {
  if (wild === 0) return true;
  for (let a = 0; a * 3 <= wild; a++) {
    for (let b = 0; a * 3 + b * 4 <= wild; b++) {
      if (a * 3 + b * 4 === wild && a + b > 0) return true;
    }
  }
  return false;
}

function wildCover(wild) {
  let best = 0;
  for (let a = 0; a * 3 <= wild; a++) {
    for (let b = 0; a * 3 + b * 4 <= wild; b++) {
      const v = a * 3 + b * 4;
      if (v > best) best = v;
    }
  }
  return best;
}

function canMeldRec(items, wild) {
  if (items.length === 0) return allWildsMeldable(wild);
  const key = String.fromCharCode(wild, ...items);
  const hit = MELD_MEMO.get(key);
  if (hit !== undefined) return hit;
  const x = items[0];
  const n = x % 13;
  const c = (x / 13) | 0;
  let ok = false;
  const others = [];
  for (let cc = 0; cc < 4; cc++) {
    if (cc === c) continue;
    const code = cc * 13 + n;
    if (items.indexOf(code) >= 0) others.push(code);
  }
  const k = others.length;
  for (let mask = 0; mask < 1 << k && !ok; mask++) {
    const picked = [x];
    for (let b = 0; b < k; b++) if (mask & (1 << b)) picked.push(others[b]);
    for (let total = 3; total <= 4 && !ok; total++) {
      const need = total - picked.length;
      if (need < 0 || need > wild) continue;
      const next = takeCodes(items, picked);
      if (canMeldRec(next, wild - need)) ok = true;
    }
  }
  if (!ok) {
    const wins = RUN_WINDOWS[x];
    for (let wi = 0; wi < wins.length && !ok; wi++) {
      ok = tryRun(items, wild, wins[wi], x, (picked, left) => canMeldRec(takeCodes(items, picked), left));
    }
  }
  MELD_MEMO.set(key, ok);
  if (MELD_MEMO.size > MEMO_CAP) MELD_MEMO.clear();
  return ok;
}

/** Remaining items can be partitioned after leaving out exactly one natural tile. */
function canMeldSkipRec(items, wild) {
  if (items.length === 0) return false;
  const key = String.fromCharCode(wild, ...items);
  const hit = SKIP_MEMO.get(key);
  if (hit !== undefined) return hit;
  const x = items[0];
  let ok = canMeldRec(items.slice(1), wild);
  if (!ok) {
    const n = x % 13;
    const c = (x / 13) | 0;
    const others = [];
    for (let cc = 0; cc < 4; cc++) {
      if (cc === c) continue;
      const code = cc * 13 + n;
      if (items.indexOf(code) >= 0) others.push(code);
    }
    const k = others.length;
    for (let mask = 0; mask < 1 << k && !ok; mask++) {
      const picked = [x];
      for (let b = 0; b < k; b++) if (mask & (1 << b)) picked.push(others[b]);
      for (let total = 3; total <= 4 && !ok; total++) {
        const need = total - picked.length;
        if (need < 0 || need > wild) continue;
        const next = takeCodes(items, picked);
        if (canMeldSkipRec(next, wild - need)) ok = true;
      }
    }
    if (!ok) {
      const wins = RUN_WINDOWS[x];
      for (let wi = 0; wi < wins.length && !ok; wi++) {
        ok = tryRun(items, wild, wins[wi], x, (picked, left) => canMeldSkipRec(takeCodes(items, picked), left));
      }
    }
  }
  SKIP_MEMO.set(key, ok);
  if (SKIP_MEMO.size > MEMO_CAP) SKIP_MEMO.clear();
  return ok;
}

function bestCoverRec(items, wild) {
  if (items.length === 0) return wildCover(wild);
  const key = String.fromCharCode(wild, ...items);
  const hit = COVER_MEMO.get(key);
  if (hit !== undefined) return hit;
  const x = items[0];
  const n = x % 13;
  const c = (x / 13) | 0;
  let best = bestCoverRec(items.slice(1), wild);
  const others = [];
  for (let cc = 0; cc < 4; cc++) {
    if (cc === c) continue;
    const code = cc * 13 + n;
    if (items.indexOf(code) >= 0) others.push(code);
  }
  const k = others.length;
  for (let mask = 0; mask < 1 << k; mask++) {
    const picked = [x];
    for (let b = 0; b < k; b++) if (mask & (1 << b)) picked.push(others[b]);
    for (let total = 3; total <= 4; total++) {
      const need = total - picked.length;
      if (need < 0 || need > wild) continue;
      const next = takeCodes(items, picked);
      const val = total + bestCoverRec(next, wild - need);
      if (val > best) best = val;
    }
  }
  const wins = RUN_WINDOWS[x];
  for (let wi = 0; wi < wins.length; wi++) {
    const win = wins[wi];
    tryRun(items, wild, win, x, (picked, left) => {
      best = Math.max(best, win.length + bestCoverRec(takeCodes(items, picked), left));
      return false;
    });
  }
  COVER_MEMO.set(key, best);
  if (COVER_MEMO.size > MEMO_CAP) COVER_MEMO.clear();
  return best;
}

function splitCodes(codes, oc) {
  let wild = 0;
  const nat = [];
  for (let i = 0; i < codes.length; i++) {
    const code = tileCode(codes[i]);
    if (isWildCode(code, oc)) wild++;
    else nat.push(faceCode(code, oc));
  }
  nat.sort((a, b) => a - b);
  return { nat, wild };
}

function canMeldCodes(codes, oc) {
  const { nat, wild } = splitCodes(codes, oc);
  return canMeldRec(nat, wild);
}

export function canMeld(hand, okey) {
  return canMeldCodes(hand, okeyCodeOf(okey));
}

export function isSevenPairs(hand, okey) {
  return hand.length === HAND_SIZE && isSevenPairsCodes(hand.map(tileCode), okeyCodeOf(okey));
}

function isSevenPairsCodes(codes, oc) {
  if (codes.length % 2 !== 0) return false;
  let wild = 0;
  const counts = new Map();
  for (const raw of codes) {
    const code = tileCode(raw);
    const face = faceCode(code, oc);
    if (isWildCode(code, oc)) wild++;
    else counts.set(face, (counts.get(face) || 0) + 1);
  }
  let odd = 0;
  for (const v of counts.values()) if (v & 1) odd++;
  return odd <= wild && ((wild - odd) & 1) === 0;
}

function completeInfoCodes(codes, oc) {
  const seven = codes.length === 14 && isSevenPairsCodes(codes, oc);
  const meld = seven ? false : canMeldCodes(codes, oc);
  return { ok: seven || meld, seven, meld };
}

export function completeInfo(hand, okey) {
  return completeInfoCodes(hand.map(tileCode), okeyCodeOf(okey));
}

/** Fourteen tiles are complete as melds or as seven pairs. */
export function isComplete(hand, okey) {
  return hand.length === HAND_SIZE && completeInfo(hand, okey).ok;
}

export function bestCover(hand, okey) {
  const { nat, wild } = splitCodes(hand, okeyCodeOf(okey));
  return bestCoverRec(nat, wild);
}

function sevenPairsAny(codes, oc) {
  const seen = new Set();
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i];
    if (seen.has(code)) continue;
    seen.add(code);
    const rest = codes.slice(0, i).concat(codes.slice(i + 1));
    if (isSevenPairsCodes(rest, oc)) return true;
  }
  return false;
}

function meldWinExists(codes, oc) {
  const { nat, wild } = splitCodes(codes, oc);
  if (wild > 0 && canMeldRec(nat, wild - 1)) return true;
  if (nat.length > 0 && canMeldSkipRec(nat, wild)) return true;
  return false;
}

export function hasWinningDiscard(hand, okey) {
  const oc = okeyCodeOf(okey);
  const codes = hand.map(tileCode);
  if (codes.length !== 15) return false;
  if (sevenPairsAny(codes, oc)) return true;
  return meldWinExists(codes, oc);
}

/**
 * Distinct tile codes that win when discarded from a 15-tile hand. Each entry
 * is `{ code, seven, meld, okey, double }`; `double` marks seven pairs or
 * discarding a real okey tile.
 */
export function winningDiscards(hand, okey) {
  const oc = okeyCodeOf(okey);
  const codes = hand.map(tileCode);
  if (codes.length !== 15) return [];
  const found = new Map();
  const seen = new Set();
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i];
    if (seen.has(code)) continue;
    seen.add(code);
    const rest = codes.slice(0, i).concat(codes.slice(i + 1));
    if (isSevenPairsCodes(rest, oc)) {
      const entry = found.get(code) || { code, seven: false, meld: false, okey: code === oc, double: false };
      entry.seven = true;
      found.set(code, entry);
    }
  }
  if (meldWinExists(codes, oc)) {
    for (const code of new Set(codes)) {
      let removed = false;
      const rest = [];
      for (const c of codes) {
        if (!removed && c === code) {
          removed = true;
          continue;
        }
        rest.push(c);
      }
      if (canMeldCodes(rest, oc)) {
        const entry = found.get(code) || { code, seven: false, meld: false, okey: code === oc, double: false };
        entry.meld = true;
        found.set(code, entry);
      }
    }
  }
  const list = [...found.values()];
  for (const e of list) e.double = e.seven || e.okey;
  return list;
}

/** Exact plan for AI: which natural codes are used in an optimal meld cover. */
function coverPlanCodes(codes, oc) {
  const { nat, wild } = splitCodes(codes, oc);
  const used = [];
  function walk(list, w) {
    if (!list.length) return;
    const target = bestCoverRec(list, w);
    const x = list[0];
    const rest = list.slice(1);
    if (bestCoverRec(rest, w) === target) {
      walk(rest, w);
      return;
    }
    const n = x % 13;
    const c = (x / 13) | 0;
    const others = [];
    for (let cc = 0; cc < 4; cc++) {
      if (cc === c) continue;
      const code = cc * 13 + n;
      if (list.indexOf(code) >= 0) others.push(code);
    }
    const k = others.length;
    for (let mask = 0; mask < 1 << k; mask++) {
      const picked = [x];
      for (let b = 0; b < k; b++) if (mask & (1 << b)) picked.push(others[b]);
      for (let total = 3; total <= 4; total++) {
        const need = total - picked.length;
        if (need < 0 || need > w) continue;
        const next = takeCodes(list, picked);
        if (total + bestCoverRec(next, w - need) === target) {
          for (const code of picked) used.push(code);
          walk(next, w - need);
          return;
        }
      }
    }
    const wins = RUN_WINDOWS[x];
    for (let wi = 0; wi < wins.length; wi++) {
      const win = wins[wi];
      if (tryRun(list, w, win, x, (picked, left) => {
        const next = takeCodes(list, picked);
        if (win.length + bestCoverRec(next, left) !== target) return false;
        used.push(...picked);
        walk(next, left);
        return true;
      })) return;
    }
    walk(rest, w);
  }
  walk(nat, wild);
  return used;
}

/* ------------------------------------------------------------------ */
/* Deck, deal and round flow                                           */
/* ------------------------------------------------------------------ */

export function buildDeck() {
  const deck = [];
  let id = 0;
  for (let copy = 0; copy < 2; copy++) {
    for (let c = 0; c < 4; c++) {
      for (let n = 1; n <= 13; n++) deck.push({ id: id++, c, n });
    }
  }
  deck.push({ id: id++, c: 4, n: 0 });
  deck.push({ id: id++, c: 4, n: 0 });
  return deck;
}

export function shuffle(list, rng = Math.random) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.max(0, Math.min(i, Math.floor(rng() * (i + 1))));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function leftOf(player) {
  return (player + 3) % 4;
}

export function rightOf(player) {
  return (player + 1) % 4;
}

export function topDiscard(state, player) {
  const pile = state.discards[player];
  return pile.length ? pile[pile.length - 1] : null;
}

export function dealRound(opts = {}) {
  const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
  const short = !!opts.short;
  const startPoints = Math.max(1, Math.floor(Number(opts.startPoints) || (short ? SHORT_POINTS : START_POINTS)));
  let points;
  if (Array.isArray(opts.points) && opts.points.length === 4) {
    points = opts.points.map((p) => Math.max(0, Math.floor(Number(p) || 0)));
  } else {
    points = [startPoints, startPoints, startPoints, startPoints];
  }
  const deck = shuffle(buildDeck(), rng);
  const hands = [[], [], [], []];
  for (let k = 0; k < HAND_SIZE; k++) {
    for (let p = 0; p < SEATS; p++) hands[p].push(deck.pop());
  }
  const starter = Number.isInteger(opts.starter) ? ((opts.starter % 4) + 4) % 4 : Math.floor(rng() * 4);
  hands[starter].push(deck.pop());
  let indIdx = deck.length - 1;
  while (indIdx >= 0 && deck[indIdx].c >= 4) indIdx--;
  const indicator = deck.splice(indIdx, 1)[0];
  const okey = okeyFromIndicator(indicator);
  return {
    points,
    startPoints,
    short,
    round: Math.max(1, Math.floor(Number(opts.round) || 1)),
    stock: deck,
    hands,
    discards: [[], [], [], []],
    indicator,
    okey,
    okeyCode: okey.code,
    starter,
    turn: starter,
    shown: [false, false, false, false],
    acted: [false, false, false, false],
    phase: 'play',
    winner: -1,
    win: null,
    draw: false,
    matchOver: false,
    loser: -1,
    turnsTaken: 0,
  };
}

export function startNextRound(state, opts = {}) {
  const starter = Number.isInteger(opts.starter)
    ? opts.starter
    : state.winner >= 0
      ? state.winner
      : (state.turn + 1) % 4;
  return dealRound({
    points: state.points,
    startPoints: state.startPoints,
    short: state.short,
    round: state.round + 1,
    starter,
    rng: opts.rng,
  });
}

export function hasIndicatorTile(hand, indicator) {
  const code = tileCode(indicator);
  return hand.some((t) => tileCode(t) === code);
}

export function canShowIndicator(state, player) {
  if (!state || state.phase !== 'play') return false;
  if (state.shown[player] || state.acted[player]) return false;
  return hasIndicatorTile(state.hands[player], state.indicator);
}

export function showIndicator(state, player) {
  if (!canShowIndicator(state, player)) return false;
  state.shown[player] = true;
  state.points[player] += INDICATOR_BONUS;
  return true;
}

export function canDraw(state, player) {
  return (
    !!state &&
    state.phase === 'play' &&
    state.turn === player &&
    state.hands[player].length === HAND_SIZE &&
    state.stock.length > 0
  );
}

export function canTake(state, player) {
  if (!state || state.phase !== 'play' || state.turn !== player) return false;
  if (state.hands[player].length !== HAND_SIZE) return false;
  const prev = leftOf(player);
  const tile = topDiscard(state, prev);
  if (!tile) return false;
  if (state.stock.length > 0) return true;
  return hasWinningDiscard(state.hands[player].concat([tile]), state.okeyCode);
}

export function drawStock(state, player) {
  if (!canDraw(state, player)) return null;
  const tile = state.stock.pop();
  state.hands[player].push(tile);
  return tile;
}

export function takeDiscard(state, player) {
  if (!canTake(state, player)) return null;
  const prev = leftOf(player);
  const tile = state.discards[prev].pop();
  state.hands[player].push(tile);
  return tile;
}

/**
 * Discard the tile at `index` from a 15-tile hand. Returns
 * `{ win, draw, info?, matchOver?, loser? }` and advances the turn.
 */
export function discard(state, player, index) {
  if (!state || state.phase !== 'play' || state.turn !== player) return { win: false, draw: false };
  const hand = state.hands[player];
  if (hand.length !== 15 || !Number.isInteger(index) || index < 0 || index >= hand.length) return { win: false, draw: false };
  const tile = hand[index];
  hand.splice(index, 1);
  state.discards[player].push(tile);
  state.acted[player] = true;
  state.turnsTaken = (state.turnsTaken || 0) + 1;
  const rest = hand.map(tileCode);
  const oc = state.okeyCode;
  const complete = completeInfoCodes(rest, oc);
  if (complete.ok) {
    const isOkeyDiscard = tileCode(tile) === oc;
    const double = complete.seven || isOkeyDiscard;
    const amount = LOSS_PER_HAND * (double ? 2 : 1);
    const deltas = [0, 0, 0, 0];
    const raw = state.points.slice();
    for (let p = 0; p < SEATS; p++) {
      if (p === player) continue;
      deltas[p] = -amount;
      raw[p] -= amount;
    }
    let loser = -1;
    let low = 0;
    for (let p = 0; p < SEATS; p++) {
      if (p === player) continue;
      if (raw[p] <= 0 && (loser < 0 || raw[p] < low)) {
        loser = p;
        low = raw[p];
      }
    }
    for (let p = 0; p < SEATS; p++) state.points[p] = Math.max(0, raw[p]);
    state.phase = 'over';
    state.winner = player;
    state.win = {
      winner: player,
      seven: complete.seven,
      meld: complete.meld,
      okeyDiscard: isOkeyDiscard,
      double,
      amount,
      deltas,
      points: state.points.slice(),
      tile,
      round: state.round,
    };
    state.matchOver = loser >= 0;
    state.loser = loser;
    return { win: true, draw: false, info: state.win, matchOver: state.matchOver, loser };
  }
  state.turn = rightOf(player);
  if ((state.turnsTaken || 0) > 4000 || (state.stock.length === 0 && !canTake(state, state.turn))) {
    state.phase = 'draw';
    state.draw = true;
    return { win: false, draw: true };
  }
  return { win: false, draw: false };
}

/* ------------------------------------------------------------------ */
/* Seeded shuffle and sorting                                          */
/* ------------------------------------------------------------------ */

export function seededRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Runs: wilds first, then by colour and number. Pairs: wilds first, then number and colour. */
export function sortHand(tiles, mode = 'runs', okey) {
  const oc = okeyCodeOf(okey);
  return tiles.slice().sort((a, b) => {
    const ca = tileCode(a);
    const cb = tileCode(b);
    const wa = ca === FALSE_JOKER || ca === oc;
    const wb = cb === FALSE_JOKER || cb === oc;
    if (wa !== wb) return wa ? -1 : 1;
    if (wa) return (a.id || 0) - (b.id || 0);
    const cla = (ca / 13) | 0;
    const clb = (cb / 13) | 0;
    const na = ca % 13;
    const nb = cb % 13;
    if (mode === 'pairs') {
      if (na !== nb) return na - nb;
      if (cla !== clb) return cla - clb;
    } else {
      if (cla !== clb) return cla - clb;
      if (na !== nb) return na - nb;
    }
    return (a.id || 0) - (b.id || 0);
  });
}

/* ------------------------------------------------------------------ */
/* Opponents: pairs hoarder, quick player, discard watcher             */
/* ------------------------------------------------------------------ */

export function resolveDifficulty(opts) {
  const raw = typeof opts === 'number' ? opts : opts && opts.difficulty;
  const n = Number(raw ?? 1);
  if (!Number.isFinite(n)) return 1;
  return Math.max(0, Math.min(2, Math.round(n)));
}

export function aiStyleForSeat(seat) {
  return SEAT_STYLES[((seat % SEATS) + SEATS) % SEATS] || 'quick';
}

function rngOf(opts) {
  return opts && typeof opts.rng === 'function' ? opts.rng : Math.random;
}

function profileOf(codes, oc) {
  let wild = 0;
  const items = [];
  for (const raw of codes) {
    const code = tileCode(raw);
    if (isWildCode(code, oc)) wild++;
    else items.push(faceCode(code, oc));
  }
  items.sort((a, b) => a - b);
  let pairs = 0;
  let singles = 0;
  let adjacency = 0;
  for (let i = 0; i < items.length; ) {
    let j = i + 1;
    while (j < items.length && items[j] === items[i]) j++;
    const cnt = j - i;
    pairs += Math.floor(cnt / 2);
    if (cnt & 1) singles++;
    i = j;
  }
  for (const code of items) {
    const c = (code / 13) | 0;
    const n = code % 13;
    if (n < 12 && items.includes(code + 1)) adjacency++;
    if (n === 12 && items.includes(c * 13)) adjacency++;
  }
  const meldCover = bestCoverRec(items, wild);
  const pairedWithWild = Math.min(singles, wild);
  const pairCover = 2 * (pairs + pairedWithWild + Math.floor((wild - pairedWithWild) / 2));
  return { wild, items, pairs, singles, adjacency, meldCover, pairCover };
}

function profileScore(pr, style) {
  let score = pr.meldCover * 10 + pr.adjacency * 1.1 + pr.wild * 2.5;
  if (style === 'pairs') score += pr.pairs * 5 + pr.pairCover * 4;
  else if (style === 'quick') score += pr.pairs * 1.5 + pr.pairCover * 0.5;
  else score += pr.pairs * 2 + pr.pairCover * 0.8;
  return score;
}

function discardSafety(code, state) {
  let same = 0;
  let near = 0;
  const tc = (code / 13) | 0;
  const tn = code % 13;
  for (const pile of state.discards) {
    for (const t of pile) {
      const raw = tileCode(t);
      if (isWildCode(raw, state.okeyCode)) continue;
      const c = faceCode(raw, state.okeyCode);
      if (c === code) {
        same++;
        continue;
      }
      const cc = (c / 13) | 0;
      const cn = c % 13;
      if (cc !== tc) continue;
      if (Math.abs(cn - tn) === 1 || (cn === 12 && tn === 0) || (cn === 0 && tn === 12)) near++;
    }
  }
  return same * 2.2 + near * 0.5;
}

export function aiWantsDiscard(state, player, opts = {}) {
  const hand = state.hands[player];
  if (hand.length !== HAND_SIZE) return false;
  if (!canTake(state, player)) return false;
  const prev = leftOf(player);
  const top = topDiscard(state, prev);
  if (!top) return false;
  const oc = state.okeyCode;
  const code = tileCode(top);
  const handCodes = hand.map(tileCode);
  const allCodes = handCodes.concat([code]);
  if (hasWinningDiscard(allCodes, oc)) return true;
  if (state.stock.length === 0) return false;
  const style = opts.style || aiStyleForSeat(player);
  const level = resolveDifficulty(opts);
  const rng = rngOf(opts);
  if (isWildCode(code, oc)) return level >= 1 || rng() < 0.65;
  const before = profileScore(profileOf(handCodes, oc), style);
  const after = profileScore(profileOf(allCodes, oc), style);
  const delta = after - before;
  let threshold = style === 'quick' ? 0.8 : style === 'pairs' ? 0.8 : 1.4;
  if (level === 0) threshold += 2.2;
  else if (level === 2) threshold *= 0.75;
  if (level === 0 && rng() < 0.35) return false;
  return delta > threshold;
}

export function aiChooseDiscard(state, player, opts = {}) {
  const hand = state.hands[player];
  const codes = hand.map(tileCode);
  const oc = state.okeyCode;
  if (hand.length === 0) return -1;
  if (hand.length !== 15) return hand.length - 1;
  const style = opts.style || aiStyleForSeat(player);
  const level = resolveDifficulty(opts);
  const rng = rngOf(opts);
  const wins = winningDiscards(hand, oc);
  if (wins.length) {
    const pick = wins.find((w) => w.double) || wins[0];
    return codes.indexOf(pick.code);
  }
  const planUsed = coverPlanCodes(codes, oc);
  const usedCounts = new Map();
  for (const code of planUsed) usedCounts.set(code, (usedCounts.get(code) || 0) + 1);
  const dead = [];
  for (let i = 0; i < hand.length; i++) {
    if (isWildCode(codes[i], oc)) continue;
    const code = faceCode(codes[i], oc);
    const uc = usedCounts.get(code) || 0;
    if (uc > 0) {
      usedCounts.set(code, uc - 1);
      continue;
    }
    dead.push(i);
  }
  let candidates = dead.length ? dead : [];
  if (!candidates.length) {
    for (let i = 0; i < hand.length; i++) {
      const code = codes[i];
      if (!isWildCode(code, oc)) candidates.push(i);
    }
  }
  if (!candidates.length) return 0;
  if (level === 0 && rng() < 0.28) return candidates[Math.floor(rng() * candidates.length)];
  let bestIdx = candidates[0];
  let bestKeep = Infinity;
  for (const idx of candidates) {
    const code = faceCode(codes[idx], oc);
    const c = (code / 13) | 0;
    const n = code % 13;
    let pairRemain = 0;
    let adj = 0;
    let sameNum = 0;
    for (let j = 0; j < codes.length; j++) {
      if (j === idx) continue;
      if (isWildCode(codes[j], oc)) continue;
      const o = faceCode(codes[j], oc);
      if (o === code) pairRemain++;
      const ocn = o % 13;
      const occ = (o / 13) | 0;
      if (occ === c) {
        const dn = Math.abs(ocn - n);
        if (dn === 1 || (n === 12 && ocn === 0) || (ocn === 12 && n === 0)) adj++;
      }
      if (ocn === n && occ !== c) sameNum++;
    }
    let keep = 0;
    if (style === 'pairs') keep = pairRemain * 7 + adj * 0.9 + sameNum * 0.4;
    else if (style === 'quick') keep = pairRemain * 1.0 + adj * 1.8 + sameNum * 1.2;
    else keep = pairRemain * 1.5 + adj * 1.6 + sameNum * 1.1;
    if (style === 'watches') keep -= discardSafety(code, state) * 0.6;
    if (level === 0) keep += rng() * 5;
    else if (level === 1) keep += rng() * 1.2;
    if (keep < bestKeep) {
      bestKeep = keep;
      bestIdx = idx;
    }
  }
  return bestIdx;
}

/** Run one complete AI turn (show, draw or take, discard). For tests and the DOM loop. */
export function aiPlayTurn(state, player, opts = {}) {
  if (!state || state.phase !== 'play' || state.turn !== player) {
    return { win: false, draw: state && state.phase === 'draw' };
  }
  if (canShowIndicator(state, player)) showIndicator(state, player);
  if (state.hands[player].length === HAND_SIZE) {
    const canT = canTake(state, player);
    const canD = canDraw(state, player);
    if (canT && (!canD || aiWantsDiscard(state, player, opts))) takeDiscard(state, player);
    else if (canD) drawStock(state, player);
    else if (canT) takeDiscard(state, player);
    else {
      state.phase = 'draw';
      state.draw = true;
      return { win: false, draw: true };
    }
  }
  if (state.phase === 'play' && state.turn === player && state.hands[player].length === 15) {
    const idx = aiChooseDiscard(state, player, opts);
    return discard(state, player, idx);
  }
  return { win: false, draw: state.phase === 'draw' };
}

export const logic = {
  COLORS,
  COLOR_NAMES,
  FALSE_JOKER,
  HAND_SIZE,
  SEATS,
  START_POINTS,
  SHORT_POINTS,
  LOSS_PER_HAND,
  INDICATOR_BONUS,
  SEAT_STYLES,
  codeFrom,
  tileCode,
  codeColor,
  codeNumber,
  tileName,
  okeyCodeOf,
  okeyFromIndicator,
  isWildCode,
  canMeld,
  isSevenPairs,
  completeInfo,
  isComplete,
  bestCover,
  hasWinningDiscard,
  winningDiscards,
  buildDeck,
  shuffle,
  seededRng,
  leftOf,
  rightOf,
  topDiscard,
  dealRound,
  startNextRound,
  hasIndicatorTile,
  canShowIndicator,
  showIndicator,
  canDraw,
  canTake,
  drawStock,
  takeDiscard,
  discard,
  sortHand,
  resolveDifficulty,
  aiStyleForSeat,
  aiWantsDiscard,
  aiChooseDiscard,
  aiPlayTurn,
};

/* ------------------------------------------------------------------ */
/* Canvas helpers: layout, felt, tile sprites and the tea glass        */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
const mix = (a, b, t) => a + (b - a) * t;
const TILE_INK = ['#a3231b', '#211f1b', '#1c4f9a', '#946800'];

function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rr(c, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + rad, y);
  c.lineTo(x + w - rad, y);
  c.quadraticCurveTo(x + w, y, x + w, y + rad);
  c.lineTo(x + w, y + h - rad);
  c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  c.lineTo(x + rad, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - rad);
  c.lineTo(x, y + rad);
  c.quadraticCurveTo(x, y, x + rad, y);
  c.closePath();
}

function starPath(c, cx, cy, R, r, points = 5, rot = -Math.PI / 2) {
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 ? r : R;
    const a = rot + (i * Math.PI) / points;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
}

function handRectsFor(L, n) {
  const topCount = Math.min(8, Math.ceil(n / 2));
  const bottomCount = n - topCount;
  const out = [];
  let y = L.rackTop + L.padY;
  const counts = [topCount, bottomCount];
  for (let r = 0; r < 2; r++) {
    const count = counts[r];
    const totalW = count * L.tw + Math.max(0, count - 1) * L.gap;
    const startX = L.cx - totalW / 2;
    for (let k = 0; k < count; k++) {
      out.push({ x: startX + k * (L.tw + L.gap), y, w: L.tw, h: L.th, row: r, col: k });
    }
    y += L.th + L.gap;
  }
  return out;
}

function computeLayout(w, h, topClear = 0, dockClear = 0) {
  const wide = w >= 820;
  // A phone held sideways: the buttons stand beside the rack, not under it.
  const flat = h < 480 && w > h * 1.3;
  const marginX = Math.max(10, Math.min(44, w * 0.025));
  const topPad = flat ? Math.max(70, Math.ceil(topClear)) : Math.max(wide ? 168 : 178, Math.ceil(topClear));
  const dockPad = flat ? 12 : Math.max(wide ? 96 : 114, Math.ceil(dockClear));
  const availTableAndRack = Math.max(240, h - topPad - dockPad);
  let tw = Math.min(70, (w - marginX * 2 - 14) / 8.85, (availTableAndRack - 210) / 3.15);
  if (flat) tw = Math.min(44, w * 0.052, (h - topPad - dockPad - 150) / 3.15);
  tw = Math.max(22, Math.round(tw * 2) / 2);
  const gap = Math.max(2.5, Math.round(tw * 0.088 * 2) / 2);
  const padX = Math.max(6, Math.round(tw * 0.18 * 2) / 2);
  const padY = Math.max(6, Math.round(tw * 0.17 * 2) / 2);
  const th = Math.round(tw * 1.36 * 2) / 2;
  const rowW = 8 * tw + 7 * gap;
  const rackW = rowW + padX * 2;
  const rackH = th * 2 + gap + padY * 2;
  const rackLeft = w / 2 - rackW / 2;
  const rackTop = h - dockPad - rackH;
  const rackBottom = h - dockPad;
  const tableTop = topPad;
  const tableBottom = flat ? rackTop - 12 : Math.max(tableTop + 140, rackTop - 16);
  const tableH = tableBottom - tableTop;
  const cx = w / 2;
  const cy = (tableTop + tableBottom) / 2;
  let ptw = Math.max(22, Math.min(48, Math.round(tw * 0.66 * 2) / 2, Math.round(tableH * 0.19 * 2) / 2));
  ptw = Math.min(ptw, w * 0.12);
  const pth = Math.round(ptw * 1.36 * 2) / 2;
  const centerGap = Math.max(wide ? ptw * 0.78 : ptw * 0.92, wide ? 24 : 26);
  const backW = Math.max(14, Math.min(28, Math.round(ptw * 0.64 * 2) / 2));
  const backH = Math.round(backW * 1.36 * 2) / 2;
  const oppLeftX = Math.max(marginX + backW * 1.55, wide ? cx - Math.min(410, w * 0.34) : 36);
  const oppRightX = Math.min(w - marginX - backW * 1.55, wide ? cx + Math.min(410, w * 0.34) : w - 36);
  const oppTopY = tableTop + backH * 0.52;
  const pileOffsetX = Math.min(
    Math.max(centerGap + ptw * 1.55, wide ? w * 0.18 : w * 0.235),
    (oppRightX - cx) - ptw * 1.2 - backW * 0.7,
  );
  const pileTopY = Math.max(oppTopY + backH * 0.55 + pth * 0.55, cy - tableH * 0.18);
  const pileBotY = Math.min(tableBottom - pth * 0.62 - 10, cy + tableH * 0.27);
  const centerY = (pileTopY + pileBotY) * 0.52;
  // Turkish Okey table: each player discards to their right (counter-clockwise).
  // Seat 0 (you, bottom) -> bottom-right; Seat 1 (right) -> top-right;
  // Seat 2 (top) -> top-left; Seat 3 (left) -> bottom-left (your left!).
  const piles = {
    stock: { x: cx - centerGap, y: centerY },
    seats: [
      { x: cx + pileOffsetX, y: pileBotY },
      { x: cx + pileOffsetX, y: pileTopY },
      { x: cx - pileOffsetX, y: pileTopY },
      { x: cx - pileOffsetX, y: pileBotY },
    ],
  };
  const opp = {
    top: { x: cx, y: oppTopY },
    left: { x: oppLeftX, y: centerY },
    right: { x: oppRightX, y: centerY },
  };
  const teaS = Math.max(13, Math.min(34, wide ? w * 0.026 : w * 0.036));
  const tea = {
    x: w - Math.max(teaS * 1.85, marginX + teaS * 1.5),
    y: Math.min(centerY - backH * 1.2, tableTop + teaS * 2.35),
    s: teaS,
  };
  const indW = ptw;
  const indH = pth;
  const ind = { x: cx + centerGap - indW / 2, y: centerY - indH / 2, w: indW, h: indH };
  const L = {
    w, h, wide, marginX, topPad, dockPad, tw, th, gap, padX, padY, rowW, rackW, rackH, rackLeft, rackTop, rackBottom,
    tableTop, tableBottom, tableH, cx, cy: centerY, ptw, pth, backW, backH, piles, opp, tea, ind,
  };
  L.rects15 = handRectsFor(L, 15);
  return L;
}

function makeFeltArt(L, dpr) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(L.w * dpr));
  canvas.height = Math.max(1, Math.round(L.h * dpr));
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = c.createRadialGradient(L.w * 0.5, L.h * 0.42, L.h * 0.08, L.w * 0.5, L.h * 0.5, Math.max(L.w, L.h) * 0.72);
  g.addColorStop(0, '#21553e');
  g.addColorStop(0.45, '#174130');
  g.addColorStop(0.8, '#0f2f23');
  g.addColorStop(1, '#081d15');
  c.fillStyle = g;
  c.fillRect(0, 0, L.w, L.h);
  const rng = makeRng(20120907);
  for (let i = 0; i < 900; i++) {
    const x = rng() * L.w;
    const y = rng() * L.h;
    const len = 2 + rng() * 9;
    const a = rng() * TAU;
    const light = rng() < 0.5;
    c.strokeStyle = light ? `rgba(240, 255, 232, ${0.016 + rng() * 0.03})` : `rgba(0, 20, 12, ${0.045 + rng() * 0.075})`;
    c.lineWidth = 0.5 + rng() * 0.8;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    c.stroke();
  }
  const warm = c.createRadialGradient(L.cx, L.topPad - 10, 0, L.cx, L.topPad - 10, Math.max(L.w, L.h) * 0.66);
  warm.addColorStop(0, 'rgba(255, 216, 144, 0.16)');
  warm.addColorStop(0.5, 'rgba(255, 190, 100, 0.045)');
  warm.addColorStop(1, 'rgba(255, 180, 80, 0)');
  c.fillStyle = warm;
  c.fillRect(0, 0, L.w, L.h);
  const low = c.createLinearGradient(0, L.rackTop - L.rackH * 0.2, 0, L.h);
  low.addColorStop(0, 'rgba(0, 0, 0, 0)');
  low.addColorStop(1, 'rgba(0, 8, 5, 0.4)');
  c.fillStyle = low;
  c.fillRect(0, 0, L.w, L.h);
  const vig = c.createRadialGradient(L.cx, L.cy, Math.min(L.w, L.h) * 0.32, L.cx, L.cy, Math.max(L.w, L.h) * 0.82);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(0.75, 'rgba(0, 8, 5, 0.28)');
  vig.addColorStop(1, 'rgba(0, 5, 3, 0.64)');
  c.fillStyle = vig;
  c.fillRect(0, 0, L.w, L.h);
  return canvas;
}

function paintTileSprite(ctx, code, w, h, marks, faceDown) {
  const r = Math.max(3, w * 0.14);
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = Math.max(2, w * 0.14);
  ctx.shadowOffsetX = w * 0.02;
  ctx.shadowOffsetY = Math.max(1.5, h * 0.06);
  rr(ctx, 0, 0, w, h, r);
  ctx.fillStyle = '#e3d4b4';
  ctx.fill();
  ctx.restore();
  if (faceDown) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#7b5330');
    g.addColorStop(0.55, '#4c2f19');
    g.addColorStop(1, '#2c1a0d');
    rr(ctx, 0, 0, w, h, r);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(228, 198, 140, 0.72)';
    ctx.lineWidth = Math.max(1, w * 0.035);
    rr(ctx, 0, 0, w, h, r);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 232, 186, 0.2)';
    ctx.lineWidth = Math.max(0.8, w * 0.022);
    rr(ctx, w * 0.1, h * 0.08, w * 0.8, h * 0.84, r * 0.62);
    ctx.stroke();
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(Math.PI / 4);
    const ds = Math.min(w, h) * 0.16;
    ctx.fillStyle = 'rgba(228, 198, 140, 0.55)';
    rr(ctx, -ds, -ds, ds * 2, ds * 2, ds * 0.35);
    ctx.fill();
    ctx.restore();
    return;
  }
  const g = ctx.createLinearGradient(0, 0, w * 0.65, h);
  g.addColorStop(0, '#fdf8ea');
  g.addColorStop(0.55, '#f0e4c6');
  g.addColorStop(1, '#cdbb93');
  rr(ctx, 0, 0, w, h, r);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 246, 0.75)';
  ctx.lineWidth = Math.max(1, w * 0.035);
  rr(ctx, w * 0.055, h * 0.045, w * 0.89, h * 0.91, r * 0.72);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(86, 64, 32, 0.66)';
  ctx.lineWidth = Math.max(1, w * 0.035);
  rr(ctx, 0, 0, w, h, r);
  ctx.stroke();
  if (code === FALSE_JOKER) {
    const colors = ['#a3231b', '#1c4f9a', '#946800', '#211f1b'];
    const dr = Math.max(1.2, w * 0.055);
    const off = Math.min(w, h) * 0.055;
    for (let i = 0; i < 4; i++) {
      const px = i % 2 ? w - off : off;
      const py = i < 2 ? off : h - off;
      ctx.fillStyle = colors[i];
      ctx.beginPath();
      ctx.arc(px, py, dr, 0, TAU);
      ctx.fill();
    }
    const big = h >= 42;
    starPath(ctx, w * 0.5, h * (big ? 0.43 : 0.51), w * 0.24, w * 0.1);
    ctx.fillStyle = '#3a332b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 246, 220, 0.6)';
    ctx.lineWidth = Math.max(0.8, w * 0.025);
    ctx.stroke();
    if (big) {
      const fs = Math.max(7, Math.round(h * 0.125));
      ctx.font = `800 ${fs}px system-ui, "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#4a3f32';
      ctx.fillText('JOKER', w * 0.5, h * 0.78);
    }
    if (marks & 1) {
      ctx.strokeStyle = 'rgba(198, 143, 20, 0.9)';
      ctx.lineWidth = Math.max(1.2, w * 0.045);
      rr(ctx, w * 0.02, h * 0.02, w * 0.96, h * 0.96, r * 0.85);
      ctx.stroke();
    }
    if (marks & 4) {
      ctx.strokeStyle = '#38c776';
      ctx.lineWidth = Math.max(1.6, w * 0.06);
      rr(ctx, w * 0.015, h * 0.015, w * 0.97, h * 0.97, r * 0.88);
      ctx.stroke();
    }
    return;
  }
  const c = (code / 13) | 0;
  const n = (code % 13) + 1;
  const col = TILE_INK[c] || '#211f1b';
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(w * 0.16, h * 0.13, Math.max(1.3, w * 0.055), 0, TAU);
  ctx.fill();
  const fs = Math.round(h * (n >= 10 ? 0.43 : 0.52));
  ctx.font = `800 ${fs}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(68, 46, 20, 0.26)';
  ctx.fillText(String(n), w * 0.5 + w * 0.016, h * 0.54 + h * 0.018);
  ctx.fillStyle = col;
  ctx.fillText(String(n), w * 0.5, h * 0.54);
  if (marks & 1) {
    starPath(ctx, w * 0.81, h * 0.16, w * 0.115, w * 0.05);
    ctx.fillStyle = '#c58b12';
    ctx.fill();
    ctx.strokeStyle = 'rgba(214, 164, 50, 0.9)';
    ctx.lineWidth = Math.max(1.1, w * 0.042);
    rr(ctx, w * 0.02, h * 0.02, w * 0.96, h * 0.96, r * 0.85);
    ctx.stroke();
  }
  if (marks & 2) {
    const sx = w * 0.82;
    const sy = h * 0.84;
    ctx.strokeStyle = '#1e7b6e';
    ctx.lineWidth = Math.max(1.2, w * 0.05);
    ctx.beginPath();
    ctx.arc(sx, sy, w * 0.1, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#2a9d8f';
    ctx.beginPath();
    ctx.arc(sx, sy, w * 0.045, 0, TAU);
    ctx.fill();
  }
  if (marks & 4) {
    ctx.strokeStyle = '#38c776';
    ctx.lineWidth = Math.max(1.6, w * 0.06);
    rr(ctx, w * 0.015, h * 0.015, w * 0.97, h * 0.97, r * 0.88);
    ctx.stroke();
    ctx.fillStyle = '#2eb86b';
    ctx.beginPath();
    ctx.arc(w * 0.18, h * 0.85, Math.max(2, w * 0.075), 0, TAU);
    ctx.fill();
  }
}

function getTileSprite(sprites, code, w, h, dpr, marks, faceDown) {
  const key = `${faceDown ? 'B' : code}|${marks}|${w}|${h}|${dpr.toFixed(2)}`;
  let sp = sprites.get(key);
  if (sp) return sp;
  const pad = Math.max(3, Math.round(w * 0.16));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil((w + pad * 2) * dpr));
  canvas.height = Math.max(1, Math.ceil((h + pad * 2) * dpr));
  const c = canvas.getContext('2d');
  if (c) {
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.translate(pad, pad);
    paintTileSprite(c, code, w, h, marks, faceDown);
  }
  sp = { canvas, pad };
  sprites.set(key, sp);
  return sp;
}

function drawTileBox(c, sprites, dpr, x, y, w, h, code, marks, faceDown, alpha) {
  const sp = getTileSprite(sprites, code, w, h, dpr, marks || 0, !!faceDown);
  c.save();
  if (alpha !== undefined && alpha < 1) c.globalAlpha = alpha;
  c.drawImage(sp.canvas, x - sp.pad, y - sp.pad, w + sp.pad * 2, h + sp.pad * 2);
  c.restore();
}

function drawTea(c, L, t) {
  const { x, y, s } = L.tea;
  c.save();
  c.fillStyle = 'rgba(0, 0, 0, 0.32)';
  c.beginPath();
  c.ellipse(x + s * 0.2, y + s * 0.12, s * 1.5, s * 0.42, 0, 0, TAU);
  c.fill();
  const sg = c.createLinearGradient(x - s * 1.4, y - s * 0.3, x + s * 1.4, y + s * 0.3);
  sg.addColorStop(0, '#fffaf0');
  sg.addColorStop(0.5, '#efe4d0');
  sg.addColorStop(1, '#c6b79c');
  c.fillStyle = sg;
  c.beginPath();
  c.ellipse(x, y + s * 0.04, s * 1.42, s * 0.4, 0, 0, TAU);
  c.fill();
  c.strokeStyle = 'rgba(198, 152, 76, 0.8)';
  c.lineWidth = Math.max(1, s * 0.045);
  c.beginPath();
  c.ellipse(x, y + s * 0.04, s * 1.32, s * 0.35, 0, 0, TAU);
  c.stroke();
  c.save();
  c.translate(x, y);
  const path = () => {
    c.beginPath();
    c.moveTo(-s * 0.2, -s * 0.05);
    c.bezierCurveTo(-s * 0.62, -s * 0.48, -s * 0.66, -s * 0.96, -s * 0.34, -s * 1.22);
    c.bezierCurveTo(-s * 0.55, -s * 1.46, -s * 0.66, -s * 1.74, -s * 0.6, -s * 1.98);
    c.lineTo(s * 0.6, -s * 1.98);
    c.bezierCurveTo(s * 0.66, -s * 1.74, s * 0.55, -s * 1.46, s * 0.34, -s * 1.22);
    c.bezierCurveTo(s * 0.66, -s * 0.96, s * 0.62, -s * 0.48, s * 0.2, -s * 0.05);
    c.closePath();
  };
  c.save();
  path();
  c.clip();
  const gg = c.createLinearGradient(-s * 0.6, 0, s * 0.6, 0);
  gg.addColorStop(0, 'rgba(255, 244, 220, 0.55)');
  gg.addColorStop(0.5, 'rgba(255, 220, 170, 0.2)');
  gg.addColorStop(1, 'rgba(255, 244, 220, 0.5)');
  c.fillStyle = gg;
  c.fillRect(-s, -s * 2.1, s * 2, s * 2.2);
  const tg = c.createLinearGradient(0, -s * 1.9, 0, -s * 0.05);
  tg.addColorStop(0, '#ff9f3f');
  tg.addColorStop(0.35, '#e2681e');
  tg.addColorStop(0.75, '#b13d10');
  tg.addColorStop(1, '#7a2409');
  c.fillStyle = tg;
  c.fillRect(-s, -s * 1.86, s * 2, s * 1.86);
  c.fillStyle = 'rgba(255, 246, 224, 0.5)';
  c.beginPath();
  c.ellipse(-s * 0.33, -s * 1.08, s * 0.1, s * 0.68, 0.12, 0, TAU);
  c.fill();
  c.fillStyle = 'rgba(255, 255, 255, 0.25)';
  c.beginPath();
  c.ellipse(s * 0.39, -s * 1.0, s * 0.07, s * 0.58, -0.14, 0, TAU);
  c.fill();
  c.fillStyle = 'rgba(255, 216, 150, 0.5)';
  c.beginPath();
  c.ellipse(0, -s * 1.86, s * 0.54, s * 0.11, 0, 0, TAU);
  c.fill();
  c.restore();
  path();
  c.strokeStyle = 'rgba(255, 250, 236, 0.78)';
  c.lineWidth = Math.max(1, s * 0.045);
  c.stroke();
  c.strokeStyle = 'rgba(255, 252, 240, 0.9)';
  c.lineWidth = Math.max(1.2, s * 0.06);
  c.beginPath();
  c.ellipse(0, -s * 1.98, s * 0.6, s * 0.12, 0, 0, TAU);
  c.stroke();
  c.fillStyle = 'rgba(255, 200, 120, 0.22)';
  c.beginPath();
  c.ellipse(0, -s * 1.96, s * 0.54, s * 0.095, 0, 0, TAU);
  c.fill();
  c.strokeStyle = 'rgba(214, 164, 84, 0.62)';
  c.lineWidth = Math.max(1, s * 0.035);
  c.beginPath();
  c.moveTo(-s * 0.35, -s * 1.22);
  c.quadraticCurveTo(0, -s * 1.14, s * 0.35, -s * 1.22);
  c.stroke();
  c.restore();
  c.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const tt = t * 0.6 + i * 1.9;
    const sx = x + (i - 1) * s * 0.26;
    const top = y - s * 2.06;
    const sway = Math.sin(tt) * s * 0.18;
    const rise = s * (0.55 + 0.35 * Math.sin(tt * 0.7 + i));
    const a = 0.1 + 0.06 * Math.sin(tt * 1.4 + i);
    c.strokeStyle = `rgba(255, 248, 235, ${Math.max(0, a)})`;
    c.lineWidth = Math.max(1, s * 0.075);
    c.beginPath();
    c.moveTo(sx, top);
    c.bezierCurveTo(sx + sway, top - rise * 0.4, sx - sway, top - rise * 0.72, sx + sway * 0.5, top - rise);
    c.stroke();
  }
  c.restore();
}

let corePromise = null;
function loadCore() {
  if (!corePromise) corePromise = import('../core/g.js');
  return corePromise;
}

const UI_TEMPLATE = `
<canvas class="ok-canvas" data-canvas></canvas>
<div class="ok-top" data-top>
  <div class="ok-hud">
    <div class="ok-seat ok-seat-you" data-seat="0"><span class="ok-seat-name" data-seat-name="0">You</span><span class="ok-seat-pts" data-seat-pts="0">20</span></div>
    <div class="ok-seat" data-seat="1"><span class="ok-seat-name" data-seat-name="1">Rıfat</span><span class="ok-seat-pts" data-seat-pts="1">20</span></div>
    <div class="ok-seat" data-seat="2"><span class="ok-seat-name" data-seat-name="2">Cengiz</span><span class="ok-seat-pts" data-seat-pts="2">20</span></div>
    <div class="ok-seat" data-seat="3"><span class="ok-seat-name" data-seat-name="3">Selma</span><span class="ok-seat-pts" data-seat-pts="3">20</span></div>
  </div>
  <div class="ok-turn" data-turn>Your turn</div>
  <div class="ok-info" data-info></div>
  <div class="ok-talk ok-hide" data-talk><b data-talk-name></b><span data-talk-text></span></div>
</div>
<div class="ok-dock" data-dock>
  <div class="ok-actions">
    <button type="button" class="ok-btn ok-btn-win" data-btn="finish" hidden>Finish</button>
    <button type="button" class="ok-btn ok-btn-main" data-btn="show" hidden>Show indicator +1</button>
    <button type="button" class="ok-btn" data-btn="runs">Sort by runs</button>
    <button type="button" class="ok-btn" data-btn="pairs">Sort by pairs</button>
    <button type="button" class="ok-btn ok-btn-quiet" data-btn="leave">Leave</button>
  </div>
  <div class="ok-hint" data-hint></div>
</div>
<div class="ok-overlay" data-pause hidden>
  <div class="ok-card">
    <div class="ok-kicker" data-pause-kicker>Çay break</div>
    <h2 class="ok-title" data-pause-title>Leave the table?</h2>
    <p class="ok-text" data-pause-text></p>
    <div class="ok-card-actions">
      <button type="button" class="ok-btn ok-btn-main" data-act="resume">Keep playing</button>
      <button type="button" class="ok-btn ok-btn-danger" data-act="leave">Leave</button>
      <button type="button" class="ok-btn ok-btn-main" data-act="stay" hidden>Stay</button>
      <button type="button" class="ok-btn ok-btn-danger" data-act="forfeit" hidden>Forfeit stake</button>
    </div>
  </div>
</div>
<div class="ok-overlay" data-result hidden>
  <div class="ok-card ok-card-result" data-result-card>
    <div class="ok-kicker" data-result-kicker>Okey</div>
    <h2 class="ok-title" data-result-title></h2>
    <p class="ok-text" data-result-text></p>
    <div class="ok-card-actions">
      <button type="button" class="ok-btn ok-btn-main" data-act="done">Continue</button>
    </div>
  </div>
</div>
`;

const TALK = {
  start: [
    'Çay is hot and the tiles are out. Whoever holds fifteen leads.',
    'Pull up a chair. First to zero points buys the next round of çay.',
    'Four players, one hundred and six tiles, and no hurry at all.',
  ],
  pairs: [
    'Quietly collecting pairs over here. Do not mind me.',
    'A pair is a promise. Seven of them is a hand.',
  ],
  quick: [
    'I play fast, I win fast. No offence, usta.',
    'Need a run first, çay second.',
  ],
  watches: [
    'I see what you threw. I know what you keep.',
    'Your discards are telling me a story.',
  ],
  take: [
    'Good tile. I will take that, thank you.',
    'That fits nicely. Just what I needed.',
    'You left that for me? Very generous.',
  ],
  discard: [
    'Not that one, this one.',
    'There you go, one tile for the pile.',
    'Hmm. I had other plans for that tile.',
  ],
  indicator: [
    'Indicator in hand. That is one point to me.',
    'Look what turned up on my rack. Plus one.',
  ],
  win: [
    'Good hand, everyone. Pour the çay.',
    'That is how it is done. Count the points.',
    'Okey! Pay up, slowly.',
  ],
  loss: [
    'Well played, usta. The next hand is mine.',
    'Fine, fine. I was distracted by the çay.',
  ],
};

function pickLine(list, rng = Math.random) {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

/* ------------------------------------------------------------------ */
/* Game-state drawing: piles, opponents, rack, indicator, banners      */
/* ------------------------------------------------------------------ */

function tileCenter(r) {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

function drawTileCentered(c, sprites, dpr, cx, cy, w, h, code, marks, faceDown, alpha) {
  drawTileBox(c, sprites, dpr, cx - w / 2, cy - h / 2, w, h, code, marks, faceDown, alpha);
}

function drawBackStack(c, sprites, dpr, cx, cy, w, h, count, alpha) {
  const n = Math.max(1, Math.min(count, 6));
  for (let k = n - 1; k >= 0; k--) {
    drawTileCentered(c, sprites, dpr, cx - k * Math.min(3, w * 0.18), cy - k * Math.min(3, h * 0.14), w, h, 0, 0, true, alpha === undefined ? 1 : alpha);
  }
}

function drawCountBadge(c, cx, cy, text, accent, maxW = 0) {
  const narrow = maxW > 0 && maxW < 520;
  const fs = narrow ? 10.5 : 12;
  c.save();
  c.font = `800 ${fs}px system-ui, "Segoe UI", Arial, sans-serif`;
  const w = Math.max(22, c.measureText(text).width + (narrow ? 10 : 12));
  const h = narrow ? 17 : 18;
  const x = maxW > 0 ? Math.max(w / 2 + 6, Math.min(maxW - w / 2 - 6, cx)) : cx;
  c.fillStyle = accent ? 'rgba(246, 208, 118, 0.95)' : 'rgba(8, 20, 15, 0.82)';
  c.strokeStyle = accent ? 'rgba(255, 232, 166, 0.9)' : 'rgba(214, 184, 112, 0.35)';
  c.lineWidth = 1;
  rr(c, x - w / 2, cy - h / 2, w, h, h / 2);
  c.fill();
  c.stroke();
  c.fillStyle = accent ? '#2a2011' : '#e8dcc0';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, x, cy + 0.5);
  c.restore();
}

function drawPulseRing(c, cx, cy, r, t) {
  const p = 0.5 + 0.5 * Math.sin(t * 4.4);
  c.save();
  c.strokeStyle = `rgba(255, 214, 110, ${0.45 + 0.35 * p})`;
  c.lineWidth = 2.2;
  c.beginPath();
  c.ellipse(cx, cy, r * (1 + 0.06 * p), r * 0.78 * (1 + 0.06 * p), 0, 0, TAU);
  c.stroke();
  c.fillStyle = `rgba(255, 206, 96, ${0.05 + 0.05 * p})`;
  c.fill();
  c.restore();
}

function drawRack(c, L, dropTargetIdx = -1) {
  const pad = 6;
  const x = L.rackLeft - pad;
  const y = L.rackTop - pad;
  const w = L.rackW + pad * 2;
  const h = L.rackH + pad * 2;
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#7a4f28');
  g.addColorStop(0.42, '#533217');
  g.addColorStop(0.85, '#321c0c');
  g.addColorStop(1, '#1e1006');
  c.save();
  c.shadowColor = 'rgba(0, 0, 0, 0.56)';
  c.shadowBlur = 16;
  c.shadowOffsetY = 7;
  rr(c, x, y, w, h, 12);
  c.fillStyle = g;
  c.fill();
  c.restore();
  c.save();
  rr(c, x, y, w, h, 12);
  c.clip();
  for (let i = 0; i < 14; i++) {
    const gy = y + ((i + 0.5) / 14) * h;
    c.strokeStyle = i % 2 ? 'rgba(255, 224, 174, 0.045)' : 'rgba(18, 8, 2, 0.14)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(x, gy);
    c.lineTo(x + w, gy);
    c.stroke();
  }
  const railH = Math.max(3, Math.round(L.gap * 0.72));
  const row0Bottom = L.rackTop + L.padY + L.th;
  const row1Bottom = row0Bottom + L.gap + L.th;
  for (const ry of [row0Bottom, row1Bottom]) {
    const rg = c.createLinearGradient(0, ry - 1, 0, ry + railH + 2);
    rg.addColorStop(0, '#966538');
    rg.addColorStop(0.45, '#5b3819');
    rg.addColorStop(1, '#1b0e05');
    c.fillStyle = rg;
    c.fillRect(x + 4, ry, w - 8, railH + 2);
  }
  c.restore();
  c.strokeStyle = 'rgba(255, 224, 168, 0.24)';
  c.lineWidth = 1.2;
  rr(c, x + 1, y + 1, w - 2, h - 2, 11);
  c.stroke();
  for (let i = 0; i < L.rects15.length; i++) {
    const r = L.rects15[i];
    c.save();
    rr(c, r.x + 1, r.y + 1, r.w - 2, r.h - 2, Math.max(3, r.w * 0.12));
    if (i === dropTargetIdx) {
      c.fillStyle = 'rgba(255, 218, 120, 0.18)';
      c.strokeStyle = 'rgba(255, 224, 132, 0.85)';
      c.lineWidth = 2;
      c.fill();
      c.stroke();
    } else {
      c.fillStyle = 'rgba(12, 6, 2, 0.22)';
      c.fill();
    }
    c.restore();
  }
}

export default {
  id: 'okey',
  title: 'Okey',
  async play(opts = {}) {
    const core = await loadCore();
    const G = core.G;
    const money = core.money || ((v) => `${v} TL`);
    const stake = Math.max(0, Number(opts.stake) || 0);
    const difficulty = resolveDifficulty(opts);
    const opponents = [opts.opponent || 'Rıfat', 'Cengiz', 'Selma']
      .map((name, i) => String(opts.opponents?.[i] || name));
    const names = ['You', opponents[0], opponents[1], opponents[2]];
    const startPoints = Math.max(1, Math.floor(Number(opts.points) || (opts.short ? SHORT_POINTS : START_POINTS)));
    const layer = G.ui.layer('mini mini-okey');
    layer.innerHTML = UI_TEMPLATE;
    layer.classList.add('ok-live');
    const q = (sel) => layer.querySelector(sel);
    const seatEls = [0, 1, 2, 3].map((s) => q(`[data-seat="${s}"]`));
    const seatNames = [0, 1, 2, 3].map((s) => q(`[data-seat-name="${s}"]`));
    const seatPts = [0, 1, 2, 3].map((s) => q(`[data-seat-pts="${s}"]`));
    const el = {
      canvas: q('[data-canvas]'),
      top: q('[data-top]'),
      dock: q('[data-dock]'),
      turn: q('[data-turn]'),
      info: q('[data-info]'),
      talk: q('[data-talk]'),
      talkName: q('[data-talk-name]'),
      talkText: q('[data-talk-text]'),
      hint: q('[data-hint]'),
      finish: q('[data-btn="finish"]'),
      show: q('[data-btn="show"]'),
      runs: q('[data-btn="runs"]'),
      pairs: q('[data-btn="pairs"]'),
      leave: q('[data-btn="leave"]'),
      pause: q('[data-pause]'),
      pauseKicker: q('[data-pause-kicker]'),
      pauseTitle: q('[data-pause-title]'),
      pauseText: q('[data-pause-text]'),
      result: q('[data-result]'),
      resultCard: q('[data-result-card]'),
      resultKicker: q('[data-result-kicker]'),
      resultTitle: q('[data-result-title]'),
      resultText: q('[data-result-text]'),
      acts: {
        resume: q('[data-act="resume"]'),
        leave: q('[data-act="leave"]'),
        stay: q('[data-act="stay"]'),
        forfeit: q('[data-act="forfeit"]'),
        done: q('[data-act="done"]'),
      },
    };
    const canvas = el.canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      layer.remove();
      throw new Error('Okey needs a 2D canvas.');
    }
    const cleanupFns = [];
    const on = (target, type, fn, o) => {
      target.addEventListener(type, fn, o);
      cleanupFns.push(() => target.removeEventListener(type, fn, o));
    };
    const view = { w: 390, h: 700, dpr: 1 };
    let L = computeLayout(view.w, view.h);
    let art = null;
    const sprites = new Map();

    function rebuild() {
      const r = layer.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width || window.innerWidth));
      const h = Math.max(1, Math.round(r.height || window.innerHeight));
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1, Math.sqrt(4600000 / (w * h))));
      view.w = w;
      view.h = h;
      view.dpr = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const topRect = el.top.getBoundingClientRect();
      const infoRect = el.info.getBoundingClientRect();
      const dockRect = el.dock.getBoundingClientRect();
      const topClear = Math.max(
        topRect.bottom - r.top + 8,
        (infoRect.bottom ? infoRect.bottom - r.top : 112) + (w < 520 ? 48 : 42),
      );
      const flat = h < 480 && w > h * 1.3;
      const dockClear = Math.max(
        dockRect.height ? r.bottom - dockRect.top + 10 : 0,
        w < 520 ? 114 : 96,
      );
      L = computeLayout(w, h, flat ? infoRect.bottom - r.top + 6 : topClear, dockClear);
      art = makeFeltArt(L, dpr);
      sprites.clear();
    }

    const sfx = (name, o) => {
      try {
        if (G.audio && G.audio.play) G.audio.play(name, o);
      } catch (e) {
        /* the table is allowed to be quiet */
      }
    };
    const uiSfx = (name) => {
      try {
        if (G.audio && G.audio.ui) G.audio.ui(name);
      } catch (e) {
        /* no UI audio for this table */
      }
    };
    const hit = (a) => {
      try {
        return !!(G.input && G.input.hit && G.input.hit(a));
      } catch (e) {
        return false;
      }
    };
    const axis = (name) => G.input?.axis?.(name) ?? 0;

    const stockC = () => ({ x: L.piles.stock.x, y: L.piles.stock.y });
    const seatC = (seat) => ({ x: L.piles.seats[seat].x, y: L.piles.seats[seat].y });
    const oppC = (seat) => L.opp[seat === 1 ? 'right' : seat === 2 ? 'top' : 'left'];
    const leftName = () => names[3];

    return new Promise((resolve) => {
      const timers = [];
      let raf = 0;
      let last = 0;
      let simTime = 0;
      let ended = false;
      let paused = false;
      let pauseMode = 'menu';
      let pauseSel = 0;
      let resultMode = false;
      let resultData = null;
      let phase = 'deal';
      const dealOpts = { startPoints, short: !!opts.short };
      if (Number.isInteger(opts.starter)) dealOpts.starter = opts.starter;
      if (typeof opts.rng === 'function') dealOpts.rng = opts.rng;
      let state = dealRound(dealOpts);
      let dealAnim = null;
      let selected = null;
      let drag = null;
      let pointer = null;
      let fly = null;
      let kbFocus = 0;
      let cursorOn = false;
      let roundBanner = null;
      let talkUntil = 0;
      let padT = 0;
      let winList = [];
      const winCodes = new Set();
      const textCache = {};
      const after = (sec, fn) => timers.push({ t: simTime + sec, fn });
      const clearTimers = () => {
        timers.length = 0;
      };
      const scoreObj = () => ({
        you: state.points[0],
        opponents: state.points.slice(1),
        points: state.points.slice(),
        loser: state.loser,
        round: state.round,
      });

      const canArrangeRack = () => !ended && !paused && !resultMode && (phase === 'play' || phase === 'aiThink' || phase === 'aiMove');
      const canDrawNow = () => phase === 'play' && state.turn === 0 && state.hands[0].length === HAND_SIZE && !resultMode;
      const canDiscardNow = () => phase === 'play' && state.turn === 0 && state.hands[0].length === 15 && !resultMode;

      function refreshWins() {
        winCodes.clear();
        if (state.phase === 'play' && state.hands[0].length === 15) {
          winList = winningDiscards(state.hands[0], state.okeyCode);
          for (const w of winList) winCodes.add(w.code);
        } else {
          winList = [];
        }
      }

      function bestWinIndex() {
        if (!winList.length) return -1;
        const hand = state.hands[0];
        if (selected !== null && selected >= 0 && selected < hand.length && winCodes.has(tileCode(hand[selected]))) {
          return selected;
        }
        const pick = winList.find((w) => w.double) || winList[0];
        return hand.findIndex((t) => tileCode(t) === pick.code);
      }

      function setText(node, key, text) {
        if (textCache[key] !== text) {
          textCache[key] = text;
          node.textContent = text;
        }
      }

      function cleanup() {
        for (const fn of cleanupFns) {
          try {
            fn();
          } catch (e) {
            /* listener already gone */
          }
        }
        cleanupFns.length = 0;
      }

      function finish(result) {
        if (ended) return;
        ended = true;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        clearTimers();
        cleanup();
        try {
          layer.remove?.();
        } catch (e) {
          /* the layer may already be detached */
        }
        resolve(result);
      }

      const currentResult = (left) => {
        const r = { won: !!(resultData && resultData.won), score: scoreObj() };
        if (left) r.left = true;
        return r;
      };

      function setTalk(name, text, secs) {
        el.talkName.textContent = name;
        el.talkText.textContent = text;
        el.talk.classList.remove('ok-hide');
        talkUntil = simTime + (secs || 3.2);
      }

      function sayFrom(seat, key, secs) {
        const list = TALK[key];
        if (!list) return;
        setTalk(names[seat], pickLine(list), secs);
      }

      /* ------------------------------------------------------------ */
      /* Turn engine                                                   */
      /* ------------------------------------------------------------ */

      function enterHuman() {
        if (state.hands[0].length === HAND_SIZE && !canDraw(state, 0) && !canTake(state, 0)) {
          state.phase = 'draw';
          state.draw = true;
          handleRoundOver();
          return;
        }
        phase = 'play';
        selected = null;
        drag = null;
        pointer = null;
        kbFocus = Math.min(kbFocus, Math.max(0, state.hands[0].length - 1));
        refreshWins();
        updateHud();
      }

      function nextTurn() {
        if (ended) return;
        if (state.phase !== 'play') {
          handleRoundOver();
          return;
        }
        if (state.turn === 0) enterHuman();
        else {
          phase = 'aiThink';
          refreshWins();
          updateHud();
          after(0.5 + Math.random() * 0.85, () => runAi(state.turn));
        }
      }

      function startAiDiscard(seat) {
        if (ended || state.turn !== seat || state.phase !== 'play' || state.hands[seat].length !== 15) return;
        const idx = aiChooseDiscard(state, seat, { difficulty });
        const tile = state.hands[seat][idx];
        const code = tileCode(tile);
        const marks = code === FALSE_JOKER || code === state.okeyCode ? 1 : 0;
        const from = oppC(seat);
        const to = seatC(seat);
        phase = 'aiMove';
        if (Math.random() < 0.24) sayFrom(seat, 'discard', 2.0);
        fly = {
          code, marks, faceDown: false,
          sx: from.x, sy: from.y, tx: to.x, ty: to.y,
          t0: simTime, dur: 0.28, skipIndex: -1, w: L.ptw, h: L.pth,
          onDone: () => commitAiDiscard(seat, idx),
        };
        sfx('tile', { rate: 0.94 + Math.random() * 0.08, volume: 0.8 });
        updateHud();
      }

      function runAi(seat) {
        if (ended || phase !== 'aiThink' || state.turn !== seat || state.phase !== 'play') return;
        if (canShowIndicator(state, seat)) {
          showIndicator(state, seat);
          sayFrom(seat, 'indicator', 2.4);
          updateHud();
        }
        if (state.hands[seat].length === HAND_SIZE) {
          const canT = canTake(state, seat);
          const canD = canDraw(state, seat);
          let took = false;
          let takenTile = null;
          if (canT && (!canD || aiWantsDiscard(state, seat, { difficulty }))) {
            takenTile = topDiscard(state, leftOf(seat));
            takeDiscard(state, seat);
            took = true;
            if (Math.random() < 0.45) sayFrom(seat, 'take', 2.2);
          } else if (canD) {
            drawStock(state, seat);
          } else if (canT) {
            takenTile = topDiscard(state, leftOf(seat));
            takeDiscard(state, seat);
            took = true;
          } else {
            state.phase = 'draw';
            state.draw = true;
            handleRoundOver();
            return;
          }
          const from = took ? seatC(leftOf(seat)) : stockC();
          const to = oppC(seat);
          const code = takenTile ? tileCode(takenTile) : 0;
          const marks = takenTile && (code === FALSE_JOKER || code === state.okeyCode) ? 1 : 0;
          phase = 'aiMove';
          fly = {
            code, marks, faceDown: !took,
            sx: from.x, sy: from.y, tx: to.x, ty: to.y,
            t0: simTime, dur: 0.22, skipIndex: -1, w: L.ptw, h: L.pth,
            onDone: () => {
              fly = null;
              after(0.22, () => startAiDiscard(seat));
            },
          };
          sfx('tile', { rate: 1.02, volume: 0.72 });
          updateHud();
          return;
        }
        if (state.phase !== 'play') {
          handleRoundOver();
          return;
        }
        if (state.hands[seat].length === 15) startAiDiscard(seat);
      }

      function commitAiDiscard(seat, idx) {
        fly = null;
        const res = discard(state, seat, idx);
        if (res.win || res.draw || state.phase !== 'play') handleRoundOver();
        else nextTurn();
      }

      /* ------------------------------------------------------------ */
      /* Human actions                                                 */
      /* ------------------------------------------------------------ */

      function beginHumanDraw(take) {
        if (!canDrawNow()) return;
        if (take && !canTake(state, 0)) return;
        if (!take && !canDraw(state, 0)) return;
        phase = 'anim';
        const from = take ? seatC(3) : stockC();
        const to = tileCenter(L.rects15[14]);
        const top = take ? topDiscard(state, 3) : null;
        const topCode = top ? tileCode(top) : 0;
        fly = {
          code: topCode,
          marks: top && (topCode === FALSE_JOKER || topCode === state.okeyCode) ? 1 : 0,
          faceDown: !take,
          sx: from.x, sy: from.y, tx: to.x, ty: to.y,
          t0: simTime, dur: 0.24, skipIndex: -1, w: L.tw, h: L.th,
          onDone: () => commitHumanDraw(take),
        };
        selected = null;
        drag = null;
        pointer = null;
        sfx('tile', { rate: 1, volume: 0.85 });
        updateHud();
      }

      function commitHumanDraw(take) {
        fly = null;
        if (take) takeDiscard(state, 0);
        else drawStock(state, 0);
        selected = null;
        drag = null;
        pointer = null;
        kbFocus = Math.min(kbFocus, state.hands[0].length - 1);
        phase = 'play';
        refreshWins();
        updateHud();
      }

      function beginHumanDiscard(idx) {
        if (!canDiscardNow() || idx < 0 || idx >= state.hands[0].length) return;
        phase = 'anim';
        const tile = state.hands[0][idx];
        const code = tileCode(tile);
        const marks = code === FALSE_JOKER || code === state.okeyCode ? 1 : 0;
        const from = drag && drag.index === idx ? { x: drag.x, y: drag.y } : tileCenter(L.rects15[idx]);
        const to = seatC(0);
        fly = {
          code, marks, faceDown: false,
          sx: from.x, sy: from.y, tx: to.x, ty: to.y,
          t0: simTime, dur: 0.2, skipIndex: idx, w: L.tw, h: L.th,
          onDone: () => commitHumanDiscard(idx),
        };
        selected = null;
        drag = null;
        pointer = null;
        sfx('tile', { rate: 1, volume: 0.85 });
        updateHud();
      }

      function commitHumanDiscard(idx) {
        fly = null;
        const res = discard(state, 0, idx);
        kbFocus = Math.min(kbFocus, Math.max(0, state.hands[0].length - 1));
        refreshWins();
        if (res.win) {
          uiSfx('win');
          handleRoundOver();
        } else if (res.draw || state.phase !== 'play') {
          handleRoundOver();
        } else {
          nextTurn();
        }
      }

      function finishHand() {
        if (!canDiscardNow()) return;
        const idx = bestWinIndex();
        if (idx >= 0) beginHumanDiscard(idx);
      }

      function sortHuman(mode) {
        if (!canArrangeRack()) return;
        state.hands[0] = sortHand(state.hands[0], mode, state.okey);
        selected = null;
        drag = null;
        pointer = null;
        refreshWins();
        uiSfx('click');
        updateHud();
      }

      function handleRoundOver() {
        clearTimers();
        phase = 'round';
        selected = null;
        drag = null;
        pointer = null;
        fly = null;
        refreshWins();
        updateHud();
        if (state.phase === 'draw') {
          roundBanner = { main: 'The stock ran out.', sub: 'Redealing…', t0: simTime, dur: 2.2, gold: false };
          after(2.2, () => {
            roundBanner = null;
            state = startNextRound(state, typeof opts.rng === 'function' ? { rng: opts.rng } : {});
            beginDeal();
          });
          return;
        }
        const win = state.win;
        const winnerSeat = win.winner;
        const humanWonHand = winnerSeat === 0;
        const label = names[winnerSeat];
        const main = humanWonHand
          ? win.seven ? 'Seven pairs!' : win.okeyDiscard ? 'Okey finish! Double!' : 'Okey!'
          : win.seven ? `${label} finished with seven pairs.` : `${label} finished.`;
        const sub = `${win.double ? 'Double points — ' : ''}${state.points.map((p, i) => `${names[i]} ${p}`).join('  ·  ')}`;
        roundBanner = { main, sub, t0: simTime, dur: state.matchOver ? 1.8 : 2.6, gold: humanWonHand };
        if (humanWonHand) sayFrom(1, 'loss', 3.2);
        else sayFrom(winnerSeat, 'win', 3.2);
        uiSfx(humanWonHand ? 'win' : 'lose');
        const wait = state.matchOver ? 1.8 : 2.6;
        after(wait, () => {
          roundBanner = null;
          if (state.matchOver) {
            showResult(state.loser !== 0);
            return;
          }
          state = startNextRound(state, typeof opts.rng === 'function' ? { rng: opts.rng } : {});
          beginDeal();
        });
      }

      function beginDeal() {
        phase = 'deal';
        selected = null;
        drag = null;
        pointer = null;
        fly = null;
        kbFocus = 0;
        refreshWins();
        dealAnim = { t0: simTime, dur: 0.55 };
        after(0.55, () => {
          dealAnim = null;
          nextTurn();
        });
        updateHud();
      }

      /* ------------------------------------------------------------ */
      /* HUD and overlays                                              */
      /* ------------------------------------------------------------ */

      function updateHud() {
        for (let s = 0; s < 4; s++) {
          setText(seatNames[s], `n${s}`, names[s]);
          setText(seatPts[s], `p${s}`, String(state.points[s]));
          seatEls[s].classList.toggle('ok-seat-ok', state.phase === 'play' && state.turn === s && phase !== 'round' && phase !== 'deal');
          seatEls[s].classList.toggle('ok-seat-low', state.points[s] <= 4);
        }
        setText(el.info, 'info', `Indicator ${tileName(state.indicator)} · Okey ${tileName(state.okey)} · Stock ${state.stock.length}`);
        let turn;
        if (resultMode) turn = 'Game over';
        else if (phase === 'deal') turn = 'Dealing…';
        else if (phase === 'round') turn = state.matchOver ? 'Match over' : 'Hand over';
        else if (phase === 'aiThink' || phase === 'aiMove') turn = `${names[state.turn]}'s turn`;
        else if (phase === 'play' && state.turn === 0) {
          turn = state.hands[0].length === 15
            ? winList.length ? 'Finish or discard' : 'Discard a tile'
            : 'Draw a tile';
        } else turn = '…';
        setText(el.turn, 'turn', turn);
        el.turn.classList.toggle('ok-turn-you', phase === 'play' && state.turn === 0 && !resultMode);
        const isHuman = phase === 'play' && state.turn === 0 && !resultMode;
        const canSort = canArrangeRack();
        const showFinish = canDiscardNow() && winList.length > 0;
        if (el.finish.hidden === showFinish) el.finish.hidden = !showFinish;
        if (showFinish) {
          const hasDouble = winList.some((w) => w.double);
          setText(el.finish, 'finish', hasDouble ? 'Finish (2×)' : 'Finish');
        }
        const showShow = isHuman && canShowIndicator(state, 0);
        if (el.show.hidden === showShow) el.show.hidden = !showShow;
        if (el.runs.hidden === canSort) el.runs.hidden = !canSort;
        if (el.pairs.hidden === canSort) el.pairs.hidden = !canSort;
        el.leave.hidden = resultMode || state.matchOver;
        let hint = '';
        if (canDiscardNow()) {
          if (winList.length) {
            hint = 'Winning hand ready! Press Finish or discard a highlighted tile.';
          } else {
            hint = 'Drag tiles to arrange your rack, or drag up to discard (double-tap also discards).';
          }
        } else if (canDrawNow()) {
          hint = canTake(state, 0)
            ? `Tap the stock to draw, or take ${leftName()}'s discard. Drag rack tiles to arrange.`
            : 'Tap the stock to draw a tile. Drag rack tiles to arrange.';
        } else if (phase === 'aiThink' || phase === 'aiMove') {
          hint = `${names[state.turn]} is taking a turn. You can still arrange your rack.`;
        }
        setText(el.hint, 'hint', hint);
      }

      function pauseList() {
        return pauseMode === 'confirm' ? ['stay', 'forfeit'] : ['resume', 'leave'];
      }

      function syncPause() {
        el.pause.hidden = !paused;
        if (!paused) return;
        const confirm = pauseMode === 'confirm';
        el.pauseKicker.textContent = confirm ? 'One more thing' : 'Çay break';
        el.pauseTitle.textContent = confirm ? 'Walk away from the table?' : 'Leave the table?';
        el.pauseText.textContent = confirm
          ? `Leaving now forfeits your ${money(stake)} stake. ${names[1]} will happily drink your çay.`
          : stake > 0
            ? `Your ${money(stake)} stake is on the line. Walking out now forfeits it.`
            : 'The çay is still hot and the tiles are patient.';
        el.acts.resume.hidden = confirm;
        el.acts.leave.hidden = confirm;
        el.acts.stay.hidden = !confirm;
        el.acts.forfeit.hidden = !confirm;
        const list = pauseList();
        for (const k of ['resume', 'leave', 'stay', 'forfeit']) {
          el.acts[k].classList.toggle('ok-btn-sel', !el.acts[k].hidden && list.indexOf(k) === pauseSel);
        }
      }

      function openPause() {
        if (ended || paused || resultMode) return;
        paused = true;
        pauseMode = 'menu';
        pauseSel = 0;
        drag = null;
        pointer = null;
        syncPause();
        uiSfx('click');
      }

      function closePause() {
        paused = false;
        pauseMode = 'menu';
        syncPause();
        updateHud();
      }

      function pauseActivate(act) {
        if (act === 'resume') {
          uiSfx('back');
          closePause();
        } else if (act === 'leave') {
          if (stake > 0) {
            pauseMode = 'confirm';
            pauseSel = 0;
            syncPause();
            uiSfx('click');
          } else {
            finish({ won: false, score: scoreObj(), left: true });
          }
        } else if (act === 'stay') {
          pauseMode = 'menu';
          pauseSel = 0;
          syncPause();
          uiSfx('back');
        } else if (act === 'forfeit') {
          finish({ won: false, score: scoreObj(), left: true });
        }
      }

      function pauseMove(d) {
        const list = pauseList();
        pauseSel = (pauseSel + d + list.length) % list.length;
        syncPause();
        uiSfx('move');
      }

      function showResult(humanWon) {
        resultMode = true;
        paused = false;
        el.pause.hidden = true;
        resultData = { won: humanWon };
        el.result.hidden = false;
        el.resultCard.classList.toggle('ok-win', humanWon);
        el.resultCard.classList.toggle('ok-loss', !humanWon);
        el.resultKicker.textContent = 'Okey';
        const loserName = names[state.loser];
        if (humanWon) {
          el.resultTitle.textContent = 'The table is yours.';
          el.resultText.textContent = `${loserName} hit zero points and is out. ${stake > 0 ? `Your ${money(stake)} stake is still yours.` : 'The next round of çay is on the losers.'}`;
        } else {
          el.resultTitle.textContent = 'You are out.';
          el.resultText.textContent = `Your points hit zero first. ${stake > 0 ? `Your ${money(stake)} stake stays on the table.` : `${names[1]} will be insufferable about this for a week.`}`;
        }
        updateHud();
        uiSfx(humanWon ? 'win' : 'lose');
      }

      function closeResult() {
        if (!resultMode) return;
        finish(currentResult(false));
      }

      /* ------------------------------------------------------------ */
      /* Input: pointer, keyboard, gamepad                             */
      /* ------------------------------------------------------------ */

      function nearPoint(x, y, px, py, r) {
        return Math.hypot(x - px, y - py) <= r;
      }

      function rackIndexAt(x, y) {
        const rects = L.rects15;
        const n = state.hands[0].length;
        for (let i = 0; i < n; i++) {
          const r = rects[i];
          if (x >= r.x - 3 && x <= r.x + r.w + 3 && y >= r.y - 3 && y <= r.y + r.h + 3) return i;
        }
        return -1;
      }

      function nearestRackSlot(x, y) {
        if (y < L.rackTop - 10 || y > L.rackBottom + 28) return -1;
        if (x < L.rackLeft - 24 || x > L.rackLeft + L.rackW + 24) return -1;
        const rects = L.rects15;
        const n = state.hands[0].length;
        let best = -1;
        let bestD = Infinity;
        for (let i = 0; i < n; i++) {
          const r = rects[i];
          const d = Math.hypot(x - (r.x + r.w / 2), y - (r.y + r.h / 2));
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
        return best;
      }

      function drawStageHit(x, y) {
        const rad = Math.max(26, L.ptw * 1.05);
        const st = stockC();
        if (canDraw(state, 0) && nearPoint(x, y, st.x, st.y, rad)) return 'stock';
        const left = seatC(3);
        if (canTake(state, 0) && nearPoint(x, y, left.x, left.y, rad)) return 'take';
        return null;
      }

      function onPointerDown(e) {
        if (ended || paused || resultMode) return;
        e.preventDefault();
        cursorOn = false;
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        try {
          canvas.setPointerCapture?.(e.pointerId);
        } catch (err) {
          /* older browser */
        }
        if (canDrawNow()) {
          const t = drawStageHit(x, y);
          if (t === 'stock') {
            beginHumanDraw(false);
            return;
          }
          if (t === 'take') {
            beginHumanDraw(true);
            return;
          }
        }
        if (!canArrangeRack()) return;
        const i = rackIndexAt(x, y);
        if (i >= 0) {
          pointer = { id: e.pointerId, sx: x, sy: y, dragging: false, index: i, prevSelected: selected };
          return;
        }
        if (selected !== null) {
          if (canDiscardNow()) {
            const own = seatC(0);
            if (nearPoint(x, y, own.x, own.y, Math.max(28, L.ptw * 1.15))) {
              beginHumanDiscard(selected);
              return;
            }
          }
          selected = null;
          updateHud();
        }
      }

      function onPointerMove(e) {
        if (!pointer || pointer.id !== e.pointerId) return;
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        if (!pointer.dragging && Math.hypot(x - pointer.sx, y - pointer.sy) > 7) {
          pointer.dragging = true;
          selected = pointer.index;
        }
        if (pointer.dragging) {
          drag = { index: pointer.index, x, y, targetIdx: nearestRackSlot(x, y) };
        }
      }

      function onPointerUp(e) {
        if (!pointer || pointer.id !== e.pointerId) return;
        const wasDragging = pointer.dragging;
        const idx = pointer.index;
        const prevSelected = pointer.prevSelected;
        pointer = null;
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        if (!wasDragging) {
          drag = null;
          if (!canArrangeRack() || idx < 0 || idx >= state.hands[0].length) return;
          if (canDiscardNow()) {
            if (prevSelected === idx) {
              beginHumanDiscard(idx);
              return;
            }
            selected = idx;
            kbFocus = idx;
            uiSfx('click');
            updateHud();
            return;
          }
          if (prevSelected === idx) {
            selected = null;
            uiSfx('back');
            updateHud();
          } else if (prevSelected !== null && prevSelected >= 0 && prevSelected < state.hands[0].length) {
            const hand = state.hands[0];
            const tmp = hand[prevSelected];
            hand[prevSelected] = hand[idx];
            hand[idx] = tmp;
            selected = null;
            kbFocus = idx;
            uiSfx('click');
            updateHud();
          } else {
            selected = idx;
            kbFocus = idx;
            uiSfx('click');
            updateHud();
          }
          return;
        }
        const canDropDiscard = canDiscardNow() && y < L.rackTop - 10;
        if (canDropDiscard && idx >= 0 && idx < state.hands[0].length) {
          beginHumanDiscard(idx);
          return;
        }
        const targetIdx = nearestRackSlot(x, y);
        drag = null;
        if (canArrangeRack() && targetIdx >= 0 && targetIdx !== idx && idx < state.hands[0].length && targetIdx < state.hands[0].length) {
          const hand = state.hands[0];
          const [moved] = hand.splice(idx, 1);
          hand.splice(targetIdx, 0, moved);
          selected = null;
          kbFocus = targetIdx;
          uiSfx('click');
          updateHud();
        } else {
          selected = null;
          updateHud();
        }
      }

      function onPointerCancel() {
        pointer = null;
        drag = null;
      }

      function kbDrawTargets() {
        const t = [];
        if (canDraw(state, 0)) t.push('stock');
        if (canTake(state, 0)) t.push('take');
        return t;
      }

      function kbMove(dx, dy) {
        if (phase !== 'play' || state.turn !== 0) return;
        cursorOn = true;
        const len = state.hands[0].length;
        if (len === HAND_SIZE) {
          const count = Math.max(1, kbDrawTargets().length);
          const step = dx !== 0 ? dx : dy;
          kbFocus = (kbFocus + step + count) % count;
          uiSfx('move');
          updateHud();
          return;
        }
        if (dy !== 0) {
          if (kbFocus < 8) kbFocus = Math.min(len - 1, 8 + Math.min(kbFocus, len - 9));
          else kbFocus = Math.min(7, kbFocus - 8);
        } else if (dx !== 0) {
          kbFocus = (kbFocus + dx + len) % len;
        }
        uiSfx('move');
        updateHud();
      }

      function handleInput(dt) {
        const ok = hit('ok') || hit('interact') || hit('jump');
        const cancel = hit('cancel') || hit('pause');
        const goLeft = hit('left');
        const goRight = hit('right');
        const goUp = hit('up');
        const goDown = hit('down');
        if (paused) {
          if (cancel) {
            if (pauseMode === 'confirm') {
              pauseMode = 'menu';
              pauseSel = 0;
              syncPause();
              uiSfx('back');
            } else {
              closePause();
            }
            return;
          }
          if (goLeft || goUp) pauseMove(-1);
          if (goRight || goDown) pauseMove(1);
          if (ok) pauseActivate(pauseList()[pauseSel]);
          return;
        }
        if (resultMode) {
          if (ok || cancel) closeResult();
          return;
        }
        padT -= dt;
        const ax = axis('moveX');
        const ay = axis('moveY');
        if (goLeft || goRight || goUp || goDown) {
          kbMove(goLeft ? -1 : goRight ? 1 : 0, goUp ? -1 : goDown ? 1 : 0);
          padT = 0.35;
        } else if ((Math.abs(ax) > 0.55 || Math.abs(ay) > 0.55) && padT <= 0) {
          if (Math.abs(ax) >= Math.abs(ay)) kbMove(Math.sign(ax), 0);
          else kbMove(0, Math.sign(ay));
          padT = 0.18;
        } else if (Math.abs(ax) <= 0.55 && Math.abs(ay) <= 0.55) {
          padT = 0;
        }
        if (cancel) {
          if (selected !== null) {
            selected = null;
            drag = null;
            pointer = null;
            uiSfx('back');
            updateHud();
          } else if (!state.matchOver) {
            openPause();
          }
          return;
        }
        if (!ok || pointer) return;
        if (phase === 'play' && state.turn === 0) {
          cursorOn = true;
          if (state.hands[0].length === HAND_SIZE) {
            const t = kbDrawTargets();
            if (t.length) {
              const pick = t[Math.min(kbFocus, t.length - 1)];
              if (pick === 'stock') beginHumanDraw(false);
              else if (pick === 'take') beginHumanDraw(true);
            }
          } else {
            if (selected === kbFocus) beginHumanDiscard(kbFocus);
            else {
              selected = kbFocus;
              drag = null;
              uiSfx('click');
              updateHud();
            }
          }
        }
      }

      /* ------------------------------------------------------------ */
      /* Drawing                                                       */
      /* ------------------------------------------------------------ */

      function drawTable(c) {
        const { dpr } = view;
        const st = stockC();
        const drawing = canDrawNow();
        const discarding = canDiscardNow();
        const kbTargets = drawing ? kbDrawTargets() : [];
        const kbPick = kbTargets.length ? kbTargets[Math.min(kbFocus, kbTargets.length - 1)] : null;
        if (state.stock.length) {
          drawBackStack(c, sprites, dpr, st.x, st.y, L.ptw, L.pth, state.stock.length, 1);
          drawCountBadge(c, st.x, st.y + L.pth * 0.5 + 11, drawing ? `Draw · ${state.stock.length}` : String(state.stock.length), drawing && (!cursorOn || kbPick === 'stock'), L.w);
        }
        if (drawing && canDraw(state, 0)) {
          drawPulseRing(c, st.x, st.y, L.ptw * 0.96, simTime);
          if (cursorOn && kbPick === 'stock') {
            c.save();
            c.strokeStyle = 'rgba(255, 240, 185, 0.95)';
            c.lineWidth = 2.4;
            rr(c, st.x - L.ptw * 0.62, st.y - L.pth * 0.62, L.ptw * 1.24, L.pth * 1.24, 8);
            c.stroke();
            c.restore();
          }
        }
        const ind = L.ind;
        const icode = tileCode(state.indicator);
        drawTileBox(c, sprites, dpr, ind.x, ind.y, ind.w, ind.h, icode, 0, false, 1);
        // Too close to the stock for two labels under them: this one goes beside its tile.
        if (ind.x + ind.w / 2 - st.x < 84) drawCountBadge(c, ind.x + ind.w + 36, ind.y + ind.h / 2, 'Indicator', false, L.w);
        else drawCountBadge(c, ind.x + ind.w / 2, ind.y + ind.h + 11, 'Indicator', false, L.w);
        const dragOverDiscard = !!(drag && discarding && drag.y < L.rackTop - 10);
        const dragWins = dragOverDiscard && winCodes.has(tileCode(state.hands[0][drag.index]));
        for (let seat = 0; seat < 4; seat++) {
          const pos = seatC(seat);
          const pile = state.discards[seat];
          const w = L.ptw;
          const h = L.pth;
          const isOwnSlot = seat === 0 && discarding;
          const isTakeable = seat === 3 && drawing && canTake(state, 0);
          if (!pile.length) {
            c.save();
            c.fillStyle = isOwnSlot && dragOverDiscard
              ? dragWins ? 'rgba(60, 190, 112, 0.24)' : 'rgba(246, 208, 118, 0.2)'
              : 'rgba(0, 12, 8, 0.16)';
            c.strokeStyle = isOwnSlot
              ? dragWins ? 'rgba(116, 242, 162, 0.92)' : 'rgba(246, 208, 118, 0.56)'
              : 'rgba(240, 224, 184, 0.15)';
            c.lineWidth = isOwnSlot && dragOverDiscard ? 2 : 1;
            rr(c, pos.x - w / 2, pos.y - h / 2, w, h, w * 0.14);
            c.fill();
            c.stroke();
            c.restore();
          } else {
            const n = Math.min(pile.length, 4);
            for (let k = n - 1; k >= 1; k--) drawTileCentered(c, sprites, dpr, pos.x - k * 1.5, pos.y - k * 2, w, h, 0, 0, true, 0.85);
            const top = pile[pile.length - 1];
            const code = tileCode(top);
            const marks = code === FALSE_JOKER || code === state.okeyCode ? 1 : 0;
            drawTileCentered(c, sprites, dpr, pos.x, pos.y, w, h, code, marks, false, 1);
          }
          if (isTakeable) {
            drawPulseRing(c, pos.x, pos.y, L.ptw * 0.96, simTime);
            drawCountBadge(c, pos.x, pos.y + h * 0.5 + 11, 'Take', !cursorOn || kbPick === 'take', L.w);
            if (cursorOn && kbPick === 'take') {
              c.save();
              c.strokeStyle = 'rgba(255, 240, 185, 0.95)';
              c.lineWidth = 2.4;
              rr(c, pos.x - w * 0.62, pos.y - h * 0.62, w * 1.24, h * 1.24, 8);
              c.stroke();
              c.restore();
            }
          } else if (isOwnSlot && (dragOverDiscard || selected !== null)) {
            const selWins = selected !== null && selected < state.hands[0].length && winCodes.has(tileCode(state.hands[0][selected]));
            drawPulseRing(c, pos.x, pos.y, L.ptw * 0.94, simTime);
            drawCountBadge(c, pos.x, pos.y + h * 0.5 + 11, dragWins || selWins ? 'Finish!' : 'Discard', true, L.w);
          }
        }
      }

      function drawOpponents(c) {
        const { dpr } = view;
        for (let seat = 1; seat < 4; seat++) {
          const pos = oppC(seat);
          const count = state.hands[seat].length;
          const active = (phase === 'aiThink' || phase === 'aiMove') && state.turn === seat;
          if (active) drawPulseRing(c, pos.x, pos.y, L.backW * 1.45, simTime);
          drawBackStack(c, sprites, dpr, pos.x, pos.y, L.backW, L.backH, count, 1);
          drawCountBadge(c, pos.x, pos.y + L.backH * 0.5 + 11, `${names[seat]} · ${count}`, active, L.w);
        }
      }

      function drawHuman(c) {
        const { dpr } = view;
        const dropIdx = drag && drag.targetIdx >= 0 && drag.targetIdx !== drag.index ? drag.targetIdx : -1;
        drawRack(c, L, dropIdx);
        const hand = state.hands[0];
        const n = hand.length;
        const rects = L.rects15;
        const oc = state.okeyCode;
        const discarding = canDiscardNow();
        const skip = drag ? drag.index : fly && fly.skipIndex >= 0 ? fly.skipIndex : -1;
        for (let i = 0; i < n; i++) {
          if (i === skip) continue;
          const t = hand[i];
          const code = tileCode(t);
          const r = rects[i];
          let x = r.x;
          let y = r.y;
          let alpha = 1;
          if (dealAnim) {
            const p = clamp01((simTime - dealAnim.t0) / dealAnim.dur);
            const e = easeOut(p);
            const st = stockC();
            x = mix(st.x - L.ptw / 2, r.x, e);
            y = mix(st.y - L.pth / 2, r.y, e);
            alpha = clamp01(p * 3);
          }
          let marks = 0;
          if (code === FALSE_JOKER || code === oc) marks |= 1;
          if (code === tileCode(state.indicator) && canShowIndicator(state, 0)) marks |= 2;
          if (discarding && winCodes.has(code)) marks |= 4;
          const lifted = selected === i && !drag;
          drawTileBox(c, sprites, dpr, x, y + (lifted ? -7 : 0), L.tw, L.th, code, marks, false, alpha);
          if (lifted) drawPulseRing(c, r.x + r.w / 2, r.y + r.h / 2 - 4, L.tw * 0.68, simTime);
          if (cursorOn && discarding && kbFocus === i) {
            c.save();
            c.strokeStyle = 'rgba(255, 236, 180, 0.9)';
            c.lineWidth = 2.2;
            rr(c, r.x - 3, r.y - 3, r.w + 6, r.h + 6, 6);
            c.stroke();
            c.restore();
          }
        }
        if (drag && drag.index < hand.length) {
          const t = hand[drag.index];
          const code = tileCode(t);
          let marks = 0;
          if (code === FALSE_JOKER || code === oc) marks |= 1;
          if (discarding && winCodes.has(code)) marks |= 4;
          drawTileCentered(c, sprites, dpr, drag.x, drag.y - 12, L.tw, L.th, code, marks, false, 1);
        }
      }

      function drawFly(c) {
        if (!fly) return;
        const { dpr } = view;
        const p = clamp01((simTime - fly.t0) / fly.dur);
        const e = easeOut(p);
        const x = mix(fly.sx, fly.tx, e);
        const y = mix(fly.sy, fly.ty, e) - Math.sin(Math.PI * p) * 8;
        drawTileCentered(c, sprites, dpr, x, y, fly.w, fly.h, fly.code, fly.marks || 0, fly.faceDown, 1);
      }

      function drawBanner(c) {
        if (!roundBanner) return;
        const t = simTime - roundBanner.t0;
        if (t < 0 || t > roundBanner.dur) return;
        const a = Math.min(1, t / 0.16, (roundBanner.dur - t) / 0.36);
        const bw = Math.min(L.w * 0.86, 660);
        const bh = Math.min(120, Math.max(78, L.h * 0.16));
        const x = L.cx - bw / 2;
        const y = L.cy - bh / 2 - (1 - easeOut(Math.min(1, t / 0.22))) * 10;
        c.save();
        c.globalAlpha = clamp01(a);
        c.fillStyle = 'rgba(6, 14, 10, 0.9)';
        c.beginPath();
        c.roundRect(x, y, bw, bh, 14);
        c.fill();
        c.strokeStyle = roundBanner.gold ? 'rgba(255, 212, 110, 0.85)' : 'rgba(230, 190, 130, 0.55)';
        c.lineWidth = 1.6;
        c.stroke();
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        const fs = Math.max(18, Math.min(40, bw * 0.05));
        c.font = `800 ${fs}px Georgia, "Times New Roman", serif`;
        c.fillStyle = roundBanner.gold ? '#ffe08a' : '#f0e4c8';
        c.fillText(roundBanner.main, L.cx, y + bh * 0.38, bw - 24);
        c.font = `600 ${Math.max(11, fs * 0.42)}px system-ui, "Segoe UI", Arial, sans-serif`;
        c.fillStyle = 'rgba(236, 222, 200, 0.92)';
        c.fillText(roundBanner.sub, L.cx, y + bh * 0.76, bw - 24);
        c.restore();
      }

      function draw() {
        if (!ctx || !art) return;
        const c = ctx;
        c.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
        c.clearRect(0, 0, view.w, view.h);
        c.drawImage(art, 0, 0, view.w, view.h);
        drawTable(c);
        drawOpponents(c);
        drawHuman(c);
        drawFly(c);
        drawTea(c, L, simTime);
        drawBanner(c);
      }

      function frame(ts) {
        if (ended) return;
        raf = requestAnimationFrame(frame);
        if (!last) last = ts;
        const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000));
        last = ts;
        if (!paused && !resultMode) {
          simTime += dt;
          if (fly && simTime - fly.t0 >= fly.dur) fly.onDone();
          for (;;) {
            let due = null;
            for (const t of timers) {
              if (t.t <= simTime && (!due || t.t < due.t)) due = t;
            }
            if (!due) break;
            const i = timers.indexOf(due);
            if (i >= 0) timers.splice(i, 1);
            try {
              due.fn();
            } catch (err) {
              console.error(err);
            }
            if (ended) return;
          }
          if (talkUntil > 0 && simTime > talkUntil) {
            el.talk.classList.add('ok-hide');
            talkUntil = 0;
          }
        }
        handleInput(dt);
        if (!ended) draw();
      }

      on(window, 'resize', rebuild);
      on(canvas, 'pointerdown', onPointerDown);
      on(canvas, 'pointermove', onPointerMove);
      on(canvas, 'pointerup', onPointerUp);
      on(canvas, 'pointercancel', onPointerCancel);
      on(canvas, 'lostpointercapture', onPointerCancel);
      on(el.finish, 'click', () => {
        if (!paused && !resultMode) finishHand();
      });
      on(el.show, 'click', () => {
        if (phase === 'play' && state.turn === 0 && !paused && !resultMode) {
          if (showIndicator(state, 0)) {
            uiSfx('ok');
            setTalk('You', 'Indicator shown! +1 point.', 2.6);
            updateHud();
          }
        }
      });
      on(el.runs, 'click', () => {
        if (!paused && !resultMode) sortHuman('runs');
      });
      on(el.pairs, 'click', () => {
        if (!paused && !resultMode) sortHuman('pairs');
      });
      on(el.leave, 'click', () => {
        if (!state.matchOver) openPause();
      });
      on(el.acts.resume, 'click', () => {
        if (paused) pauseActivate('resume');
      });
      on(el.acts.leave, 'click', () => {
        if (paused) pauseActivate('leave');
      });
      on(el.acts.stay, 'click', () => {
        if (paused) pauseActivate('stay');
      });
      on(el.acts.forfeit, 'click', () => {
        if (paused) pauseActivate('forfeit');
      });
      on(el.acts.done, 'click', () => {
        if (resultMode) closeResult();
      });
      on(window, 'keydown', (e) => {
        if (ended || paused || resultMode) return;
        const k = e.key;
        if (k === 'r' || k === 'R') sortHuman('runs');
        else if (k === 'p' || k === 'P') sortHuman('pairs');
        else if ((k === 'f' || k === 'F') && canDiscardNow() && winList.length) finishHand();
        else if ((k === 'i' || k === 'I') && phase === 'play' && state.turn === 0 && canShowIndicator(state, 0)) {
          if (showIndicator(state, 0)) {
            uiSfx('ok');
            setTalk('You', 'Indicator shown! +1 point.', 2.6);
            updateHud();
          }
        }
      });
      if (opts.signal) {
        const onAbort = () => {
          if (!ended) finish({ won: false, score: scoreObj(), left: true });
        };
        if (opts.signal.aborted) {
          onAbort();
          return;
        }
        on(opts.signal, 'abort', onAbort);
      }
      names.forEach((_, s) => {
        if (s) setText(seatNames[s], `n${s}`, names[s]);
      });
      updateHud();
      setTalk('Table', pickLine(TALK.start), 4.6);
      rebuild();
      sfx('tea', { volume: 0.6 });
      beginDeal();
      raf = requestAnimationFrame(frame);
    });
  },
};
