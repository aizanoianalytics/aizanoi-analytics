(function () {
  'use strict';

  // The match picker is taller than most screens, so without this a visitor
  // presses Start and sees nothing happen: the board is below the fold.
  const MARGIN = 8;

  function stickyHeight() {
    const head = document.querySelector('.site-head');
    if (!head) return 0;
    const position = getComputedStyle(head).position;
    return position === 'sticky' || position === 'fixed' ? head.getBoundingClientRect().height : 0;
  }

  function behavior() {
    return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  }

  /** Bring the scoreboard and the board below it into view when a match starts. */
  function show(first, last = first) {
    const top = first.getBoundingClientRect().top;
    const bottom = last.getBoundingClientRect().bottom;
    const head = stickyHeight();
    if (top >= head && bottom <= innerHeight) return;
    scrollTo({ top: Math.max(0, scrollY + top - head - MARGIN), behavior: behavior() });
  }

  /** Show the result line, unless the visitor has scrolled away from the stage. */
  function reveal(result, stage) {
    const area = stage.getBoundingClientRect();
    if (area.bottom <= 0 || area.top >= innerHeight) return;
    const box = result.getBoundingClientRect();
    if (box.top >= stickyHeight() && box.bottom <= innerHeight) return;
    result.scrollIntoView({ block: 'nearest', behavior: behavior() });
  }

  /**
   * One button beside the scoreboard: Stop while a match runs, Play again afterwards.
   * Before the first match the form's own start button is enough.
   * Start goes through the form's own button, so its checks stay in one place.
   */
  function control(bar, startButton, stop) {
    const button = document.createElement('button');
    let running = false;
    let played = false;
    button.type = 'button';
    button.className = 'arena-control';
    button.addEventListener('click', () => {
      if (running) stop();
      else startButton.click();
    });
    bar.append(button);
    function sync(isRunning) {
      if (isRunning) played = true;
      running = isRunning;
      button.textContent = running ? 'Stop' : 'Play again';
      button.hidden = !running && !played;
      button.disabled = !running && startButton.disabled;
      button.classList.toggle('is-running', running);
    }
    sync(false);
    return sync;
  }

  window.ArenaStage = { show, reveal, control };
})();
