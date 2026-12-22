/**
 * Unsaved-work protection for browser-local editors.
 *
 * A draft lives in sessionStorage, so it survives a reload, a crash or a discarded phone tab, belongs to one
 * tab only (two tabs never overwrite each other's draft) and disappears with the tab. While work is unsaved the
 * browser also asks before the page is left.
 */

const WRITE_DELAY_MS = 600;

/** @param {{ key:string, snapshot:() => object|null }} options snapshot() returns the draft, or null when nothing is unsaved. */
export function createDraftKeeper({ key, snapshot }) {
  const storageKey = `aizanoi-draft-${key}-v1`;
  let timer = null;
  let guarding = false;
  let released = false;

  function forget() { try { sessionStorage.removeItem(storageKey); } catch (_) {} }
  function flush() {
    if (timer !== null) { clearTimeout(timer); timer = null; }
    if (released) return;
    const draft = snapshot();
    if (!draft) { forget(); return; }
    // A full or blocked sessionStorage must never interrupt typing; the leave prompt still protects the text.
    try { sessionStorage.setItem(storageKey, JSON.stringify({ ...draft, savedAt:Date.now() })); } catch (_) { forget(); }
  }
  function onBeforeUnload(event) { flush(); event.preventDefault(); event.returnValue = ''; }
  function onHidden() { if (document.visibilityState === 'hidden') flush(); }
  function guard(active) {
    if (active === guarding) return;
    guarding = active;
    const method = active ? 'addEventListener' : 'removeEventListener';
    window[method]('beforeunload', onBeforeUnload);
    window[method]('pagehide', flush);
    document[method]('visibilitychange', onHidden);
  }

  return Object.freeze({
    /** Call after every edit, save or load. */
    changed() {
      released = false;
      const dirty = Boolean(snapshot());
      guard(dirty);
      if (!dirty) flush();
      else if (timer === null) timer = setTimeout(flush, WRITE_DELAY_MS);
    },
    flush,
    read() {
      try {
        const draft = JSON.parse(sessionStorage.getItem(storageKey));
        return draft && typeof draft === 'object' && typeof draft.text === 'string' ? draft : null;
      } catch (_) { return null; }
    },
    /** The visitor saved or gave up the unsaved work: stop guarding and forget it. */
    release() {
      released = true;
      if (timer !== null) { clearTimeout(timer); timer = null; }
      guard(false);
      forget();
    },
    /** The editor goes away. Unsaved work nobody decided about stays available to the next one. */
    dispose() {
      flush();
      released = true;
      guard(false);
    },
  });
}
