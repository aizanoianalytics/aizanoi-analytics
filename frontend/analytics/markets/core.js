const finite = Number.isFinite;
const intFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const percentFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

const usdtFractionDigits = (value) => {
  if (!Number.isFinite(value)) return 2;
  const abs = Math.abs(value);
  if (abs === 0) return 2;
  if (abs < 0.0001) return 8;
  if (abs < 0.01) return 6;
  if (abs < 1) return 4;
  return 2;
};

const formatUSDT = (value) => {
  if (!Number.isFinite(value)) return '—';
  const fractionDigits = usdtFractionDigits(value);
  const numberPart = new Intl.NumberFormat('en-US', { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }).format(value);
  return `${numberPart} USDT`;
};

export const formatPercent = (value) => {
  if (!finite(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '\u2212' : '';
  return `${sign}${percentFormat.format(Math.abs(value) * 100)}%`;
};

export const formatLevelPercent = (value) => {
  if (!finite(value)) return '—';
  return `${intFormat.format(Math.abs(value) * 100)}%`;
};

export const formatSignedReturn = (value) => {
  if (!finite(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '\u2212' : '';
  return `${sign}${percentFormat.format(Math.abs(value) * 100)}%`;
};

export const formatPrice = (value, market = 'us') => {
  if (!finite(value)) return '—';
  if (market === 'crypto') return formatUSDT(value);
  return usdFormat.format(value);
};

/** The exchange's listing title without its legal tail: "NVIDIA Corporation - Common Stock" reads "NVIDIA Corporation". */
export const shortName = (name) => {
  const full = String(name ?? '').trim();
  const short = full.replace(/[\s,-]*(?:\b(?:Class [A-Z]|New|Voting))?\s*\b(?:Common Stock|Common Shares|Capital Stock|New York Registry Shares|Ordinary Shares?|American Depositary Shares?)\b.*$/i, '').trim();
  const shareClass = /\bClass ([A-Z])\b/.exec(full.slice(short.length))?.[1];
  return short ? `${short}${shareClass ? ` (Class ${shareClass})` : ''}` : full;
};

/** Three to six round values between low and high, for the price axis. */
export function axisTicks(low, high, count = 5) {
  if (!finite(low) || !finite(high) || high <= low) return finite(low) ? [low] : [];
  const raw = (high - low) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(value => value * magnitude).find(value => value >= raw);
  const ticks = [];
  for (let index = Math.ceil(low / step); index * step <= high + step * 1e-9; index += 1) ticks.push(Number((index * step).toPrecision(12)));
  return ticks;
}

export const formatNumber = (value) => finite(value) ? intFormat.format(value) : '—';

export const detailUrl = (market, slug) => `/analytics/markets/instrument/?market=${encodeURIComponent(market)}&symbol=${encodeURIComponent(slug)}`;

export const slugFromParam = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function sliceTimeframe(candles, timeframe) {
  const calendarDays = { '1M': 30, '3M': 90, '6M': 180, '1Y': 365, '2Y': 365 * 2, '3Y': 365 * 3, '5Y': 365 * 5 };
  if (!candles || !candles.length) return [];
  if (timeframe === 'ALL' || timeframe === 'SINCE_2019' || timeframe === 'CUSTOM') return [...candles];
  const days = calendarDays[timeframe];
  if (!days) return [...candles];
  const lastTs = Number(candles[candles.length - 1]?.t);
  if (!Number.isFinite(lastTs)) return [];
  const cutoff = lastTs - (days * 86400);
  return candles.filter(row => Number(row?.t) >= cutoff);
}

function rolling(values, size, calculate) {
  return values.map((_, index) => {
    if (index + 1 < size) return null;
    const window = values.slice(index + 1 - size, index + 1);
    return window.every(finite) ? calculate(window) : null; // a missing close is not a zero
  });
}

function mean(values) { return values.reduce((sum, value) => sum + value, 0) / values.length; }

function standardDeviation(values) {
  // Population form (divide by n), as Bollinger defines his bands.
  const average = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + ((value - average) ** 2), 0) / values.length);
}

function ema(values, size) {
  const factor = 2 / (size + 1);
  let previous = null;
  return values.map((value, index) => {
    if (index + 1 < size) return null;
    if (previous === null) previous = mean(values.slice(0, size));
    else previous = value * factor + previous * (1 - factor);
    return previous;
  });
}

export function wilderRsi(values, size = 14) {
  if (!Array.isArray(values) || values.length <= size) return (values || []).map(() => null);
  const result = new Array(values.length).fill(null);
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= size; i++) {
    const diff = values[i] - values[i - 1];
    if (diff > 0) gainSum += diff;
    else lossSum -= diff;
  }
  let avgGain = gainSum / size;
  let avgLoss = lossSum / size;
  result[size] = avgLoss === 0 ? (avgGain > 0 ? 100 : 50) : 100 - (100 / (1 + avgGain / avgLoss));
  for (let i = size + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (size - 1) + gain) / size;
    avgLoss = (avgLoss * (size - 1) + loss) / size;
    result[i] = avgLoss === 0 ? (avgGain > 0 ? 100 : 50) : 100 - (100 / (1 + avgGain / avgLoss));
  }
  return result;
}

