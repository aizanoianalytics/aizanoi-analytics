import { MODULES } from './module-list.js';

const enterButton = document.getElementById('btn-enter');

const bootstrapState = {
  ready: true,
  started: false,
  loading: false,
  lastError: null,
  /** main.js reports a start-up that cannot succeed, so nobody waits for it. */
  fail(error) {
    bootstrapState.failure = error;
  },
  failure: null,
};
window.__WORLD_BOOTSTRAP__ = bootstrapState;

// No deadline: a slow phone may legitimately need longer than any figure we
// pick, and giving up used to put the intro card back over a world that was
// still loading. The loading watchdog offers a way out meanwhile.
async function waitForRuntime() {
  while (!window.__WORLD_DEBUG__?.ready) {
    if (bootstrapState.failure) throw bootstrapState.failure;
    await new Promise((resolve) => {
      setTimeout(resolve, 16);
    });
  }
}

/** See module-list.js. Failures are left to the import, which reports them. */
function refreshModules() {
  return Promise.all(MODULES.map(async (path) => {
    try {
      const response = await fetch(new URL(path, import.meta.url), { cache: 'no-cache' });
      await response.arrayBuffer();
    } catch { /* the import below will say so */ }
  }));
}

let scriptsLoaded = false;

async function enterWorld(event) {
  event.preventDefault();
  if (bootstrapState.started || !enterButton) return;
  if (bootstrapState.lastError) {
    // A browser may remember a failed module for the life of the page, so only
    // a new page can try again.
    window.location.reload();
    return;
  }

  bootstrapState.started = true;
  bootstrapState.loading = true;
  enterButton.disabled = true;
  enterButton.setAttribute('aria-busy', 'true');
  document.body.classList.remove('pre-entry');

  try {
    await refreshModules();
    await import('./main.js');
    scriptsLoaded = true;
    await waitForRuntime();
    bootstrapState.loading = false;
    enterButton.disabled = false;
    enterButton.removeAttribute('aria-busy');

    // main.js installs the cinematic-entry handler during runtime init.
    // Re-dispatch the click after that handler exists so the user's original
    // Enter action still leads into the normal cinematic sequence.
    enterButton.click();
  } catch (error) {
    console.error('Aizanoi runtime bootstrap failed:', error);
    bootstrapState.lastError = error?.message ? String(error.message).slice(0, 500) : String(error).slice(0, 500);
    bootstrapState.started = false;
    bootstrapState.loading = false;
    enterButton.disabled = false;
    enterButton.removeAttribute('aria-busy');
    // Once main.js runs it shows the reason and its own Try Again on the loading
    // screen. Only a script that never arrived leaves that to this card.
    if (scriptsLoaded) return;
    document.body.classList.add('pre-entry');
    enterButton.textContent = 'Retry Entering Aizanoi';
    const status = document.getElementById('entry-status');
    if (status) status.textContent = 'Aizanoi could not be downloaded. Check your connection and try again.';
    enterButton.focus();
  }
}

enterButton?.addEventListener('click', enterWorld);

// Exit behaviour. The world is opened from the AizanoiOS desktop, from the
// landing page or by its own address, and leaving goes back to where the
// visitor came from.
const exitButton = document.getElementById('btn-world-exit');
const ORIGIN_KEY = 'aizanoi-world-opened-from';

/** @returns {'shell'|'page'} whether a live shell hosts this document. */
function resolveExitTarget() {
  return window.AIZANOI_OS?.closeApp ? 'shell' : 'page';
}

/**
 * Did the desktop send the visitor here? The desktop opens the world by
 * navigating to it, so no shell object survives into this page; the page it came
 * from is what tells. Remembered for the session, because "Try Again" and a
 * reload replace the referrer with this page.
 */
function cameFromDesktop() {
  let from = '';
  try {
    const referrer = new URL(document.referrer);
    if (referrer.origin === window.location.origin && referrer.pathname !== window.location.pathname) from = referrer.pathname;
  } catch { /* opened directly */ }
  try {
    if (from) sessionStorage.setItem(ORIGIN_KEY, from);
    else from = sessionStorage.getItem(ORIGIN_KEY) || '';
  } catch { /* private mode */ }
  return from === '/';
}
const openedFromDesktop = cameFromDesktop();

function leaveWorld() {
  if (resolveExitTarget() === 'shell') {
    try {
      window.AIZANOI_OS.closeApp('aizanoi');
      return;
    } catch (error) {
      // A failing shell close must never trap the visitor inside the world.
      console.warn('Shell close failed, falling back to the public landing page:', error);
    }
  }
  if (openedFromDesktop) {
    window.location.assign('/');
    return;
  }
  window.location.assign('/worlds/');
}

// Keep the control's accessible name honest about where it will go.
function refreshExitLabel() {
  if (!exitButton) return;
  const toDesktop = openedFromDesktop || resolveExitTarget() === 'shell';
  const label = toDesktop ? 'Leave Aizanoi and return to AizanoiOS' : 'Leave Aizanoi';
  exitButton.setAttribute('aria-label', label);
  exitButton.title = label;
}

refreshExitLabel();
exitButton?.addEventListener('click', leaveWorld);

// Escape is the keyboard way out, but it is also how the mouse is freed, the
// flyover skipped and every panel closed. So it leaves only when it had nothing
// else to do, and only when pressed twice: one stray press must not throw away
// a visit that took half a minute to load.
//
// It used to look for any [aria-modal="true"] in the page. The dialogs are
// always in the page, hidden or not, so Escape never left at all.
const LEAVE_WINDOW_MS = 2500;
let leaveArmedAt = -Infinity;

const somethingIsOpen = () => Boolean(document.querySelector(
  '[aria-modal="true"]:not(.hidden), #evidence-panel:not(.hidden), #info-card:not(.hidden)'
)) || document.getElementById('tour-bar')?.style.display === 'flex' || document.pointerLockElement ||
  document.body.classList.contains('pre-entry') || !window.__WORLD_DEBUG__?.player?.controlsEnabled;

// Capture phase: look before the panels close themselves on the same press.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.repeat) return;
  if (somethingIsOpen()) {
    leaveArmedAt = -Infinity;
    return;
  }
  if (event.timeStamp - leaveArmedAt < LEAVE_WINDOW_MS) {
    leaveWorld();
    return;
  }
  leaveArmedAt = event.timeStamp;
  window.__WORLD_DEBUG__?.announce?.('Press Esc again to leave Aizanoi.', LEAVE_WINDOW_MS);
}, true);
