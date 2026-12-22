// SVG charts drawn at the container's real width, with a crosshair readout,
// keyboard stepping and a table twin. One axis per chart, always.
import { h, s } from './dom.js';

const COLOR = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)'];

function niceTicks(low, high, count = 4, whole = false) {
  const span = high - low || 1;
  const power = 10 ** Math.floor(Math.log10(span / count));
  const step = [1, 2, 2.5, 5, 10].map((unit) => unit * power).find((unit) => span / unit <= count && (!whole || Number.isInteger(unit))) ?? 10 * power;
  const ticks = [];
  for (let value = Math.ceil(low / step) * step; value <= high + step / 1e6; value += step) ticks.push(Number(value.toFixed(10)));
  return ticks;
}

function mount(host, height, draw) {
  let width = 0;
  const watch = new ResizeObserver(([entry]) => {
    const next = Math.round(entry.contentRect.width);
    if (next && next !== width) { width = next; draw(width, height); }
  });
  watch.observe(host);
}

function twin(caption, heads, rows) {
  const details = h('details', { class: 'fc-twin' }, h('summary', null, 'Show as table'));
  details.addEventListener('toggle', () => {
    if (!details.open || details.children.length > 1) return;
    details.append(h('div', { class: 'fc-scroll', tabindex: '0', role: 'region', 'aria-label': caption }, h('table', { class: 'fc-table' }, h('caption', { class: 'fc-hidden' }, caption),
      h('thead', null, h('tr', null, heads.map((text, index) => h('th', { scope: 'col', class: index ? 'n' : null }, text)))),
      h('tbody', null, rows().map((row) => h('tr', null, row.map((cell, index) => h(index ? 'td' : 'th', { scope: index ? null : 'row', class: index ? 'n' : null }, cell))))))));
  });
  return details;
}

/**
 * series: [{ name, slot?, points: [[x, y|null]] }] sharing one x scale; a null y breaks the line.
 * softFrom: x after which lines are dashed because the values are provisional.
 */
