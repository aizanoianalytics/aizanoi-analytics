import {
  axisTicks,
  detailUrl,
  filterHistoryRows,
  formatNumber,
  formatPrice,
  formatSignedReturn,
  formatTradingDay,
  historyDailyChange,
  indicatorSeries,
  shortName,
  sliceTimeframe,
  slugFromParam,
  toISODate,
} from '../core.js';

const DATA_ROOT = '/analytics/markets/data';
const params = new URLSearchParams(location.search);
const market = ['us', 'crypto'].includes(params.get('market')) ? params.get('market') : 'us';
const symbol = slugFromParam(params.get('symbol'));
const requestedFrequency = params.get('frequency');
const requestedTimeframe = params.get('timeframe');

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));
}

const HORIZONS = [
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

const TIMEFRAMES = [
  { key:'1M', label:'1M' },
  { key:'3M', label:'3M' },
  { key:'6M', label:'6M' },
  { key:'1Y', label:'1Y' },
  { key:'2Y', label:'2Y' },
  { key:'3Y', label:'3Y' },
  { key:'5Y', label:'5Y' },
  { key:'SINCE_2019', label:'Since 2019' },
  { key:'CUSTOM', label:'Custom' },
];
const TIMEFRAME_KEYS = new Set(TIMEFRAMES.map(item => item.key));

function syncUrl() {
  const next = new URLSearchParams(location.search);
  next.set('market', market);
  next.set('symbol', symbol);
  if (state.frequency === '4h') next.set('frequency', '4h');
  else next.delete('frequency');
  if (state.timeframe !== '1Y') next.set('timeframe', state.timeframe);
  else next.delete('timeframe');
  history.replaceState(null, '', `${location.pathname}?${next}`);
}

const state = {
  payload: null,
  summary: null,
  frequency: '1d',
  timeframe: '1Y',
  chartDateFrom: '',
  chartDateTo: '',
  historyDateFrom: '',
  historyDateTo: '',
  selectedDate: '',
  selectedTimestamp: null,
  historyPage: 1,
  historyPageSize: 100,
  historySearch: '',
  indicators: new Set(['sma50', 'sma200']),
  oscillators: new Set(['rsi14']),
  universe: [],
  selectedPoint: null,
  cachedIndicatorKey: null,
  cachedIndicators: null,
  cachedSourceOffset: 0,
};

async function json(path) {
  const response = await fetch(path, { cache: 'default' });
  if (!response.ok) throw new Error(`Instrument data unavailable (${response.status})`);
  return response.json();
}

function findExtremes(...arrays) {
  let low = Infinity;
  let high = -Infinity;
  for (const arr of arrays) {
    if (!arr) continue;
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i];
      if (Number.isFinite(v)) {
        if (v < low) low = v;
        if (v > high) high = v;
      }
    }
  }
  return [low === Infinity ? 0 : low, high === -Infinity ? 1 : high];
}

const OSCILLATOR_HEIGHT = 96;
// The drawing uses the width it is shown at, so text and lines keep their size on a phone.
let chartWidth = 900;
function chartBox() {
  const highest = (state.payload.daily || []).reduce((top, row) => Math.max(top, row.c || 0), 0);
  const right = Math.min(92, 20 + 7 * axisPrice(highest).length);
  return { width:chartWidth, plot:chartWidth - right, height:chartWidth < 560 ? 240 : 340 };
}
function measureChart() {
  const stage = document.querySelector('[data-chart-stage]');
  if (!stage?.clientWidth) return false;
  const style = getComputedStyle(stage);
  const next = Math.max(240, Math.round(stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)));
  const changed = Math.abs(next - chartWidth) > 1;
  chartWidth = next;
  return changed;
}

const axisPrice = value => formatPrice(value, market).replace(' USDT', '');

/** Index and label of the first bar of each month, quarter or year, thinned out to what fits. */
function dateTicks(rows, plot) {
  const room = Math.max(2, Math.floor(plot / 76));
  const spanDays = (rows.at(-1).t - rows[0].t) / 86400;
  const kind = spanDays > 1200 ? 'year' : spanDays > 62 ? 'month' : 'day';
  const parts = row => { const iso = toISODate(row.t); return kind === 'year' ? iso.slice(0, 4) : kind === 'month' ? iso.slice(0, 7) : iso; };
  const starts = [];
  for (let index = 1; index < rows.length; index += 1) if (parts(rows[index]) !== parts(rows[index - 1])) starts.push(index);
  const step = Math.ceil(starts.length / room) || 1;
  return starts.filter((_, order) => order % step === 0).map(index => {
    const date = new Date(rows[index].t * 1000);
    const label = kind === 'year' ? String(date.getUTCFullYear())
      : date.toLocaleDateString('en-US', kind === 'month' ? { month:'short', ...(spanDays > 400 ? { year:'2-digit' } : {}), timeZone:'UTC' } : { month:'short', day:'numeric', timeZone:'UTC' });
    return { index, label };
  });
}

function pathPoints(values, width, height, min, spread) {
  return values.map((value, index) => Number.isFinite(value)
    ? `${index / Math.max(values.length - 1, 1) * width},${height - (value - min) / spread * height}`
    : '').filter(Boolean).join(' ');
}