export function indicatorSeries(candles) {
  const values = candles.map(row => Number.isFinite(row?.c) ? Number(row.c) : (row?.c != null && row.c !== '' && !isNaN(Number(row.c)) ? Number(row.c) : null));
  const sma = (size) => rolling(values, size, mean);
  const sma20 = sma(20);
  const deviation20 = rolling(values, 20, standardDeviation);
  const ema12 = ema(values, 12);
  const ema26 = ema(values, 26);
  const ema50 = ema(values, 50);
  const macd = values.map((_, index) => finite(ema12[index]) && finite(ema26[index]) ? ema12[index] - ema26[index] : null);
  const compactMacd = macd.filter(finite);
  const signalCompact = ema(compactMacd, 9);
  let signalIndex = 0;
  const macdSignal = macd.map(value => finite(value) ? signalCompact[signalIndex++] : null);
  const macdHistogram = macd.map((value, index) => finite(value) && finite(macdSignal[index]) ? value - macdSignal[index] : null);
  return {
    sma20,
    sma50: sma(50),
    sma200: sma(200),
    ema12,
    ema26,
    ema50,
    bollingerUpper: sma20.map((value, index) => finite(value) ? value + 2 * deviation20[index] : null),
    bollingerLower: sma20.map((value, index) => finite(value) ? value - 2 * deviation20[index] : null),
    rsi14: wilderRsi(values),
    macd,
    macdSignal,
    macdHistogram,
    roc12: values.map((value, index) => index < 12 || values[index - 12] === 0 ? null : value / values[index - 12] - 1),
  };
}

export const PICK_HORIZONS = ['return1d', 'return1w', 'return1m', 'return3m', 'return6m', 'return1y', 'return2y', 'return3y', 'returnSince2019'];
/** The published data names an index by its id; a reader sees its name. */
const MEMBERSHIP_LABELS = { sp500:'S&P 500', nasdaq100:'Nasdaq-100', nyse_us100:'NYSE U.S. 100', djia:'Dow Jones', extra:'Other well-known names' };
export const membershipLabel = (id) => MEMBERSHIP_LABELS[id] || id;

export const PICK_HORIZON_LABELS = { return1d:'1D', return1w:'1W', return1m:'1M', return3m:'3M', return6m:'6M', return1y:'1Y', return2y:'2Y', return3y:'3Y', returnSince2019:'Since 2019' };

export function evaluateMomentumEligibility(row) {
  const statuses = Object.fromEntries(PICK_HORIZONS.map(key => {
    const value = row?.[key];
    return [key, Number.isFinite(value) ? (value > 0 ? 'positive' : value < 0 ? 'negative' : 'flat') : 'missing'];
  }));
  const positiveCount = Object.values(statuses).filter(status => status === 'positive').length;
  const negativeCount = Object.values(statuses).filter(status => status === 'negative').length;
  const validCount = Object.values(statuses).filter(status => status !== 'missing').length;
  const strong = positiveCount >= 8;
  const weak = negativeCount >= 8;
  return { eligibility: strong ? 'strong' : weak ? 'weak' : 'ineligible', positiveCount, negativeCount, validCount, statuses };
}

export function pickMomentumRows(rows) {
  return rows
    .map(row => ({ row, eligibility: evaluateMomentumEligibility(row) }))
    .filter(entry => entry.eligibility.eligibility !== 'ineligible')
    .sort((a, b) => {
      if (a.eligibility.eligibility !== b.eligibility.eligibility) return a.eligibility.eligibility === 'strong' ? -1 : 1;
      const countDelta = a.eligibility.eligibility === 'strong'
        ? b.eligibility.positiveCount - a.eligibility.positiveCount
        : b.eligibility.negativeCount - a.eligibility.negativeCount;
      if (countDelta) return countDelta;
      const yDelta = a.eligibility.eligibility === 'strong'
        ? (Number.isFinite(b.row.return1y) ? b.row.return1y : -Infinity) - (Number.isFinite(a.row.return1y) ? a.row.return1y : -Infinity)
        : (Number.isFinite(a.row.return1y) ? a.row.return1y : Infinity) - (Number.isFinite(b.row.return1y) ? b.row.return1y : Infinity);
      if (yDelta) return yDelta;
      return String(a.row.ticker).localeCompare(String(b.row.ticker));
    })
    .map(entry => entry.row);
}

