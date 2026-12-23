(function () {
  'use strict';

  const DIRECTIONS = new Set(['up', 'down', 'left', 'right']);
  const SWIPE = 22;
  const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
  const KEYS = {
    wasd: { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Space: 'action' },
    arrows: { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'action' },
  };

  function create(scheme) {
    if (!Object.prototype.hasOwnProperty.call(KEYS, scheme)) {
      throw new TypeError('Unknown input scheme: ' + scheme);
    }

    let direction = 'up', committed = 'up', enabled = false, destroyed = false;
    const callbacks = new Set(), detach = new Map();

    function set(dir) {
      if (!destroyed && DIRECTIONS.has(dir) && dir !== OPPOSITE[committed]) {
        direction = dir;
      }
    }

    function reset(dir) {
      if (!destroyed && DIRECTIONS.has(dir)) {
        direction = dir;
        committed = dir;
      }
    }

    function dispatch(action, event) {
      if (DIRECTIONS.has(action)) set(action);
      callbacks.forEach(fn => fn(action, event));
    }

    function keydown(event) {
      if (!enabled || destroyed || event.defaultPrevented || event.isComposing) return;
      if (event.ctrlKey || event.altKey || event.metaKey) return;

      const target = event.target;
      if (target instanceof Element &&
          target.closest('select, input, textarea, [contenteditable]:not([contenteditable="false"])')) return;

      const action = KEYS[scheme][event.code];
      if (!action) return;
      if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
      dispatch(action, event);
    }

    function attachPad(rootEl) {
      if (destroyed || !rootEl || detach.has(rootEl)) return;

      // Turn on touch-down: a click only comes when the finger lifts, and not at all
      // when it slides a little, which costs a turn in a real-time game.
      const handler = event => {
        const target = event.target instanceof Element ? event.target.closest('button[data-dir]') : null;
        if (!enabled || !target || !rootEl.contains(target)) return;
        if (event.type === 'click' && event.detail > 0) return;
        const action = target.dataset.dir;
        if (DIRECTIONS.has(action)) dispatch(action, event);
      };

      rootEl.addEventListener('pointerdown', handler);
      // Keyboard, switch and screen reader presses arrive as a click without a pointer.
      rootEl.addEventListener('click', handler);
      detach.set(rootEl, () => {
        rootEl.removeEventListener('pointerdown', handler);
        rootEl.removeEventListener('click', handler);
      });
    }

    /** Swipe on the board to turn; several turns are possible without lifting the finger. */
    function attachSwipe(surface) {
      if (destroyed || !surface || detach.has(surface)) return;
      let pointer = null, x = 0, y = 0;
      const down = event => {
        if (!enabled || event.pointerType === 'mouse' || pointer !== null) return;
        pointer = event.pointerId;
        x = event.clientX;
        y = event.clientY;
      };
      const move = event => {
        if (!enabled || event.pointerId !== pointer) return;
        const dx = event.clientX - x, dy = event.clientY - y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
        x = event.clientX;
        y = event.clientY;
        dispatch(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'), event);
      };
      const end = event => { if (event.pointerId === pointer) pointer = null; };
      const listeners = { pointerdown: down, pointermove: move, pointerup: end, pointercancel: end };
      for (const type of Object.keys(listeners)) surface.addEventListener(type, listeners[type]);
      surface.classList.add('arena-swipe');
      detach.set(surface, () => {
        for (const type of Object.keys(listeners)) surface.removeEventListener(type, listeners[type]);
        surface.classList.remove('arena-swipe');
      });
    }

    function onKey(fn) {
      if (typeof fn !== 'function') throw new TypeError('Expected a callback');
      if (!destroyed) callbacks.add(fn);
      return () => callbacks.delete(fn);
    }

    function enable(on) {
      enabled = !destroyed && Boolean(on);
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      enabled = false;
      window.removeEventListener('keydown', keydown);
      detach.forEach(remove => remove());
      detach.clear();
      callbacks.clear();
    }

    window.addEventListener('keydown', keydown);

    return {
      get dir() { return direction; },
      set,
      reset,
      attachPad,
      attachSwipe,
      onKey,
      enable,
      destroy,
    };
  }

  window.ArenaInput = { create };
})();
