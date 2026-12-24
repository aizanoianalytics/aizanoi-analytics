// SVG charts drawn at the container's real width, with a readout for touch, mouse
// and arrow keys and a table twin. One axis per chart, always. One accent marks the
// subject (--s1), ink its rival (--s2), greys everyone else (--s3, --s4).
import { h, s, state } from './dom.js';

const COLOR = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)'];
const DASH = [null, null, null, '7 4'];
const tall = (width, phone, wide) => (width > 700 ? wide : phone);

export function niceTicks(low, high, count = 4, whole = false) {
  const span = high - low || 1;
  const power = 10 ** Math.floor(Math.log10(span / count));
  const step = [1, 2, 2.5, 5, 10].map((unit) => unit * power).find((unit) => span / unit <= count && (!whole || Number.isInteger(unit))) ?? 10 * power;
  const ticks = [];
  for (let value = Math.ceil(low / step) * step; value <= high + step / 1e6; value += step) ticks.push(Number(value.toFixed(10)));
  return ticks;
}

/** Observers by chart, so that a page that has gone does not keep its charts alive. */
const watchers = new Map();
export function releaseCharts() {
  for (const [host, watch] of watchers) if (!host.isConnected) { watch.disconnect(); watchers.delete(host); }
}

export function mount(host, height, draw) {
  let width = 0;
  const watch = new ResizeObserver(([entry]) => {
    const next = Math.round(entry.contentRect.width);
    if (next && next !== width) { width = next; draw(width, typeof height === 'function' ? height(width) : height); }
  });
  watch.observe(host);
  watchers.set(host, watch);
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

/** Moves labels apart so that none sits closer than `space`, inside [low, high]. Items: { y } in drawing order. */
export function spread(items, space, low, high) {
  const list = items.toSorted((p, q) => p.y - q.y);
  list.forEach((item, index) => { item.y = Math.max(item.y, index ? list[index - 1].y + space : low); });
  for (let index = list.length - 1; index >= 0; index -= 1) list[index].y = Math.min(list[index].y, index === list.length - 1 ? high : list[index + 1].y - space);
  return items;
}

/** Shows `read(index)` beside the nearest of `xs` while a finger, mouse or arrow key is on the chart. */
function readout(svg, tip, width, xs, read, mark = () => {}) {
  let at = null;
  const show = (index) => {
    const lines = read(index);
    if (!lines) return;
    at = index;
    tip.replaceChildren(...lines);
    tip.hidden = false;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(Math.max(xs[index], half + 2), width - half - 2)}px`;
    mark(index);
  };
  const hide = () => { tip.hidden = true; at = null; mark(null); };
  const near = (event) => { const left = event.clientX - svg.getBoundingClientRect().left; show(xs.reduce((best, x, index) => (Math.abs(x - left) < Math.abs(xs[best] - left) ? index : best), 0)); };
  svg.addEventListener('pointermove', near);
  svg.addEventListener('pointerdown', near);
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (event) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    event.preventDefault();
    show(Math.min(xs.length - 1, Math.max(0, at === null ? xs.length - 1 : at + move)));
  });
}

const frame = (title, legend, plot, tip, ...after) => h('figure', { class: 'fc-figure' }, title && h('figcaption', null, title), legend, h('div', { class: 'fc-plot-wrap' }, plot, tip), after);
export const canvas = (width, height, label, live, ...kids) => s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': live ? `${label}. Use the arrow keys to read values.` : label, tabindex: live ? '0' : null }, kids);

/**
 * series: [{ name, slot?, points: [[x, y|null]] }] sharing one x scale; a null y breaks the line.
 * bands: [[from, to]] shaded behind the lines. callouts: [{ x, y, title, detail, slot? }] written on the chart.
 * Up to four lines are named at their right end; a legend is added when the names do not fit there.
 */
export function lineChart({ title, label = title, series, xText, yText, xTicks, height = 260, zero = false, reference = null, bands = [], callouts = [] }) {
  const shown = series.map((item, index) => ({ ...item, color: COLOR[item.slot ?? index], dash: DASH[item.slot ?? index] })).filter((item) => item.points.some(([, y]) => y !== null));
  if (!shown.length) return state('Nothing is recorded for this choice', 'The source never lists it. Pick another measure or another league.');
  const xs = [...new Set(shown.flatMap((item) => item.points.map(([x]) => x)))].sort((p, q) => p - q);
  const ys = shown.flatMap((item) => item.points.map(([, y]) => y).filter((y) => y !== null)).concat(reference ? [reference.value] : []);
  const [xLow, xHigh] = [xs[0], xs.at(-1)];
  const pad = (Math.max(...ys) - Math.min(...ys)) * 0.08 || 1;
  const yLow = zero ? 0 : Math.min(...ys) - pad;
  const yHigh = Math.max(...ys) + pad;
  const lookup = shown.map((item) => new Map(item.points));
  const longest = Math.max(...shown.map((item) => item.name.length)) * 7.6 + 12;

  const plot = h('div', { class: 'fc-plot' });
  const tip = h('div', { class: 'fc-tip', hidden: true });
  const legend = shown.length > 1 ? h('ul', { class: 'fc-legend' }, shown.map((item) => h('li', null, h('i', { class: item.dash ? 'line dashed' : 'line', vars: { '--tone': item.color } }), item.name))) : null;
  const host = frame(title, legend, plot, tip,
    twin(label ?? 'Chart data', ['', ...shown.map((item) => item.name)], () => xs.map((x) => [xText(x), ...lookup.map((map) => { const y = map.get(x); return y == null ? '–' : yText(y); })])));

  mount(plot, height, (width, high) => {
    const named = shown.length > 1 && longest < width * 0.3;
    if (legend) legend.hidden = named;
    const box = { left: 44, right: named ? longest : 12, top: 14, bottom: 28 };
    const X = (x) => box.left + (xHigh === xLow ? 0.5 : (x - xLow) / (xHigh - xLow)) * (width - box.left - box.right);
    const Y = (y) => box.top + (1 - (y - yLow) / (yHigh - yLow)) * (high - box.top - box.bottom);
    const edge = width - box.right;
    const path = (points) => {
      let out = '';
      let pen = false;
      for (const [x, y] of points) {
        if (y === null) { pen = false; continue; }
        out += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`;
        pen = true;
      }
      return out;
    };
    const ticks = (xTicks ? xTicks(xLow, xHigh, Math.max(2, Math.floor(width / 82))) : niceTicks(xLow, xHigh, Math.floor(width / 90), true)).filter((x) => x >= xLow && x <= xHigh);
    const cross = s('g', { class: 'fc-cross', visibility: 'hidden' });
    const ends = named ? spread(shown.map((item) => { const [, y] = item.points.findLast(([, value]) => value !== null); return { item, y: Y(y) }; }), 19, box.top + 4, high - box.bottom) : [];
    const svg = canvas(width, high, label ?? 'Chart', true,
      bands.map(([from, to]) => { const [left, right] = [Math.max(from, xLow), Math.min(to, xHigh)]; return right > left && s('rect', { class: 'band', x: X(left), width: X(right) - X(left), y: box.top, height: high - box.top - box.bottom }); }),
      niceTicks(yLow, yHigh).map((y) => [s('line', { class: 'grid', x1: box.left, x2: edge, y1: Y(y), y2: Y(y) }), s('text', { class: 'tick', x: box.left - 8, y: Y(y) + 4, 'text-anchor': 'end' }, yText(y))]),
      ticks.map((x) => s('text', { class: 'tick', x: X(x), y: high - 6, 'text-anchor': X(x) > width - 30 ? 'end' : X(x) < box.left + 10 ? 'start' : 'middle' }, xText(x, true))),
      reference && [s('line', { class: 'ref', x1: box.left, x2: edge, y1: Y(reference.value), y2: Y(reference.value) }), s('text', { class: 'tick halo', x: box.left + 4, y: Y(reference.value) + 18 }, reference.label)],
      // The subject is drawn last so that it lies on top.
      shown.toReversed().map((item) => [
        s('path', { class: item.color === COLOR[0] ? 'series lead' : 'series', d: path(item.points), stroke: item.color, 'stroke-dasharray': item.dash }),
        item.points.filter(([, y], index) => y !== null && item.points[index - 1]?.[1] == null && item.points[index + 1]?.[1] == null).map(([x, y]) => s('circle', { class: 'dot', cx: X(x), cy: Y(y), r: 4, fill: item.color })),
      ]),
      ends.map(({ item, y }) => s('text', { class: item.color === COLOR[0] ? 'name subject' : 'name', x: edge + 8, y: y + 5 }, item.name)),
      callouts.filter((note) => note.x >= xLow && note.x <= xHigh).map((note) => {
        const [x, y] = [X(note.x), Y(note.y)];
        const anchor = x < width * 0.35 ? 'start' : 'end';
        const side = anchor === 'start' ? 10 : -10;
        const top = Math.min(Math.max(y, box.top + 12), high - box.bottom - 24);
        return [s('circle', { class: 'dot', cx: x, cy: y, r: 5, fill: COLOR[note.slot ?? 0] }), s('text', { class: 'name halo', x: x + side, y: top, 'text-anchor': anchor }, note.title), s('text', { class: 'tick halo', x: x + side, y: top + 17, 'text-anchor': anchor }, note.detail)];
      }), cross);
    const at = (x) => shown.map((item, index) => [item, lookup[index].get(x) ?? null]).filter(([, y]) => y !== null);
    readout(svg, tip, width, xs.map(X), (index) => {
      const values = at(xs[index]);
      return values.length ? [h('b', null, xText(xs[index])), ...values.toSorted((p, q) => q[1] - p[1]).map(([item, y]) => h('span', null, h('i', { class: 'line', vars: { '--tone': item.color } }), h('strong', null, yText(y)), shown.length > 1 ? item.name : ''))] : null;
    }, (index) => {
      cross.setAttribute('visibility', index === null ? 'hidden' : 'visible');
      if (index !== null) cross.replaceChildren(s('line', { x1: X(xs[index]), x2: X(xs[index]), y1: box.top, y2: high - box.bottom }), ...at(xs[index]).map(([item, y]) => s('circle', { class: 'dot', cx: X(xs[index]), cy: Y(y), r: 5, fill: item.color })));
    });
    plot.replaceChildren(svg);
  });
  return host;
}