export function sortRows(rows, key, direction = 'desc') {
  const ascending = direction === 'asc';
  return [...rows].sort((left, right) => {
    const a = left[key]; const b = right[key];
    const aMissing = a == null || (typeof a === 'number' && !finite(a));
    const bMissing = b == null || (typeof b === 'number' && !finite(b));
    if (aMissing && bMissing) return 0;
    if (aMissing) return 1;
    if (bMissing) return -1;
    if (typeof a === 'string' || typeof b === 'string') {
      const cmp = String(a).localeCompare(String(b));
      return ascending ? cmp : -cmp;
    }
    return ascending ? a - b : b - a;
  });
}

/** A performance filter counts only once its limits are filled in; until then it hides nothing. */
export function isPerformanceActive(performance) {
  return Boolean(performance?.horizon) && finite(performance.min) && (performance.op !== 'between' || finite(performance.max));
}

export function filterRows(rows, options = {}) {
  const {
    query = '',
    exchange = '',
    membership = '',
    memberships = [],
    minPrice = null,
    maxPrice = null,
    performance = null,
    priceMode = 'price',
  } = options;
  const needle = String(query || '').trim().toLowerCase();
  return rows.filter(row => {
    if (needle) {
      const haystack = `${row.ticker || ''} ${row.name || ''}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    if (exchange && row.exchange !== exchange) return false;
    const rowMemberships = Array.isArray(row.memberships) ? row.memberships : [];
    const wantedMemberships = memberships.length ? memberships : (membership ? [membership] : []);
    if (wantedMemberships.length && !wantedMemberships.some(value => rowMemberships.includes(value))) return false;
    const priceField = row.latestPrice ?? row.latest;
    if (finite(minPrice) && (!finite(priceField) || priceField < minPrice)) return false;
    if (finite(maxPrice) && (!finite(priceField) || priceField > maxPrice)) return false;
    if (isPerformanceActive(performance)) {
      const value = row[performance.horizon];
      if (!finite(value)) return false;
      const min = performance.min; const max = performance.max;
      if (performance.op === 'gt' && value <= min) return false;
      if (performance.op === 'lt' && value >= min) return false;
      if (performance.op === 'between' && (value < Math.min(min, max) || value > Math.max(min, max))) return false;
    }
    return true;
  });
}

export function paginate(rows, page, pageSize) {
  const total = rows.length;
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * safeSize;
  const end = Math.min(start + safeSize, total);
  return { rows: rows.slice(start, end), page: safePage, pageSize: safeSize, total, totalPages, start, end };
}

export function toISODate(seconds) {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

export function filterHistoryRows(rows, { dateFrom = '', dateTo = '', search = '' } = {}) {
  const fromMs = dateFrom ? Date.parse(`${dateFrom}T00:00:00Z`) : null;
  const toMs = dateTo ? Date.parse(`${dateTo}T23:59:59Z`) : null;
  const term = String(search || '').trim();
  return (rows || []).filter(row => {
    const ms = row.t * 1000;
    if (fromMs != null && Number.isFinite(fromMs) && ms < fromMs) return false;
    if (toMs != null && Number.isFinite(toMs) && ms > toMs) return false;
    if (term && !toISODate(row.t).includes(term)) return false;
    return true;
  });
}

export function historyDailyChange(row, rows, index) {
  const previous = rows[index - 1];
  if (!previous || !Number.isFinite(previous.c) || !Number.isFinite(row.c)) return null;
  return row.c / previous.c - 1;
}

export function activeFilterChips(state) {
  const chips = [];
  if (state.query) chips.push({ key:'q', label:`Search "${state.query}"`, value:state.query });
  if (state.exchange) chips.push({ key:'exchange', label:`Exchange ${state.exchange}`, value:state.exchange });
  if (state.membership) chips.push({ key:'membership', label:`Index ${membershipLabel(state.membership)}`, value:state.membership });
  if (finite(state.minPrice) || finite(state.maxPrice)) {
    const lo = finite(state.minPrice) ? intFormat.format(state.minPrice) : '0';
    const hi = finite(state.maxPrice) ? intFormat.format(state.maxPrice) : '\u221e';
    chips.push({ key:'price', label:`Price ${lo}–${hi}`, value:'price' });
  }
  if (isPerformanceActive(state.performance)) {
    const horizonLabel = PICK_HORIZON_LABELS[state.performance.horizon] || state.performance.horizon;
    const op = state.performance.op;
    const min = finite(state.performance.min) ? `${intFormat.format(state.performance.min * 100)}%` : '';
    const max = finite(state.performance.max) ? `${intFormat.format(state.performance.max * 100)}%` : '';
    let label = `${horizonLabel} ${op === 'gt' ? '>' : op === 'lt' ? '<' : 'between'} ${min}${op === 'between' ? ` and ${max}` : ''}`;
    chips.push({ key:'performance', label, value:'performance' });
  }
  return chips;
}

export function defaultState(overrides = {}) {
  return {
    market:'us',
    view:'main',
    query:'',
    sort:{ key:'return1d', direction:'desc' },
    exchange:'',
    membership:'',
    minPrice:null,
    maxPrice:null,
    performance:{ horizon:'', op:'gt', min:null, max:null },
    priceMode:'price',
    filtersOpen:false,
    page:1,
    pageSize:100,
    ...overrides,
  };
}

const nthWeekday = (year, month, weekday, n) => 1 + (weekday - new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 7) % 7 + (n - 1) * 7;

function goodFriday(year) {
  // Anonymous Gregorian computus, then two days back from Easter Sunday.
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const easter = Date.UTC(year, Math.floor((h + l - 7 * m + 114) / 31) - 1, (h + l - 7 * m + 114) % 31 + 1);
  return new Date(easter - 2 * 86400000).toISOString().slice(0, 10);
}

/** 'closed' on full NYSE/Nasdaq holidays, 'early' on 13:00 ET closes, otherwise ''. `day` is a New York date (YYYY-MM-DD). */
export function usHolidayState(day) {
  const [year, month, date] = day.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay();
  // A holiday on Sunday is kept on Monday, one on Saturday on Friday.
  const observed = (m, d) => {
    const own = new Date(Date.UTC(year, m - 1, d));
    const shift = own.getUTCDay() === 0 ? 1 : own.getUTCDay() === 6 ? -1 : 0;
    return new Date(own.getTime() + shift * 86400000).toISOString().slice(0, 10) === day;
  };
  const monthDay = (m, d) => month === m && date === d;
  const lastMondayOfMay = nthWeekday(year, 5, 1, 5) > 31 ? nthWeekday(year, 5, 1, 4) : nthWeekday(year, 5, 1, 5);
  const thanksgiving = nthWeekday(year, 11, 4, 4);
  if (observed(1, 1) || monthDay(1, nthWeekday(year, 1, 1, 3)) || monthDay(2, nthWeekday(year, 2, 1, 3)) || goodFriday(year) === day
    || monthDay(5, lastMondayOfMay) || observed(6, 19) || observed(7, 4) || monthDay(9, nthWeekday(year, 9, 1, 1))
    || monthDay(11, thanksgiving) || observed(12, 25)) return 'closed';
  if (monthDay(11, thanksgiving + 1) || (weekday >= 1 && weekday <= 4 && (monthDay(12, 24) || monthDay(7, 3)))) return 'early';
  return '';
}

export function marketSessionState(market, date = new Date()) {
  if (market === 'crypto') {
    return {
      open:true,
      live:false,
      label:'Crypto \u00b7 last closing price, not live',
      session:'Trades around the clock \u00b7 closing and 4-hour prices shown here',
    };
  }
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone:'America/New_York', weekday:'short', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' }).formatToParts(date).map(part => [part.type, part.value]));
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const weekday = !['Sat','Sun'].includes(parts.weekday);
  const holiday = usHolidayState(`${parts.year}-${parts.month}-${parts.day}`);
  const open = weekday && holiday !== 'closed' && minutes >= 570 && minutes < (holiday === 'early' ? 780 : 960);
  return {
    open,
    live:false,
    label: open
      ? 'US market open \u00b7 last closing price shown, not live'
      : 'US market closed \u00b7 last closing price shown',
    session: holiday === 'closed' ? 'US market holiday' : holiday === 'early' ? 'Early close \u00b7 09:30\u201313:00 ET' : open ? 'Regular session 09:30\u201316:00 ET' : 'Outside 09:30\u201316:00 ET',
  };
}

export const COMPACT_PRICE_COLUMNS = [
  { key:'latestPrice', label:'Latest' },
  { key:'return1d', label:'1D %' },
  { key:'price1y', label:'1Y ago' },
];

export const COMPACT_CHANGE_COLUMNS = [
  { key:'return1d', label:'1D' },
  { key:'return1w', label:'1W' },
  { key:'return1y', label:'1Y' },
];

export const RANKING_PRESETS = [
  { id:'1d-up', label:'Today \u00b7 Winners', key:'return1d', descending:true },
  { id:'1d-down', label:'Today \u00b7 Losers', key:'return1d', descending:false },
  { id:'1w-up', label:'1 Week \u00b7 Winners', key:'return1w', descending:true },
  { id:'1w-down', label:'1 Week \u00b7 Losers', key:'return1w', descending:false },
  { id:'1y-up', label:'52 Weeks \u00b7 Winners', key:'return1y', descending:true },
  { id:'1y-down', label:'52 Weeks \u00b7 Losers', key:'return1y', descending:false },
];

export function formatShortDate(value) {
  if (!value) return '\u2014';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '\u2014';
  return date.toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' });
}

/** Trading day of a bar: seconds or ISO text, always the UTC date, so it is the same day for every visitor. */
export function formatTradingDay(value) {
  const date = typeof value === 'number' ? new Date(value * 1000) : new Date(value || NaN);
  return Number.isNaN(date.getTime()) ? '\u2014' : date.toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric', timeZone:'UTC' });
}

/** What the visitor must know about the published data of one market, or ''. */
export function dataNotice(health, market, now = Date.now()) {
  const own = health?.[market];
  const latest = Date.parse(own?.latestObservationAt || '');
  // Normal pauses stay below this: a long US weekend (Thursday's bar until Monday evening), a closed daily crypto bar.
  const limitDays = market === 'crypto' ? 3 : 6;
  const age = Number.isFinite(latest) ? Math.floor((now - latest) / 86400000) : 0;
  if (age > limitDays) return `These figures are ${age} days old: the last published close is from ${formatTradingDay(own.latestObservationAt)}.`;
  const status = own?.status ?? health?.status;
  if (status && status !== 'complete') {
    const missing = own?.failedCurrentRefresh?.length || 0;
    return missing ? `The last refresh missed ${missing} of ${own.expected ?? own.published} names; they show their previous close.`
      : `The last update had problems, so these are the prices from the update before (${formatShortDate(health.completedAt)}).`;
  }
  return '';
}

export function horizonSignLine(row, horizons = PICK_HORIZONS) {
  return horizons.map(key => {
    const value = row?.[key];
    if (!Number.isFinite(value)) return '\u2014';
    if (value > 0) return '+';
    if (value < 0) return '\u2212';
    return '0';
  }).join('');
}

export const PRICE_COLUMNS = [
  { key:'latestPrice', label:'Latest' },
  { key:'previousPrice', label:'Previous' },
  { key:'price1w', label:'1W' },
  { key:'price1m', label:'1M' },
  { key:'price3m', label:'3M' },
  { key:'price6m', label:'6M' },
  { key:'price1y', label:'1Y' },
  { key:'price2y', label:'2Y' },
  { key:'price3y', label:'3Y' },
  { key:'price2019', label:'2019' },
];

// What the table opens with: the price, what it did today, and where it stood a week and a year ago.
export const PRICE_VIEW_COLUMNS = [
  { key:'latestPrice', label:'Latest' },
  { key:'return1d', label:'1D %' },
  { key:'price1w', label:'1W ago' },
  { key:'price1y', label:'1Y ago' },
];

export const CHANGE_COLUMNS = [
  { key:'return1d', label:'1D' },
  { key:'return1w', label:'1W' },
  { key:'return1m', label:'1M' },
  { key:'return3m', label:'3M' },
  { key:'return6m', label:'6M' },
  { key:'return1y', label:'1Y' },
  { key:'return2y', label:'2Y' },
  { key:'return3y', label:'3Y' },
  { key:'returnSince2019', label:'Since 2019' },
];

export const HORIZON_CARDS = [
  { key:'return1d', label:'1D' },
  { key:'return1w', label:'1W' },
  { key:'return1m', label:'1M' },
  { key:'return3m', label:'3M' },
  { key:'return6m', label:'6M' },
  { key:'return1y', label:'1Y' },
  { key:'return2y', label:'2Y' },
  { key:'return3y', label:'3Y' },
  { key:'returnSince2019', label:'Since 2019' },
];