function polyline(values, className, width, height, min, spread) {
  const points = pathPoints(values, width, height, min, spread);
  return points ? `<polyline class="${className}" points="${points}"/>` : '';
}

function histoBars(values, width, height, vMin, range) {
  if (!values.length) return '';
  const bars = [];
  const zeroY = height - (0 - vMin) / range * height;
  const n = Math.max(values.length - 1, 1);
  for (let i = 0; i < values.length; i++) {
    const val = values[i];
    if (!Number.isFinite(val)) continue;
    const x = (i / n) * width;
    const yVal = height - (val - vMin) / range * height;
    const yTop = Math.min(yVal, zeroY);
    const barHeight = Math.max(1, Math.abs(yVal - zeroY));
    bars.push(`<rect class="macd-histogram macd-histogram--${val >= 0 ? 'positive' : 'negative'}" x="${x - 1.5}" y="${yTop}" width="3" height="${barHeight}"/>`);
  }
  return bars.join('');
}

// Bars carry UTC time stamps: a trading day reads the same in every time zone.
function pointLabel(row) {
  const day = formatTradingDay(row.t);
  return state.frequency === '4h' ? `${day}, ${new Date(row.t * 1000).toISOString().slice(11, 16)} UTC` : day;
}

// The selection is a day, or the exact time stamp of a four-hour bar.
function selectedIndexIn(rows) {
  const exact = rows.findIndex(row => String(row.t) === state.selectedDate);
  return exact >= 0 ? exact : rows.findIndex(row => toISODate(row.t) === state.selectedDate);
}

const selectedDay = () => /^\d+$/.test(state.selectedDate) ? toISODate(Number(state.selectedDate)) : state.selectedDate;

