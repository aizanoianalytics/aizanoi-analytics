/* gl-recovery.js — WebGL context-loss handling
 * Aizanoi Analytics unified worlds runtime
 *
 * iOS Safari and memory-pressured Android kill WebGL contexts without asking
 * (background the tab, open another heavy site, thermal pressure). The canvas
 * then goes black and every control dies silently — users report it as
 * "the world won't open". A lost context on mobile Safari almost never restores
 * cleanly, so the honest recovery is: detect it, stop the world, and offer a
 * reload.
 *
 * Dependency-free (DOM + renderer duck-type).
 */

/**
 * Wire the context-loss handler onto the renderer's canvas.
 * @param {object} renderer - WebGLRenderer (reads .domElement)
 * @param {object} [opts] { onLost?: () => void } stop the loop, input and sound
 * @returns {() => void} detach function
 */
export function installContextLossGuard(renderer, opts = {}) {
  const canvas = renderer?.domElement;
  if (!canvas) return () => {};

  const onLost = (event) => {
    event.preventDefault();
    if (document.getElementById('gl-lost-overlay')) return;
    opts.onLost?.();

    // Styled by .gl-lost in base-theme.css. It used to carry a style attribute,
    // which the world's CSP discards: the notice then sat unstyled below the
    // black canvas, where nobody could see it.
    const overlay = document.createElement('div');
    overlay.id = 'gl-lost-overlay';
    overlay.className = 'gl-lost';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'gl-lost-title');
    overlay.innerHTML = `
      <div class="gl-lost__card">
        <h2 id="gl-lost-title" class="loading-title">Graphics session ended</h2>
        <p class="loading-note">The browser took back the memory for the 3D view, usually after a while in the background. Reload to continue exploring.</p>
        <button type="button" id="btn-gl-reload" class="btn-primary">Reload World</button>
      </div>`;
    for (const node of Array.from(document.body.children)) node.inert = true;
    document.body.appendChild(overlay);
    const button = overlay.querySelector('#btn-gl-reload');
    button?.addEventListener('click', () => window.location.reload());
    button?.focus();
  };

  canvas.addEventListener('webglcontextlost', onLost, false);
  return () => canvas.removeEventListener('webglcontextlost', onLost, false);
}
