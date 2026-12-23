// AizanoiOS shell surface for the Football centre.
// The centre keeps its own standalone document at /analytics/football/; this
// window frames that route and shares no data, storage or scripts with it.
const ROUTE = '/analytics/football/';

// One shared stylesheet link for all open Football centre windows; removed with the last one.
let styleUsers = 0;
function acquireStyles() {
  let link = document.head.querySelector('link[data-az-football-centre-css]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/js/v3/apps/football-centre/src/app.css';
    link.dataset.azFootballCentreCss = '';
    document.head.append(link);
  }
  styleUsers++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--styleUsers <= 0) {
      styleUsers = 0;
      document.head.querySelector('link[data-az-football-centre-css]')?.remove();
    }
  };
}

export async function mount({ container }) {
  container.replaceChildren();
  const root = document.createElement('div');
  root.className = 'fc-app';

  const head = document.createElement('div');
  head.className = 'fc-app-head';
  const title = document.createElement('h2');
  title.textContent = 'Football Centre';
  const link = document.createElement('a');
  link.href = ROUTE;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Full screen ↗';
  head.append(title, link);

  const frame = document.createElement('iframe');
  frame.className = 'fc-app-frame';
  frame.src = ROUTE;
  frame.title = 'Football Centre';
  // Nothing is delegated: the centre needs no camera, microphone, clipboard or payment.

  const note = document.createElement('p');
  note.className = 'fc-app-note';
  note.textContent = 'League tables, Elo ratings, the season simulator, the time machine and the prediction arena for 38 leagues, worked out from more than 260,000 matches since 2000.';

  root.append(head, frame, note);
  container.append(root);

  const releaseStyles = acquireStyles();

  return () => {
    releaseStyles();
    frame.src = 'about:blank';
    root.remove();
  };
}
