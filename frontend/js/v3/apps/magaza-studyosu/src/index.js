// First-party shell surface for the owner-supplied retail-store studio.
// The standalone route stays an independent document; this module frames it and
// shares no game code, storage or scripts with it.
const ROUTE = '/arcade/magaza-studyosu/';

// One shared stylesheet link for all open Mağaza Stüdyosu windows; removed with the last one.
let styleUsers = 0;
function acquireStyles() {
  let link = document.head.querySelector('link[data-az-magaza-studyosu-css]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/js/v3/apps/magaza-studyosu/src/app.css';
    link.dataset.azMagazaStudyosuCss = '';
    document.head.append(link);
  }
  styleUsers++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--styleUsers <= 0) {
      styleUsers = 0;
      document.head.querySelector('link[data-az-magaza-studyosu-css]')?.remove();
    }
  };
}

export async function mount({ container }) {
  container.replaceChildren();
  const root = document.createElement('div');
  root.className = 'ms-app';

  const head = document.createElement('div');
  head.className = 'ms-app-head';
  const title = document.createElement('h2');
  title.textContent = 'Mağaza Stüdyosu';
  const link = document.createElement('a');
  link.href = ROUTE;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Full screen ↗';
  head.append(title, link);

  const frame = document.createElement('iframe');
  frame.className = 'ms-app-frame';
  frame.src = ROUTE;
  frame.title = 'Mağaza Stüdyosu';
  // Nothing is delegated: the studio needs no camera, microphone, clipboard or payment.

  const note = document.createElement('p');
  note.className = 'ms-app-note';
  note.textContent = 'Turkish-language retail store studio. Three shops, stock, pricing, staff and customers; everything saves in this browser and nothing leaves the device.';

  root.append(head, frame, note);
  container.append(root);

  const releaseStyles = acquireStyles();

  return () => {
    releaseStyles();
    frame.src = 'about:blank';
    root.remove();
  };
}
