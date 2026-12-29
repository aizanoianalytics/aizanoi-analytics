const ROUTE = '/arcade/cvip-terminal/';

let styleUsers = 0;
function acquireStyles() {
  let link = document.head.querySelector('link[data-az-cvip-terminal-css]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/js/v3/apps/cvip-terminal/src/app.css';
    link.dataset.azCvipTerminalCss = '';
    document.head.append(link);
  }
  styleUsers++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--styleUsers <= 0) {
      styleUsers = 0;
      document.head.querySelector('link[data-az-cvip-terminal-css]')?.remove();
    }
  };
}

export async function mount({ container }) {
  container.replaceChildren();
  const root = document.createElement('div');
  root.className = 'ct-app';

  const head = document.createElement('div');
  head.className = 'ct-app-head';
  const title = document.createElement('h2');
  title.textContent = 'C-VIP Terminal';
  const link = document.createElement('a');
  link.href = ROUTE;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Full screen ↗';
  head.append(title, link);

  const frame = document.createElement('iframe');
  frame.className = 'ct-app-frame';
  frame.src = ROUTE;
  frame.title = 'C-VIP Terminal 3D digital twin';
  frame.referrerPolicy = 'same-origin';

  const note = document.createElement('p');
  note.className = 'ct-app-note';
  note.textContent = 'A 3D general aviation terminal with a live passenger, staff and aircraft simulation. The password is requested whenever the app opens.';

  root.append(head, frame, note);
  container.append(root);
  const releaseStyles = acquireStyles();

  return () => {
    releaseStyles();
    frame.src = 'about:blank';
    root.remove();
  };
}