function renderChart() {
  const box = chartBox();
  const W = box.plot;
  const H = box.height;
  const OH = OSCILLATOR_HEIGHT;
  const source = state.frequency === '4h' ? state.payload.fourHour : state.payload.daily;
  if (!source) return '<p class="market-no-data">There are no prices for this period.</p>';
  if (state.timeframe === 'CUSTOM' && state.chartDateFrom && state.chartDateTo && state.chartDateFrom > state.chartDateTo) {
    return '<p class="market-no-data market-validation-error">Invalid date range: "From" date must be earlier than "To" date.</p>';
  }
  const selected = state.timeframe === 'CUSTOM'
    ? source.filter(row => (!state.chartDateFrom || row.t * 1000 >= Date.parse(`${state.chartDateFrom}T00:00:00Z`)) && (!state.chartDateTo || row.t * 1000 <= Date.parse(`${state.chartDateTo}T23:59:59Z`)))
    : sliceTimeframe(source, state.timeframe);
  if (selected.length < 2) return '<p class="market-no-data">There are no prices for this period.</p>';

  const allIndicators = indicatorSeries(source);
  const offset = source.findIndex(row => row.t === selected[0].t);
  const sliced = Object.fromEntries(Object.entries(allIndicators).map(([key, values]) => [key, values.slice(offset, offset + selected.length)]));
  state.cachedSourceOffset = offset;

  const closes = selected.map(row => row.c);
  const overlayKeys = [...state.indicators].flatMap(key => key === 'bollinger' ? ['bollingerUpper', 'bollingerLower'] : [key]);
  const overlays = overlayKeys.flatMap(key => sliced[key] || []).filter(Number.isFinite);
  const [low, high] = findExtremes(closes, overlays);
  const spread = high - low || 1;
  const colors = { sma20:'i-sma20', sma50:'i-sma50', sma200:'i-sma200', ema12:'i-ema12', ema26:'i-ema26', ema50:'i-ema50', bollingerUpper:'i-band', bollingerLower:'i-band' };
  const overlayLines = overlayKeys.map(key => polyline(sliced[key], colors[key], W, H, low, spread)).join('');

  const start = pointLabel(selected[0]);
  const end = pointLabel(selected.at(-1));
  const ticks = [low, low + spread * 0.5, high].map(value => formatPrice(value, market));

  const markerIndex = state.selectedDate ? selectedIndexIn(selected) : (state.selectedPoint ?? -1);
  const markerX = markerIndex >= 0 ? markerIndex / Math.max(selected.length - 1, 1) * W : null;
  const marker = markerX !== null
    ? `<line class="selected-date-marker" x1="${markerX}" y1="0" x2="${markerX}" y2="${H}"/>`
    : '';
  const markerDot = markerX !== null ? `<circle class="selected-date-dot" cx="${markerX}" cy="${H - ((Number.isFinite(closes[markerIndex]) ? closes[markerIndex] : low) - low) / spread * H}" r="5"/>` : '';

  const overlayValuesAt = (idx) => overlayKeys.map(key => [key, sliced[key]?.[idx]]).filter(([, v]) => Number.isFinite(v));
  const tooltipPoint = markerIndex >= 0 ? {
    date: pointLabel(selected[markerIndex]),
    close: closes[markerIndex],
    overlays: overlayValuesAt(markerIndex),
  } : null;

  const y = value => H - (value - low) / spread * H;
  const x = index => index / Math.max(selected.length - 1, 1) * W;
  const last = closes.findLast(Number.isFinite);
  const priceGrid = axisTicks(low, high).map(value => `<line class="chart-grid" x1="0" y1="${y(value)}" x2="${W}" y2="${y(value)}"/>${Math.abs(y(value) - y(last)) < 13 ? '' : `<text class="chart-axis" x="${W + 8}" y="${y(value) + 4}">${esc(axisPrice(value))}</text>`}`).join('');
  const days = dateTicks(selected, W);
  const dateGrid = days.map(({ index }) => `<line class="chart-grid" x1="${x(index)}" y1="0" x2="${x(index)}" y2="${H}"/>`).join('');
  const dateLabels = days.map(({ index, label }) => `<text class="chart-axis" x="${Math.min(W - 20, Math.max(20, x(index)))}" y="${H + 20}" text-anchor="middle">${esc(label)}</text>`).join('');
  const pricePoints = pathPoints(closes, W, H, low, spread);
  const lastLabel = `<rect class="chart-last" x="${W + 2}" y="${y(last) - 9}" width="${box.width - W - 2}" height="18" rx="5"/><text class="chart-last-label" x="${W + 8}" y="${y(last) + 4}">${esc(axisPrice(last))}</text>`;

  const svg = `<figure class="instrument-chart" data-chart>
    <figcaption data-chart-summary>Closing prices of ${esc(shortName(state.payload.name))} from ${esc(start)} to ${esc(end)}. Range ${esc(ticks[0])} – ${esc(ticks[2])}. Selected value: ${tooltipPoint ? `${esc(tooltipPoint.date)} · Close ${formatPrice(tooltipPoint.close, market)}` : 'move pointer or tap to inspect'}.</figcaption>
    <svg class="price-chart" viewBox="0 0 ${box.width} ${H + 38}" role="img" aria-label="Closing-price chart" tabindex="0" data-chart-svg>
      <g transform="translate(0 10)">${dateGrid}${priceGrid}<polygon class="chart-area" points="0,${H} ${pricePoints} ${W},${H}"/>${overlayLines}${polyline(closes, 'i-price', W, H, low, spread)}${marker}${markerDot}<line class="chart-cursor" data-chart-cursor x1="0" y1="0" x2="0" y2="${H}" hidden/>${lastLabel}${dateLabels}</g>
      <rect class="chart-hit-area" x="0" y="0" width="${W}" height="${H}" fill="transparent" data-chart-hit/>
    </svg>
    <div class="chart-tooltip" data-chart-tooltip hidden></div>
  </figure>`;
  const oscillatorSvg = (caption, label, body, levels) => `<figure class="instrument-oscillator"><figcaption>${caption}</figcaption><svg class="oscillator-chart" viewBox="0 0 ${box.width} ${OH + 12}" role="img" aria-label="${label}"><g transform="translate(0 6)">${body}${levels.map(([at, text]) => `<text class="chart-axis" x="${W + 8}" y="${at + 4}">${esc(text)}</text>`).join('')}</g></svg></figure>`;

  const oscillators = [...state.oscillators].map(key => {
    if (key === 'macd') {
      const macdValues = sliced.macd || [];
      const signalValues = sliced.macdSignal || [];
      const histogram = sliced.macdHistogram || [];
      const visible = [...macdValues, ...signalValues, ...histogram].filter(Number.isFinite);
      if (!visible.length) return '';
      const [vMin, vMax] = findExtremes(visible);
      const range = (vMax - vMin) || 1;
      const zeroY = OH + vMin / range * OH;
      const lines = `${polyline(macdValues, 'i-macd', W, OH, vMin, range)}${polyline(signalValues, 'i-macd-signal', W, OH, vMin, range)}`;
      const zeroLine = `<line class="macd-zero" x1="0" y1="${zeroY}" x2="${W}" y2="${zeroY}"/>`;
      return oscillatorSvg('MACD 12/26/9 · signal EMA 9 · histogram', 'MACD oscillator', `${histoBars(histogram, W, OH, vMin, range)}${zeroLine}${lines}`, [[zeroY, '0']]);
    }
    if (key === 'rsi14') {
      const values = sliced.rsi14 || [];
      if (!values.filter(Number.isFinite).length) return '';
      const level = value => OH - value / 100 * OH;
      const guide = (value, modifier) => `<line class="chart-guide${modifier}" x1="0" y1="${level(value)}" x2="${W}" y2="${level(value)}"/>`;
      return oscillatorSvg('RSI 14 (30/50/70 guides)', 'RSI oscillator', `${guide(50, '')}${guide(70, ' chart-guide--high')}${guide(30, ' chart-guide--low')}${polyline(values, 'i-rsi14', W, OH, 0, 100)}`, [[level(70), '70'], [level(30), '30']]);
    }
    if (key === 'roc12') {
      const values = sliced.roc12 || [];
      const visible = values.filter(Number.isFinite);
      if (!visible.length) return '';
      const [vMin, vMax] = findExtremes(visible);
      const low0 = Math.min(vMin, 0);
      const range = (Math.max(vMax, 0) - low0) || 1;
      const zeroY = OH + low0 / range * OH;
      return oscillatorSvg('ROC 12 (Rate of Change)', 'ROC 12 oscillator', `<line class="chart-guide" x1="0" y1="${zeroY}" x2="${W}" y2="${zeroY}"/>${polyline(values, 'i-roc12', W, OH, low0, range)}`, [[zeroY, '0%'], ...(vMax > 0 && zeroY > 24 ? [[8, formatSignedReturn(vMax)]] : [])]);
    }
    return '';
  }).filter(Boolean).join('');

  const indicatorKey = `${state.frequency}:${source.length}:${source[0]?.t || ''}:${source.at(-1)?.t || ''}`;
  state.cachedIndicatorKey = indicatorKey;
  state.cachedIndicators = allIndicators;

  return `${svg}${oscillators}`;
}

