// Two charts only the lab pages need, drawn with the shared chart tools and colour roles.
import { canvas, mount, niceTicks, spread } from '../charts.js';
import { h, s } from '../dom.js';
import { plus } from './parts.js';

const COLOR = ['var(--s1)', 'var(--s2)'];

/**
 * Every club season as a grey dot, with one or two of them named and shown with their error.
 * dots: [[year, value]]. sides: [{ name, year, value, reach }], where reach is the half length of the error line.
 */
export function eraChart({ label, dots, sides }) {
  const plot = h('div', { class: 'fc-plot' });
  const values = [...dots.map(([, value]) => value), ...sides.flatMap((side) => [side.value - side.reach, side.value + side.reach])];
  const [low, high] = [Math.min(...values) - 0.1, Math.max(...values) + 0.1];
  const years = [...dots.map(([year]) => year), ...sides.map((side) => side.year)];
  const [first, last] = [Math.min(...years), Math.max(...years)];
  mount(plot, (width) => (width > 700 ? 460 : 360), (width, height) => {
    const X = (year) => 46 + (last === first ? 0.5 : (year - first) / (last - first)) * (width - 58);
    const Y = (value) => 10 + ((high - value) / (high - low)) * (height - 42);
    const names = spread(sides.map((side, slot) => ({ side, slot, y: Y(side.value) - 14 })), 40, 18, height - 60);
    const step = Math.max(1, Math.ceil((last - first + 1) / Math.floor(width / 84)));
    plot.replaceChildren(canvas(width, height, label, false,
      niceTicks(low, high, 5).map((value) => [s('line', { class: value ? 'grid' : 'axis', x1: 46, x2: width, y1: Y(value), y2: Y(value) }), s('text', { class: 'tick', x: 38, y: Y(value) + 5, 'text-anchor': 'end' }, plus(value, 1))]),
      dots.map(([year, value]) => s('circle', { class: 'fl-dot', cx: X(year).toFixed(1), cy: Y(value).toFixed(1), r: 3.2 })),
      Array.from({ length: last - first + 1 }, (_, index) => last - index).filter((_, index) => index % step === 0).map((year) => s('text', { class: 'tick', x: year === last ? width : X(year), y: height - 6, 'text-anchor': year === last ? 'end' : year === first ? 'start' : 'middle' }, String(year))),
      sides.map((side, slot) => [s('line', { class: 'fl-reach', x1: X(side.year), x2: X(side.year), y1: Y(side.value - side.reach), y2: Y(side.value + side.reach), stroke: COLOR[slot] }), s('circle', { class: 'dot', cx: X(side.year), cy: Y(side.value), r: 7, fill: COLOR[slot] })]),
      names.map(({ side, slot, y }) => { const end = X(side.year) > width / 2; const at = { x: X(side.year) + (end ? -13 : 13), 'text-anchor': end ? 'end' : 'start' }; return [s('text', { class: slot ? 'name halo' : 'name subject halo', ...at, y: y + 5 }, side.name), s('text', { class: 'tick halo', ...at, y: y + 22 }, plus(side.value))]; })));
  });
  return h('figure', { class: 'fc-figure' }, plot);
}

/** Forecasters on one line of average error, best on the left. rows: [{ name, value }]; `subject` names the red one. */
export function errorScale({ label, rows, subject }) {
  const list = rows.toSorted((p, q) => p.value - q.value);
  const [low, high] = [list[0].value, list.at(-1).value];
  const plot = h('div', { class: 'fc-plot' });
  mount(plot, list.length * 30 + 62, (width, height) => {
    const pad = (high - low || 0.01) * 0.06;
    const X = (value) => 8 + ((value - low + pad) / (high - low + 2 * pad || 1)) * (width - 16);
    const y = height - 40;
    plot.replaceChildren(canvas(width, height, `${label}: ${list.map((row) => `${row.name} ${row.value.toFixed(4)}`).join(', ')}. Lower is better`, false,
      s('line', { class: 'axis', x1: 0, x2: width, y1: y, y2: y }), s('text', { class: 'tick', x: 0, y: y + 32 }, 'Better'), s('text', { class: 'tick', x: width, y: y + 32, 'text-anchor': 'end' }, 'Worse'),
      list.map((row, index) => {
        const x = X(row.value);
        const top = index * 30 + 14;
        const hot = row.name === subject;
        const flip = x + row.name.length * 7.8 + 70 > width;
        return [s('line', { class: hot ? 'fl-stem hot' : 'fl-stem', x1: x, x2: x, y1: top + 4, y2: y }), s('circle', { class: 'dot', cx: x, cy: y, r: 6, fill: hot ? 'var(--s1)' : 'var(--s2)' }), s('text', { class: hot ? 'name subject figure' : 'name figure', x: flip ? x - 7 : x + 7, y: top + 12, 'text-anchor': flip ? 'end' : 'start' }, `${row.name}  ${row.value.toFixed(4)}`)];
      })));
  });
  return h('figure', { class: 'fc-figure' }, plot);
}
