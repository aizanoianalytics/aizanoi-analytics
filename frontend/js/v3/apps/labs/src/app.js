const WORKSPACES = {
  grok: {
    id: 'grok',
    model: 'Grok 4.6 Fast',
    badge: 'AI MODEL',
    promptLabel: 'Grok 4.6 Fast prompt',
    promptUrl: '/js/v3/apps/labs/assets/roman-history-prompt.md',
    videoUrl: '/js/v3/apps/labs/assets/roman-history.mp4',
    posterUrl: '/js/v3/apps/labs/assets/roman-history-poster.webp',
    videoLabel: 'The Rise of Rome, animated map film, 57 seconds, no spoken words',
    fileInfo: 'MP4 · 0:57 · 18.5 MB',
    description: 'One long written prompt, and the animated map film of Roman history that came out of it.',
  },
  step5: {
    id: 'step5',
    model: 'Step 5 Preview',
    badge: 'AI MODEL',
    promptLabel: 'Step 5 Preview prompt',
    promptUrl: '/js/v3/apps/labs/assets/istanbul-fethi-prompt.md',
    videoUrl: '/js/v3/apps/labs/assets/istanbul-fethi-1453.mp4',
    posterUrl: '/js/v3/apps/labs/assets/istanbul-fethi-1453-poster.webp',
    videoLabel: 'The Conquest of Istanbul, animated drawing, 50 seconds, silent',
    fileInfo: 'MP4 · 0:50 · 1.6 MB',
    description: 'A one-sentence prompt, and the hand-drawn animation of the conquest of Istanbul that came out of it.',
  },
};

function shell(body) {
  return `<div class="az-app-shell az-labs-shell">
    <header class="az-app-toolbar"><strong>Aizanoi Labs</strong><span class="az-system-spacer"></span><span class="az-app-caption">Experiments</span></header>
    ${body}
  </div>`;
}

function renderWorkspace(workspace, active = false) {
  return `<section id="labs-workspace-${workspace.id}" class="az-labs-workspace" data-workspace-panel="${workspace.id}" aria-label="${workspace.model} workspace"${active ? '' : ' hidden'}>
    <header class="az-labs-hero">
      <div>
        <p class="az-kicker">AIZANOI LABS / PROTOTYPE</p>
        <h1>${workspace.model}</h1>
        <p class="az-labs-subtitle">${workspace.description}</p>
      </div>
      <span class="az-labs-model-badge">${workspace.badge}</span>
    </header>
    <section class="az-labs-grid">
      <article class="az-labs-panel az-labs-prompt-panel">
        <div class="az-labs-panel-heading"><div><p class="az-kicker">PROMPT</p><h2>What the model was asked</h2></div><span class="az-labs-status" data-prompt-status="${workspace.id}">Loading</span></div>
        <label class="az-labs-label" for="labs-prompt-${workspace.id}">${workspace.promptLabel}</label>
        <textarea id="labs-prompt-${workspace.id}" data-labs-prompt="${workspace.id}" rows="12" readonly placeholder="Loading prompt…"></textarea>
        <p class="az-labs-hint">This is the prompt exactly as it was given. You can select and copy it.</p>
      </article>
      <article class="az-labs-panel az-labs-video-panel">
        <div class="az-labs-panel-heading"><div><p class="az-kicker">RESULT</p><h2>The film</h2></div><span class="az-labs-file-state" role="status">${workspace.fileInfo}</span></div>
        <div class="az-labs-video-slot" data-video-slot="${workspace.id}">
          <video data-labs-video="${workspace.id}" src="${workspace.videoUrl}" poster="${workspace.posterUrl}" aria-label="${workspace.videoLabel}" controls playsinline preload="none"></video>
          <div class="az-labs-video-empty" hidden><span class="az-labs-video-mark" aria-hidden="true">▶</span><strong>Video unavailable</strong><span>The experiment video could not be loaded.</span><button class="az-button" type="button" data-video-retry="${workspace.id}">Retry video</button></div>
        </div>
        <p class="az-labs-hint">The film loads only when you press play.</p>
      </article>
    </section>
  </section>`;
}

