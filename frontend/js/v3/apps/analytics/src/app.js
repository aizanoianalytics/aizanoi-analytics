import { ANALYTICS_SETS, analyticsSetById } from '../../../../../analytics/catalog.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[char]));

function renderCatalog(container) {
  container.innerHTML = `
    <div class="az-app-shell az-analytics-app">
      <section class="az-analytics-index" aria-labelledby="az-analytics-sets-title">
        <header class="az-analytics-intro">
          <p class="az-kicker">AIZANOI ANALYTICS</p>
          <h2 id="az-analytics-sets-title">Analytics</h2>
          <p>Pick a collection to see what is inside. Everything opens in a tab of its own.</p>
        </header>
        <div class="az-analytics-set-grid">
          ${ANALYTICS_SETS.map((set) => `
            <article class="az-analytics-set-card">
              <div>
                <p class="az-kicker">${esc(set.eyebrow)}</p>
                <h3>${esc(set.title)} <span>${esc(set.accent)}</span></h3>
                <p>${esc(set.description)}</p>
              </div>
              ${set.interfaceLanguage ? `<span class="az-analytics-language-badge">Interface language · ${esc(set.interfaceLanguage)}</span>` : ''}
              <div class="az-analytics-set-metrics" aria-label="${esc(set.title)} ${esc(set.accent)} summary">
                ${set.metrics.slice(0,3).map((metric) => `<span><strong>${esc(metric.value)}</strong>${esc(metric.label)}</span>`).join('')}
              </div>
              <button class="az-button az-button-primary" type="button" data-analytics-set="${esc(set.id)}">Look inside</button>
            </article>`).join('')}
          <article class="az-analytics-set-card az-analytics-set-card--future" aria-label="More to come">
            <div><p class="az-kicker">NEXT</p><h3>More is on the way.</h3><p>New collections appear here when they are finished. If you would like to see one on a certain subject, write to us.</p></div>
            <a class="az-analytics-coming" href="mailto:aizanoianalytics@protonmail.com">Suggest a subject</a>
          </article>
        </div>
      </section>
    </div>`;
}

function dashboardCards(set) {
  return set.dashboards.map((dashboard, index) => `
    <article class="az-analytics-dashboard-card">
      <div class="az-analytics-dashboard-number">${String(index + 1).padStart(2, '0')}</div>
      <h3>${esc(dashboard.title)}</h3>
      ${set.interfaceLanguage ? `<span class="az-analytics-language-badge">Interface language · ${esc(set.interfaceLanguage)}</span>` : ''}
      <p>${esc(dashboard.summary)}</p>
      <a href="${esc(dashboard.href)}" target="_blank" rel="noopener noreferrer">Open <span aria-hidden="true">↗</span></a>
    </article>`).join('');
}

function renderSet(container, set) {
  container.innerHTML = `
    <div class="az-app-shell az-analytics-app">
      <div class="az-analytics-detail-bar">
        <button class="az-button" type="button" data-analytics-back>← All collections</button>
        <span>${esc(set.title)} ${esc(set.accent)}${set.interfaceLanguage ? ` · Interface language: ${esc(set.interfaceLanguage)}` : ''}</span>
      </div>
      <div class="az-analytics-detail">
        <section class="az-hr-spotlight">
          <div class="az-hr-spotlight-copy">
            <p class="az-kicker">${esc(set.eyebrow)}</p>
            <h2 tabindex="-1" data-analytics-detail-title>${esc(set.title)}<br><span>${esc(set.accent)}</span></h2>
            <p class="az-hr-lede">${esc(set.summary)}</p>
            <div class="az-hr-actions">
              <button class="az-button az-hr-primary" type="button" data-analytics-dashboard-list>See what is inside</button>
              ${set.download ? `<a class="az-hr-text-link" href="${esc(set.download)}">Download synthetic output</a>` : ''}
            </div>
          </div>
          <div class="az-hr-status" aria-label="${esc(set.title)} ${esc(set.accent)} status">
            ${set.metrics.map((metric) => `<article><strong>${esc(metric.value)}</strong><span>${esc(metric.label)}</span></article>`).join('')}
          </div>
        </section>
        <section class="az-analytics-dashboard-section" data-analytics-dashboard-inventory aria-labelledby="az-dashboard-inventory-title">
          <div class="az-analytics-section-head">
            <p class="az-kicker">WHAT IS INSIDE</p>
            <h2 id="az-dashboard-inventory-title">Open one</h2>
            <p>Each one opens in a new tab at full size.</p>
          </div>
          <div class="az-analytics-dashboard-grid">${dashboardCards(set)}</div>
        </section>
      </div>
    </div>`;
}

// Effective motion = shell preference (body.az-reduce-motion, also seeded from the OS) or the OS setting.
const reducedMotion = () => document.body.classList.contains('az-reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createAnalyticsApp() {
  return {
    async mount(container) {
      let lastSetId = '';
      renderCatalog(container);

      function handleClick(event) {
        const setId = event.target.closest('[data-analytics-set]')?.dataset.analyticsSet;
        if (setId) {
          const set = analyticsSetById(setId);
          if (set) { lastSetId = setId; renderSet(container, set); container.querySelector('[data-analytics-detail-title]')?.focus({ preventScroll:true }); }
          return;
        }
        if (event.target.closest('[data-analytics-back]')) {
          renderCatalog(container);
          const card = [...container.querySelectorAll('[data-analytics-set]')].find((node) => node.dataset.analyticsSet === lastSetId);
          (card || container.querySelector('[data-analytics-set]'))?.focus();
          return;
        }
        if (event.target.closest('[data-analytics-dashboard-list]')) {
          const inventory = container.querySelector('[data-analytics-dashboard-inventory]');
          inventory?.scrollIntoView({ behavior:reducedMotion() ? 'auto' : 'smooth', block:'start' });
        }
      }

      container.addEventListener('click', handleClick);
      return () => container.removeEventListener('click', handleClick);
    },
  };
}