function updateChartTooltip(visibleIndex, visibleSource) {
  const tooltip = document.querySelector('[data-chart-tooltip]');
  if (!tooltip) return;
  if (visibleIndex == null || visibleIndex < 0 || visibleIndex >= visibleSource.length) {
    tooltip.hidden = true;
    tooltip.removeAttribute('data-active');
    return;
  }
  const point = visibleSource[visibleIndex];
  if (!point || !Number.isFinite(point.c)) {
    tooltip.hidden = true;
    tooltip.removeAttribute('data-active');
    return;
  }
  const source = state.frequency === '4h' ? state.payload.fourHour : state.payload.daily;
  const overlayKeys = [...state.indicators].flatMap(key => key === 'bollinger' ? ['bollingerUpper', 'bollingerLower'] : [key]);
  const cacheKey = `${state.frequency}:${source.length}:${source[0]?.t || ''}:${source.at(-1)?.t || ''}`;
  const indicators = state.cachedIndicatorKey === cacheKey ? state.cachedIndicators : indicatorSeries(source);
  const fullIndex = (state.cachedSourceOffset || 0) + visibleIndex;
  const overlayRows = overlayKeys.map(key => [key, indicators[key]?.[fullIndex]]).filter(([, v]) => Number.isFinite(v));
  const date = pointLabel(point);
  tooltip.innerHTML = `<strong>${date}</strong><span>Close ${formatPrice(point.c, market)}</span>${overlayRows.map(([key, value]) => `<span class="tooltip-study"><span class="study-swatch study-swatch--${key.startsWith('bollinger') ? 'bollinger' : esc(key)}"></span>${esc(STUDY_NAMES[key] || key)} ${formatPrice(value, market)}</span>`).join('')}`;
  tooltip.hidden = false;
  tooltip.setAttribute('data-active', '');
}

const STUDY_NAMES = { sma20:'SMA 20', sma50:'SMA 50', sma200:'SMA 200', ema12:'EMA 12', ema26:'EMA 26', ema50:'EMA 50', bollingerUpper:'Upper band', bollingerLower:'Lower band' };

const HORIZON_TO_TIMEFRAME = {
  return1d:'1M', return1w:'1M', return1m:'1M', return3m:'3M', return6m:'6M',
  return1y:'1Y', return2y:'2Y', return3y:'3Y', returnSince2019:'SINCE_2019',
};

function renderHorizonCards(row) {
  return `<section class="instrument-horizons" data-horizons><h2 class="visually-hidden">Performance horizons</h2><div class="instrument-horizon-grid">${HORIZONS.map(horizon => `<button type="button" class="instrument-horizon-card" data-horizon-key="${esc(horizon.key)}" data-horizon-timeframe="${esc(HORIZON_TO_TIMEFRAME[horizon.key])}" aria-pressed="${state.timeframe !== '1M' ? HORIZON_TO_TIMEFRAME[horizon.key] === state.timeframe : horizon.key === 'return1m'}"><span>${esc(horizon.label)}</span><strong class="${Number.isFinite(row?.[horizon.key]) ? (row[horizon.key] >= 0 ? 'is-positive' : 'is-negative') : ''}">${formatSignedReturn(row?.[horizon.key])}</strong></button>`).join('')}</div></section>`;
}

