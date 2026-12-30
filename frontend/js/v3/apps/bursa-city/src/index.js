// AizanoiOS shell surface for Bursa City.
// The game keeps its own standalone document at /arcade/bursa-city/; this
// window frames that route and shares no code, storage or scripts with it.
const ROUTE = '/arcade/bursa-city/';

// One shared stylesheet link for all open Bursa City windows; removed with the last one.
let styleUsers = 0;
function acquireStyles() {
  let link = document.head.querySelector('link[data-az-bursa-city-css]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/js/v3/apps/bursa-city/src/app.css';
    link.dataset.azBursaCityCss = '';
    document.head.append(link);
  }
  styleUsers++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--styleUsers <= 0) {
      styleUsers = 0;
      document.head.querySelector('link[data-az-bursa-city-css]')?.remove();
    }
  };
}

export async function mount({ container }) {
  container.replaceChildren();
  const root = document.createElement('div');
  root.className = 'bc-app';

  const head = document.createElement('div');
  head.className = 'bc-app-head';
  const title = document.createElement('h2');
  title.textContent = 'Bursa City';
  const link = document.createElement('a');
  link.href = ROUTE;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Full screen ↗';
  head.append(title, link);

  const frame = document.createElement('iframe');
  frame.className = 'bc-app-frame';
  frame.src = ROUTE;
  frame.title = 'Bursa City';
  // Same-origin play needs sound, full screen and a gamepad; nothing else is delegated.
  frame.allow = 'autoplay; fullscreen; gamepad';

  root.append(head, frame);
  container.append(root);
  // Hand the keyboard to the game when its window is the one in use; a window
  // restored in the background must not take focus from the shell.
  const focus = () => {
    if (container.closest('.az-window')?.contains(document.activeElement)) frame.focus();
  };
  frame.addEventListener('load', focus);

  const releaseStyles = acquireStyles();

  return () => {
    releaseStyles();
    frame.removeEventListener('load', focus);
    frame.src = 'about:blank';
    root.remove();
  };
}