/**
 * Every row sits at its true value on one upright axis, so gaps can be seen.
 * rows: [{ label, value, slot? }] best first; slot 0 is the subject, 1 its rival. `open` draws hollow marks.
 */
export function gapChart({ label, rows, text = String, open = false }) {
  const plot = h('div', { class: 'fc-plot' });
  const values = rows.map((row) => row.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  mount(plot, () => Math.max(170, rows.length * 27 + 24), (width, height) => {
    const Y = (value) => 14 + (high === low ? 0.5 : (high - value) / (high - low)) * (height - 32);
    const [axis, side] = [52, width > 440 ? 168 : 128];
    const labels = spread(rows.map((row) => ({ row, y: Y(row.value) })), 21, 12, height - 10);
    plot.replaceChildren(canvas(width, height, label, false,
      niceTicks(low, high, 5, values.every(Number.isInteger)).map((value) => [s('line', { class: 'mark', x1: axis - 6, x2: axis + 6, y1: Y(value), y2: Y(value) }), s('text', { class: 'tick', x: axis - 14, y: Y(value) + 4, 'text-anchor': 'end' }, text(value))]),
      s('line', { class: 'axis', x1: axis, x2: axis, y1: Y(high), y2: Y(low) }),
      labels.toReversed().map(({ row, y }) => {
        const color = row.slot === undefined ? 'var(--s4)' : COLOR[row.slot];
        const strong = row.slot !== undefined;
        return [s('path', { class: 'link', d: `M${axis} ${Y(row.value)}C${axis + 44} ${Y(row.value)} ${side - 48} ${y} ${side - 6} ${y}`, stroke: color, 'stroke-width': strong ? 2 : 1 }), s('circle', { class: open ? 'dot hollow' : 'dot', cx: axis, cy: Y(row.value), r: strong ? 5.5 : 4, fill: open ? null : color, vars: { '--tone': color } })];
      }),
      labels.map(({ row, y }) => s('text', { class: row.slot === 0 ? 'name subject' : row.slot === 1 ? 'name' : 'name plain', x: side, y: y + 5 }, s('tspan', { class: 'figure' }, text(row.value)), `  ${row.label}`))));
  });
  return h('figure', { class: 'fc-figure' }, plot);
}

/** Upright columns, one per item: [{ label, short, value, tone: 'hot'|null, open, detail }]. */
export function columnChart({ label, items, text, max = Math.max(...items.map((item) => item.value)), head = 'Value' }) {
  if (!items.length) return state('Nothing to chart', 'There are no values for this choice.');
  const plot = h('div', { class: 'fc-plot' });
  const tip = h('div', { class: 'fc-tip', hidden: true });
  mount(plot, 230, (width, height) => {
    const left = 30;
    const step = (width - left) / items.length;
    const bar = Math.max(3, Math.min(step - 3, 30));
    const X = (index) => left + step * index + (step - bar) / 2;
    const Y = (value) => 22 + (1 - value / max) * (height - 50);
    const best = items.reduce((top, item, index) => (item.value > items[top].value && !item.open ? index : top), Math.max(0, items.findIndex((item) => !item.open)));
    const every = Math.max(1, Math.ceil(items.length / Math.floor(width / 74)));
    const svg = canvas(width, height, label, true,
      niceTicks(0, max, 3).map((value) => [s('line', { class: value ? 'grid' : 'axis', x1: left, x2: width, y1: Y(value), y2: Y(value) }), s('text', { class: 'tick', x: left - 8, y: Y(value) + 4, 'text-anchor': 'end' }, String(value))]),
      items.map((item, index) => { const color = item.tone === 'hot' ? 'var(--s1)' : 'var(--s4)'; const inset = item.open ? 1 : 0; return s('rect', { x: X(index) + inset, width: bar - inset * 2, y: Y(item.value) + inset, height: Math.max(1, Y(0) - Y(item.value) - inset), fill: item.open ? 'var(--bg)' : color, stroke: item.open ? color : null, 'stroke-width': item.open ? 2 : null }); }),
      items.length > 1 && s('text', { class: 'name', x: X(best) + bar / 2, y: Y(items[best].value) - 6, 'text-anchor': best > items.length - 2 ? 'end' : best < 1 ? 'start' : 'middle' }, text(items[best].value)),
      items.map((item, index) => (items.length - 1 - index) % every === 0 && s('text', { class: 'tick', x: index === items.length - 1 && items.length > 3 ? width : X(index) + bar / 2, y: height - 8, 'text-anchor': index === items.length - 1 && items.length > 3 ? 'end' : 'middle' }, item.short)));
    readout(svg, tip, width, items.map((_, index) => X(index) + bar / 2), (index) => [h('b', null, items[index].label), h('span', null, h('strong', null, text(items[index].value)), items[index].detail ?? '')]);
    plot.replaceChildren(svg);
  });
  return frame(null, null, plot, tip, twin(label, ['', head], () => items.map((item) => [`${item.label}${item.detail ? `, ${item.detail}` : ''}`, text(item.value)])));
}

/**
 * Lead in wins between two clubs, meeting by meeting: path [{ lead, date, year, result }], lead > 0 for the
 * first club. The area above the level line belongs to the first club, below it to the second.
 */
export function leadChart({ label, path, names }) {
  const plot = h('div', { class: 'fc-plot' });
  const tip = h('div', { class: 'fc-tip', hidden: true });
  const leads = path.map((game) => game.lead);
  const top = Math.max(1, ...leads);
  const bottom = Math.min(-1, ...leads);
  const state = (lead) => (lead ? `${lead > 0 ? names[0] : names[1]} ${Math.abs(lead)} ahead` : 'Level');
  mount(plot, (width) => tall(width, 300, 380), (width, height) => {
    const box = { left: 34, right: 12, top: 26, bottom: 48 };
    const X = (index) => box.left + (index + 1) / path.length * (width - box.left - box.right);
    const Y = (lead) => box.top + (top - lead) / (top - bottom) * (height - box.top - box.bottom);
    let line = `M${X(-1).toFixed(1)} ${Y(0).toFixed(1)}`;
    leads.forEach((lead, index) => { line += `H${X(index).toFixed(1)}V${Y(lead).toFixed(1)}`; });
    const last = leads.at(-1);
    const color = last > 0 ? 'var(--s1)' : 'var(--s2)';
    const cross = s('line', { class: 'mark', y1: box.top, y2: height - box.bottom, visibility: 'hidden' });
    const count = Math.max(2, Math.min(path.length, Math.floor(width / 90)));
    const marks = [...new Set(Array.from({ length: count }, (_, step) => Math.round(step * (path.length - 1) / (count - 1))))];
    const below = last > 0;
    const svg = canvas(width, height, label, true,
      niceTicks(bottom, top, 5, true).map((lead) => [s('line', { class: lead ? 'grid' : 'axis', x1: box.left, x2: width - box.right, y1: Y(lead), y2: Y(lead) }), s('text', { class: 'tick', x: box.left - 8, y: Y(lead) + 4, 'text-anchor': 'end' }, String(Math.abs(lead)))]),
      s('path', { class: 'area', d: `${line}V${Y(0).toFixed(1)}H${X(-1).toFixed(1)}Z` }), s('path', { class: 'series lead', d: line, stroke: 'var(--s2)' }), cross,
      s('text', { class: 'name subject', x: box.left, y: 14 }, `↑ ${names[0]} ahead`), s('text', { class: 'name', x: box.left, y: height - 28 }, `↓ ${names[1]} ahead`),
      s('circle', { class: 'dot', cx: X(path.length - 1), cy: Y(last), r: 6, fill: color }), s('text', { class: last > 0 ? 'name subject halo' : 'name halo', x: X(path.length - 1), y: Y(last) + (below ? 24 : -12), 'text-anchor': 'end' }, last ? `${Math.abs(last)} now` : 'Level now'),
      marks.map((index) => s('text', { class: 'tick', x: X(index), y: height - 6, 'text-anchor': index === path.length - 1 ? 'end' : 'middle' }, path[index].year)));
    readout(svg, tip, width, path.map((_, index) => X(index)), (index) => [h('b', null, path[index].date), h('span', null, h('strong', null, path[index].result)), h('span', null, state(leads[index]))],
      (index) => { cross.setAttribute('visibility', index === null ? 'hidden' : 'visible'); if (index !== null) { cross.setAttribute('x1', X(index)); cross.setAttribute('x2', X(index)); } });
    plot.replaceChildren(svg);
  });
  return frame(null, null, plot, tip, twin(label, ['Date', 'Result', 'Lead in wins'], () => path.map((game) => [game.date, game.result, state(game.lead)])));
}

/** Two sides on one scale: [{ label, home, away }]; the home side is the subject. */
export function duel(rows, sides) {
  const label = rows.map((row) => `${row.label}: ${sides[0]} ${row.home}, ${sides[1]} ${row.away}`).join('. ');
  const plot = h('div', { class: 'fc-plot' });
  const top = Math.max(1, ...rows.flatMap((row) => [row.home, row.away]));
  mount(plot, rows.length * 44 + 6, (width, height) => {
    const start = width > 440 ? 150 : 138;
    const X = (value) => start + value / top * (width - start - 34);
    plot.replaceChildren(canvas(width, height, label, false, rows.map(({ label: name, home, away }, index) => {
      const y = index * 44 + 24;
      const side = home >= away ? 1 : -1;
      const number = (value, direction, tone) => s('text', { class: `name figure${tone}`, x: X(value) + direction * 11, y: y + 5, 'text-anchor': direction > 0 ? 'start' : 'end' }, String(value));
      return [s('text', { class: 'name', x: 0, y: y + 5 }, name), s('line', { class: 'grid', x1: start, x2: width, y1: y, y2: y }), s('line', { class: 'gap', x1: X(home), x2: X(away), y1: y, y2: y }),
        s('circle', { class: 'dot', cx: X(away), cy: y, r: 6.5, fill: 'var(--s2)' }), s('circle', { class: 'dot', cx: X(home), cy: y, r: 6.5, fill: 'var(--s1)' }),
        home === away ? number(home, 1, '') : [number(home, side, ' subject'), number(away, -side, '')]];
    })));
  });
  return h('figure', { class: 'fc-figure fc-duel' }, h('p', { class: 'fc-legend' }, sides.map((name, slot) => h('span', null, h('i', { class: 'round', vars: { '--tone': COLOR[slot] } }), name))), plot);
}

/** Marks on a grid of rows and seasons: rows [{ label, at: [column numbers], hot }]. */
export function dotGrid({ label, columns, rows }) {
  const plot = h('div', { class: 'fc-plot' });
  mount(plot, rows.length * 30 + 34, (width, height) => {
    const start = Math.min(170, width * 0.38);
    const step = (width - start - 8) / columns.length;
    const X = (index) => start + step * (index + 0.5);
    const every = Math.max(1, Math.ceil(columns.length / Math.floor((width - start) / 66)));
    const cut = Math.max(8, Math.floor(start / 8.2));
    plot.replaceChildren(canvas(width, height, `${label}. ${rows.map((row) => `${row.label}: ${row.at.map((index) => columns[index]).join(', ')}`).join('. ')}`, false,
      rows.map((row, index) => { const y = index * 30 + 16; return [s('text', { class: row.hot ? 'name subject' : 'name plain', x: 0, y: y + 5 }, row.label.length > cut ? `${row.label.slice(0, cut - 1)}…` : row.label), s('line', { class: 'grid', x1: start, x2: width, y1: y, y2: y }), row.at.map((column) => s('circle', { class: 'dot', cx: X(column), cy: y, r: Math.min(6.5, Math.max(4.5, step / 2)), fill: row.hot ? 'var(--s1)' : 'var(--s2)' }))]; }),
      columns.map((text, index) => (columns.length - 1 - index) % every === 0 && s('text', { class: 'tick', x: index === columns.length - 1 ? width : X(index), y: height - 6, 'text-anchor': index === columns.length - 1 ? 'end' : 'middle' }, text))));
  });
  return h('figure', { class: 'fc-figure' }, plot);
}

/** Estimates with their uncertainty: [{ label, value, low, high, slot? }] on one scale. */
export function rangeChart({ label, rows, text }) {
  const plot = h('div', { class: 'fc-plot' });
  const [low, high] = [Math.min(...rows.map((row) => row.low)), Math.max(...rows.map((row) => row.high))];
  mount(plot, rows.length * 34 + 34, (width, height) => {
    const start = width > 440 ? 150 : 104;
    const X = (value) => start + (value - low) / (high - low || 1) * (width - start - 10);
    plot.replaceChildren(canvas(width, height, label, false,
      niceTicks(low, high, Math.max(2, Math.floor(width / 130))).map((value) => [s('line', { class: 'grid', x1: X(value), x2: X(value), y1: 0, y2: height - 26 }), s('text', { class: 'tick', x: X(value), y: height - 8, 'text-anchor': 'middle' }, text(value))]),
      rows.map((row, index) => { const y = index * 34 + 18; const color = row.slot === 0 ? 'var(--s1)' : 'var(--s2)'; return [s('text', { class: row.slot === 0 ? 'name subject' : 'name plain', x: 0, y: y + 5 }, row.label), s('line', { class: 'gap', x1: X(row.low), x2: X(row.high), y1: y, y2: y }), s('circle', { class: 'dot', cx: X(row.value), cy: y, r: 6, fill: color })]; })));
  });
  return h('figure', { class: 'fc-figure' }, plot);
}

/** rows: [{ label, value, href?, detail?, hot? }] as horizontal bars; the first is the subject unless one says otherwise. */
export function barList({ title, rows, text, max = Math.max(...rows.map((row) => Math.abs(row.value))) }) {
  const marked = rows.some((row) => row.hot);
  return h('figure', { class: 'fc-figure' }, title && h('figcaption', null, title), h('ol', { class: 'fc-bars' }, rows.map((row, index) => h('li', { title: row.detail, class: row.hot || (!marked && index === 0) ? 'hot' : null }, row.href ? h('a', { href: row.href }, row.label) : h('span', null, row.label), h('span', { class: 'track' }, h('i', { vars: { width: `${Math.max(1, (Math.abs(row.value) / (max || 1)) * 100)}%` } })), h('b', null, text(row.value))))));
}

/** Forecast against outcome: each dot is one probability band; the diagonal is a perfect forecast. */
export function calibrationChart({ title, label = title, bins }) {
  const points = bins.filter(([n]) => n >= 50).map(([n, p, hits]) => ({ n, p, share: hits / n }));
  if (!points.length) return state('Too few matches with odds', 'A dot needs at least 50 results, because fewer say little.');
  const plot = h('div', { class: 'fc-plot' });
  const tip = h('div', { class: 'fc-tip', hidden: true });
  const pct = (value) => `${(value * 100).toFixed(1)}%`;
  const host = h('figure', { class: 'fc-figure' }, title && h('figcaption', null, title), h('div', { class: 'fc-plot-wrap' }, plot, tip),
    twin(label, ['Implied chance', 'Happened', 'Outcomes counted'], () => points.map((point) => [pct(point.p), pct(point.share), point.n.toLocaleString('en-GB')])));
  mount(plot, (wide) => tall(wide, 330, 440), (width, height) => {
    const box = { left: 46, right: 14, top: 12, bottom: 40 };
    const X = (value) => box.left + value * (width - box.left - box.right);
    const Y = (value) => box.top + (1 - value) * (height - box.top - box.bottom);
    const ticks = [0, 0.25, 0.5, 0.75, 1];
    const show = (point) => { tip.replaceChildren(h('b', null, `Odds said ${pct(point.p)}`), h('span', null, h('strong', null, pct(point.share)), 'happened'), h('span', null, `${point.n.toLocaleString('en-GB')} outcomes`)); tip.hidden = false; const half = tip.offsetWidth / 2; tip.style.left = `${Math.min(Math.max(X(point.p), half + 2), width - half - 2)}px`; };
    const hide = () => { tip.hidden = true; };
    plot.replaceChildren(s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'group', 'aria-label': label },
      ticks.map((value) => [s('line', { class: 'grid', x1: box.left, x2: width - box.right, y1: Y(value), y2: Y(value) }), s('text', { class: 'tick', x: box.left - 8, y: Y(value) + 4, 'text-anchor': 'end' }, `${value * 100}%`), s('text', { class: 'tick', x: X(value), y: height - 22, 'text-anchor': value === 1 ? 'end' : 'middle' }, `${value * 100}%`)]),
      s('text', { class: 'tick', x: X(0.5), y: height - 3, 'text-anchor': 'middle' }, 'Chance implied by the odds'),
      s('line', { class: 'ref', x1: X(0), y1: Y(0), x2: X(1), y2: Y(1) }), s('text', { class: 'tick', x: X(1), y: Y(0.7) + 24, 'text-anchor': 'end' }, 'perfect forecast'),
      points.map((point) => s('g', { class: 'hit', tabindex: '0', role: 'img', 'aria-label': `Odds said ${pct(point.p)}, happened ${pct(point.share)}`, onpointerenter: () => show(point), onpointerleave: hide, onfocus: () => show(point), onblur: hide }, s('circle', { cx: X(point.p), cy: Y(point.share), r: 13, fill: 'transparent' }), s('circle', { class: 'dot', cx: X(point.p), cy: Y(point.share), r: 5, fill: 'var(--hot)' })))));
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
