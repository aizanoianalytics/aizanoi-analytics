// First-party shell surface for the owner-supplied WebAssembly game.
// The standalone route stays an independent document; this module frames it and
// shares no game code, storage or scripts with it.
const ROUTE = '/arcade/kasaba-arena/';

// One shared stylesheet link for all open Kasaba Arena windows; removed with the last one.
let styleUsers = 0;
function acquireStyles() {
  let link = document.head.querySelector('link[data-az-kasaba-arena-css]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/js/v3/apps/kasaba-arena/src/app.css';
    link.dataset.azKasabaArenaCss = '';
    document.head.append(link);
  }
  styleUsers++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--styleUsers <= 0) {
      styleUsers = 0;
      document.head.querySelector('link[data-az-kasaba-arena-css]')?.remove();
    }
  };
}

export async function mount({ container }) {
  container.replaceChildren();
  const root = document.createElement('div');
  root.className = 'ka-app';

  const head = document.createElement('div');
  head.className = 'ka-app-head';
  const title = document.createElement('h2');
  title.textContent = 'Kasaba Arena';
  const link = document.createElement('a');
  link.href = ROUTE;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Full screen ↗';
  head.append(title, link);

  const frame = document.createElement('iframe');
  frame.className = 'ka-app-frame';
  frame.src = ROUTE;
  frame.title = 'Kasaba Arena';
  // Fullscreen from the framed document needs an explicit delegation; nothing
  // else is granted (no camera, microphone, clipboard or payment).
  frame.allow = 'fullscreen';
  frame.setAttribute('allowfullscreen', '');

  const note = document.createElement('p');
  note.className = 'ka-app-note';
  note.textContent = 'Turkish-language town simulation. One shared town runs on the server at 16×; every visitor watches the same world and a refresh keeps it.';

  root.append(head, frame, note);
  container.append(root);

  const releaseStyles = acquireStyles();

  return () => {
    releaseStyles();
    frame.src = 'about:blank';
    root.remove();
  };
}
