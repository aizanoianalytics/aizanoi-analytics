// Page parts shared by the simulator, the time machine, the arena and the model page.
import { gapChart } from '../charts.js';
import { h, s, table } from '../dom.js';

/** A chance as text. Zero means that it never happened in the simulation. */
export function chance(value) {
  if (value == null || Number.isNaN(value)) return '–';
  if (value === 0) return '–';
  if (value < 0.01) return '<1%';
  if (value > 0.99 && value < 1) return '>99%';
  return `${Math.round(value * 100)}%`;
}

/** A chance with a shaded cell behind it. */
export const shade = (value) => h('span', { class: 'fl-shade', vars: { '--share': value ? value.toFixed(3) : '0' } }, chance(value));

export const plus = (value, digits = 2) => (value == null ? '–' : value > 0 ? `+${value.toFixed(digits)}` : value < 0 ? `−${Math.abs(value).toFixed(digits)}` : value.toFixed(digits));

const COLOR = ['var(--s1)', 'var(--s2)'];

/**
 * Forecast against outcome for one or two forecasters: each dot is a band of
 * chances. series: [{ name, bins: [[n, mean chance, happened]] }].
 */
export function calibration({ title, series, least = 50 }) {
  const size = 320;
  const box = { left: 44, right: 12, top: 12, bottom: 40 };
  const X = (value) => box.left + value * (size - box.left - box.right);
  const Y = (value) => box.top + (1 - value) * (size - box.top - box.bottom);
  const shown = series.map((item, slot) => ({ ...item, color: COLOR[slot], points: item.bins.filter(([n]) => n >= least).map(([n, p, hits]) => ({ n, p, share: hits / n })) }));
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return h('figure', { class: 'fc-figure' }, h('figcaption', null, title),
    shown.length > 1 ? h('ul', { class: 'fc-legend' }, shown.map((item) => h('li', null, h('i', { class: 'round', vars: { '--tone': item.color } }), item.name))) : null,
    h('div', { class: 'fl-square fc-plot' }, s('svg', { viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': `${title}. The same numbers are in the table below.` },
      ticks.map((value) => [s('line', { class: 'grid', x1: box.left, x2: size - box.right, y1: Y(value), y2: Y(value) }), s('text', { class: 'tick', x: box.left - 6, y: Y(value) + 4, 'text-anchor': 'end' }, `${value * 100}%`), s('text', { class: 'tick', x: X(value), y: size - 22, 'text-anchor': value === 1 ? 'end' : 'middle' }, `${value * 100}%`)]),
      s('text', { class: 'tick', x: X(0.5), y: size - 5, 'text-anchor': 'middle' }, 'Forecast chance'),
      s('line', { class: 'ref', x1: X(0), y1: Y(0), x2: X(1), y2: Y(1) }),
      shown.map((item) => item.points.map((point) => s('circle', { class: 'dot', cx: X(point.p), cy: Y(point.share), r: 5, fill: item.color }))))),
    h('details', { class: 'fc-twin' }, h('summary', null, 'Show as table'), table(title, [
      ...(shown.length > 1 ? [{ label: 'Forecaster', get: (row) => row.name }] : []), { label: 'Forecast', num: true, get: (row) => `${(row.p * 100).toFixed(1)}%` }, { label: 'Happened', num: true, get: (row) => `${(row.share * 100).toFixed(1)}%` }, { label: 'Cases', num: true, get: (row) => row.n.toLocaleString('en-GB') },
    ], shown.flatMap((item) => item.points.map((point) => ({ ...point, name: item.name }))))));
}

/** Share of the league average's error that is removed, in percent. */
export const skillText = (value) => (value == null ? '–' : `${plus(value * 100, 1)}%`);

/** Forecasters at their true skill on one upright axis; the best is the subject. rows: [{ name, skill }]. */
export function skillChart(label, rows) {
  const list = rows.toSorted((p, q) => q.skill - p.skill);
  return gapChart({ label: `${label}: ${list.map((row) => `${row.name} ${skillText(row.skill)}`).join(', ')}`, rows: list.map((row, position) => ({ label: row.name, value: Number((row.skill * 100).toFixed(1)), slot: position < 2 ? position : undefined })), text: (value) => `${plus(value, 1)}%` });
}

/** Data credit repeated on every lab page. */
export const credit = () => h('p', { class: 'fc-note' }, 'Match results come from ', h('a', { href: 'https://www.football-data.co.uk/', target: '_blank', rel: 'noopener noreferrer' }, 'Football-Data.co.uk'), ', which offers its data to private individuals and not for commercial use. Forecasts here are statistics, not betting advice.');
