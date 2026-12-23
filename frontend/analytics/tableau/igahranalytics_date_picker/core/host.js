/* igahranalytics_date_picker — who is on the other side of the page?
 *
 * The SDK is always loaded, so its presence says nothing about Tableau:
 *  - opened directly in a browser, its handshake rejects with a fixed text;
 *  - inside any other frame or popup it never settles;
 *  - inside Tableau it resolves, sometimes only after several seconds.
 */

const NO_HOST = /not running inside an iframe, desktop, or popup window/i;
const DEMO_AFTER_MS = 1500;
const SLOW_AFTER_MS = 8000;

/** True when the SDK itself reported that no Tableau host exists. */
export function isNoHostError(error) {
  return NO_HOST.test(error instanceof Error ? error.message : String(error));
}

/** A frame or opener of our own site is an ordinary page, never Tableau. */
export function isOwnPageHost(win) {
  if (win.__tableauDesktopDispatcher) return false;
  try {
    const host = win.self !== win.parent ? win.parent : win.opener;
    return Boolean(host) && host.location.origin === win.location.origin;
  } catch {
    return false; // another origin: may be Tableau Server
  }
}

/**
 * Run the handshake and report exactly what happened. A late success always
 * wins, so a slow Tableau start is never left in the demo.
 */
export function connect({ handshake, win, onConnected, onStandalone, onSlow, onError,
  demoAfter = DEMO_AFTER_MS, slowAfter = SLOW_AFTER_MS }) {
  let settled = false;
  const ownPage = isOwnPageHost(win);
  const timer = setTimeout(() => {
    if (settled) return;
    if (ownPage) onStandalone();
    else onSlow();
  }, ownPage ? demoAfter : slowAfter);
  return Promise.resolve().then(handshake).then(
    () => { settled = true; clearTimeout(timer); return onConnected(); },
    (error) => {
      settled = true;
      clearTimeout(timer);
      return isNoHostError(error) ? onStandalone() : onError(error);
    },
  );
}
