import { createLabsApp } from './app.js';
import { resolveLabsCapabilities } from './capabilities.js';

const STYLE_HREF = '/js/v3/apps/labs/src/app.css';

/** Public AizanoiOS module entry. */
export async function mount(context) {
  const capabilities = resolveLabsCapabilities(context);
  const link = Object.assign(document.createElement('link'), { rel:'stylesheet', href:STYLE_HREF });
  // Waiting for the sheet avoids a first frame in the old layout; a failed or slow sheet must not block the app.
  await new Promise((done) => { link.onload = link.onerror = done; setTimeout(done, 600); document.head.append(link); });
  let cleanup;
  try {
    cleanup = await createLabsApp({ apps: capabilities.apps }).mount(context.container);
  } catch (error) {
    link.remove();
    throw error;
  }
  return () => { link.remove(); return cleanup?.(); };
}
