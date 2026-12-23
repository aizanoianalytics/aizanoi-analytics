// Checks for everything the page reads back from localStorage. Older versions, other tabs and hand edits can
// leave any JSON there; a wrong shape must fall back to the default, never stop a page. Pure module.
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const strings = v => (Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string'))] : null);

export const parse = text => { try { return JSON.parse(text); } catch { return null; } };

/** The saved race set-up on top of the defaults; unknown or mistyped values keep the default. */
export function cleanPick(saved, defaults) {
  const out = { ...defaults };
  if (!isObject(saved)) return out;
  if (typeof saved.preset === 'string') out.preset = saved.preset;
  for (const key of ['bots', 'advisorBots']) { const list = strings(saved[key]); if (list) out[key] = list; }
  for (const key of ['blind', 'short', 'noise', 'basketShort']) if (typeof saved[key] === 'boolean') out[key] = saved[key];
  if (+saved.gross >= 1 && +saved.gross <= 2) out.gross = +saved.gross; // contract v2 allows 1×–2× gross
  const market = oneOf(saved.market, ['crypto', 'stocks', 'mixed', 'bist'], null); if (market) out.market = market;
  const tf = oneOf(saved.tf, ['1d', '4h', '1h'], null); if (tf) out.tf = tf;
  for (const key of ['start', 'end']) if (isDay(saved[key])) out[key] = saved[key];
  if (out.market && out.market !== 'crypto') out.tf = '1d'; // stock races are daily only
  if (typeof saved.basketBot === 'string') out.basketBot = saved.basketBot;
  const basketMarket = oneOf(saved.basketMarket, ['crypto', 'stocks', 'mixed', 'bist'], null); if (basketMarket) out.basketMarket = basketMarket;
  return out;
}

/** Races finished in this browser: only records with usable results. */
export function cleanHistory(saved) {
  if (!Array.isArray(saved)) return [];
  return saved.filter(isObject).map(h => ({ ...h, stats: Array.isArray(h.stats) ? h.stats.filter(s => isObject(s) && typeof s.id === 'string' && Number.isFinite(s.final) && Number.isFinite(s.totalReturn)) : [] }));
}

/** The viewer's own basket, or null when nothing usable is stored. */
export function cleanBasket(saved) {
  if (!isObject(saved) || !Array.isArray(saved.rows)) return null;
  const rows = saved.rows.filter(r => isObject(r) && typeof r.s === 'string' && Number.isFinite(r.w))
    .map(r => (Number.isFinite(r.px) && r.px > 0 ? { s: r.s, w: r.w, px: r.px } : { s: r.s, w: r.w }));
  return { value: +saved.value >= 100 && Number.isFinite(+saved.value) ? +saved.value : 100000, shorts: saved.shorts === true, rows };
}
