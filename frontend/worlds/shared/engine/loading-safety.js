/* loading-safety.js — Loading watchdog & fatal-init error surface
 * Aizanoi Analytics unified worlds runtime
 *
 * Two failure modes this module closes:
 *
 * 1. Silent init death. If init() throws (WebGL context loss, module error,
 *    OOM on a low device), the loading screen used to stay on its last
 *    "Entering <city>..." message forever with zero feedback — the exact
 *    "stuck at Entering city" report. showFatalInitError replaces the loading
 *    content with an honest error and a Try Again button that refreshes the
 *    service worker and cache-busts the navigation.
 *
 * 2. Very slow init. Nothing throws, but on a throttled phone the spinner can
 *    legitimately run 30s+. After the grace period the watchdog surfaces a
 *    "still working" note with a Try Again button so the player can refresh
 *    the SW and bypass a stale navigation cache instead of staying imprisoned
 *    behind a spinner. It never hides the loading screen or touches world
 *    state — worst case it adds an escape hatch.
 *
 * Dependency-free (DOM only), like the rest of the runtime.
 */

const WATCHDOG_POLL_MS = 1000;

export async function retryWorldEntry(button) {
  if (button) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.textContent = 'Refreshing…';
  }
  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration('/');
      if (registration) await registration.update();
    }
  } catch (error) {
    // Recovery navigation must still happen if Safari rejects an SW update.
    console.warn('World entry service-worker refresh failed:', error);
  } finally {
    const url = new URL(window.location.href);
    url.searchParams.set('entryRetry', Date.now().toString(36));
    window.location.replace(url.href);
  }
}

/**
 * Replace the loading screen with what went wrong and two ways on. Styling lives
 * in base-theme.css: the world's CSP refuses inline styles.
 */
export function showFatalInitError(err, worldName = 'this world') {
  const el = document.getElementById('loading-screen');
  if (!el) return;
  const message = (err && (err.stack || err.message)) ? String(err.stack || err.message).slice(0, 400) : String(err || 'Unknown error');
  el.innerHTML = `
    <div class="loading-content" role="alert">
      <h2 class="loading-title">${escapeHtml(worldName)} could not start</h2>
      <p class="loading-note">
        Your browser or device refused part of the 3D engine, or the connection
        dropped while it was loading.
      </p>
      <button type="button" id="btn-retry-entry" class="btn-primary">Try Again</button>
      <p class="loading-note"><a class="loading-exit" href="/worlds/">Back to the Aizanoi page</a></p>
      <details class="loading-details">
        <summary>Technical details</summary>
        <pre>${escapeHtml(message)}</pre>
      </details>
    </div>`;
  revealLoadingScreen(el);
  const btn = document.getElementById('btn-retry-entry');
  if (btn) {
    btn.addEventListener('click', () => retryWorldEntry(btn));
    btn.focus();
  }
}

/** The loading screen may already have faded out, or be covered by inert. */
export function revealLoadingScreen(el = document.getElementById('loading-screen')) {
  if (!el) return;
  document.body.classList.remove('pre-entry');
  el.classList.remove('fade-out');
  el.style.display = 'flex';
  el.inert = false;
  el.removeAttribute('inert');
}

export function installLoadingWatchdog({ ready, graceMs = 30000 } = {}) {
  if (typeof ready !== 'function') return { cancel() {} };
  const startedAt = performance.now();
  const el = document.getElementById('loading-screen');
  let note = null;
  const timer = setInterval(() => {
    let isReady = false;
    try { isReady = Boolean(ready()); } catch { isReady = false; }
    if (isReady) {
      clearInterval(timer);
      note?.remove();
      return;
    }
    if (performance.now() - startedAt < graceMs || note || !el) return;
    // Append a non-destructive note; the spinner/progress stay as they are.
    note = document.createElement('div');
    note.id = 'loading-watchdog-note';
    note.className = 'loading-watchdog';
    note.setAttribute('role', 'status');
    note.innerHTML = `
      <p class="loading-note">Still loading. Your connection or device needs more time than usual.</p>
      <button type="button" id="btn-retry-entry" class="btn-primary">Try Again</button>`;
    el.appendChild(note);
    document.getElementById('btn-retry-entry')?.addEventListener('click', (event) => retryWorldEntry(event.currentTarget));
  }, WATCHDOG_POLL_MS);
  return { cancel() { clearInterval(timer); note?.remove(); } };
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
