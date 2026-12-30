/**
 * Tavla (Turkish backgammon) at the teahouse, against the man who always
 * seems to be sitting at that table.
 *
 * The top half of this file is the pure game: board, legal plays, hits, the
 * bar, bearing off, scoring (gammon "mars" counts double) and the AI. It has
 * no top-level imports, so Node can import and test it without a browser.
 *
 * Board: `state.pts[i]` is signed, positive = player 0 (you, ivory), negative
 * = player 1 (opponent, walnut). Player 0 moves 23 -> 0 and bears off past 0
 * from points 0..5; player 1 moves 0 -> 23 and bears off past 23 from 18..23.
 * Moves are `{ from, to, die }` with `from = -1` for the bar and `to = 24`
 * for bearing off.
 */

export const BAR = -1;
export const OFF = 24;
export const CHECKERS = 15;
export const DEFAULT_POINTS = 3;

/** Roll types, smallest die first. `w` is the share of the 36 outcomes: 1 or 2. */
export const ROLL_TYPES = [];
for (let a = 1; a <= 6; a++) {
  for (let b = a; b <= 6; b++) ROLL_TYPES.push({ a, b, w: a === b ? 1 : 2 });
}

const OTHER = (p) => 1 - p;
const SIGN = (p) => (p === 0 ? 1 : -1);
const DIR = (p) => (p === 0 ? -1 : 1);
const HOME_LO = (p) => (p === 0 ? 0 : 18);
const HOME_HI = (p) => (p === 0 ? 5 : 23);
const inHome = (p, i) => i >= HOME_LO(p) && i <= HOME_HI(p);

const clampDie = (v) => Math.max(1, Math.min(6, Math.floor(v)));

/** Two dice, sorted low to high, from a uniform generator (default Math.random). */
export function rollDice(rng = Math.random) {
  const a = clampDie(1 + rng() * 6);
  const b = clampDie(1 + rng() * 6);
  return a <= b ? [a, b] : [b, a];
}

/** Fresh board. Options: `{ points = 3, score = [0, 0], first = 0 }`. */
export function newGame(opts = {}) {
  const points = Math.max(1, Math.floor(Number(opts.points) || DEFAULT_POINTS));
  const pts = new Array(24).fill(0);
  pts[23] = 2;
  pts[12] = 5;
  pts[7] = 3;
  pts[5] = 5;
  pts[0] = -2;
  pts[11] = -5;
  pts[16] = -3;
  pts[18] = -5;
  const src = Array.isArray(opts.score) ? opts.score : [0, 0];
  const score = [Math.max(0, src[0] | 0), Math.max(0, src[1] | 0)];
  return {
    pts,
    bar: [0, 0],
    off: [0, 0],
    turn: opts.first === 1 ? 1 : 0,
    dice: [],
    points,
    score,
    over: false,
    winner: -1,
    gammon: false,
    matchOver: false,
    pointsWon: 0,
    moves: [],
    hits: 0,
  };
}

/** Same match score, empty board; `first` (0 or 1) rolls first. */
export function nextRound(state, first = 0) {
  return newGame({ points: state.points, score: state.score, first: first === 1 ? 1 : 0 });
}

/** A player's pip count (bar checkers count 25, finished checkers count 0). */
export function pips(state, player) {
  let sum = state.bar[player] * 25;
  const sign = SIGN(player);
  for (let i = 0; i < 24; i++) {
    const n = state.pts[i] * sign;
    if (n > 0) sum += n * (player === 0 ? i + 1 : 24 - i);
  }
  return sum;
}

function allHome(board, player) {
  if (board.bar[player] > 0) return false;
  const sign = SIGN(player);
  const lo = HOME_LO(player);
  const hi = HOME_HI(player);
  for (let i = 0; i < 24; i++) {
    if (board.pts[i] * sign > 0 && (i < lo || i > hi)) return false;
  }
  return true;
}

function noFurther(board, player, from) {
  const sign = SIGN(player);
  if (player === 0) {
    for (let j = from + 1; j <= 5; j++) if (board.pts[j] * sign > 0) return false;
  } else {
    for (let j = 18; j < from; j++) if (board.pts[j] * sign > 0) return false;
  }
  return true;
}

function singleMoves(board, player, die) {
  const out = [];
  const sign = SIGN(player);
  const dir = DIR(player);
  const open = (to) => board.pts[to] * sign >= -1;
  if (board.bar[player] > 0) {
    const to = player === 0 ? 24 - die : die - 1;
    if (open(to)) out.push({ from: BAR, to, die });
    return out;
  }
  for (let from = 0; from < 24; from++) {
    if (board.pts[from] * sign <= 0) continue;
    const to = from + dir * die;
    if (to >= 0 && to <= 23) {
      if (open(to)) out.push({ from, to, die });
      continue;
    }
    if (!allHome(board, player)) continue;
    const need = player === 0 ? from + 1 : 24 - from;
    if (die === need || (die > need && noFurther(board, player, from))) out.push({ from, to: OFF, die });
  }
  return out;
}

function step(board, player, mv) {
  const pts = board.pts.slice();
  const bar = board.bar.slice();
  const off = board.off.slice();
  const sign = SIGN(player);
  if (mv.from === BAR) bar[player] -= 1;
  else pts[mv.from] -= sign;
  let hit = 0;
  if (mv.to === OFF) {
    off[player] += 1;
  } else {
    if (pts[mv.to] * sign === -1) {
      pts[mv.to] = 0;
      bar[OTHER(player)] += 1;
      hit = 1;
    }
    pts[mv.to] += sign;
  }
  return { pts, bar, off, hit };
}

/** Apply just the listed moves for the player whose turn it is; does not pass the turn. */
export function applyMoves(state, moves = []) {
  const player = state.turn;
  let pts = state.pts.slice();
  let bar = state.bar.slice();
  let off = state.off.slice();
  let hits = 0;
  for (const mv of moves) {
    const nb = step({ pts, bar, off }, player, mv);
    pts = nb.pts;
    bar = nb.bar;
    off = nb.off;
    hits += nb.hit;
  }
  return { ...state, pts, bar, off, moves: moves.slice(), hits };
}

/**
 * Every legal play for the dice shown: all maximal uses of the dice, with the
 * forced-use rule applied (both dice if possible, else the larger one if only
 * one can be played, else the empty play). Each play is `{ moves, hits }`.
 */