function renderHistory(state) {
  const rows = (state.frequency === '4h' ? state.payload.fourHour : state.payload.daily) || [];
  if (!rows.length) return '<p class="market-no-data">No past prices yet.</p>';
  const rangeInvalid = Boolean(state.historyDateFrom && state.historyDateTo && state.historyDateFrom > state.historyDateTo);
  // Newest first: the last close is what a visitor looks for; the changes still use the previous bar.
  const filtered = rangeInvalid
    ? []
    : filterHistoryRows(rows, { dateFrom: state.historyDateFrom, dateTo: state.historyDateTo, search: state.historySearch }).reverse();
  const indexByRow = new Map(rows.map((row, index) => [row, index]));
  const page = paginateFiltered(filtered, state.historyPage, state.historyPageSize);
  state.historyPage = page.page; // a search can leave the stored page past the end
  const is4h = state.frequency === '4h';
  const tableRows = page.rows.map((row) => {
    const dateStr = is4h
      ? new Date(row.t * 1000).toISOString().replace('T', ' ').slice(0, 16)
      : toISODate(row.t);
    const rowId = is4h ? String(row.t) : toISODate(row.t);
    const change = historyDailyChange(row, rows, indexByRow.get(row));
    const isSelected = state.selectedTimestamp
      ? state.selectedTimestamp === row.t
      : state.selectedDate === (is4h ? dateStr : toISODate(row.t));
    return `<tr class="${isSelected ? 'is-selected' : ''}" data-history-symbol="${esc(rowId)}" data-timestamp="${row.t}" tabindex="0"><td>${esc(dateStr)}</td><td>${formatPrice(row.c, market)}</td><td class="${Number.isFinite(change) ? (change >= 0 ? 'is-positive' : 'is-negative') : ''}">${formatSignedReturn(change)}</td></tr>`;
  }).join('');
  const emptyMessage = rangeInvalid
    ? 'Invalid date range: “From” date must be earlier than “To” date.'
    : 'No prices match this search.';
  return `<section class="instrument-history" data-history><header><h2>Historical prices <small>${state.frequency === '4h' ? '4 hour' : 'daily'}</small></h2>
    <form data-history-filter><label>Search date<input type="search" data-history-search placeholder="YYYY-MM-DD" value="${esc(state.historySearch)}"></label>
    <label>From<input type="date" data-history-from value="${esc(state.historyDateFrom)}"></label>
    <label>To<input type="date" data-history-to value="${esc(state.historyDateTo)}"></label>
    <button type="submit">Apply</button></form></header>
    <div class="market-table-wrap"><table class="market-table" data-history-table><thead><tr><th>Date${is4h ? ' (UTC)' : ''}</th><th>Close</th><th>${state.frequency === '4h' ? 'Change over 4 h' : 'Daily change'}</th></tr></thead><tbody>${tableRows || `<tr><td colspan="3" class="market-table-empty">${emptyMessage}</td></tr>`}</tbody></table></div>
    <div class="market-pager" data-history-pager>
      <button type="button" class="market-pager-button" data-history-page="prev" ${page.page <= 1 ? 'disabled' : ''}>Previous</button>
      <span class="market-pager-status">Page ${page.page} of ${page.totalPages} · ${formatNumber(page.total ? page.start + 1 : 0)}–${formatNumber(page.end)} of ${formatNumber(page.total)}</span>
      <button type="button" class="market-pager-button" data-history-page="next" ${page.page >= page.totalPages ? 'disabled' : ''}>Next</button>
    </div>
  </section>`;
}

function paginateFiltered(filtered, page, pageSize) {
  const total = filtered.length;
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * safeSize;
  const end = Math.min(start + safeSize, total);
  return { rows: filtered.slice(start, end), page: safePage, pageSize: safeSize, total, totalPages, start, end };
}

function renderHeader() {
  const latest = state.summary?.latestPrice ?? state.summary?.latest;
  const day = state.summary?.return1d;
  const basisText = market === 'crypto' ? 'Exchange close' : 'Adjusted close';
  const exchangeLabel = market === 'crypto' ? 'Crypto · USDT' : state.payload.exchange;
  return `<header class="instrument-header">
    <div>
      <p class="eyebrow">PRICE CHART</p>
      <h1 class="instrument-title">${esc(state.payload.ticker)} <small>${esc(shortName(state.payload.name))}</small></h1>
      <p class="instrument-quote"><strong>${formatPrice(latest, market)}</strong> <span class="${day > 0 ? 'is-positive' : day < 0 ? 'is-negative' : ''}">${formatSignedReturn(day)} on the day</span></p>
      <p class="instrument-meta">${esc(exchangeLabel)} · ${esc(basisText)} · As of ${esc(formatTradingDay(state.payload.daily?.at(-1)?.t ?? null))}</p>
    </div>
    <form data-instrument-search><label>Find another stock or coin<input type="search" data-symbol-search placeholder="Ticker or company" autocomplete="off"></label><div data-search-results></div></form>
  </header>`;
}

function renderChartControls() {
  const has4H = Array.isArray(state.payload?.fourHour) && state.payload.fourHour.length > 1;
  const overlayLabels = { sma20:'SMA 20', sma50:'SMA 50', sma200:'SMA 200', ema12:'EMA 12', ema26:'EMA 26', ema50:'EMA 50', bollinger:'Bollinger Bands' };
  const oscillatorLabels = { rsi14:'RSI 14', macd:'MACD 12/26/9', roc12:'ROC 12' };
  const option = (key, label) => `<option value="${esc(key)}"${state.timeframe === key ? ' selected' : ''}>${esc(label)}</option>`;
  return `<section class="instrument-control-bar" data-chart-control-bar aria-label="Chart controls">
    <div class="instrument-control-group" data-control-group="range">
      <div class="instrument-control-heading"><span class="eyebrow">CHART RANGE</span></div>
      <div class="instrument-control-fields">
        <label>Frequency<select data-frequency><option value="1d"${state.frequency === '1d' ? ' selected' : ''}>Daily</option>${has4H ? `<option value="4h"${state.frequency === '4h' ? ' selected' : ''}>4 hour</option>` : ''}</select></label>
        <label>Timeframe<select data-timeframe>${TIMEFRAMES.map(tf => option(tf.key, tf.label)).join('')}</select></label>
        <label class="instrument-control-date">From<input type="date" data-date-from value="${esc(state.chartDateFrom)}"></label>
        <label class="instrument-control-date">To<input type="date" data-date-to value="${esc(state.chartDateTo)}"></label>
        <label class="instrument-control-date">Selected date<input type="date" data-selected-date value="${esc(selectedDay())}"></label>
      </div>
    </div>
    <div class="instrument-control-group" data-control-group="studies" data-indicator-groups>
      <div class="instrument-control-heading"><span class="eyebrow">STUDIES</span></div>
      <div class="instrument-study-groups">
        <fieldset class="instrument-study-picker"><legend>Price overlays</legend>${Object.entries(overlayLabels).map(([key, label]) => `<label><input type="checkbox" value="${esc(key)}" data-indicator${state.indicators.has(key) ? ' checked' : ''}><span class="study-swatch study-swatch--${esc(key)}"></span><span>${esc(label)}</span></label>`).join('')}</fieldset>
        <fieldset class="instrument-study-picker"><legend>Oscillators</legend>${Object.entries(oscillatorLabels).map(([key, label]) => `<label><input type="checkbox" value="${esc(key)}" data-oscillator${state.oscillators.has(key) ? ' checked' : ''}><span>${esc(label)}</span></label>`).join('')}</fieldset>
      </div>
    </div>
  </section>`;
}

