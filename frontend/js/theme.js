/* Light, dark or "same as the device", for every page that loads this file. It runs before the first paint (a small
   classic script in <head>), so a dark page never flashes white. The choice lives in this browser only. */
(function () {
  'use strict';
  var KEY = 'aizanoi-appearance', CHOICES = ['auto', 'light', 'dark'];
  var root = document.documentElement, device = window.matchMedia('(prefers-color-scheme: dark)');
  function choice() {
    try { var saved = localStorage.getItem(KEY); return CHOICES.indexOf(saved) > 0 ? saved : 'auto'; } catch (_) { return memory; }
  }
  var memory = 'auto';
  function apply() {
    var now = choice(), theme = now === 'auto' ? (device.matches ? 'dark' : 'light') : now, changed = root.dataset.theme !== theme;
    root.dataset.theme = theme;
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (meta) {
      if (!meta.dataset.light) meta.dataset.light = meta.content;
      meta.content = theme === 'dark' ? '#0f1624' : meta.dataset.light;
    });
    if (changed) document.dispatchEvent(new CustomEvent('aizanoi:theme', { detail:{ theme:theme, choice:now } }));
    return theme;
  }
  window.AizanoiTheme = Object.freeze({
    choice:choice,
    set:function (next) {
      memory = CHOICES.indexOf(next) >= 0 ? next : 'auto';
      try { if (memory === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, memory); } catch (_) { /* private mode: this tab only */ }
      return apply();
    },
  });
  device.addEventListener('change', apply);
  window.addEventListener('storage', function (event) { if (event.key === KEY || event.key === null) apply(); });
  apply();
  // On phones the section menu is one swipeable row: start it with the current section in view.
  window.addEventListener('load', function () {
    var here = document.querySelector('header nav a[aria-current="page"]'), row = here && here.parentElement;
    if (row && row.scrollWidth > row.clientWidth) row.scrollLeft = here.offsetLeft - row.offsetLeft - (row.clientWidth - here.offsetWidth) / 2;
  });
})();
