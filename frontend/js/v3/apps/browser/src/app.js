const STYLE_SELECTOR = 'link[data-az-browser-css]';
const STYLE_HREF = '/js/v3/apps/browser/assets/browser.css';
const SEARCH_HOME = 'https://www.google.com/webhp?igu=1';

function acquireStylesheet() {
  let link = document.querySelector(STYLE_SELECTOR);
  if (!link) {
    link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = STYLE_HREF;
    link.dataset.azBrowserCss = 'true';
    link.dataset.azBrowserRefs = '0';
    document.head.append(link);
  }
  link.dataset.azBrowserRefs = String((Number(link.dataset.azBrowserRefs) || 0) + 1);
  return () => {
    const remaining = Math.max(0, (Number(link.dataset.azBrowserRefs) || 1) - 1);
    link.dataset.azBrowserRefs = String(remaining);
    if (!remaining) link.remove();
  };
}

function isLoopbackHost(hostname) {
  const host = String(hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
  return host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '::1';
}

/** Inside an https page an http address stays blank: mixed-content rules and this site's own policy block it. */
function isBlockedHere(url) {
  return globalThis.location?.protocol === 'https:' && new URL(url).protocol === 'http:';
}

const HTTP_BLOCKED = 'This address uses http, which cannot be shown inside this secure page.';
const OWN_SITE = 'Aizanoi pages keep their styles and scripts to themselves, so they open in a tab of their own.';

/** Destinations run without this site's origin, so its own pages would appear here unstyled and broken. */
function cannotShow(url) {
  if (isBlockedHere(url)) return HTTP_BLOCKED;
  return [globalThis.location?.origin, 'https://aizanoianalytics.com'].includes(new URL(url).origin) ? OWN_SITE : '';
}

export function resolveBrowserInput(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;

  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      if (!['http:', 'https:'].includes(url.protocol)) return null;
      return url.href;
    } catch {
      // Fall through to a safe search URL.
    }
  }

  const looksLikeHost = /^(?:localhost(?::\d+)?|(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?|(?:[\p{L}\p{N}-]+\.)+(?:\p{L}{2,}|xn--[a-z0-9-]+)(?::\d+)?)(?:[/?#].*)?$/iu.test(raw);
  if (looksLikeHost) {
    try {
      const candidate = new URL(`https://${raw}`);
      if (isLoopbackHost(candidate.hostname)) candidate.protocol = 'http:';
      return candidate.href;
    } catch {
      // Fall through to search.
    }
  }

  return `https://www.google.com/search?igu=1&q=${encodeURIComponent(raw)}`;
}

export function mountBrowser({ container }) {
  const releaseStylesheet = acquireStylesheet();
  container.innerHTML = `
    <div class="az-app-shell az-browser-shell">
      <section class="az-browser" aria-label="Web browser">
        <div class="az-browser-toolbar">
          <div class="az-browser-nav" aria-label="Browser navigation">
            <button class="az-browser-button" type="button" data-browser-back aria-label="Back" title="Back">←</button>
            <button class="az-browser-button" type="button" data-browser-forward aria-label="Forward" title="Forward">→</button>
            <button class="az-browser-button" type="button" data-browser-reload aria-label="Reload" title="Reload">↻</button>
            <button class="az-browser-button" type="button" data-browser-home aria-label="Home" title="Home">⌂</button>
          </div>
          <form class="az-browser-address-form" data-browser-form>
            <span class="az-browser-lock" aria-hidden="true">🔒</span>
            <input class="az-browser-address" data-browser-address type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Search or enter address" placeholder="Search or enter address">
            <button class="az-browser-go" type="submit">Go</button>
          </form>
          <button class="az-browser-external" type="button" data-browser-external aria-label="Open external" title="Open external">Open external</button>
        </div>
        <div class="az-browser-info">
          <span data-browser-status role="status" aria-live="polite">Ready</span>
          <span>Direct browser connection · no Aizanoi proxy · some sites block embedded viewing</span>
        </div>
        <div class="az-browser-viewport">
          <section class="az-browser-home" data-browser-home-panel>
            <div class="az-browser-home-mark" aria-hidden="true">◎</div>
            <p class="az-browser-kicker">AIZANOIOS</p>
            <h2>Browser</h2>
            <p>Search the web or enter an address above. Pages are requested directly by your browser; Aizanoi Analytics does not proxy or relay them. HTTPS is used by default for normal host names, while an explicitly entered protocol is preserved. If a website refuses to appear here, use <strong>Open external</strong>.</p>
            <div class="az-browser-home-actions">
              <button class="az-button az-hr-primary" type="button" data-browser-search-home>Open Google</button>
              <button class="az-button" type="button" data-browser-site-home>Open Aizanoi Analytics</button>
            </div>
          </section>
          <section class="az-browser-home" data-browser-refused hidden>
            <h2>Open this page in a tab</h2>
            <p data-browser-refused-text></p>
            <div class="az-browser-home-actions"><button class="az-button az-hr-primary" type="button" data-browser-external>Open external</button></div>
          </section>
          <iframe class="az-browser-frame" data-browser-frame title="Browser page" sandbox="allow-downloads allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-scripts" referrerpolicy="no-referrer" hidden></iframe>
        </div>
      </section>
    </div>`;

  const frame = container.querySelector('[data-browser-frame]');
  const homePanel = container.querySelector('[data-browser-home-panel]');
  const refused = container.querySelector('[data-browser-refused]');
  const form = container.querySelector('[data-browser-form]');
  const address = container.querySelector('[data-browser-address]');
  const backButton = container.querySelector('[data-browser-back]');
  const forwardButton = container.querySelector('[data-browser-forward]');
  const reloadButton = container.querySelector('[data-browser-reload]');
  const status = container.querySelector('[data-browser-status]');
  const lock = container.querySelector('.az-browser-lock');

  const history = [{ kind: 'home', url: '' }];
  let cursor = 0;
  let currentUrl = '';
  let focusRestoreTimer = null;

  function updateNavigationButtons() {
    backButton.disabled = cursor <= 0;
    forwardButton.disabled = cursor >= history.length - 1;
    reloadButton.disabled = !currentUrl;
  }

  function showHome() {
    currentUrl = '';
    address.value = '';
    frame.hidden = true;
    frame.removeAttribute('src');
    refused.hidden = true;
    homePanel.hidden = false;
    status.textContent = 'Ready';
    updateNavigationButtons();
  }

  function loadFrame(url, message) {
    lock.textContent = url.startsWith('https:') ? '🔒' : '⚠';
    const reason = cannotShow(url);
    refused.hidden = !reason;
    frame.hidden = Boolean(reason);
    if (reason) {
      frame.removeAttribute('src');
      container.querySelector('[data-browser-refused-text]').textContent = reason;
      status.textContent = `${reason} Use Open external.`;
      return;
    }
    status.textContent = message;
    frame.src = url;
  }

  function showUrl(url) {
    currentUrl = url;
    address.value = url;
    homePanel.hidden = true;
    loadFrame(url, 'Loading…');
    updateNavigationButtons();
  }

  function applyHistoryEntry(entry) {
    if (entry.kind === 'home') showHome();
    else showUrl(entry.url);
  }

  function pushEntry(entry) {
    history.splice(cursor + 1);
    history.push(entry);
    cursor = history.length - 1;
    applyHistoryEntry(entry);
  }

  function navigate(value) {
    const url = resolveBrowserInput(value);
    if (!url) return;
    pushEntry({ kind: 'url', url });
  }

  function openExternal() {
    // The address bar wins: it may hold a new address that was typed but not opened here.
    const url = resolveBrowserInput(address.value) || currentUrl || SEARCH_HOME;
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (opened) opened.opener = null;
  }

  function handleSubmit(event) {
    event.preventDefault();
    navigate(address.value);
  }

  function handleClick(event) {
    if (event.target.closest('[data-browser-back]')) {
      if (cursor > 0) applyHistoryEntry(history[--cursor]);
      return;
    }
    if (event.target.closest('[data-browser-forward]')) {
      if (cursor < history.length - 1) applyHistoryEntry(history[++cursor]);
      return;
    }
    if (event.target.closest('[data-browser-reload]')) {
      if (currentUrl) loadFrame(currentUrl, 'Reloading…');
      return;
    }
    if (event.target.closest('[data-browser-home]')) {
      pushEntry({ kind: 'home', url: '' });
      return;
    }
    if (event.target.closest('[data-browser-external]')) {
      openExternal();
      return;
    }
    if (event.target.closest('[data-browser-search-home]')) {
      navigate(SEARCH_HOME);
      return;
    }
    if (event.target.closest('[data-browser-site-home]')) {
      const opened = window.open(window.location.origin, '_blank', 'noopener,noreferrer');
      if (opened) opened.opener = null;
    }
  }

  function handleFrameLoad() {
    if (!frame.hasAttribute('src')) return; // emptying the frame also fires a load event
    status.textContent = 'Loaded · blank page? The destination may block embedded viewing.';
  }

  function handleKeydown(event) {
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      address.focus();
      address.select();
    }
  }

  function restoreAddressFocus() {
    if (focusRestoreTimer !== null) clearTimeout(focusRestoreTimer);
    focusRestoreTimer = setTimeout(() => {
      focusRestoreTimer = null;
      requestAnimationFrame(() => {
        if (address.isConnected && document.activeElement !== address) address.focus({ preventScroll:true });
      });
    }, 0);
  }

  form.addEventListener('submit', handleSubmit);
  container.addEventListener('click', handleClick);
  frame.addEventListener('load', handleFrameLoad);
  container.addEventListener('keydown', handleKeydown);
  address.addEventListener('pointerdown', restoreAddressFocus);
  address.addEventListener('click', restoreAddressFocus);
  updateNavigationButtons();

  return {
    cleanup() {
      form.removeEventListener('submit', handleSubmit);
      container.removeEventListener('click', handleClick);
      frame.removeEventListener('load', handleFrameLoad);
      container.removeEventListener('keydown', handleKeydown);
      address.removeEventListener('pointerdown', restoreAddressFocus);
      address.removeEventListener('click', restoreAddressFocus);
      if (focusRestoreTimer !== null) clearTimeout(focusRestoreTimer);
      frame.removeAttribute('src');
      releaseStylesheet();
    }
  };
}