function render() {
  if (!state.payload) return;
  const summary = state.summary || {};
  document.title = `${state.payload.ticker} — Aizanoi Markets`;
  const main = document.querySelector('[data-instrument-root]');
  if (!main) return;
  const restore = focusSelector(main);
  main.innerHTML = `${renderHeader()}${renderHorizonCards(summary)}${renderChartControls()}<div class="chart-stage" data-chart-stage aria-live="polite">${renderChart()}</div>${renderHistory(state)}`;
  if (measureChart()) drawChart(); else bindChartInteractivity();
  if (restore) main.querySelector(restore)?.focus({ preventScroll: true });
}

function drawChart() {
  const stage = document.querySelector('[data-chart-stage]');
  if (!stage) return;
  stage.innerHTML = renderChart();
  bindChartInteractivity();
}

let resizeFrame = 0;
globalThis.addEventListener?.('resize', () => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => { if (state.payload && measureChart()) drawChart(); });
});

// The workspace is drawn again as a whole, so a keyboard user must be put back on the control in use.
const FOCUS_KEYS = ['data-chart-svg', 'data-frequency', 'data-timeframe', 'data-date-from', 'data-date-to', 'data-selected-date', 'data-indicator', 'data-oscillator', 'data-horizon-key', 'data-history-from', 'data-history-to', 'data-history-page', 'data-timestamp'];
function focusSelector(root) {
  const active = document.activeElement;
  if (!active || active === root || !root.contains(active)) return '';
  const key = FOCUS_KEYS.find(name => active.hasAttribute(name));
  if (!key) return '';
  const own = active.getAttribute(key);
  const value = key === 'data-indicator' || key === 'data-oscillator' ? `[value="${CSS.escape(active.value)}"]` : '';
  return `${own ? `[${key}="${CSS.escape(own)}"]` : `[${key}]`}${value}`;
}

function bindChartInteractivity() {
  const svg = document.querySelector('[data-chart-svg]');
  const tooltip = document.querySelector('[data-chart-tooltip]');
  if (!svg || !tooltip) return;
  const source = state.frequency === '4h' ? state.payload.fourHour : state.payload.daily;
  const visibleSource = state.timeframe === 'CUSTOM'
    ? source.filter(row => (!state.chartDateFrom || row.t * 1000 >= Date.parse(`${state.chartDateFrom}T00:00:00Z`)) && (!state.chartDateTo || row.t * 1000 <= Date.parse(`${state.chartDateTo}T23:59:59Z`)))
    : sliceTimeframe(source, state.timeframe);
  if (visibleSource.length < 2) return;
  const { plot, width } = chartBox();
  const cursor = svg.querySelector('[data-chart-cursor]');
  const plotShare = plot / width;
  function handleMove(event) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / (rect.width * plotShare)));
    const index = Math.round(ratio * (visibleSource.length - 1));
    state.selectedPoint = index;
    updateChartTooltip(index, visibleSource);
    // Beside the pointer, on the side that has room, and below the caption.
    const offsetX = ratio * rect.width * plotShare;
    const left = offsetX + 14 + tooltip.offsetWidth > rect.width ? offsetX - tooltip.offsetWidth - 14 : offsetX + 14;
    tooltip.style.left = `${Math.max(0, left)}px`;
    tooltip.style.top = `${rect.top - svg.parentNode.getBoundingClientRect().top + Math.min(rect.height - tooltip.offsetHeight, Math.max(8, event.clientY - rect.top - 12))}px`;
    const at = index / (visibleSource.length - 1) * plot;
    cursor?.setAttribute('x1', at);
    cursor?.setAttribute('x2', at);
    cursor?.removeAttribute('hidden');
  }
  function handleLeave() {
    cursor?.setAttribute('hidden', '');
    tooltip.hidden = true;
    state.selectedPoint = null;
  }
  function handleClick(event) {
    const rect = svg.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / (rect.width * plotShare)));
    const index = Math.round(ratio * (visibleSource.length - 1));
    const point = visibleSource[index];
    if (!point) return;
    const date = state.frequency === '4h' ? String(point.t) : new Date(point.t * 1000).toISOString().slice(0, 10);
    state.selectedDate = date;
    state.selectedTimestamp = state.frequency === '4h' ? point.t : null;
    render();
  }
  svg.addEventListener('mousemove', handleMove);
  svg.addEventListener('mouseleave', handleLeave);
  svg.addEventListener('touchstart', event => {
    if (!event.touches.length) return;
    handleMove(event.touches[0]);
  }, { passive: true });
  svg.addEventListener('touchmove', event => {
    if (!event.touches.length) return;
    handleMove(event.touches[0]);
  }, { passive: true });
  svg.addEventListener('click', handleClick);
}