export function lineChart({ title, series, xText, yText, xTicks, height = 260, softFrom = null, softLabel = '', zero = false, reference = null }) {
  const shown = series.map((item, index) => ({ ...item, color: COLOR[item.slot ?? index], points: item.points })).filter((item) => item.points.some(([, y]) => y !== null));
  if (!shown.length) return h('p', { class: 'fc-empty' }, 'There is nothing to draw for this choice.');
  const xs = [...new Set(shown.flatMap((item) => item.points.map(([x]) => x)))].sort((p, q) => p - q);
  const ys = shown.flatMap((item) => item.points.map(([, y]) => y).filter((y) => y !== null)).concat(reference ? [reference.value] : []);
  const [xLow, xHigh] = [xs[0], xs.at(-1)];
  const pad = (Math.max(...ys) - Math.min(...ys)) * 0.08 || 1;
  const yLow = zero ? 0 : Math.min(...ys) - pad;
  const yHigh = Math.max(...ys) + pad;
  const lookup = shown.map((item) => new Map(item.points));

  const plot = h('div', { class: 'fc-plot' });
  const tip = h('div', { class: 'fc-tip', hidden: true });
  const legend = shown.length > 1 ? h('ul', { class: 'fc-legend' }, shown.map((item) => h('li', null, h('i', { class: 'line', vars: { background: item.color } }), item.name))) : null;
  const host = h('figure', { class: 'fc-figure' }, title && h('figcaption', null, title), legend, h('div', { class: 'fc-plot-wrap' }, plot, tip),
    twin(title ?? 'Chart data', ['', ...shown.map((item) => item.name)], () => xs.map((x) => [xText(x), ...lookup.map((map) => { const y = map.get(x); return y == null ? '–' : yText(y); })])));

  mount(plot, height, (width) => {
    const box = { left: 46, right: 14, top: 12, bottom: 26 };
    const X = (x) => box.left + (xHigh === xLow ? 0.5 : (x - xLow) / (xHigh - xLow)) * (width - box.left - box.right);
    const Y = (y) => box.top + (1 - (y - yLow) / (yHigh - yLow)) * (height - box.top - box.bottom);
    const path = (points, test) => {
      let out = '';
      let pen = false;
      for (const [x, y] of points) {
        if (y === null || !test(x)) { pen = false; continue; }
        out += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`;
        pen = true;
      }
      return out;
    };
    const ticks = (xTicks ? xTicks(xLow, xHigh, Math.max(2, Math.floor(width / 82))) : niceTicks(xLow, xHigh, Math.floor(width / 90), true)).filter((x) => x >= xLow && x <= xHigh);
    const cross = s('g', { class: 'fc-cross', visibility: 'hidden' });
    const svg = s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `${title ?? 'Chart'}. Use the arrow keys to read values.`, tabindex: '0' },
      niceTicks(yLow, yHigh).map((y) => [s('line', { class: 'grid', x1: box.left, x2: width - box.right, y1: Y(y), y2: Y(y) }), s('text', { class: 'tick', x: box.left - 8, y: Y(y) + 4, 'text-anchor': 'end' }, yText(y))]),
      ticks.map((x) => s('text', { class: 'tick', x: X(x), y: height - 6, 'text-anchor': X(x) > width - 30 ? 'end' : X(x) < box.left + 10 ? 'start' : 'middle' }, xText(x, true))),
      reference && [s('line', { class: 'ref', x1: box.left, x2: width - box.right, y1: Y(reference.value), y2: Y(reference.value) }), s('text', { class: 'tick', x: width - box.right, y: Y(reference.value) - 6, 'text-anchor': 'end' }, reference.label)],
      softFrom !== null && softFrom > xLow && softFrom < xHigh && [s('line', { class: 'mark', x1: X(softFrom), x2: X(softFrom), y1: box.top, y2: height - box.bottom }), s('text', { class: 'tick', x: X(softFrom) - 6, y: box.top + 10, 'text-anchor': 'end' }, softLabel)],
      shown.map((item) => [
        s('path', { class: 'series', d: path(item.points, (x) => softFrom === null || x <= softFrom), stroke: item.color }),
        softFrom !== null && s('path', { class: 'series soft', d: path(item.points, (x) => x >= (item.points.findLast(([at, y]) => at <= softFrom && y !== null)?.[0] ?? softFrom)), stroke: item.color }),
        item.points.filter(([, y], index) => y !== null && item.points[index - 1]?.[1] == null && item.points[index + 1]?.[1] == null).map(([x, y]) => s('circle', { class: 'dot', cx: X(x), cy: Y(y), r: 4, fill: item.color })),
      ]), cross);
    let at = null;
    const show = (x) => {
      at = x;
      const values = shown.map((item, index) => [item, lookup[index].get(x) ?? null]).filter(([, y]) => y !== null);
      if (!values.length) return;
      cross.setAttribute('visibility', 'visible');
      cross.replaceChildren(s('line', { x1: X(x), x2: X(x), y1: box.top, y2: height - box.bottom }), ...values.map(([item, y]) => s('circle', { class: 'dot', cx: X(x), cy: Y(y), r: 5, fill: item.color })));
      tip.replaceChildren(h('b', null, xText(x)), ...values.sort((p, q) => q[1] - p[1]).map(([item, y]) => h('span', null, h('i', { class: 'line', vars: { background: item.color } }), h('strong', null, yText(y)), shown.length > 1 ? item.name : '')));
      tip.hidden = false;
      const half = tip.offsetWidth / 2;
      tip.style.left = `${Math.min(Math.max(X(x), half + 2), width - half - 2)}px`;
    };
    const hide = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; at = null; };
    svg.addEventListener('pointermove', (event) => {
      const left = event.clientX - svg.getBoundingClientRect().left;
      show(xs.reduce((best, x) => (Math.abs(X(x) - left) < Math.abs(X(best) - left) ? x : best)));
    });
    svg.addEventListener('pointerleave', hide);
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', (event) => {
      const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!move) return;
      event.preventDefault();
      show(xs[Math.min(xs.length - 1, Math.max(0, at === null ? xs.length - 1 : xs.indexOf(at) + move))]);
    });
    plot.replaceChildren(svg);
  });
  return host;
}

/** rows: [{ label, value, href?, detail? }] as horizontal bars, one hue. */
export function barList({ title, rows, text, max = Math.max(...rows.map((row) => row.value)) }) {
  return h('figure', { class: 'fc-figure' }, title && h('figcaption', null, title), h('ol', { class: 'fc-bars' }, rows.map((row) => h('li', { title: row.detail }, row.href ? h('a', { href: row.href }, row.label) : h('span', null, row.label), h('span', { class: 'track' }, h('i', { vars: { width: `${Math.max(1, (row.value / max) * 100)}%` } })), h('b', null, text(row.value))))));
}

/** Two-sided comparison rows for one match: [{ label, home, away }]. */
export function duel(rows, names) {
  return h('div', { class: 'fc-duel' }, h('p', { class: 'fc-legend' }, h('span', null, h('i', { class: 'p-home' }), names[0]), h('span', null, h('i', { class: 'p-away' }), names[1])), rows.map(({ label, home, away }) => {
    const total = home + away || 1;
    return h('div', { class: 'fc-duel-row' }, h('b', null, String(home)), h('span', null, label), h('b', null, String(away)),
      h('div', { class: 'bars', 'aria-hidden': 'true' }, h('span', null, h('i', { class: 'p-home', vars: { width: `${(home / total) * 100}%` } })), h('span', null, h('i', { class: 'p-away', vars: { width: `${(away / total) * 100}%` } }))));
  }));
}

/** Forecast against outcome: each dot is one probability band; the diagonal is a perfect forecast. */
export function calibrationChart({ title, bins }) {
  const points = bins.filter(([n]) => n >= 50).map(([n, p, hits]) => ({ n, p, share: hits / n }));
  if (!points.length) return h('p', { class: 'fc-empty' }, 'There are too few matches with odds for this chart.');
  const plot = h('div', { class: 'fc-plot' });
  const tip = h('div', { class: 'fc-tip', hidden: true });
  const pct = (value) => `${(value * 100).toFixed(1)}%`;
  const host = h('figure', { class: 'fc-figure' }, h('figcaption', null, title), h('div', { class: 'fc-plot-wrap' }, plot, tip),
    twin(title, ['Implied chance', 'Happened', 'Outcomes counted'], () => points.map((point) => [pct(point.p), pct(point.share), point.n.toLocaleString('en-GB')])));
  mount(plot, 320, (width, height) => {
    const box = { left: 46, right: 14, top: 12, bottom: 40 };
    const X = (value) => box.left + value * (width - box.left - box.right);
    const Y = (value) => box.top + (1 - value) * (height - box.top - box.bottom);
    const ticks = [0, 0.25, 0.5, 0.75, 1];
    const show = (point) => { tip.replaceChildren(h('b', null, `Odds said ${pct(point.p)}`), h('span', null, h('strong', null, pct(point.share)), 'happened'), h('span', null, `${point.n.toLocaleString('en-GB')} outcomes`)); tip.hidden = false; const half = tip.offsetWidth / 2; tip.style.left = `${Math.min(Math.max(X(point.p), half + 2), width - half - 2)}px`; };
    const hide = () => { tip.hidden = true; };
    plot.replaceChildren(s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'group', 'aria-label': title },
      ticks.map((value) => [s('line', { class: 'grid', x1: box.left, x2: width - box.right, y1: Y(value), y2: Y(value) }), s('text', { class: 'tick', x: box.left - 8, y: Y(value) + 4, 'text-anchor': 'end' }, `${value * 100}%`), s('text', { class: 'tick', x: X(value), y: height - 22, 'text-anchor': value === 1 ? 'end' : 'middle' }, `${value * 100}%`)]),
      s('text', { class: 'tick', x: X(0.5), y: height - 4, 'text-anchor': 'middle' }, 'Chance implied by the odds'),
      s('line', { class: 'ref', x1: X(0), y1: Y(0), x2: X(1), y2: Y(1) }), s('text', { class: 'tick', x: X(1), y: Y(0.7) + 24, 'text-anchor': 'end' }, 'perfect forecast'),
      points.map((point) => s('g', { class: 'hit', tabindex: '0', role: 'img', 'aria-label': `Odds said ${pct(point.p)}, happened ${pct(point.share)}`, onpointerenter: () => show(point), onpointerleave: hide, onfocus: () => show(point), onblur: hide }, s('circle', { cx: X(point.p), cy: Y(point.share), r: 13, fill: 'transparent' }), s('circle', { class: 'dot', cx: X(point.p), cy: Y(point.share), r: 5, fill: 'var(--s1)' })))));
  });
  return host;
}

/** Year ticks for charts whose x is an Elo snapshot number (24 per year from July 2000). */
export function snapTicks(low, high, count) {
  const years = [];
  for (let year = 2000; year <= 2100; year += 1) { const snap = (year - 2000) * 24 - 12; if (snap >= low && snap <= high) years.push(snap); }
  const step = Math.max(1, Math.ceil(years.length / count));
  return years.filter((_, index) => (years.length - 1 - index) % step === 0);
}