function renderCards() {
  return `<section class="az-labs-footer-cards" aria-label="Aizanoi Labs notes">
    <article class="az-simple-card"><p class="az-kicker">ABOUT</p><h3>Two models, two films</h3><p>Grok 4.6 Fast got a detailed brief of several pages, Step 5 Preview a single sentence. Switch between them with the buttons at the top.</p></article>
    <article class="az-simple-card"><p class="az-kicker">LOOKING FOR GAMES?</p><h3>They live in the Arcade</h3><p>Labs is for experiments. Finished games are in Aizanoi Arcade.</p><button class="az-button" type="button" data-open-app="games">Open Arcade</button></article>
  </section>`;
}

export function createLabsApp({ apps }) {
  return {
    async mount(container) {
      container.replaceChildren();
      const tabs = Object.values(WORKSPACES).map((workspace, index) => `<button class="az-button${index === 0 ? ' is-active' : ''}" type="button" data-workspace-tab="${workspace.id}" aria-controls="labs-workspace-${workspace.id}" aria-pressed="${index === 0}">${workspace.model}</button>`).join('');
      container.innerHTML = shell(`<nav class="az-labs-switcher" aria-label="Labs experiments">${tabs}</nav>${Object.values(WORKSPACES).map((workspace, index) => renderWorkspace(workspace, index === 0)).join('')}${renderCards()}`);
      const mediaCleanup = [];
      Object.values(WORKSPACES).forEach((workspace) => {
        const panel = container.querySelector(`[data-workspace-panel="${workspace.id}"]`);
        const video = panel.querySelector('video');
        const fallback = panel.querySelector('.az-labs-video-empty');
        const fileState = panel.querySelector('.az-labs-file-state');
        // Nothing of either film is fetched until someone presses play (the
        // larger one is 18.5 MB), so the size is said up front instead of a
        // "Loading" that never ended.
        const showVideo = (state) => {
          fallback.hidden = true;
          video.hidden = false;
          fileState.textContent = state;
        };
        const showReady = () => showVideo(workspace.fileInfo);
        const showLoading = () => showVideo('Loading · MP4');
        const showError = () => {
          video.hidden = true;
          fallback.hidden = false;
          fileState.textContent = 'Unavailable · MP4';
        };
        const retry = panel.querySelector('[data-video-retry]');
        const retryVideo = () => { showLoading(); video.load(); video.play()?.catch?.(() => {}); };
        const listeners = [['play', () => { if (video.readyState < 2) showLoading(); }], ['loadedmetadata', showReady], ['error', showError]];
        listeners.forEach(([event, handler]) => video.addEventListener(event, handler));
        retry.addEventListener('click', retryVideo);
        if (video.error) showError();
        mediaCleanup.push(() => {
          listeners.forEach(([event, handler]) => video.removeEventListener(event, handler));
          retry.removeEventListener('click', retryVideo);
          video.pause();
          video.removeAttribute('src');
          video.load();
        });
        const promptField = container.querySelector(`[data-labs-prompt="${workspace.id}"]`);
        const promptStatus = container.querySelector(`[data-prompt-status="${workspace.id}"]`);
        const controller = new AbortController();
        fetch(workspace.promptUrl, { signal: controller.signal })
          .then((response) => { if (!response.ok) throw new Error(`Prompt request failed: ${response.status}`); return response.text(); })
          .then((prompt) => { promptField.value = prompt; promptStatus.textContent = 'Loaded'; })
          .catch((error) => { if (error.name !== 'AbortError') promptStatus.textContent = 'Unavailable'; });
        mediaCleanup.push(() => controller.abort());
      });

      function selectWorkspace(id) {
        Object.values(WORKSPACES).forEach((workspace) => {
          const panel = container.querySelector(`[data-workspace-panel="${workspace.id}"]`);
          const tab = container.querySelector(`[data-workspace-tab="${workspace.id}"]`);
          const selected = workspace.id === id;
          panel.hidden = !selected;
          tab.classList.toggle('is-active', selected);
          tab.setAttribute('aria-pressed', String(selected));
          if (!selected) panel.querySelector('video')?.pause();
        });
      }
      function handleClick(event) {
        const tab = event.target.closest('[data-workspace-tab]');
        if (tab) selectWorkspace(tab.dataset.workspaceTab);
        const appId = event.target.closest('[data-open-app]')?.dataset.openApp;
        if (appId) apps.open(appId);
      }
      container.addEventListener('click', handleClick);
      return () => {
        container.removeEventListener('click', handleClick);
        mediaCleanup.forEach(cleanup => cleanup());
      };
    },
  };
}