function searchResults(value) {
  const needle = String(value || '').trim().toLowerCase();
  const target = document.querySelector('[data-search-results]');
  if (!target) return;
  if (!needle) { target.innerHTML = ''; return; }
  // Tickers that start with the text first, then names with a word that does, then any other match.
  const rank = row => {
    const ticker = row.ticker.toLowerCase();
    const name = row.name.toLowerCase();
    if (ticker === needle) return 0;
    if (ticker.startsWith(needle)) return 1;
    if (` ${name}`.includes(` ${needle}`)) return 2;
    return `${ticker} ${name}`.includes(needle) ? 3 : 9;
  };
  const matches = state.universe.map(row => [rank(row), row]).filter(([order]) => order < 9).sort((a, b) => a[0] - b[0]).slice(0, 8).map(([, row]) => row);
  target.innerHTML = matches.map(row => `<a href="${detailUrl(row.market || market, row.slug)}"><strong>${esc(row.ticker)}</strong> <span>${esc(shortName(row.name))}</span></a>`).join('') || '<p role="status">Nothing here has this ticker or name.</p>';
}

document.addEventListener('change', event => {
  if (event.target.matches('[data-frequency]')) {
    // US instruments publish daily bars only; never retain a 4h frequency there.
    state.frequency = (market === 'us' || event.target.value !== '4h') ? '1d' : '4h';
    state.historyPage = 1;
    state.selectedDate = selectedDay();
    state.selectedTimestamp = null;
    syncUrl();
    render();
    return;
  }
  if (event.target.matches('[data-timeframe]')) {
    state.timeframe = event.target.value;
    if (state.timeframe !== 'CUSTOM') {
      state.chartDateFrom = ''; state.chartDateTo = '';
      const fromIn = document.querySelector('[data-date-from]'); if (fromIn) fromIn.value = '';
      const toIn = document.querySelector('[data-date-to]'); if (toIn) toIn.value = '';
    }
    syncUrl();
    render();
    return;
  }
  if (event.target.matches('[data-date-from]')) { state.chartDateFrom = event.target.value; state.timeframe = 'CUSTOM'; render(); return; }
  if (event.target.matches('[data-date-to]')) { state.chartDateTo = event.target.value; state.timeframe = 'CUSTOM'; render(); return; }
  if (event.target.matches('[data-selected-date]')) { state.selectedDate = event.target.value; state.selectedTimestamp = null; render(); return; }
  if (event.target.matches('[data-indicator]')) { event.target.checked ? state.indicators.add(event.target.value) : state.indicators.delete(event.target.value); render(); return; }
  if (event.target.matches('[data-oscillator]')) { event.target.checked ? state.oscillators.add(event.target.value) : state.oscillators.delete(event.target.value); render(); return; }
  if (event.target.matches('[data-history-from]')) { state.historyDateFrom = event.target.value; state.historyPage = 1; render(); return; }
  if (event.target.matches('[data-history-to]')) { state.historyDateTo = event.target.value; state.historyPage = 1; render(); return; }
});

function chartVisibleSource() {
  const source = state.frequency === '4h' ? state.payload.fourHour : state.payload.daily;
  if (!source) return [];
  return state.timeframe === 'CUSTOM'
    ? source.filter(row => (!state.chartDateFrom || row.t * 1000 >= Date.parse(`${state.chartDateFrom}T00:00:00Z`)) && (!state.chartDateTo || row.t * 1000 <= Date.parse(`${state.chartDateTo}T23:59:59Z`)))
    : sliceTimeframe(source, state.timeframe);
}

function selectHistoryDate(date) {
  state.selectedDate = date;
  state.selectedTimestamp = /^\d+$/.test(String(date)) ? Number(date) : null;
  const visible = chartVisibleSource();
  const inRange = visible.some(row => toISODate(row.t) === date || String(row.t) === String(date));
  if (!inRange) state.timeframe = 'SINCE_2019';
  render();
}

document.addEventListener('click', event => {
  const horizon = event.target.closest('[data-horizon-timeframe]');
  if (horizon) {
    state.timeframe = horizon.dataset.horizonTimeframe;
    syncUrl();
    render();
    return;
  }
  const suggestion = event.target.closest('[data-symbol-jump]');
  if (suggestion) {
    location.href = detailUrl(suggestion.dataset.market || market, suggestion.dataset.symbolJump);
    return;
  }
  if (event.target.closest('[data-history-page]')) {
    const action = event.target.closest('[data-history-page]').dataset.historyPage;
    state.historyPage = action === 'next' ? state.historyPage + 1 : Math.max(1, state.historyPage - 1);
    render();
    return;
  }
  if (event.target.closest('[data-symbol-search]')) return;
  const row = event.target.closest('tr[data-history-symbol]');
  if (row && !event.target.closest('a,button')) {
    selectHistoryDate(row.dataset.historySymbol);
  }
});

