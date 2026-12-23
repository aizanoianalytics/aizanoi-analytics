// Theme: "light" or "dark". Until the visitor presses the arena's own switch it is the site's choice, which /js/theme.js
// writes on <html> before the first paint.
// Canvas and chart code read colours through css() so they follow the active theme.
const KEY = 'trade-arena:look'; // the older 'trade-arena:theme' was written without anybody choosing
export function getTheme() {
  try { const t = localStorage.getItem(KEY); if (t === 'light' || t === 'dark') return t; } catch { /* storage blocked */ }
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}
export function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(KEY, t); } catch { /* storage blocked */ }
}
export const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Bot/benchmark identity colours per theme. Categorical identity, never profit/loss.
export function applyBotColors(roster, theme) {
  for (const b of roster.bots) { b.colorDark ??= b.color; b.color = theme === 'light' ? (b.colorLight || b.colorDark) : b.colorDark; }
  roster.benchmarksDark ??= { ...roster.benchmarks };
  roster.benchmarks = theme === 'light' ? { ...roster.benchmarksDark, ...(roster.benchmarksLight || {}) } : { ...roster.benchmarksDark };
}

export function chartTheme() {
  return { text: css('--muted'), grid: css('--grid'), border: css('--line'), up: css('--up'), down: css('--down'), bg: css('--panel-solid'), ink: css('--text') };
}
