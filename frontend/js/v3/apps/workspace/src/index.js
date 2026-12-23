import { createWorkspaceApp } from './app.js';
import { resolveWorkspaceCapabilities } from './capabilities.js';

const STYLE_HREF = '/js/v3/apps/workspace/src/app.css';

// Files can be open in several windows: the stylesheet goes with the last one.
let windows = 0;
let styleLink = null;
function acquireStyles() {
  if (!styleLink) styleLink = Object.assign(document.createElement('link'), { rel:'stylesheet', href:STYLE_HREF });
  if (++windows === 1) document.head.append(styleLink);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--windows === 0) { styleLink.remove(); styleLink = null; }
  };
}

export async function mount({ container, capabilities, options }) {
  const app = createWorkspaceApp(resolveWorkspaceCapabilities({ capabilities }));
  const releaseStyles = acquireStyles();
  container.dataset.appMounting = 'true';
  container.setAttribute('aria-busy', 'true');
  container.inert = true;
  try {
    const cleanup = await app.mount({ container, options });
    return () => { releaseStyles(); return cleanup(); };
  } catch (error) {
    releaseStyles();
    throw error;
  } finally {
    container.inert = false;
    container.removeAttribute('aria-busy');
    delete container.dataset.appMounting;
  }
}