document.addEventListener('keydown', event => {
  // Chart keyboard navigation (ArrowLeft, ArrowRight, Home, End)
  const chartSvg = event.target.closest?.('[data-chart-svg], [data-chart]');
  if (chartSvg && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    const visible = chartVisibleSource();
    if (visible && visible.length) {
      const is4h = state.frequency === '4h';
      let idx = selectedIndexIn(visible);
      if (idx === -1) idx = visible.length - 1;
      if (event.key === 'ArrowLeft') idx = Math.max(0, idx - 1);
      if (event.key === 'ArrowRight') idx = Math.min(visible.length - 1, idx + 1);
      if (event.key === 'Home') idx = 0;
      if (event.key === 'End') idx = visible.length - 1;
      const target = visible[idx];
      if (target) {
        selectHistoryDate(is4h ? String(target.t) : toISODate(target.t));
      }
    }
    return;
  }

  const row = event.target.closest?.('tr[data-history-symbol]');
  if (row && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    selectHistoryDate(row.dataset.historySymbol);
  }
});

let historySearchTimer = null;
document.addEventListener('input', event => {
  if (!event.target.matches('[data-history-search]')) return;
  if (event.isComposing) return;
  clearTimeout(historySearchTimer);
  const value = event.target.value;
  historySearchTimer = setTimeout(() => {
    state.historySearch = value.trim();
    state.historyPage = 1;
    const active = document.activeElement;
    const hadFocus = Boolean(active?.matches?.('[data-history-search]') && document.querySelector('[data-history]')?.contains(active));
    const selStart = hadFocus ? active.selectionStart : null;
    const selEnd = hadFocus ? active.selectionEnd : null;
    if (hadFocus) active.blur();
    render();
    if (hadFocus) {
      const input = document.querySelector('[data-history-search]');
      if (input) {
        input.focus({ preventScroll: true });
        const length = input.value.length;
        const start = Math.min(selStart ?? length, length);
        const end = Math.min(selEnd ?? length, length);
        try { input.setSelectionRange(start, end); } catch { /* non-text input */ }
      }
    }
  }, 150);
});

document.addEventListener('input', async event => {
  if (!event.target.matches('[data-symbol-search]')) return;
  if (state.universe.length < 2) state.universe = await json(`${DATA_ROOT}/instruments.json`).catch(() => state.universe);
  searchResults(event.target.value);
});

document.addEventListener('submit', event => {
  if (event.target.matches('[data-history-filter]')) {
    event.preventDefault();
    const form = event.target;
    state.historySearch = (form.querySelector('[data-history-search]')?.value || '').trim();
    state.historyDateFrom = form.querySelector('[data-history-from]')?.value || '';
    state.historyDateTo = form.querySelector('[data-history-to]')?.value || '';
    state.historyPage = 1;
    render();
    const apply = document.querySelector('[data-history] [data-history-filter] button[type="submit"]');
    if (apply) apply.focus({ preventScroll: true });
    return;
  }
  if (!event.target.matches('[data-instrument-search]')) return;
  event.preventDefault();
  const needle = document.querySelector('[data-symbol-search]')?.value.trim().toLowerCase() || '';
  // Enter opens the exact ticker, or else the first suggestion shown.
  const exact = state.universe.find(row => row.ticker.toLowerCase() === needle || row.slug === needle);
  if (exact) location.href = detailUrl(exact.market || market, exact.slug);
  else document.querySelector('[data-search-results] a')?.click();
});

if (!symbol) {
  const root = document.querySelector('[data-instrument-root]');
  if (root) root.innerHTML = '<h1>Price chart</h1><p class="market-no-data">Nothing was chosen. Pick a stock or coin in the <a href="/analytics/markets/">Markets overview</a>.</p>';
} else {
  Promise.all([
    json(`${DATA_ROOT}/history/${market}/${encodeURIComponent(symbol)}.json`),
    json(`${DATA_ROOT}/summary-items/${market}/${encodeURIComponent(symbol)}.json`),
  ]).then(([payload, summary]) => {
    state.payload = payload;
    state.summary = summary;
    state.universe = [summary];
    document.title = `${payload.ticker || symbol} · ${payload.name || 'Price chart'} — Aizanoi Markets`;
    // Honor URL state only when the requested values are supported by this payload.
    const has4H = Array.isArray(payload?.fourHour) && payload.fourHour.length > 1;
    state.frequency = market === 'crypto' && requestedFrequency === '4h' && has4H ? '4h' : '1d';
    state.timeframe = TIMEFRAME_KEYS.has(requestedTimeframe) ? requestedTimeframe : '1Y';
    syncUrl();
    render();
  }).catch(error => {
    const root = document.querySelector('[data-instrument-root]');
    if (!root) return;
    // The address bar decides the symbol and the market, so they go in as text, never as markup.
    const title = document.createElement('h1');
    title.textContent = symbol.toUpperCase();
    const text = document.createElement('p');
    text.className = 'market-no-data';
    const back = document.createElement('a');
    back.href = `/analytics/markets/?market=${encodeURIComponent(market)}`;
    back.textContent = 'Back to the Markets overview';
    text.append(/\(404\)/.test(error.message) ? 'There is no price history for this symbol. ' : 'The price history could not be loaded. Try again in a moment. ', back);
    root.replaceChildren(title, text);
  });
}