export function legalPlays(state, dice, opts = {}) {
  const player = state.turn;
  const all = (dice || state.dice || []).slice(0, opts.expand === false ? 4 : 2);
  if (!all.length) return [{ moves: [], hits: 0 }];
  const d = all;
  const diceLeft = opts.expand !== false && all.length === 2 && all[0] === all[1] ? [all[0], all[0], all[0], all[0]] : all;
  const leaves = [];
  const seenStates = new Set();
  const walk = (b, left, moves, hits) => {
    const stateKey = `${b.pts.join(',')}|${b.bar.join(',')}|${b.off.join(',')}|${left.slice().sort().join('')}`;
    if (seenStates.has(stateKey)) return;
    seenStates.add(stateKey);
    let branched = false;
    const tried = new Set();
    for (let k = 0; k < left.length; k++) {
      const die = left[k];
      if (tried.has(die)) continue;
      tried.add(die);
      const rest = left.slice(0, k).concat(left.slice(k + 1));
      const list = singleMoves(b, player, die);
      for (let m = 0; m < list.length; m++) {
        branched = true;
        const nb = step(b, player, list[m]);
        moves.push(list[m]);
        walk(nb, rest, moves, hits + nb.hit);
        moves.pop();
      }
    }
    if (!branched) leaves.push({ moves: moves.slice(), hits, pts: b.pts, bar: b.bar, off: b.off });
  };
  walk({ pts: state.pts, bar: state.bar, off: state.off }, diceLeft, [], 0);
  let maxLen = 0;
  for (const l of leaves) if (l.moves.length > maxLen) maxLen = l.moves.length;
  if (maxLen === 0) return [{ moves: [], hits: 0 }];
  let cand = leaves.filter((l) => l.moves.length === maxLen);
  if (maxLen === 1 && d.length === 2 && d[0] !== d[1]) {
    const hi = Math.max(d[0], d[1]);
    const hiPlays = cand.filter((l) => l.moves[0].die === hi);
    if (hiPlays.length) cand = hiPlays;
  }
  const seen = new Set();
  const plays = [];
  for (const l of cand) {
    const key = `${l.pts.join(',')}|${l.bar.join(',')}|${l.off.join(',')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    plays.push({ moves: l.moves, hits: l.hits });
  }
  return plays;
}

/**
 * Apply a complete play for the player whose turn it is, clear the dice and
 * pass the turn. When the last checker comes off, the game ends: `over`,
 * `winner`, `gammon`, `pointsWon`, `score`, `matchOver` are filled in.
 */
export function applyPlay(state, play) {
  const player = state.turn;
  const board = { pts: state.pts, bar: state.bar, off: state.off };
  let pts = board.pts;
  let bar = board.bar;
  let off = board.off;
  let hits = 0;
  const moves = (play && play.moves) || [];
  for (const mv of moves) {
    const nb = step({ pts, bar, off }, player, mv);
    pts = nb.pts;
    bar = nb.bar;
    off = nb.off;
    hits += nb.hit;
  }
  const next = { ...state, pts, bar, off, dice: [], moves: moves.slice(), hits, over: false, gammon: false, matchOver: false, pointsWon: 0, winner: -1, turn: OTHER(player) };
  if (off[player] >= CHECKERS) {
    const opp = OTHER(player);
    const gammon = off[opp] === 0;
    const won = gammon ? 2 : 1;
    const score = state.score.slice();
    score[player] += won;
    next.over = true;
    next.winner = player;
    next.gammon = gammon;
    next.pointsWon = won;
    next.score = score;
    next.matchOver = score[player] >= state.points;
    next.turn = player;
  }
  return next;
}

/* ------------------------------------------------------------------ */
/* Evaluation and AI                                                   */
/* ------------------------------------------------------------------ */

/** Chance that `shooter` (the opponent) hits an opposing blot on `target` in one roll. */
export function shotProb(state, shooter, target) {
  const dir = DIR(shooter);
  const sign = SIGN(shooter);
  if (state.bar[shooter] > 0) {
    const entry = shooter === 0 ? 24 - target : target + 1;
    return entry >= 1 && entry <= 6 ? 11 / 36 : 0;
  }
  const own = (i) => i >= 0 && i < 24 && state.pts[i] * sign > 0;
  const free = (i) => state.pts[i] * sign >= 0;
  let hits = 0;
  for (const r of ROLL_TYPES) {
    let ok = own(target - dir * r.a) || own(target - dir * r.b);
    if (!ok) {
      const sum = r.a + r.b;
      const origin = target - dir * sum;
      if (own(origin)) {
        const midA = origin + dir * r.a;
        const midB = origin + dir * r.b;
        ok = (free(midA) && midA >= 0 && midA < 24) || (r.a !== r.b && free(midB) && midB >= 0 && midB < 24);
      }
    }
    if (ok) hits += r.w;
  }
  return hits / 36;
}

function blotLoss(owner, idx) {
  const dist = owner === 0 ? idx + 1 : 24 - idx;
  return 4 + 0.6 * (25 - dist);
}

/** Position value from `me`'s point of view (positive is good for `me`). */
export function evaluate(state, me) {
  if (state.off[me] >= CHECKERS) return 1e6;
  if (state.off[OTHER(me)] >= CHECKERS) return -1e6;
  const p0 = pips(state, 0);
  const p1 = pips(state, 1);
  let contact = state.bar[0] > 0 || state.bar[1] > 0;
  if (!contact) {
    let hi0 = -1;
    let lo1 = 24;
    for (let i = 0; i < 24; i++) {
      const n = state.pts[i];
      if (n > 0 && i > hi0) hi0 = i;
      if (n < 0 && i < lo1) lo1 = i;
    }
    contact = hi0 > lo1;
  }
  let e0;
  if (!contact) {
    e0 = (p1 - p0) * 1.0;
  } else {
    e0 = (p1 - p0) * 0.55 + (state.bar[1] - state.bar[0]) * 6;
    for (let i = 0; i < 24; i++) {
      const n = state.pts[i];
      if (n === 0) continue;
      const mine = n > 0;
      const cnt = mine ? n : -n;
      if (cnt >= 2) {
        let v = 2.6;
        if (mine) {
          if (i <= 5) v += 2.2 + (i === 0 ? 1.2 : 0);
          if (i >= 18) v += 5 + (i >= 22 ? 3 : 0);
          else if (i >= 12) v += 0.8;
        } else {
          if (i >= 18) v += 2.2 + (i === 23 ? 1.2 : 0);
          if (i <= 5) v += 5 + (i <= 1 ? 3 : 0);
          else if (i <= 11) v += 0.8;
        }
        e0 += mine ? v : -v;
        if (cnt >= 5) {
          const st = (cnt - 4) * 1.8 + (cnt >= 6 ? (cnt - 5) * 1.5 : 0);
          e0 += mine ? -st : st;
        }
      } else if (mine) {
        e0 -= shotProb(state, 1, i) * blotLoss(0, i);
      } else {
        e0 += shotProb(state, 0, i) * blotLoss(1, i);
      }
    }
    let run0 = 0;
    let run1 = 0;
    for (let i = 0; i < 24; i++) {
      const n = state.pts[i];
      run0 = n >= 2 ? run0 + 1 : 0;
      run1 = n <= -2 ? run1 + 1 : 0;
      if (run0 >= 3) e0 += 1.6;
      if (run1 >= 3) e0 -= 1.6;
    }
  }
  return me === 0 ? e0 : -e0;
}

function resolveLevel(opts) {
  const o = typeof opts === 'number' ? { level: opts } : opts || {};
  let lv = o.level;
  if (lv === undefined) lv = o.strength;
  if (lv === undefined && o.difficulty !== undefined) {
    const d = Number(o.difficulty);
    lv = d <= 0.6 ? 0 : d <= 1.4 ? 1 : 2;
  }
  if (typeof lv === 'string') {
    const s = lv.toLowerCase();
    lv = s[0] === 'e' ? 0 : s[0] === 'm' ? 1 : 2;
  }
  lv = Number(lv);
  return Number.isFinite(lv) ? Math.max(0, Math.min(3, lv)) : 1;
}

function expectReply(state, me, deadline = Infinity) {
  let total = 0;
  for (const r of ROLL_TYPES) {
    if (Date.now() > deadline) return -Infinity;
    const plays = legalPlays(state, [r.a, r.b]);
    let worst;
    if (plays.length === 1 && plays[0].moves.length === 0) {
      worst = evaluate(state, me);
    } else {
      worst = Infinity;
      for (const p of plays) {
        const after = applyPlay(state, p);
        const v = after.over ? (after.winner === me ? 1e6 : -1e6) : evaluate(after, me);
        if (v < worst) worst = v;
      }
    }
    total += worst * r.w;
  }
  return total / 36;
}

/**
 * Pick a legal play for `state.turn` with `dice`.
 * `opts.level`: 0 easy (random), 1 medium (one-ply with noise), 2 strong
 * (two-ply expectimax over all 21 opponent rolls; 3 searches a wider set).
 * `opts.difficulty` and `opts.strength` are accepted as aliases, and an object
 * `opts.rng` replaces Math.random.
 */
export function chooseMove(state, dice, opts = {}) {
  const level = resolveLevel(opts);
  const rng = (typeof opts === 'object' && opts && opts.rng) || Math.random;
  const plays = legalPlays(state, dice);
  if (!plays.length) return { moves: [], hits: 0 };
  if (plays.length === 1) return plays[0];
  const me = state.turn;
  if (level <= 0) return plays[Math.min(plays.length - 1, Math.floor(rng() * plays.length))];
  const scored = plays.map((p) => {
    const next = applyPlay(state, p);
    const val = next.over ? (next.winner === me ? 1e6 : -1e6) : evaluate(next, me);
    return { p, val };
  });
  scored.sort((a, b) => b.val - a.val);
  if (level === 1) {
    if (rng() < 0.18) return plays[Math.min(plays.length - 1, Math.floor(rng() * plays.length))];
    let best = scored[0];
    let bestV = -Infinity;
    for (const s of scored) {
      const v = s.val + (rng() - 0.5) * 3.2;
      if (v > bestV) {
        bestV = v;
        best = s;
      }
    }
    return best.p;
  }
  const top = scored.slice(0, level >= 3 ? 16 : 10);
  let best = top[0].p;
  let bestV = -Infinity;
  const started = Date.now();
  for (const s of top) {
    if (bestV > -Infinity && Date.now() - started > 85) break;
    const next = applyPlay(state, s.p);
    const v = next.over ? (next.winner === me ? 1e6 : -1e6) : expectReply(next, me, started + 105);
    if (v > bestV) {
      bestV = v;
      best = s.p;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Dice calls and table talk                                           */
/* ------------------------------------------------------------------ */

/** The 21 classic Persian-Turkish dice calls, keyed low die first. */
export const DICE_CALLS = {
  '1-1': 'Hep yek',
  '1-2': 'Yek dü',
  '1-3': 'Yek se',
  '1-4': 'Yek çahar',
  '1-5': 'Yek penç',
  '1-6': 'Yek şeş',
  '2-2': 'Dü bara',
  '2-3': 'Dü se',
  '2-4': 'Dü çahar',
  '2-5': 'Dü penç',
  '2-6': 'Dü şeş',
  '3-3': 'Se se',
  '3-4': 'Se çahar',
  '3-5': 'Penc ü se',
  '3-6': 'Şeş ü se',
  '4-4': 'Çahar çahar',
  '4-5': 'Penc ü çahar',
  '4-6': 'Şeş ü çahar',
  '5-5': 'Penç penç',
  '5-6': 'Şeş beş',
  '6-6': 'Dü şeş',
};

export function diceCall(dice) {
  const a = Math.min(dice[0], dice[1]);
  const b = Math.max(dice[0], dice[1]);
  return DICE_CALLS[`${a}-${b}`] || '';
}

const TALK = {
  doubles: [
    'Twice the trouble, and you still looked pleased.',
    'Four of them. I counted twice, more than you did.',
    'The dice are showing off. So should I.',
    'A double. Somewhere a tea glass just rattled.',
    'Four moves. Take your time; the tea is still hot.',
  ],
  high: [
    'Even the table felt that one.',
    'Big dice, small mercy.',
    'I ordered these dice myself. You are welcome.',
    'The tea is barely cool and you are already in trouble.',
    'I would offer sympathy, but I only have sugar.',
    'Even the building chat group heard that roll.',
  ],
  low: [
    'Small dice. Very diplomatic of them.',
    'One step at a time, as the simit seller says.',
    'Not much of a gift, but it is the thought that counts.',
    'The dice have clearly not had their tea yet.',
    'Tiny numbers. Huge opportunities for me.',
  ],
  hit: [
    'Straight to the bar for a little rest.',
    'Sorry about that. Not very sorry.',
    'I will keep his seat warm on the bar.',
    'That one can walk back in on his own.',
  ],
  hitBack: [
    'Ah. Rude.',
    'A bold choice. I respect the nerve.',
    'The bar is getting crowded today.',
    'You will pay for that in tea, my friend.',
  ],
  bar: [
    'Come out, come out. The board is lovely this time of year.',
    'No rush. The bar has a nice view of my home board.',
    'Take your time. I will drink your tea.',
  ],
  bear: [
    'One more off. Do not make a habit of it.',
    'Off the board, into the tray, out of my worries.',
    'Goodbye, little soldier. Send a postcard.',
  ],
  noMove: [
    'No move? I would say sorry, but I would be lying.',
    'The dice say no. I am just the messenger.',
    'Stuck. Have a sip of tea; it will not help.',
    'Nothing to play. We have all had days like this.',
  ],
  tea: [
    'Your çay is getting cold. That is the real crime here.',
    'Another glass? It helps with the losing, apparently.',
    'Careful, the glass is hot. The board is hotter.',
    'Contactless or cash — the çay still costs more than last spring.',
    'Do not make me put a QR code on the tavla board.',
  ],
  win: [
    'The table is yours. The tea bill is still yours too.',
    'Well played. I demand a rematch and a fresh glass.',
  ],
  lose: [
    'Read them and weep. Then buy me a çay.',
    'That is how it is done. Watch and learn, then pour the tea.',
  ],
  gammonWin: [
    'Mars! Double points. I shall never hear the end of this.',
  ],
  gammonLose: [
    'Mars. Double points. Go on, say it, I know you want to.',
  ],
  start: [
    'Pull up a chair. The dice are warm and so is the tea.',
    'Tavla and çay. Everything else can wait.',
    'Sit, sit. My luck is feeling generous today. To me, obviously.',
    'The gaming lounge next door is humming, so let us keep our rhythm.',
  ],
};

const pickFrom = (arr, rng = Math.random) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];

function rollRemark(dice, rng = Math.random) {
  if (dice[0] === dice[1]) return pickFrom(TALK.doubles, rng);
  if (dice[0] + dice[1] >= 8) return pickFrom(TALK.high, rng);
  return pickFrom(TALK.low, rng);
}

/* ------------------------------------------------------------------ */
/* Canvas look: geometry and cached art                                */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const mix = (a, b, t) => a + (b - a) * t;

function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Board field bounds in board coordinates (u left-right, v far-near). */
const PU0 = 0.056;
const PU1 = 0.944;
const PV0 = 0.085;
const PV1 = 0.915;
const COLW = (PU1 - PU0) / 12;

function computeLayout(w, h) {
  // A phone held sideways: the board takes the height, dice, tea and buttons stand to its right.
  const flat = h < 480 && w > h * 1.3;
  const wide = w >= 820 && w / h > 1.05;
  const short = h < 520;
  const topPad = wide ? 92 : 82;
  const bottomPad = short ? 66 : 86;
  const maxBoardH = Math.max(110, h - topPad - bottomPad - (wide ? 150 : 140));
  let bw = Math.min(w - (wide ? 40 : 60), 1180);
  if (wide) bw = Math.min(bw, w * 0.66);
  if (bw * 0.48 > maxBoardH) bw = Math.max(220, maxBoardH / 0.48);
  if (flat) bw = Math.min((h - 88) / 0.48, (w - 24) / 1.28);
  const bh = bw * 0.48;
  const cx = flat ? 12 + bw / 2 : w / 2;
  let by;
  if (wide) {
    by = topPad + Math.max(4, (h - topPad - bottomPad - 150 - bh) * 0.32);
    by = Math.min(by, h - bottomPad - bh - 118);
  } else {
    by = topPad + (short ? 8 : 20);
    by = Math.min(by, h - bottomPad - bh - 120);
  }
  by = flat ? 76 + (h - 88 - bh) / 2 : Math.max(topPad - 6, by);
  const boardBottom = by + bh;
  const nearHalf = bw / 2;
  const farHalf = nearHalf * 0.94;
  const R = COLW * bw * 0.5 * 0.86;
  const side = w - 14 - (cx + nearHalf + R * 2.9);
  const diceSize = Math.max(26, Math.min(56, bw * 0.105, w * 0.075, flat ? side * 0.36 : 56));
  let diceX = cx;
  let diceY = Math.min(h - bottomPad - diceSize * 2.1, boardBottom + (wide ? 104 : 108));
  let teaX = wide ? Math.min(w - 62, cx + nearHalf + 82) : Math.min(w - 54, cx + nearHalf - 34);
  let teaY = wide ? Math.min(h - bottomPad - 110, boardBottom - bh * 0.06) : Math.min(h - bottomPad - 108, boardBottom + 184);
  let teaS = Math.max(30, Math.min(74, bw * 0.105));
  if (flat) {
    diceX = teaX = w - 14 - side / 2;
    diceY = by + bh * 0.52;
    teaY = by + bh * 0.24;
    teaS = 30;
  } else if (short && wide) {
    diceX = Math.min(w - 96, cx + nearHalf + 90);
    diceY = by + bh * 0.56;
  }
  const L = {
    w, h, wide, short, cx, by, bh, bw, nearHalf, farHalf, R, boardBottom, diceX, diceY, diceSize, teaX, teaY, teaS,
    x(u, v) {
      return cx + (u - 0.5) * 2 * mix(farHalf, nearHalf, v);
    },
    y(u, v) {
      return by + v * bh;
    },
  };
  L.offX = Math.min(w - R - 5, cx + nearHalf + R * 1.75);
  L.offY0 = boardBottom - R * 1.1;
  L.offY1 = by + R * 1.1;
  return L;
}

/** Point index at board column/row; row 0 is far (top). */
function pointAt(col, row) {
  if (col === 6) return BAR;
  if (row === 0) return 12 + (col > 6 ? col - 1 : col);
  return 11 - (col > 6 ? col - 1 : col);
}

/** Board cell (col 0..12, row 0 top / 1 bottom) for a point index, or the bar. */
function cellOf(index) {
  if (index === BAR) return { col: 6, row: 1 };
  if (index >= 12) return { col: index > 17 ? index - 11 : index - 12, row: 0 };
  return { col: index > 5 ? 11 - index : 12 - index, row: 1 };
}

/** Board u of a point's centre line. */
function pointU(index) {
  if (index === BAR) return 0.5;
  const cell = cellOf(index);
  return PU0 + (cell.col > 6 ? cell.col - 0.5 : cell.col + 0.5) * COLW;
}

/** Screen position of a point's centre line at board v. */
function uvOf(L, index, v) {
  const u = pointU(index);
  return { x: L.x(u, v), y: L.y(u, v), cell: cellOf(index) };
}

/** Point index under a screen position, `null` outside the field, BAR on the bar strip. */
function hitPoint(L, px, py) {
  const v = (py - L.by) / L.bh;
  if (v < PV0 - 0.03 || v > PV1 + 0.03) return null;
  const halfW = mix(L.farHalf, L.nearHalf, clamp01(v));
  const u = (px - L.cx) / (2 * halfW) + 0.5;
  if (u < PU0 - 0.01 || u > PU1 + 0.01) return null;
  const barHalf = COLW * 0.26;
  if (Math.abs(u - 0.5) < barHalf) return BAR;
  const phys = Math.max(0, Math.min(11, Math.floor((u - PU0) / COLW)));
  const cursorCol = phys < 6 ? phys : phys + 1;
  return pointAt(cursorCol, v < 0.5 ? 0 : 1);
}

function quadPath(c, L, u0, v0, u1, v1) {
  c.beginPath();
  c.moveTo(L.x(u0, v0), L.y(u0, v0));
  c.lineTo(L.x(u1, v0), L.y(u1, v0));
  c.lineTo(L.x(u1, v1), L.y(u1, v1));
  c.lineTo(L.x(u0, v1), L.y(u0, v1));
  c.closePath();
}

function paintRoom(c, L, rng) {
  const { w, h } = L;
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#1b110b');
  g.addColorStop(0.42, '#40261a');
  g.addColorStop(0.75, '#2c1a11');
  g.addColorStop(1, '#170e0a');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  // panelled wall behind the table
  for (let i = 0; i < 9; i++) {
    const x = (i / 9) * w;
    c.fillStyle = i % 2 ? 'rgba(255, 205, 140, 0.03)' : 'rgba(0, 0, 0, 0.09)';
    c.fillRect(x, 0, w / 9, h * 0.55);
    c.fillStyle = 'rgba(18, 10, 6, 0.5)';
    c.fillRect(x - 1.5, 0, 3, h * 0.55);
  }
  // hanging lamps and their warm halos
  const lamps = [
    [w * 0.16, h * 0.08, 0.36],
    [w * 0.84, h * 0.06, 0.3],
    [w * 0.5, h * 0.02, 0.22],
  ];
  for (const [lx, ly, s] of lamps) {
    const halo = c.createRadialGradient(lx, ly, 0, lx, ly, Math.max(w, h) * s);
    halo.addColorStop(0, 'rgba(255, 196, 110, 0.5)');
    halo.addColorStop(0.32, 'rgba(255, 160, 70, 0.16)');
    halo.addColorStop(1, 'rgba(255, 140, 50, 0)');
    c.fillStyle = halo;
    c.fillRect(0, 0, w, h);
    const rad = Math.max(16, L.bw * 0.035);
    const shade = c.createLinearGradient(lx - rad, ly - rad, lx + rad, ly + rad);
    shade.addColorStop(0, '#c98a3e');
    shade.addColorStop(0.5, '#8a4f1f');
    shade.addColorStop(1, '#3d1f0c');
    c.fillStyle = shade;
    c.beginPath();
    c.moveTo(lx - rad * 0.55, ly - rad * 1.1);
    c.lineTo(lx + rad * 0.55, ly - rad * 1.1);
    c.lineTo(lx + rad, ly + rad * 0.35);
    c.lineTo(lx - rad, ly + rad * 0.35);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(255, 232, 170, 0.85)';
    c.beginPath();
    c.ellipse(lx, ly + rad * 0.36, rad * 0.82, rad * 0.16, 0, 0, TAU);
    c.fill();
  }
  // soft tea-house clutter in the background
  for (let i = 0; i < 26; i++) {
    const bx = rng() * w;
    const by = rng() * h * 0.42;
    const br = (0.004 + rng() * 0.012) * Math.max(w, h);
    const bokeh = c.createRadialGradient(bx, by, 0, bx, by, br);
    bokeh.addColorStop(0, `rgba(255, 206, 130, ${0.05 + rng() * 0.09})`);
    bokeh.addColorStop(1, 'rgba(255, 190, 110, 0)');
    c.fillStyle = bokeh;
    c.fillRect(bx - br, by - br, br * 2, br * 2);
  }
}

function paintTable(c, L, rng) {
  const { w, h, cx, by, bh } = L;
  const rx = Math.max(w * 0.9, L.nearHalf * 1.75 + 60);
  const ry = Math.max(bh * 1.15, h * 0.42);
  const cy = by - bh * 0.24 + ry;
  const top = cy - ry;
  // shadow where the slab meets the room
  const under = c.createRadialGradient(cx, cy - ry * 0.2, ry * 0.4, cx, cy, ry * 1.05);
  under.addColorStop(0, 'rgba(0, 0, 0, 0.36)');
  under.addColorStop(1, 'rgba(0, 0, 0, 0)');
  c.fillStyle = under;
  c.beginPath();
  c.ellipse(cx, cy + ry * 0.04, rx * 1.02, ry * 1.02, 0, 0, TAU);
  c.fill();
  const marble = c.createRadialGradient(cx - rx * 0.28, cy - ry * 0.72, rx * 0.1, cx, cy, rx * 1.1);
  marble.addColorStop(0, '#f6efe2');
  marble.addColorStop(0.34, '#e4dac9');
  marble.addColorStop(0.68, '#c9beac');
  marble.addColorStop(1, '#8d8373');
  c.save();
  c.beginPath();
  c.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  c.clip();
  c.fillStyle = marble;
  c.fillRect(0, top, w, h - top);
  // marble veins
  for (let i = 0; i < 34; i++) {
    const x0 = cx - rx + rng() * rx * 2;
    const y0 = top + rng() * ry * 1.3;
    const len = (0.1 + rng() * 0.3) * rx;
    const ang = (rng() - 0.5) * 0.9 + 0.25;
    const dark = rng() < 0.6;
    c.strokeStyle = dark ? `rgba(92, 84, 74, ${0.05 + rng() * 0.12})` : `rgba(255, 250, 240, ${0.08 + rng() * 0.14})`;
    c.lineWidth = 0.5 + rng() * 2.2;
    c.beginPath();
    c.moveTo(x0, y0);
    c.bezierCurveTo(
      x0 + Math.cos(ang) * len * 0.35 + (rng() - 0.5) * 40,
      y0 + Math.sin(ang) * len * 0.35 + (rng() - 0.5) * 18,
      x0 + Math.cos(ang) * len * 0.7 + (rng() - 0.5) * 50,
      y0 + Math.sin(ang) * len * 0.7 + (rng() - 0.5) * 18,
      x0 + Math.cos(ang) * len,
      y0 + Math.sin(ang) * len,
    );
    c.stroke();
  }
  for (let i = 0; i < 18; i++) {
    const x0 = cx - rx + rng() * rx * 2;
    const y0 = top + rng() * ry * 1.2;
    c.strokeStyle = `rgba(170, 150, 120, ${0.04 + rng() * 0.06})`;
    c.lineWidth = 0.6 + rng() * 1.4;
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo(x0 + 60 + rng() * 90, y0 - 30 - rng() * 40, x0 + 180 + rng() * 160, y0 + 10 + rng() * 40);
    c.stroke();
  }
  // warm pool of light from above
  const pool = c.createRadialGradient(cx - rx * 0.16, cy - ry * 0.3, 0, cx - rx * 0.16, cy - ry * 0.3, rx * 0.75);
  pool.addColorStop(0, 'rgba(255, 238, 200, 0.34)');
  pool.addColorStop(0.5, 'rgba(255, 220, 170, 0.08)');
  pool.addColorStop(1, 'rgba(255, 210, 150, 0)');
  c.fillStyle = pool;
  c.fillRect(0, top, w, h - top);
  c.restore();
  // polished rim of the slab
  c.strokeStyle = 'rgba(255, 248, 232, 0.35)';
  c.lineWidth = 2;
  c.beginPath();
  c.ellipse(cx, cy, rx - 1, ry - 1, 0, Math.PI * 1.08, Math.PI * 1.92);
  c.stroke();
  c.strokeStyle = 'rgba(60, 48, 36, 0.35)';
  c.lineWidth = 3;
  c.beginPath();
  c.ellipse(cx, cy, rx - 1, ry - 1, 0, 0.08 * Math.PI, 0.92 * Math.PI);
  c.stroke();
}

function grainLines(c, L, u0, v0, u1, v1, count, rng, dust) {
  for (let i = 0; i < count; i++) {
    const baseV = mix(v0, v1, (i + rng()) / count);
    const amp = (0.002 + rng() * 0.006) * (rng() < 0.5 ? -1 : 1);
    const bright = rng() < 0.35;
    c.strokeStyle = bright ? `rgba(214, 150, 90, ${0.04 + rng() * 0.09})` : `rgba(22, 9, 4, ${0.1 + rng() * 0.22})`;
    c.lineWidth = 0.5 + rng() * 1.6;
    c.beginPath();
    const steps = 7;
    for (let s = 0; s <= steps; s++) {
      const u = mix(u0, u1, s / steps);
      const v = baseV + Math.sin((s / steps) * Math.PI * (1 + rng())) * amp + (rng() - 0.5) * amp;
      if (s === 0) c.moveTo(L.x(u, v), L.y(u, v));
      else c.lineTo(L.x(u, v), L.y(u, v));
    }
    c.stroke();
  }
  if (dust) {
    for (let i = 0; i < 70; i++) {
      const u = mix(u0, u1, rng());
      const v = mix(v0, v1, rng());
      c.fillStyle = `rgba(255, 214, 160, ${0.04 + rng() * 0.1})`;
      c.fillRect(L.x(u, v), L.y(u, v), 1.3, 1.3);
    }
  }
}

function pearl(c, x, y, r) {
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, 'rgba(255, 253, 245, 0.98)');
  g.addColorStop(0.55, 'rgba(236, 220, 198, 0.85)');
  g.addColorStop(1, 'rgba(150, 128, 104, 0.55)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}

function paintBoard(c, L, rng) {
  const { cx, by, bh, bw, nearHalf } = L;
  const bottom = by + bh;
  // soft shadow under the wooden set
  const sh = c.createRadialGradient(cx, bottom - bh * 0.05, bw * 0.08, cx, bottom + bh * 0.06, bw * 0.62);
  sh.addColorStop(0, 'rgba(20, 10, 5, 0.55)');
  sh.addColorStop(0.75, 'rgba(20, 10, 5, 0.3)');
  sh.addColorStop(1, 'rgba(20, 10, 5, 0)');
  c.fillStyle = sh;
  c.beginPath();
  c.ellipse(cx, bottom + bh * 0.06, bw * 0.6, bh * 0.36, 0, 0, TAU);
  c.fill();
  // the board's front edge (thickness)
  c.fillStyle = '#1c0d07';
  c.beginPath();
  c.moveTo(L.x(0.012, 1), bottom + bh * 0.035);
  c.lineTo(L.x(0.988, 1), bottom + bh * 0.035);
  c.lineTo(L.x(0.988, 1), bottom - 1);
  c.lineTo(L.x(0.012, 1), bottom - 1);
  c.closePath();
  c.fill();
  const edge = c.createLinearGradient(0, bottom, 0, bottom + bh * 0.04);
  edge.addColorStop(0, 'rgba(120, 68, 34, 0.9)');
  edge.addColorStop(1, 'rgba(20, 8, 4, 0.95)');
  c.fillStyle = edge;
  c.fillRect(cx - nearHalf * 0.975, bottom - 1, nearHalf * 1.95, bh * 0.036);
  // outer walnut frame
  c.save();
  quadPath(c, L, 0, 0, 1, 1);
  const frame = c.createLinearGradient(L.x(0, 0), L.y(0, 0), L.x(1, 1), L.y(1, 1));
  frame.addColorStop(0, '#3a1c0f');
  frame.addColorStop(0.28, '#5e3119');
  frame.addColorStop(0.55, '#7a4423');
  frame.addColorStop(0.8, '#4c2613');
  frame.addColorStop(1, '#2a130a');
  c.fillStyle = frame;
  c.fill();
  c.clip();
  grainLines(c, L, -0.02, 0, 1.02, 1, 64, rng, true);
  // warm sheen along the top-left of the frame
  const sheen = c.createLinearGradient(L.x(0, 0), L.y(0, 0), L.x(0.7, 0.9), L.y(0.7, 0.9));
  sheen.addColorStop(0, 'rgba(255, 215, 160, 0.2)');
  sheen.addColorStop(0.3, 'rgba(255, 200, 140, 0.03)');
  sheen.addColorStop(1, 'rgba(0, 0, 0, 0.25)');
  c.fillStyle = sheen;
  c.fillRect(0, 0, L.w, L.h);
  c.restore();
  // frame bevel lines
  c.save();
  c.lineWidth = 1.5;
  c.strokeStyle = 'rgba(255, 220, 170, 0.35)';
  quadPath(c, L, 0.012, 0.02, 0.988, 0.98);
  c.stroke();
  c.strokeStyle = 'rgba(14, 6, 3, 0.7)';
  quadPath(c, L, 0.998, 1.002, 0.002, 1.002);
  c.stroke();
  c.strokeStyle = 'rgba(245, 214, 160, 0.75)';
  c.lineWidth = 1.4;
  quadPath(c, L, 0.034, 0.052, 0.966, 0.948);
  c.stroke();
  c.strokeStyle = 'rgba(30, 14, 7, 0.75)';
  c.lineWidth = 1;
  quadPath(c, L, 0.04, 0.06, 0.96, 0.94);
  c.stroke();
  c.restore();
  // marquetry border band with pearl dots
  c.save();
  quadPath(c, L, 0.043, 0.064, 0.957, 0.936);
  c.clip();
  const band = c.createLinearGradient(0, by, 0, bottom);
  band.addColorStop(0, '#2a1309');
  band.addColorStop(0.5, '#43210f');
  band.addColorStop(1, '#241008');
  c.fillStyle = band;
  c.fillRect(0, by, L.w, bh);
  c.restore();
  c.save();
  c.strokeStyle = 'rgba(232, 198, 140, 0.8)';
  c.lineWidth = 1;
  quadPath(c, L, 0.043, 0.064, 0.957, 0.936);
  c.stroke();
  c.strokeStyle = 'rgba(0, 0, 0, 0.55)';
  quadPath(c, L, 0.04, 0.06, 0.96, 0.94);
  c.stroke();
  for (const [u, v] of [[0.03, 0.028], [0.97, 0.028], [0.03, 0.972], [0.97, 0.972], [0.5, 0.028], [0.5, 0.972], [0.03, 0.5], [0.97, 0.5]]) {
    pearl(c, L.x(u, v), L.y(u, v), Math.max(2.2, L.R * 0.24));
  }
  c.restore();
  // honey-coloured playing field
  c.save();
  quadPath(c, L, PU0, PV0, PU1, PV1);
  c.clip();
  const field = c.createLinearGradient(L.x(0.1, 0), by, L.x(0.9, 1), bottom);
  field.addColorStop(0, '#d8a35f');
  field.addColorStop(0.35, '#e7bc7d');
  field.addColorStop(0.7, '#cf9652');
  field.addColorStop(1, '#b47a3d');
  c.fillStyle = field;
  c.fillRect(0, by, L.w, bh);
  grainLines(c, L, PU0, PV0, PU1, PV1, 46, rng, true);
  const fieldShade = c.createLinearGradient(0, by, 0, bottom);
  fieldShade.addColorStop(0, 'rgba(255, 240, 200, 0.16)');
  fieldShade.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
  fieldShade.addColorStop(1, 'rgba(30, 12, 4, 0.24)');
  c.fillStyle = fieldShade;
  c.fillRect(0, by, L.w, bh);
  c.restore();
  // points: inlaid maple and walnut triangles
  const grid = new Array(24).fill(0);
  drawPoints(c, L, grid);
  // the bar
  c.save();
  const barHalf = COLW * 0.24;
  quadPath(c, L, 0.5 - barHalf, PV0 - 0.018, 0.5 + barHalf, PV1 + 0.018);
  const barG = c.createLinearGradient(L.x(0.5 - barHalf, 0), by, L.x(0.5 + barHalf, 0), bottom);
  barG.addColorStop(0, '#34190c');
  barG.addColorStop(0.45, '#5b2e16');
  barG.addColorStop(1, '#291208');
  c.fillStyle = barG;
  c.fill();
  c.clip();
  grainLines(c, L, 0.5 - barHalf, PV0, 0.5 + barHalf, PV1, 16, rng, true);
  c.restore();
  c.strokeStyle = 'rgba(240, 208, 150, 0.55)';
  c.lineWidth = 1;
  quadPath(c, L, 0.5 - barHalf, PV0 - 0.018, 0.5 + barHalf, PV1 + 0.018);
  c.stroke();
  c.strokeStyle = 'rgba(15, 7, 3, 0.7)';
  quadPath(c, L, 0.5 - barHalf - 0.004, PV0 - 0.022, 0.5 - barHalf - 0.004, PV1 + 0.022);
  c.stroke();
  // pearl diamonds down the bar and a small tulip inlay
  for (const v of [0.16, 0.5, 0.84]) {
    const px = L.x(0.5, v);
    const py = L.y(0.5, v);
    const r = Math.max(2.6, L.R * 0.3);
    c.save();
    c.translate(px, py);
    c.rotate(Math.PI / 4);
    pearl(c, 0, 0, r);
    c.restore();
  }
  c.save();
  const tx = L.x(0.5, 0.5);
  const ty = L.y(0.5, 0.5) - L.R * 0.15;
  const ts = Math.max(4, L.R * 0.42);
  c.fillStyle = 'rgba(244, 224, 186, 0.9)';
  c.beginPath();
  c.moveTo(tx, ty - ts * 2.2);
  c.bezierCurveTo(tx + ts * 1.2, ty - ts * 1.2, tx + ts * 1.1, ty - ts * 0.2, tx, ty + ts * 0.2);
  c.bezierCurveTo(tx - ts * 1.1, ty - ts * 0.2, tx - ts * 1.2, ty - ts * 1.2, tx, ty - ts * 2.2);
  c.fill();
  c.fillStyle = 'rgba(214, 168, 96, 0.9)';
  c.beginPath();
  c.ellipse(tx - ts * 0.7, ty + ts * 0.9, ts * 0.62, ts * 0.28, -0.6, 0, TAU);
  c.ellipse(tx + ts * 0.7, ty + ts * 0.9, ts * 0.62, ts * 0.28, 0.6, 0, TAU);
  c.fill();
  c.restore();
}

function drawPoints(c, L, grid) {
  for (let col = 0; col < 12; col++) {
    const u0 = PU0 + col * COLW + COLW * 0.07;
    const u1 = PU0 + (col + 1) * COLW - COLW * 0.07;
    const light = col % 2 === 0;
    for (let row = 0; row < 2; row++) {
      const baseV = row === 0 ? PV0 : PV1;
      const tipV = row === 0 ? 0.492 : 0.508;
      c.beginPath();
      c.moveTo(L.x(u0, baseV), L.y(u0, baseV));
      c.lineTo(L.x(u1, baseV), L.y(u1, baseV));
      c.lineTo(L.x((u0 + u1) / 2, tipV), L.y((u0 + u1) / 2, tipV));
      c.closePath();
      const g = c.createLinearGradient(0, L.y(0.5, baseV), 0, L.y(0.5, tipV));
      if (light) {
        g.addColorStop(0, '#f4e6c6');
        g.addColorStop(0.55, '#e6d0a6');
        g.addColorStop(1, '#c9ad7d');
      } else {
        g.addColorStop(0, '#6b3a1e');
        g.addColorStop(0.55, '#4f2915');
        g.addColorStop(1, '#34190c');
      }
      c.fillStyle = g;
      c.fill();
      c.strokeStyle = light ? 'rgba(120, 86, 44, 0.35)' : 'rgba(20, 9, 4, 0.55)';
      c.lineWidth = 0.8;
      c.stroke();
      // thin inlay highlight on one edge
      c.strokeStyle = light ? 'rgba(255, 250, 232, 0.5)' : 'rgba(226, 172, 108, 0.3)';
      c.lineWidth = 0.9;
      c.beginPath();
      const edgeU = col % 2 === 0 ? u0 + COLW * 0.05 : u1 - COLW * 0.05;
      c.moveTo(L.x(edgeU, baseV + (row === 0 ? 0.008 : -0.008)), L.y(edgeU, baseV + (row === 0 ? 0.008 : -0.008)));
      c.lineTo(L.x((u0 + u1) / 2, tipV), L.y((u0 + u1) / 2, tipV));
      c.stroke();
    }
  }
  if (grid && grid.length) {
    // optional marker overlay (kept for the pulse layer)
    return;
  }
}

function paintTea(c, L, rng) {
  const x = L.teaX;
  const y = L.teaY;
  const s = L.teaS;
  // shadow on marble
  const sh = c.createRadialGradient(x + s * 0.25, y + s * 0.16, 0, x + s * 0.25, y + s * 0.16, s * 1.9);
  sh.addColorStop(0, 'rgba(30, 18, 8, 0.42)');
  sh.addColorStop(1, 'rgba(30, 18, 8, 0)');
  c.fillStyle = sh;
  c.beginPath();
  c.ellipse(x + s * 0.25, y + s * 0.16, s * 1.9, s * 0.9, 0, 0, TAU);
  c.fill();
  // saucer
  const sau = c.createLinearGradient(x - s * 1.4, y - s * 0.3, x + s * 1.4, y + s * 0.4);
  sau.addColorStop(0, '#fffaf1');
  sau.addColorStop(0.5, '#efe6d6');
  sau.addColorStop(1, '#c9bca8');
  c.fillStyle = sau;
  c.beginPath();
  c.ellipse(x, y, s * 1.42, s * 0.42, 0, 0, TAU);
  c.fill();
  c.strokeStyle = 'rgba(196, 150, 74, 0.85)';
  c.lineWidth = Math.max(1, s * 0.035);
  c.beginPath();
  c.ellipse(x, y, s * 1.34, s * 0.39, 0, 0, TAU);
  c.stroke();
  c.strokeStyle = 'rgba(120, 96, 66, 0.35)';
  c.lineWidth = Math.max(1, s * 0.05);
  c.beginPath();
  c.ellipse(x, y + s * 0.03, s * 0.86, s * 0.24, 0, 0, TAU);
  c.stroke();
  // warm tea light on the saucer
  const glow = c.createRadialGradient(x, y, 0, x, y, s * 1.1);
  glow.addColorStop(0, 'rgba(255, 150, 50, 0.45)');
  glow.addColorStop(1, 'rgba(255, 130, 40, 0)');
  c.fillStyle = glow;
  c.beginPath();
  c.ellipse(x, y, s * 1.1, s * 0.34, 0, 0, TAU);
  c.fill();
  // tulip glass
  c.save();
  c.translate(x, y);
  const path = () => {
    c.beginPath();
    c.moveTo(-s * 0.2, -s * 0.06);
    c.bezierCurveTo(-s * 0.62, -s * 0.5, -s * 0.66, -s * 0.98, -s * 0.34, -s * 1.24);
    c.bezierCurveTo(-s * 0.56, -s * 1.48, -s * 0.68, -s * 1.78, -s * 0.62, -s * 2.02);
    c.lineTo(s * 0.62, -s * 2.02);
    c.bezierCurveTo(s * 0.68, -s * 1.78, s * 0.56, -s * 1.48, s * 0.34, -s * 1.24);
    c.bezierCurveTo(s * 0.66, -s * 0.98, s * 0.62, -s * 0.5, s * 0.2, -s * 0.06);
    c.closePath();
  };
  c.save();
  path();
  c.clip();
  const glass = c.createLinearGradient(-s * 0.6, 0, s * 0.6, 0);
  glass.addColorStop(0, 'rgba(255, 238, 205, 0.5)');
  glass.addColorStop(0.35, 'rgba(255, 210, 150, 0.28)');
  glass.addColorStop(0.7, 'rgba(210, 110, 40, 0.3)');
  glass.addColorStop(1, 'rgba(255, 236, 200, 0.6)');
  c.fillStyle = glass;
  c.fillRect(-s, -s * 2.2, s * 2, s * 2.2);
  const tea = c.createLinearGradient(0, -s * 1.92, 0, -s * 0.06);
  tea.addColorStop(0, '#ff9c3c');
  tea.addColorStop(0.35, '#e0661d');
  tea.addColorStop(0.75, '#b23e10');
  tea.addColorStop(1, '#7d260a');
  c.fillStyle = tea;
  c.fillRect(-s, -s * 1.9, s * 2, s * 1.9);
  // glass highlights
  c.fillStyle = 'rgba(255, 245, 220, 0.55)';
  c.beginPath();
  c.ellipse(-s * 0.34, -s * 1.1, s * 0.1, s * 0.72, 0.12, 0, TAU);
  c.fill();
  c.fillStyle = 'rgba(255, 255, 255, 0.28)';
  c.beginPath();
  c.ellipse(s * 0.4, -s * 1.0, s * 0.07, s * 0.6, -0.14, 0, TAU);
  c.fill();
  c.fillStyle = 'rgba(255, 214, 150, 0.5)';
  c.beginPath();
  c.ellipse(0, -s * 1.9, s * 0.56, s * 0.12, 0, 0, TAU);
  c.fill();
  c.restore();
  path();
  c.strokeStyle = 'rgba(255, 250, 236, 0.75)';
  c.lineWidth = Math.max(1, s * 0.045);
  c.stroke();
  // rim
  c.strokeStyle = 'rgba(255, 252, 240, 0.9)';
  c.lineWidth = Math.max(1.2, s * 0.06);
  c.beginPath();
  c.ellipse(0, -s * 2.02, s * 0.63, s * 0.13, 0, 0, TAU);
  c.stroke();
  c.fillStyle = 'rgba(255, 200, 120, 0.28)';
  c.beginPath();
  c.ellipse(0, -s * 2.0, s * 0.56, s * 0.1, 0, 0, TAU);
  c.fill();
  // gold line on the tulip waist
  c.strokeStyle = 'rgba(214, 164, 84, 0.6)';
  c.lineWidth = Math.max(1, s * 0.035);
  c.beginPath();
  c.moveTo(-s * 0.36, -s * 1.24);
  c.quadraticCurveTo(0, -s * 1.16, s * 0.36, -s * 1.24);
  c.stroke();
  c.restore();
}

function paintLight(c, L) {
  const { w, h } = L;
  const warm = c.createRadialGradient(w * 0.18, h * 0.06, 0, w * 0.18, h * 0.06, Math.max(w, h) * 0.9);
  warm.addColorStop(0, 'rgba(255, 190, 110, 0.16)');
  warm.addColorStop(0.5, 'rgba(255, 160, 80, 0.04)');
  warm.addColorStop(1, 'rgba(255, 150, 60, 0)');
  c.fillStyle = warm;
  c.fillRect(0, 0, w, h);
  const vig = c.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.35, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(0.7, 'rgba(8, 4, 2, 0.3)');
  vig.addColorStop(1, 'rgba(6, 3, 1, 0.62)');
  c.fillStyle = vig;
  c.fillRect(0, 0, w, h);
}

function makeArt(L, dpr) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(L.w * dpr));
  canvas.height = Math.max(1, Math.round(L.h * dpr));
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const rng = makeRng(20240511);
  paintRoom(c, L, rng);
  paintTable(c, L, rng);
  paintBoard(c, L, rng);
  paintTea(c, L, rng);
  paintLight(c, L);
  return canvas;
}

const SQUASH = 0.78;

function stackPosFor(L, index, n, k) {
  if (index === BAR) {
    const dir = k < 0 ? 1 : 1;
    return { x: L.x(0.5, 0.5), y: L.y(0.5, 0.5) };
  }
  const top = index >= 12;
  const dir = top ? 1 : -1;
  const baseV = top ? PV0 : PV1;
  const availPx = L.bh * (0.5 - PV0 - 0.006) - L.R * 1.6;
  const fit = n > 1 ? availPx / (n - 1) : 0;
  const stepPx = n > 1 ? Math.min(L.R * 0.98, Math.max(L.R * 0.46, fit)) : 0;
  const v = baseV + (dir * (L.R * 0.82 + k * stepPx)) / L.bh;
  const u = pointU(index);
  return { x: L.x(u, v), y: L.y(u, v) };
}

function barPos(L, player, n, k) {
  const dir = player === 0 ? -1 : 1;
  const baseV = player === 0 ? PV1 - 0.018 : PV0 + 0.018;
  const availPx = L.bh * 0.36 - L.R;
  const fit = n > 1 ? availPx / (n - 1) : 0;
  const stepPx = n > 1 ? Math.min(L.R * 0.96, Math.max(L.R * 0.42, fit)) : 0;
  const v = baseV + (dir * (L.R * 0.82 + k * stepPx)) / L.bh;
  return { x: L.x(0.5, v), y: L.y(0.5, v) };
}

function stackPositions(L, state, index, player) {
  const list = [];
  if (index === BAR) {
    const n = state.bar[player];
    for (let k = 0; k < n; k++) list.push(barPos(L, player, n, k));
    return list;
  }
  const raw = state.pts[index];
  if (!raw) return list;
  const n = Math.abs(raw);
  for (let k = 0; k < n; k++) list.push(stackPosFor(L, index, n, k));
  return list;
}

function offPos(L, player, k) {
  const dir = player === 0 ? -1 : 1;
  const baseY = player === 0 ? L.offY0 : L.offY1;
  return { x: L.offX, y: baseY + dir * k * L.R * 0.56 };
}

function getSprite(sprites, color, R, dpr) {
  const rpx = Math.max(6, Math.round(R * dpr));
  const key = `${color}|${rpx}`;
  let sp = sprites.get(key);
  if (sp) return sp;
  sp = document.createElement('canvas');
  sp.width = rpx * 2;
  sp.height = rpx * 2;
  const c = sp.getContext('2d');
  if (!c) return sp;
  c.translate(rpx, rpx);
  const ivory = color === 0;
  c.beginPath();
  c.arc(0, 0, rpx - 1, 0, TAU);
  const rim = c.createLinearGradient(-rpx, -rpx, rpx, rpx);
  if (ivory) {
    rim.addColorStop(0, '#fff6e2');
    rim.addColorStop(0.45, '#cdb488');
    rim.addColorStop(1, '#7c633d');
  } else {
    rim.addColorStop(0, '#9a6238');
    rim.addColorStop(0.45, '#3a1c0c');
    rim.addColorStop(1, '#120703');
  }
  c.fillStyle = rim;
  c.fill();
  const faceR = rpx * 0.82;
  const face = c.createRadialGradient(-faceR * 0.35, -faceR * 0.4, faceR * 0.08, 0, 0, faceR * 1.25);
  if (ivory) {
    face.addColorStop(0, '#fffdf4');
    face.addColorStop(0.45, '#f0e2c8');
    face.addColorStop(1, '#c2a97e');
  } else {
    face.addColorStop(0, '#c28354');
    face.addColorStop(0.4, '#7c4522');
    face.addColorStop(1, '#321709');
  }
  c.fillStyle = face;
  c.beginPath();
  c.arc(0, 0, faceR, 0, TAU);
  c.fill();
  c.strokeStyle = ivory ? 'rgba(120, 94, 56, 0.55)' : 'rgba(255, 206, 150, 0.25)';
  c.lineWidth = Math.max(1, rpx * 0.06);
  c.beginPath();
  c.arc(0, 0, faceR * 0.66, 0, TAU);
  c.stroke();
  c.fillStyle = ivory ? 'rgba(150, 120, 76, 0.5)' : 'rgba(255, 220, 170, 0.28)';
  c.beginPath();
  c.arc(0, 0, faceR * 0.2, 0, TAU);
  c.fill();
  c.strokeStyle = ivory ? 'rgba(255, 255, 250, 0.4)' : 'rgba(255, 228, 190, 0.22)';
  c.lineWidth = Math.max(1, rpx * 0.045);
  c.beginPath();
  c.arc(0, 0, faceR * 0.92, Math.PI * 1.05, Math.PI * 1.65);
  c.stroke();
  sprites.set(key, sp);
  return sp;
}

function drawDisc(c, sprites, dpr, color, x, y, R, opts = {}) {
  const lift = opts.lift || 0;
  const scale = opts.scale || 1;
  if (opts.shadow !== false) {
    c.fillStyle = `rgba(18, 9, 4, ${0.36 * (1 - Math.min(0.5, lift / (R * 3)))})`;
    c.beginPath();
    c.ellipse(x + R * 0.12, y + R * 0.3 * SQUASH, R * 0.98 * scale, R * 0.46 * scale, 0, 0, TAU);
    c.fill();
  }
  const sp = getSprite(sprites, color, R, dpr);
  const w = 2 * R * scale;
  const h = 2 * R * SQUASH * scale;
  c.drawImage(sp, x - w / 2, y - h / 2 - lift, w, h);
}

function pointTriangle(c, L, index) {
  if (index === BAR) return;
  const cell = cellOf(index);
  const col = cell.col > 6 ? cell.col - 1 : cell.col;
  const u0 = PU0 + col * COLW + COLW * 0.07;
  const u1 = PU0 + (col + 1) * COLW - COLW * 0.07;
  const row = cell.row;
  const baseV = row === 0 ? PV0 : PV1;
  const tipV = row === 0 ? 0.492 : 0.508;
  c.beginPath();
  c.moveTo(L.x(u0, baseV), L.y(u0, baseV));
  c.lineTo(L.x(u1, baseV), L.y(u1, baseV));
  c.lineTo(L.x((u0 + u1) / 2, tipV), L.y((u0 + u1) / 2, tipV));
  c.closePath();
}

function drawHighlights(c, L, fx) {
  const pulse = 0.5 + 0.5 * Math.sin(fx.simTime * 5.2);
  const state = fx.state;
  const sel = fx.selected;
  if (sel === null || sel === undefined || fx.phase !== 'move') return;
  if (sel === BAR) {
    const x = L.x(0.5, 0.5);
    c.strokeStyle = `rgba(255, 214, 110, ${0.55 + 0.3 * pulse})`;
    c.lineWidth = 2.2;
    c.beginPath();
    c.roundRect(x - L.R * 1.25, L.y(0.5, 0.5) - L.bh * 0.2, L.R * 2.5, L.bh * 0.4, 8);
    c.stroke();
  } else {
    pointTriangle(c, L, sel);
    c.fillStyle = `rgba(255, 206, 96, ${0.14 + 0.08 * pulse})`;
    c.fill();
    c.strokeStyle = `rgba(255, 224, 140, ${0.65 + 0.3 * pulse})`;
    c.lineWidth = 2;
    c.stroke();
  }
  // legal destinations
  const seen = new Set();
  for (const mv of fx.legal) {
    if (mv.from !== sel) continue;
    const to = mv.to;
    if (to === OFF) {
      if (seen.has('off')) continue;
      seen.add('off');
      const p = offPos(L, 0, state.off[0]);
      const r = L.R * (1.05 + 0.12 * pulse);
      c.strokeStyle = `rgba(255, 214, 110, ${0.55 + 0.4 * pulse})`;
      c.lineWidth = 2.4;
      c.beginPath();
      c.ellipse(p.x, p.y, r, r * 0.7, 0, 0, TAU);
      c.stroke();
      c.fillStyle = `rgba(255, 224, 150, ${0.16 + 0.14 * pulse})`;
      c.fill();
      continue;
    }
    if (seen.has(to)) continue;
    seen.add(to);
    pointTriangle(c, L, to);
    c.fillStyle = `rgba(255, 208, 96, ${0.12 + 0.1 * pulse})`;
    c.fill();
    c.strokeStyle = `rgba(255, 224, 140, ${0.45 + 0.35 * pulse})`;
    c.lineWidth = 1.8;
    c.stroke();
    const own = state.pts[to] > 0 ? state.pts[to] : 0;
    const pos = stackPosFor(L, to, own + 1, own);
    const r = L.R * (1.02 + 0.1 * pulse);
    c.strokeStyle = `rgba(255, 220, 120, ${0.6 + 0.35 * pulse})`;
    c.lineWidth = 2.2;
    c.beginPath();
    c.ellipse(pos.x, pos.y, r, r * SQUASH, 0, 0, TAU);
    c.stroke();
    c.fillStyle = `rgba(255, 226, 150, ${0.16 + 0.12 * pulse})`;
    c.fill();
    if (state.pts[to] === -1) {
      // a blot: show the hit in the target marker
      c.fillStyle = `rgba(255, 110, 70, ${0.75 + 0.25 * pulse})`;
      c.beginPath();
      c.ellipse(pos.x, pos.y, r * 0.3, r * 0.26, 0, 0, TAU);
      c.fill();
    }
  }
  if (fx.hover !== null && fx.hover !== undefined && fx.drag) {
    pointTriangle(c, L, fx.hover);
    c.fillStyle = `rgba(255, 214, 100, ${0.16 + 0.1 * pulse})`;
    c.fill();
  }
}

function drawCursor(c, L, fx) {
  if (!fx.cursorOn || fx.phase !== 'move') return;
  const cell = fx.cursor;
  const state = fx.state;
  const pulse = 0.5 + 0.5 * Math.sin(fx.simTime * 6);
  c.save();
  c.strokeStyle = `rgba(255, 236, 180, ${0.7 + 0.3 * pulse})`;
  c.lineWidth = 2;
  let x0;
  let x1;
  let y0;
  let y1;
  if (cell.col === 6) {
    const r = L.R * 1.3;
    x0 = L.x(0.5, 0.25) - r;
    x1 = L.x(0.5, 0.25) + r;
    y0 = L.y(0.5, PV0) - r * 0.6;
    y1 = L.y(0.5, PV1) + r * 0.6;
  } else if (cell.col === 13) {
    const p = offPos(L, 0, Math.max(0, Math.min(state.off[0], 3)));
    const r = L.R * 1.35;
    x0 = p.x - r;
    x1 = p.x + r;
    y0 = p.y - r * 0.85;
    y1 = p.y + r * 0.85;
  } else {
    const pcol = cell.col > 6 ? cell.col - 1 : cell.col;
    const u0 = PU0 + pcol * COLW;
    const u1 = u0 + COLW;
    const v0 = cell.row === 0 ? PV0 - 0.01 : 0.5 + 0.012;
    const v1 = cell.row === 0 ? 0.5 - 0.012 : PV1 + 0.01;
    x0 = L.x(u0, (v0 + v1) / 2);
    x1 = L.x(u1, (v0 + v1) / 2);
    y0 = L.y(0, v0);
    y1 = L.y(0, v1);
  }
  const k = Math.min(10, (x1 - x0) * 0.22);
  c.beginPath();
  c.moveTo(x0, y0 + k);
  c.lineTo(x0, y0);
  c.lineTo(x0 + k, y0);
  c.moveTo(x1 - k, y0);
  c.lineTo(x1, y0);
  c.lineTo(x1, y0 + k);
  c.moveTo(x0, y1 - k);
  c.lineTo(x0, y1);
  c.lineTo(x0 + k, y1);
  c.moveTo(x1 - k, y1);
  c.lineTo(x1, y1);
  c.lineTo(x1, y1 - k);
  c.stroke();
  c.restore();
}

const PIPS = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [-1, 1], [1, -1], [1, 1]],
  5: [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 0]],
  6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
};

function drawDie(c, x, y, size, value, rot, alpha, pipColor) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.globalAlpha = alpha === undefined ? 1 : alpha;
  const h = size / 2;
  const sh = c.createRadialGradient(0, h * 0.7, 0, 0, h * 0.7, size * 0.9);
  sh.addColorStop(0, 'rgba(20, 10, 4, 0.4)');
  sh.addColorStop(1, 'rgba(20, 10, 4, 0)');
  c.fillStyle = sh;
  c.beginPath();
  c.ellipse(size * 0.08, h * 1.02, size * 0.78, h * 0.42, 0, 0, TAU);
  c.fill();
  const r = size * 0.2;
  c.beginPath();
  c.roundRect(-h, -h, size, size, r);
  const face = c.createLinearGradient(-h, -h, h, h);
  face.addColorStop(0, '#fffdf6');
  face.addColorStop(0.45, '#f3e8d2');
  face.addColorStop(1, '#c4b292');
  c.fillStyle = face;
  c.fill();
  c.strokeStyle = 'rgba(90, 62, 32, 0.75)';
  c.lineWidth = Math.max(1, size * 0.035);
  c.stroke();
  c.beginPath();
  c.roundRect(-h * 0.82, -h * 0.82, size * 0.82, size * 0.82, r * 0.7);
  c.strokeStyle = 'rgba(255, 255, 250, 0.45)';
  c.lineWidth = Math.max(0.8, size * 0.022);
  c.stroke();
  const pips = PIPS[value] || PIPS[1];
  const d = size * 0.245;
  for (const [gx, gy] of pips) {
    const px = gx * d;
    const py = gy * d;
    c.beginPath();
    c.arc(px, py, size * 0.088, 0, TAU);
    const pg = c.createRadialGradient(px - size * 0.025, py - size * 0.025, 0, px, py, size * 0.09);
    pg.addColorStop(0, pipColor === 'red' ? '#d2402c' : '#5a3721');
    pg.addColorStop(1, pipColor === 'red' ? '#7a1408' : '#1e0d05');
    c.fillStyle = pg;
    c.fill();
  }
  c.restore();
}

function diceSlots(L) {
  const s = L.diceSize;
  const gap = s * 1.32;
  const roll = L.diceRot || 0;
  return [
    { x: L.diceX - gap / 2 + Math.sin(roll) * 1.2, y: L.diceY + Math.cos(roll * 1.7) * 1.4, rot: -0.09 + Math.sin(roll) * 0.04 },
    { x: L.diceX + gap / 2 + Math.cos(roll) * 1.2, y: L.diceY - Math.sin(roll * 0.8) * 1.2, rot: 0.12 - Math.cos(roll) * 0.04 },
  ];
}

function drawDice(c, L, fx) {
  const s = L.diceSize;
  const slots = diceSlots(L);
  const anim = fx.diceAnim;
  // pulsing ring when the human has to roll
  if (fx.phase === 'roll' && !fx.paused) {
    const p = 0.5 + 0.5 * Math.sin(fx.simTime * 4.6);
    c.strokeStyle = `rgba(255, 214, 110, ${0.35 + 0.4 * p})`;
    c.lineWidth = 2.4;
    c.beginPath();
    c.ellipse(L.diceX, L.diceY + s * 0.1, s * 1.75 + p * 5, s * 1.3 + p * 4, 0, 0, TAU);
    c.stroke();
    c.fillStyle = `rgba(255, 206, 100, ${0.06 + 0.06 * p})`;
    c.fill();
  }
  if (anim) {
    let p = clamp01((fx.simTime - anim.t0) / anim.dur);
    for (let i = 0; i < 2; i++) {
      const t = clamp01((p - i * 0.05) / 0.95);
      const slot = slots[i];
      const startX = L.cx + (i === 0 ? -L.nearHalf * 0.45 : L.nearHalf * 0.35);
      const startY = L.by + L.bh * 0.28;
      const hop = Math.abs(Math.sin(t * Math.PI * (2 + i))) * (1 - t) * (1 - t) * s * 2.4;
      const x = mix(startX, slot.x, easeOut(t)) + Math.sin(t * 11 + i * 2) * s * 0.45 * (1 - t);
      const y = mix(startY, slot.y, easeOut(t)) - hop;
      const rot = (i === 0 ? 1 : -1) * (1 - t) * (1 - t) * (7.5 + i * 2.5) + slot.rot;
      const scale = 1 + 0.18 * Math.sin(t * Math.PI * 3) * (1 - t);
      const val = t >= 0.995 ? anim.dice[i] : 1 + (Math.floor(t * 9 + i * 3.3) % 6);
      const alpha = t < 0.04 ? t / 0.04 : 1;
      drawDie(c, x, y, s * scale, val, rot, alpha, i === 0 ? 'dark' : 'red');
    }
  } else if (fx.dice && fx.dice.length === 2) {
    for (let i = 0; i < 2; i++) {
      drawDie(c, slots[i].x, slots[i].y, s, fx.dice[i], slots[i].rot, 1, i === 0 ? 'dark' : 'red');
    }
  }
}

function drawSteam(c, L, fx) {
  const x = L.teaX;
  const y = L.teaY;
  const s = L.teaS;
  const top = y - s * 2.08;
  c.save();
  c.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const t = fx.simTime * 0.55 + i * 1.7;
    const sway = Math.sin(t) * s * 0.16;
    const rise = s * (0.55 + 0.42 * Math.sin(t * 0.7 + i));
    const a = 0.1 + 0.07 * Math.sin(t * 1.3 + i * 2);
    c.strokeStyle = `rgba(255, 246, 230, ${Math.max(0, a)})`;
    c.lineWidth = Math.max(1.2, s * 0.09);
    c.beginPath();
    c.moveTo(x + (i - 1.5) * s * 0.14, top);
    c.bezierCurveTo(x + (i - 1.5) * s * 0.2 + sway, top - rise * 0.4, x + (i - 1.5) * s * 0.1 - sway, top - rise * 0.75, x + (i - 1.5) * s * 0.16 + sway * 0.6, top - rise);
    c.stroke();
  }
  c.restore();
}

function drawBoardState(c, L, fx) {
  const state = fx.state;
  const anim = fx.anim;
  const drag = fx.drag;
  const selected = fx.selected;
  for (let i = 0; i < 24; i++) {
    const raw = state.pts[i];
    if (!raw) continue;
    const player = raw > 0 ? 0 : 1;
    const n = Math.abs(raw);
    let pos = stackPositions(L, state, i, player);
    if (anim && anim.to === i && anim.player === player) pos = pos.slice(0, n - 1);
    if (drag && selected === i && fx.phase === 'move') pos = pos.slice(0, n - 1);
    const lifted = selected === i && fx.phase === 'move';
    for (let k = 0; k < pos.length; k++) {
      const topOne = k === pos.length - 1;
      drawDisc(c, fx.sprites, fx.dpr, player, pos[k].x, pos[k].y, L.R, {
        lift: lifted && topOne && !drag ? L.R * 0.3 : 0,
        shadow: !(lifted && topOne),
      });
      if (lifted && topOne && !drag) {
        c.strokeStyle = 'rgba(255, 226, 140, 0.9)';
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(pos[k].x, pos[k].y - L.R * 0.3, L.R * 1.06, L.R * SQUASH * 1.12, 0, 0, TAU);
        c.stroke();
      }
    }
  }
  // bar checkers
  for (let player = 0; player < 2; player++) {
    const n = state.bar[player];
    if (!n) continue;
    let list = stackPositions(L, state, BAR, player);
    if (drag && selected === BAR && fx.phase === 'move') list = list.slice(0, n - 1);
    for (let k = 0; k < list.length; k++) {
      drawDisc(c, fx.sprites, fx.dpr, player, list[k].x, list[k].y, L.R, { lift: selected === BAR && k === list.length - 1 && !drag ? L.R * 0.3 : 0 });
    }
  }
  // off checkers on the marble, right of the board
  for (let player = 0; player < 2; player++) {
    const n = state.off[player];
    for (let k = 0; k < n; k++) {
      const p = offPos(L, player, k);
      drawDisc(c, fx.sprites, fx.dpr, player, p.x, p.y, L.R, { lift: 0 });
    }
  }
  // the checker in flight
  if (anim) {
    const t = clamp01((fx.simTime - anim.t0) / anim.dur);
    const e = easeInOut(t);
    const arc = Math.sin(Math.PI * t) * L.R * 1.2;
    const x = mix(anim.from.x, anim.to.x, e);
    const y = mix(anim.from.y, anim.to.y, e) - arc;
    const sc = 1 + 0.14 * Math.sin(Math.PI * t);
    if (anim.to && anim.off) {
      c.save();
      c.globalAlpha = 1 - 0.55 * t;
      drawDisc(c, fx.sprites, fx.dpr, anim.player, x, y, L.R, { scale: sc, lift: arc * 0.4 });
      c.restore();
    } else {
      drawDisc(c, fx.sprites, fx.dpr, anim.player, x, y, L.R, { scale: sc, lift: arc * 0.4 });
    }
  }
  // dragged checker under the finger or pointer
  if (drag) {
    const p = { x: drag.x, y: drag.y };
    drawDisc(c, fx.sprites, fx.dpr, 0, p.x, p.y, L.R, { scale: 1.16, lift: L.R * 0.55 });
  }
}

/* ------------------------------------------------------------------ */
/* The teahouse table: DOM, input and animation loop                   */
/* ------------------------------------------------------------------ */

let corePromise = null;

function loadCore() {
  if (!corePromise) corePromise = import('../core/g.js');
  return corePromise;
}

const UI_TEMPLATE = `
<canvas class="tv-canvas" data-canvas></canvas>
<div class="tv-top">
  <div class="tv-hud">
    <div class="tv-side tv-side-you"><span class="tv-dot tv-dot-you"></span><span class="tv-side-name">You</span><span class="tv-pips" data-pip-you>167</span></div>
    <div class="tv-score" aria-label="Match score">
      <span class="tv-score-num tv-score-you" data-score-you>0</span>
      <span class="tv-score-dash">–</span>
      <span class="tv-score-num tv-score-them" data-score-them>0</span>
      <span class="tv-target" data-target>first to 3</span>
    </div>
    <div class="tv-side tv-side-them"><span class="tv-pips" data-pip-them>167</span><span class="tv-side-name" data-name-them>Rıfat</span><span class="tv-dot tv-dot-them"></span></div>
  </div>
  <div class="tv-turn" data-turn>Your roll</div>
  <div class="tv-talk tv-hide" data-talk><b data-talk-name>Rıfat</b><span data-talk-text></span></div>
</div>
<div class="tv-dock">
  <div class="tv-actions">
    <button type="button" class="tv-btn tv-btn-main" data-btn="roll">Roll the dice</button>
    <button type="button" class="tv-btn" data-btn="undo" hidden>Undo</button>
    <button type="button" class="tv-btn tv-btn-quiet" data-btn="leave">Leave</button>
  </div>
  <div class="tv-hint" data-hint></div>
</div>
<div class="tv-overlay" data-pause hidden>
  <div class="tv-card">
    <div class="tv-kicker" data-pause-kicker>Tea break</div>
    <h2 class="tv-title" data-pause-title>Leave the table?</h2>
    <p class="tv-text" data-pause-text></p>
    <div class="tv-card-actions">
      <button type="button" class="tv-btn tv-btn-main" data-act="resume">Keep playing</button>
      <button type="button" class="tv-btn" data-act="leave">Leave</button>
      <button type="button" class="tv-btn tv-btn-main" data-act="stay" hidden>Stay</button>
      <button type="button" class="tv-btn tv-btn-danger" data-act="forfeit" hidden>Forfeit stake</button>
    </div>
  </div>
</div>
<div class="tv-overlay" data-result hidden>
  <div class="tv-card tv-card-result" data-result-card>
    <div class="tv-kicker" data-result-kicker>Tavla</div>
    <h2 class="tv-title" data-result-title></h2>
    <p class="tv-text" data-result-text></p>
    <div class="tv-card-actions">
      <button type="button" class="tv-btn tv-btn-main" data-act="done">Continue</button>
    </div>
  </div>
</div>
`;

const AXIS_X = ['moveX', 'move_x', 'leftX', 'lx', 'stickX', 'x', 'lookX', 'rightX', 'rx'];
const AXIS_Y = ['moveY', 'move_y', 'leftY', 'ly', 'stickY', 'y', 'lookY', 'rightY', 'ry'];

export default {
  id: 'tavla',
  title: 'Tavla at the Teahouse',
  async play(opts = {}) {
    const core = await loadCore();
    const G = core.G;
    const money = core.money || ((v) => `${v} TL`);
    const stake = Math.max(0, Number(opts.stake) || 0);
    const opponent = String(opts.opponent || 'Rıfat');
    const targetPoints = Math.max(1, Math.floor(Number(opts.points) || DEFAULT_POINTS));
    const level = resolveLevel(opts);
    const layer = G.ui.layer('mini mini-tavla');
    layer.innerHTML = UI_TEMPLATE;
    layer.classList.add('tv-live');
    const q = (sel) => layer.querySelector(sel);
    const el = {
      canvas: q('[data-canvas]'),
      pipYou: q('[data-pip-you]'),
      pipThem: q('[data-pip-them]'),
      scoreYou: q('[data-score-you]'),
      scoreThem: q('[data-score-them]'),
      target: q('[data-target]'),
      nameThem: q('[data-name-them]'),
      turn: q('[data-turn]'),
      talk: q('[data-talk]'),
      talkName: q('[data-talk-name]'),
      talkText: q('[data-talk-text]'),
      hint: q('[data-hint]'),
      roll: q('[data-btn="roll"]'),
      undo: q('[data-btn="undo"]'),
      leave: q('[data-btn="leave"]'),
      pause: q('[data-pause]'),
      pauseKicker: q('[data-pause-kicker]'),
      pauseTitle: q('[data-pause-title]'),
      pauseText: q('[data-pause-text]'),
      acts: {
        resume: q('[data-act="resume"]'),
        leave: q('[data-act="leave"]'),
        stay: q('[data-act="stay"]'),
        forfeit: q('[data-act="forfeit"]'),
        done: q('[data-act="done"]'),
      },
      result: q('[data-result]'),
      resultCard: q('[data-result-card]'),
      resultKicker: q('[data-result-kicker]'),
      resultTitle: q('[data-result-title]'),
      resultText: q('[data-result-text]'),
    };
    el.nameThem.textContent = opponent;
    el.talkName.textContent = opponent;
    const canvas = el.canvas;
    const ctx = canvas.getContext('2d');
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
      const w = Math.max(300, Math.round(r.width || window.innerWidth || 390));
      const h = Math.max(320, Math.round(r.height || window.innerHeight || 700));
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1, Math.sqrt(2400000 / (w * h))));
      view.w = w;
      view.h = h;
      view.dpr = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      L = computeLayout(w, h);
      art = makeArt(L, dpr);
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
    const axis = (names) => {
      try {
        if (G.input && G.input.axis) {
          for (const n of names) {
            const v = G.input.axis(n);
            if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) > 0.45) return Math.max(-1, Math.min(1, v));
          }
        }
      } catch (e) {
        return 0;
      }
      return 0;
    };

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
      let phase = 'roll';
      let state = newGame({ points: targetPoints, first: 0 });
      let diceShown = [];
      let diceAnim = null;
      let anim = null;
      let selected = null;
      let drag = null;
      let pointer = null;
      let hover = null;
      let legal = [];
      let cursor = { col: 6, row: 1 };
      let cursorOn = false;
      let padT = 0;
      let ai = null;
      let turns = null;
      let roundBanner = null;
      let talkUntil = 0;
      const textCache = {};
      const after = (sec, fn) => timers.push({ t: simTime + sec, fn });
      const clearTimers = () => {
        timers.length = 0;
      };
      const scoreObj = () => ({ you: state.score[0], them: state.score[1], target: state.points });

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

      function setTalk(text, secs) {
        el.talkText.textContent = text;
        el.talk.classList.remove('tv-hide');
        talkUntil = simTime + (secs || 3.2);
      }

      function say(key, secs) {
        setTalk(pickFrom(TALK[key] || TALK.tea), secs);
      }

      function sayRoll(dice) {
        setTalk(`${diceCall(dice)}! ${rollRemark(dice)}`, 3.6);
      }

      function cursorPoint() {
        if (cursor.col === 6) return BAR;
        if (cursor.col === 13) return OFF;
        return pointAt(cursor.col, cursor.row);
      }

      /** The first key shows the cursor on a checker that can move; `true` when it has just appeared. */
      function wake() {
        if (phase !== 'move' || cursorOn || !legal.length) return false;
        cursor = cellOf(selected ?? legal[0].from);
        cursorOn = true;
        uiSfx('move');
        return true;
      }

      function legalFirst(extra) {
        if (!turns) return [];
        const plays = legalPlays(state, turns.left, { expand: false });
        const out = [];
        const seen = new Set();
        for (const p of plays) {
          if (!p.moves.length) continue;
          const mv = p.moves[0];
          const k = `${mv.from}>${mv.to}`;
          if (!seen.has(k)) {
            seen.add(k);
            out.push(mv);
          }
        }
        return out;
      }

      function refreshLegal() {
        legal = phase === 'move' ? legalFirst() : [];
      }

      function canSelect(index) {
        if (phase !== 'move') return false;
        if (index === OFF) return false;
        if (index === BAR) return state.bar[0] > 0 && legal.some((m) => m.from === BAR);
        return state.pts[index] > 0 && legal.some((m) => m.from === index);
      }

      function moveTo(index) {
        if (selected === null || selected === undefined) return null;
        return legal.find((m) => m.from === selected && m.to === index) || null;
      }

      function updateHud() {
        setText(el.pipYou, 'py', String(pips(state, 0)));
        setText(el.pipThem, 'pt', String(pips(state, 1)));
        setText(el.scoreYou, 'sy', String(state.score[0]));
        setText(el.scoreThem, 'st', String(state.score[1]));
        setText(el.target, 'tg', `first to ${state.points}`);
        let turn = 'Your roll';
        if (phase === 'rolling') turn = 'Rolling…';
        else if (phase === 'move') turn = selected !== null ? 'Your move' : 'Your turn';
        else if (phase === 'anim') turn = 'Your move';
        else if (phase === 'passing') turn = 'No move';
        else if (phase === 'aiThink' || phase === 'aiRoll' || phase === 'aiMove') turn = `${opponent}'s turn`;
        else if (phase === 'round') turn = 'Game';
        else if (phase === 'over') turn = state.matchOver ? 'Match over' : 'Game';
        setText(el.turn, 'turn', turn);
        el.turn.classList.toggle('tv-turn-you', state.turn === 0 && phase !== 'round' && phase !== 'over');
        el.turn.classList.toggle('tv-turn-them', state.turn === 1 && phase !== 'round' && phase !== 'over');
        const showRoll = phase === 'roll' && !paused && !resultMode;
        if (el.roll.hidden === showRoll) el.roll.hidden = !showRoll;
        const showUndo = phase === 'move' && turns && turns.moves.length > 0 && !paused && !resultMode;
        if (el.undo.hidden === showUndo) el.undo.hidden = !showUndo;
        el.leave.hidden = phase === 'over' || resultMode;
        const { device = 'keys' } = G.input ?? {};
        const pad = device === 'pad';
        const undo = showUndo && device !== 'touch' ? `, ${pad ? G.input.label('block') : 'Backspace'} undoes` : '';
        let hint = '';
        if (phase === 'roll') hint = 'Tap the dice or press Roll. Arrow keys pick a checker; Space plays.';
        else if (phase === 'move') {
          hint = selected !== null
            ? `Choose a highlighted target${device === 'touch' ? '' : `. ${pad ? G.input.label('cancel') : 'Esc'} cancels${undo}`}.`
            : `Pick a checker that can move${undo}.`;
        } else if (phase === 'aiThink' || phase === 'aiRoll' || phase === 'aiMove') hint = `${opponent} is taking a turn.`;
        else if (phase === 'passing') hint = 'No legal move with those dice.';
        else if (phase === 'round' || phase === 'over') hint = '';
        setText(el.hint, 'hint', hint);
      }

      function setPhase(p) {
        phase = p;
        if (p === 'move') refreshLegal();
        else if (p !== 'move') legal = [];
        if (p !== 'move') {
          drag = null;
          hover = null;
        }
        updateHud();
      }

      function fromScreen(st, mv) {
        if (mv.from === BAR) {
          const n = st.bar[0];
          return barPos(L, 0, n, n - 1);
        }
        const n = Math.abs(st.pts[mv.from]);
        return stackPosFor(L, mv.from, n, n - 1);
      }

      function toScreen(stAfter, mv, player) {
        if (mv.to === OFF) return offPos(L, player, stAfter.off[player] - 1);
        const own = player === 0 ? Math.max(0, stAfter.pts[mv.to]) : Math.max(0, -stAfter.pts[mv.to]);
        return stackPosFor(L, mv.to, own, own - 1);
      }

      function beginRoll(who) {
        if (ended) return;
        const roll = rollDice(Math.random);
        diceShown = [];
        L.diceRot = Math.floor(Math.random() * 100) / 10;
        diceAnim = { t0: simTime, dur: 0.82, dice: roll, forPlayer: who };
        state = { ...state, dice: roll };
        selected = null;
        drag = null;
        hover = null;
        setPhase(who === 0 ? 'rolling' : 'aiRoll');
        sfx('dice', { rate: who === 0 ? 1 : 0.94, volume: 0.9 });
        after(0.82, () => onRollSettled(who, roll));
      }

      function onRollSettled(who, roll) {
        if (ended) return;
        diceAnim = null;
        diceShown = roll.slice();
        if (who === 1) sayRoll(roll);
        const plays = legalPlays(state, roll);
        const hasMove = plays.some((p) => p.moves.length > 0);
        if (who === 0) {
          turns = {
            turnStart: state,
            moves: [],
            left: roll[0] === roll[1] ? [roll[0], roll[0], roll[0], roll[0]] : roll.slice(),
            snapshots: [],
          };
          turns.snapshots.push({ state, left: turns.left.slice(), moves: [] });
          if (!hasMove) {
            setPhase('passing');
            say('noMove', 2.0);
            after(1.25, () => finishHumanTurn());
            return;
          }
          setPhase('move');
          return;
        }
        if (!hasMove) {
          setPhase('passing');
          say('noMove', 2.0);
          after(1.15, () => {
            const fin = applyPlay(state, { moves: [] });
            beginAfterTurn(fin);
          });
          return;
        }
        let move;
        try {
          move = chooseMove(state, roll, { level });
        } catch (e) {
          move = plays[0] || { moves: [], hits: 0 };
        }
        ai = { all: move.moves.slice(), index: 0, base: state, applied: state, hits: 0 };
        after(0.1, startAiMove);
      }

      function finishHumanTurn() {
        if (!turns) return;
        const start = turns.turnStart;
        const moves = turns.moves.slice();
        turns = null;
        selected = null;
        drag = null;
        hover = null;
        legal = [];
        const fin = applyPlay(start, { moves });
        beginAfterTurn(fin);
      }

      function animateMove(player, mv, onDone) {
        const before = state;
        const next = applyMoves(before, [mv]);
        const from = player === 0 ? fromScreen(before, mv) : (() => {
          if (mv.from === BAR) {
            const n = before.bar[1];
            return barPos(L, 1, n, n - 1);
          }
          const n = Math.abs(before.pts[mv.from]);
          return stackPosFor(L, mv.from, n, n - 1);
        })();
        const to = toScreen(next, mv, player);
        state = next;
        const isHit = next.hits > 0;
        anim = { player, from, to, t0: simTime, dur: isHit ? 0.32 : player === 0 ? 0.2 : 0.24, off: mv.to === OFF, hit: isHit };
        sfx('checker', { rate: isHit ? 0.86 : (player === 0 ? 1.03 : 0.94) + Math.random() * 0.05, volume: 0.85 });
        if (isHit) after(0.1, () => sfx('checker', { rate: 1.24, volume: 0.65 }));
        after(anim.dur, () => {
          anim = null;
          onDone();
        });
      }

      function startAiMove() {
        if (ended || !ai) return;
        if (ai.index >= ai.all.length) {
          const fin = applyPlay(ai.base, { moves: ai.all.slice() });
          ai = null;
          beginAfterTurn(fin);
          return;
        }
        const mv = ai.all[ai.index];
        ai.index += 1;
        setPhase('aiMove');
        const wasHit = state.pts[mv.to] === -1 && mv.to !== OFF;
        animateMove(1, mv, () => {
          if (wasHit) say('hit', 2.4);
          startAiMove();
        });
      }

      function beginAfterTurn(fin) {
        if (ended) return;
        state = fin;
        diceShown = [];
        selected = null;
        drag = null;
        hover = null;
        legal = [];
        padT = 0;
        refreshLegal();
        if (fin.over) {
          handleRoundOver(fin);
          return;
        }
        if (fin.turn === 0) {
          setPhase('roll');
          if (Math.random() < 0.14) {
            say('tea', 2.6);
            sfx('tea', { volume: 0.55 });
          }
          return;
        }
        setPhase('aiThink');
        after(0.42, () => {
          if (!ended && phase === 'aiThink') beginRoll(1);
        });
      }

      function playHumanMove(mv) {
        if (phase !== 'move' || !turns) return;
        const before = state;
        const after1 = applyMoves(before, [mv]);
        const left = turns.left.slice();
        const idx = left.indexOf(mv.die);
        if (idx >= 0) left.splice(idx, 1);
        turns.moves.push(mv);
        turns.left = left;
        turns.snapshots.push({ state: after1, left: left.slice(), moves: turns.moves.slice() });
        selected = null;
        drag = null;
        hover = null;
        cursorOn = false;
        setPhase('anim');
        const hitBack = after1.hits > 0;
        animateMove(0, { ...mv, }, () => {
          if (after1.off[0] >= CHECKERS) {
            finishHumanTurn();
            return;
          }
          const cont = turns ? legalPlays(state, turns.left, { expand: false }) : [];
          const any = cont.some((p) => p.moves.length > 0);
          if (!any) {
            finishHumanTurn();
            return;
          }
          if (hitBack) say('hitBack', 2.4);
          setPhase('move');
        });
      }

      function undoMove() {
        if (phase !== 'move' || !turns || turns.snapshots.length <= 1) return;
        turns.snapshots.pop();
        const snap = turns.snapshots[turns.snapshots.length - 1];
        turns.moves = snap.moves.slice();
        turns.left = snap.left.slice();
        state = snap.state;
        selected = null;
        drag = null;
        hover = null;
        uiSfx('back');
        refreshLegal();
        updateHud();
      }

      function handleRoundOver(fin) {
        state = fin;
        clearTimers();
        diceShown = [];
        anim = null;
        diceAnim = null;
        ai = null;
        turns = null;
        selected = null;
        drag = null;
        hover = null;
        legal = [];
        const won = fin.winner === 0;
        const gammon = fin.gammon;
        setPhase('over');
        const main = won ? (gammon ? 'Mars! Double points.' : 'You win the game.') : (gammon ? `${opponent} wins with Mars.` : `${opponent} wins the game.`);
        const sub = `Score: ${fin.score[0]} – ${fin.score[1]}${fin.matchOver ? '' : ` · first to ${fin.points}`}`;
        roundBanner = { main, sub, t0: simTime, dur: fin.matchOver ? 1.8 : 2.6, gold: won };
        if (gammon) say(won ? 'gammonWin' : 'gammonLose', 3.2);
        else say(won ? 'win' : 'lose', 3.2);
        uiSfx(won ? 'win' : 'lose');
        const wait = fin.matchOver ? 1.7 : 2.6;
        after(wait, () => {
          roundBanner = null;
          if (fin.matchOver) {
            showResult(won, fin);
            return;
          }
          state = nextRound(fin, fin.winner);
          diceShown = [];
          selected = null;
          legal = [];
          if (state.turn === 0) {
            setPhase('roll');
          } else {
            setPhase('aiThink');
            after(0.7, () => {
              if (!ended && phase === 'aiThink') beginRoll(1);
            });
          }
        });
      }

      /* ------------------------------------------------------------------ */
      /* Input: pointer, keyboard and gamepad                                */
      /* ------------------------------------------------------------------ */

      function inDiceZone(x, y) {
        const s = L.diceSize;
        const dx = (x - L.diceX) / (s * 2.05);
        const dy = (y - L.diceY) / (s * 1.6);
        return dx * dx + dy * dy <= 1;
      }

      function inOffZone(x, y) {
        return x > L.cx + L.nearHalf - 2 && x < L.w && y > L.by - L.R && y < L.boardBottom + L.R;
      }

      function onPointerDown(e) {
        if (ended || paused || resultMode) return;
        e.preventDefault();
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        cursorOn = false;
        try {
          canvas.setPointerCapture?.(e.pointerId);
        } catch (err) {
          /* older browser */
        }
        if (phase === 'roll') {
          if (inDiceZone(x, y)) beginRoll(0);
          return;
        }
        if (phase !== 'move') return;
        if (inOffZone(x, y)) {
          const offMove = moveTo(OFF);
          if (offMove) {
            playHumanMove(offMove);
            return;
          }
        }
        const p = hitPoint(L, x, y);
        if (p === null) {
          if (selected !== null) {
            selected = null;
            updateHud();
          }
          return;
        }
        if (selected !== null && selected !== undefined) {
          const mv = moveTo(p);
          if (mv) {
            playHumanMove(mv);
            return;
          }
        }
        if (canSelect(p)) {
          if (selected === p) {
            selected = null;
            updateHud();
            return;
          }
          selected = p;
          pointer = { id: e.pointerId, sx: x, sy: y, dragging: false };
          updateHud();
          return;
        }
        if (selected !== null) {
          selected = null;
          updateHud();
        }
      }

      function onPointerMove(e) {
        if (ended || paused || !pointer || pointer.id !== e.pointerId) return;
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        if (!pointer.dragging && Math.hypot(x - pointer.sx, y - pointer.sy) > 7) pointer.dragging = true;
        if (pointer.dragging && selected !== null && phase === 'move') {
          drag = { x, y };
          hover = null;
          if (inOffZone(x, y) && moveTo(OFF)) hover = OFF;
          else {
            const p = hitPoint(L, x, y);
            if (p !== null && p !== undefined && moveTo(p)) hover = p;
          }
        }
      }

      function onPointerUp(e) {
        if (!pointer || pointer.id !== e.pointerId) return;
        const wasDragging = pointer.dragging;
        pointer = null;
        if (!wasDragging) return;
        const target = hover;
        drag = null;
        hover = null;
        if (target !== null && target !== undefined && selected !== null && phase === 'move') {
          const mv = moveTo(target);
          if (mv) {
            playHumanMove(mv);
            return;
          }
        }
        if (phase === 'move') {
          selected = null;
          updateHud();
        }
      }

      function onPointerCancel() {
        pointer = null;
        drag = null;
        hover = null;
      }

      function pauseList() {
        return pauseMode === 'confirm' ? ['stay', 'forfeit'] : ['resume', 'leave'];
      }

      function syncPause() {
        el.pause.hidden = !paused;
        if (!paused) return;
        const confirm = pauseMode === 'confirm';
        el.pauseKicker.textContent = confirm ? 'One more thing' : 'Tea break';
        el.pauseTitle.textContent = confirm ? 'Walk away from the table?' : 'Leave the table?';
        el.pauseText.textContent = confirm
          ? `Leaving now forfeits your ${money(stake)} stake. ${opponent} will happily drink your tea.`
          : stake > 0
            ? `Your ${money(stake)} stake is on the line. Walking out now forfeits it.`
            : 'The tea is still hot and the dice are patient.';
        el.acts.resume.hidden = confirm;
        el.acts.leave.hidden = confirm;
        el.acts.stay.hidden = !confirm;
        el.acts.forfeit.hidden = !confirm;
        const list = pauseList();
        for (const k of ['resume', 'leave', 'stay', 'forfeit']) {
          el.acts[k].classList.toggle('tv-sel', !el.acts[k].hidden && list.indexOf(k) === pauseSel);
        }
      }

      function openPause() {
        if (ended || paused || resultMode) return;
        paused = true;
        pauseMode = 'menu';
        pauseSel = 0;
        drag = null;
        hover = null;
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

      function showResult(won, fin) {
        resultMode = true;
        paused = false;
        el.pause.hidden = true;
        resultData = { won };
        el.result.hidden = false;
        el.resultCard.classList.toggle('tv-win', won);
        el.resultCard.classList.toggle('tv-loss', !won);
        el.resultKicker.textContent = won ? 'Tavla · you take the table' : `Tavla · ${opponent} takes the table`;
        el.resultTitle.textContent = won
          ? fin.gammon ? 'Mars! A double victory.' : 'Well played.'
          : fin.gammon ? 'Mars. That stings.' : 'Not this time.';
        const line = `${fin.score[0]}–${fin.score[1]}`;
        el.resultText.textContent = won
          ? `You beat ${opponent} ${line}${fin.gammon ? ', with a mars worth double points' : ''}. ${stake > 0 ? `Your ${money(stake)} stake is still yours.` : `The next glass of çay is on ${opponent}.`}`
          : `${opponent} wins ${fin.score[1]}–${fin.score[0]}${fin.gammon ? ', with a mars worth double points' : ''}. ${stake > 0 ? `Your ${money(stake)} stake stays on the table.` : 'You will hear about this for a week.'}`;
        updateHud();
        uiSfx(won ? 'win' : 'lose');
      }

      function closeResult() {
        if (!resultMode) return;
        finish(currentResult(false));
      }

      let undoKey = '';
      function handleInput(dt) {
        const ok = hit('ok') || hit('interact') || hit('attack') || hit('jump');
        // Backspace is also "cancel" everywhere else: here it takes the move back and nothing more.
        const cancel = (hit('cancel') && undoKey !== 'Backspace') || hit('pause');
        const back = hit('block') || !!undoKey;
        undoKey = '';
        const goLeft = hit('left') || hit('up');
        const goRight = hit('right') || hit('down');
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
          if (goLeft) pauseMove(-1);
          if (goRight) pauseMove(1);
          if (ok) pauseActivate(pauseList()[pauseSel]);
          return;
        }
        if (resultMode) {
          if (ok || cancel) closeResult();
          return;
        }
        // An arrow key counts as a press and as a held stick: one press, one step, and only then the repeat.
        padT = ['left', 'right', 'up', 'down'].some(hit) ? 0.35 : padT - dt;
        const ax = axis(AXIS_X);
        const ay = axis(AXIS_Y);
        if (phase === 'move' && (Math.abs(ax) > 0.5 || Math.abs(ay) > 0.5) && padT <= 0) {
          padT = 0.19;
          if (wake()) return;
          if (Math.abs(ax) > 0.5) cursor = { col: Math.max(0, Math.min(13, cursor.col + (ax > 0 ? 1 : -1))), row: cursor.row };
          else cursor = { col: cursor.col, row: cursor.row ? 0 : 1 };
          cursorOn = true;
          uiSfx('move');
        }
        if (phase === 'move') {
          if (['left', 'right', 'up', 'down'].some(hit) && wake()) return;
          if (hit('left')) {
            cursor = { col: Math.max(0, cursor.col - 1), row: cursor.row };
            cursorOn = true;
            uiSfx('move');
          }
          if (hit('right')) {
            cursor = { col: Math.min(13, cursor.col + 1), row: cursor.row };
            cursorOn = true;
            uiSfx('move');
          }
          if (hit('up')) {
            cursor = { col: cursor.col, row: 0 };
            cursorOn = true;
            uiSfx('move');
          }
          if (hit('down')) {
            cursor = { col: cursor.col, row: 1 };
            cursorOn = true;
            uiSfx('move');
          }
        }
        if (cancel) {
          if (phase === 'move' && selected !== null && selected !== undefined) {
            selected = null;
            drag = null;
            hover = null;
            updateHud();
            uiSfx('back');
          } else if (phase !== 'over') {
            openPause();
          }
          return;
        }
        if (back && phase === 'move') {
          undoMove();
          return;
        }
        if (!ok) return;
        if (phase === 'roll') {
          beginRoll(0);
          return;
        }
        if (phase === 'move') {
          if (wake()) return;
          const p = cursorPoint();
          if (selected !== null && selected !== undefined) {
            const mv = moveTo(p);
            if (mv) {
              playHumanMove(mv);
              return;
            }
            if (p === selected) {
              selected = null;
              updateHud();
              uiSfx('back');
              return;
            }
            if (canSelect(p)) {
              selected = p;
              updateHud();
              uiSfx('move');
              return;
            }
            selected = null;
            updateHud();
            return;
          }
          if (canSelect(p)) {
            selected = p;
            updateHud();
            uiSfx('move');
          }
        }
      }

      function drawBanner(c) {
        if (!roundBanner) return;
        const t = simTime - roundBanner.t0;
        if (t < 0 || t > roundBanner.dur) return;
        const a = Math.min(1, t / 0.18, (roundBanner.dur - t) / 0.38);
        const bw = Math.min(L.w * 0.86, 660);
        const bh = Math.min(124, Math.max(74, L.bh * 0.25));
        const x = L.cx - bw / 2;
        const y = L.by + L.bh * 0.5 - bh / 2 - (1 - easeOut(Math.min(1, t / 0.24))) * 10;
        c.save();
        c.globalAlpha = clamp01(a);
        c.fillStyle = 'rgba(18, 10, 6, 0.88)';
        c.beginPath();
        c.roundRect(x, y, bw, bh, 14);
        c.fill();
        c.strokeStyle = roundBanner.gold ? 'rgba(255, 212, 110, 0.8)' : 'rgba(230, 190, 130, 0.55)';
        c.lineWidth = 1.6;
        c.stroke();
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        const fs = Math.max(17, Math.min(40, L.bw * 0.044));
        c.font = `800 ${fs}px Georgia, "Times New Roman", serif`;
        c.fillStyle = '#ffe6b0';
        c.fillText(roundBanner.main, L.cx, y + bh * 0.4, bw - 24);
        c.font = `600 ${Math.max(11, fs * 0.42)}px system-ui, "Segoe UI", Arial, sans-serif`;
        c.fillStyle = 'rgba(236, 222, 200, 0.9)';
        c.fillText(roundBanner.sub, L.cx, y + bh * 0.74, bw - 24);
        c.restore();
      }

      function draw() {
        if (!ctx || !art) return;
        const c = ctx;
        c.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
        c.clearRect(0, 0, view.w, view.h);
        c.drawImage(art, 0, 0, view.w, view.h);
        const fx = {
          L, sprites, dpr: view.dpr, state, anim, drag, selected, legal, cursor, cursorOn, hover, phase, simTime, paused,
          diceAnim, dice: diceShown,
        };
        drawHighlights(c, L, fx);
        drawBoardState(c, L, fx);
        drawCursor(c, L, fx);
        drawDice(c, L, fx);
        drawSteam(c, L, fx);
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
            el.talk.classList.add('tv-hide');
            talkUntil = 0;
          }
        }
        handleInput(dt);
        draw();
      }

      rebuild();
      on(window, 'resize', rebuild);
      on(canvas, 'pointerdown', onPointerDown);
      on(canvas, 'pointermove', onPointerMove);
      on(canvas, 'pointerup', onPointerUp);
      on(canvas, 'pointercancel', onPointerCancel);
      on(canvas, 'lostpointercapture', onPointerCancel);
      on(el.roll, 'click', () => {
        if (phase === 'roll' && !paused && !resultMode) beginRoll(0);
      });
      on(el.undo, 'click', () => {
        if (!paused && !resultMode) undoMove();
      });
      on(el.leave, 'click', () => {
        if (!paused && !resultMode) openPause();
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
        if (k === 'z' || k === 'Z' || k === 'Backspace') undoKey = k;
        else if (k === 'r' || k === 'R') {
          if (phase === 'roll') beginRoll(0);
        }
      });
      updateHud();
      setTalk(pickFrom(TALK.start), 4.4);
      sfx('tea', { volume: 0.6 });
      raf = requestAnimationFrame(frame);
    });
  },
};
