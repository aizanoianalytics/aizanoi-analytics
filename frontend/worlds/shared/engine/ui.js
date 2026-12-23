/**
 * ui.js — Comprehensive HUD, Minimap, Evidence Lens, Teleport Menu, & Source Dialogs
 * Aizanoi Analytics unified worlds runtime
 */

// Visitors read these; `type` is the engine's word ("round", "stoa").
const TYPE_NAMES = {
  temple: 'Temple', forum: 'Public square', round: 'Market building', theatre: 'Theatre',
  stadium: 'Stadium', bath: 'Baths', stoa: 'Street', bridge: 'Bridge',
  house: 'Town house', dressing: 'Set dressing',
};

export class UISystem {
  constructor(cityData, camera, collisionSystem) {
    this.cityData = cityData;
    this.camera = camera;
    this.collisionSystem = collisionSystem;

    this.evidenceActive = false;
    this.minimapVisible = true;
    this.onTeleport = null; // callback set by main.js
    this._modalFocusSelector = [
      'a[href]',
      'area[href]',
      'button:not([disabled])',
      'input:not([disabled])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      'iframe',
      '[tabindex]:not([tabindex="-1"])',
    ].join(',');
    this._modalStates = new Map();
    this._activeModal = null;
    /** Called with true/false when a dialog takes or gives back the floor. */
    this.onModalChange = null;

    this.evidenceColors = {
      archaeological: '#77b989',
      documented: '#d2c678',
      plausible: '#d59a55',
      atmospheric: '#c98778',
      disputed: '#c66b78',
    };

    this._cacheDOM();
    this._bindDOMEvents();
    this._populateEvidenceList();
    this._populateTeleportMenu();
    this._setupModalAccessibility();
  }

  _cacheDOM() {
    this.minimapWrapper = document.getElementById('minimap-wrapper');
    this.minimapCanvas = document.getElementById('minimap');
    if (this.minimapCanvas) {
      this.minimapCanvas.width = 220;
      this.minimapCanvas.height = 220;
      this.minimapCtx = this.minimapCanvas.getContext('2d');
    }

    this.placeNameEl = document.getElementById('place-name');
    this.placeDetailEl = document.getElementById('place-detail');

    this.evidencePanel = document.getElementById('evidence-panel');
    this.monumentsList = document.getElementById('monuments-list');
    this.btnCloseEvidence = document.getElementById('btn-close-evidence');

    this.teleportMenu = document.getElementById('teleport-menu');
    this.teleportList = document.getElementById('teleport-list');
    this.teleportSearch = document.getElementById('teleport-search');
    this.btnCloseTeleport = document.getElementById('btn-close-teleport');

    this.researchModal = document.getElementById('research-modal');
    this.modalBody = document.getElementById('modal-body');
    this.btnCloseModal = document.getElementById('btn-close-modal');
    this.introModal = document.getElementById('intro-modal');

    this.infoCard = document.getElementById('info-card');
    this.infoCardTimer = null;
    if (this.infoCard) {
      // The card closes itself, but never under someone who is reading its
      // source link with the pointer or the keyboard on it.
      const hold = () => clearTimeout(this.infoCardTimer);
      const release = () => this._scheduleInfoCardClose();
      this.infoCard.addEventListener('mouseenter', hold);
      this.infoCard.addEventListener('focusin', hold);
      this.infoCard.addEventListener('mouseleave', release);
      this.infoCard.addEventListener('focusout', release);
    }

    // HUD DOM writes are throttled: text nodes and canvas repaints cost more
    // than they look at 120 Hz, and compass/place text changing 120×/s is
    // unreadable anyway. Fresh player data still arrives every frame; we just
    // flush it to the DOM at HUD_HZ.
    this._hudAccumulator = 0;
  }

  _bindDOMEvents() {
    // Evidence panel close
    if (this.btnCloseEvidence) {
      this.btnCloseEvidence.addEventListener('click', () => this.hideEvidencePanel());
    }

    // Teleport close & search filter
    if (this.btnCloseTeleport) {
      this.btnCloseTeleport.addEventListener('click', () => this.hideTeleportMenu());
    }
    if (this.teleportSearch) {
      this.teleportSearch.addEventListener('input', (e) => {
        const query = e.target.value.trim().toLowerCase();
        let hits = 0;
        const items = this.teleportList ? this.teleportList.querySelectorAll('li') : [];
        items.forEach((item) => {
          const text = item.textContent.toLowerCase();
          const shown = text.includes(query);
          item.style.display = shown ? '' : 'none';
          if (shown) hits += 1;
        });
        if (this.teleportEmpty) this.teleportEmpty.hidden = hits > 0;
      });
    }

    // Research / Sources modal close
    if (this.btnCloseModal) {
      this.btnCloseModal.addEventListener('click', () => this.hideSourcesModal());
    }

    // UI feedback blip on any HUD control press (delegated, capture-phase so it
    // fires even when a handler later opens/closes something). Audio lives on
    // the world debug handle; uiClick() is a no-op before audio init/unmute.
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('button, .hud-btn, .teleport-item, [role="button"]');
      if (!btn) return;
      const audio = window.__WORLD_DEBUG__?.audio;
      if (audio && typeof audio.uiClick === 'function') audio.uiClick();
    }, true);

    // Close the active modal with Escape. Non-modal HUD overlays retain their
    // existing Escape behavior below when there is no active dialog.
    document.addEventListener('keydown', (e) => {
      if (this._activeModal && e.key === 'Tab') {
        const focusable = this._getFocusable(this._activeModal);
        if (!focusable.length) {
          e.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!this._activeModal.contains(document.activeElement)) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        } else if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
        return;
      }
      if (e.code === 'Escape') {
        if (this._activeModal) {
          e.preventDefault();
          this.closeModal(this._activeModal);
          return;
        }
        // Say whether Escape was used up, so it only leaves the world when
        // there was nothing here to close.
        const closedPanel = this.hideEvidencePanel();
        if (this.hideInfoCard() || closedPanel) e.preventDefault();
      }
    });

    // Tapping beside a dialog closes it (a phone has no Escape key). A dialog's
    // backdrop is the dialog element itself, so "outside" means exactly it.
    document.addEventListener('pointerdown', (e) => {
      if (this._activeModal && e.target === this._activeModal && this._activeModal !== this.introModal) {
        this.closeModal(this._activeModal);
        return;
      }
      if (!e.target.closest?.('#info-card, .hud-top, .hud-bottom, #mobile-controls, #tour-bar')) this.hideInfoCard();
    });
  }

  _setupModalAccessibility() {
    if (!document.querySelectorAll) return;
    for (const modal of document.querySelectorAll('.modal-overlay[role="dialog"]')) {
      this._modalStates.set(modal, { opener: null, inertNodes: [] });
    }
  }

  _getModal(modalOrId) {
    if (!modalOrId) return null;
    if (typeof modalOrId === 'string') return document.getElementById(modalOrId);
    return modalOrId;
  }

  _getFocusable(modal) {
    if (!modal?.querySelectorAll) return [];
    return Array.from(modal.querySelectorAll(this._modalFocusSelector)).filter((element) => (
      !element.disabled &&
      element.getAttribute('aria-hidden') !== 'true' &&
      !element.closest('.hidden')
    ));
  }

  _setBackgroundInert(modal, state) {
    state.inertNodes = [];
    if (!document.body?.children) return;

    for (const node of Array.from(document.body.children)) {
      if (node === modal) continue;
      const wasInert = node.hasAttribute('inert') || node.inert === true;
      state.inertNodes.push([node, wasInert]);
      node.inert = true;
      node.setAttribute('inert', '');
    }
  }

  _restoreBackgroundInert(state) {
    for (const [node, wasInert] of state.inertNodes) {
      node.inert = wasInert;
      if (wasInert) node.setAttribute('inert', '');
      else node.removeAttribute('inert');
    }
    state.inertNodes = [];
  }

  _focusModal(modal, preferred = null) {
    const focusable = this._getFocusable(modal);
    const target = preferred && modal.contains(preferred) && !preferred.disabled
      ? preferred
      : focusable[0];
    if (target?.focus) target.focus({ preventScroll: true });
  }

  _focusAfterModal(modal, opener) {
    if (opener && !modal.contains(opener) && !opener.closest?.('.hidden') && !opener.closest?.('[inert]')) {
      opener.focus?.({ preventScroll: true });
      if (document.activeElement === opener) return;
    }

    const fallback = Array.from(document.querySelectorAll(this._modalFocusSelector)).find((element) => (
      !modal.contains(element) &&
      !element.closest('.hidden') &&
      !element.closest('[inert]')
    ));
    fallback?.focus?.({ preventScroll: true });
  }

  openModal(modalOrId, opener = document.activeElement, initialFocus = null) {
    const modal = this._getModal(modalOrId);
    if (!modal) return false;

    if (this._activeModal && this._activeModal !== modal) this.closeModal(this._activeModal);
    const state = this._modalStates.get(modal) || { opener: null, inertNodes: [] };
    this._modalStates.set(modal, state);
    state.opener = opener && !modal.contains(opener) ? opener : null;

    modal.classList.remove('hidden');
    modal.style.display = '';
    modal.setAttribute('aria-hidden', 'false');
    this._activeModal = modal;
    this._setBackgroundInert(modal, state);
    this.onModalChange?.(true);

    if (modal === this.teleportMenu) {
      document.getElementById('btn-teleport')?.setAttribute('aria-expanded', 'true');
    }
    this._focusModal(modal, initialFocus);
    return true;
  }

  closeModal(modalOrId) {
    const modal = this._getModal(modalOrId);
    if (!modal) return false;
    const state = this._modalStates.get(modal) || { opener: null, inertNodes: [] };
    const wasOpen = this._activeModal === modal || !modal.classList.contains('hidden');

    modal.classList.add('hidden');
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
    this._restoreBackgroundInert(state);
    if (this._activeModal === modal) {
      this._activeModal = null;
      this.onModalChange?.(false);
    }

    if (wasOpen) this._focusAfterModal(modal, state.opener);
    state.opener = null;
    if (modal === this.teleportMenu) {
      document.getElementById('btn-teleport')?.setAttribute('aria-expanded', 'false');
    }
    return true;
  }

  /** True while a dialog has the floor and the world behind it should wait. */
  get isModalOpen() {
    return this._activeModal !== null;
  }

  _setPressed(ids, pressed) {
    for (const id of ids) document.getElementById(id)?.setAttribute('aria-pressed', String(Boolean(pressed)));
  }

  /* ── Minimap ────────────────────────────────────────────── */

  initMinimap() {
    if (!this.minimapWrapper) return;
    this.minimapWrapper.style.display = 'block';
    this._setPressed(['btn-map', 'btn-mobile-map'], this.minimapVisible);
  }

  toggleMinimap() {
    this.minimapVisible = !this.minimapVisible;
    if (this.minimapWrapper) {
      this.minimapWrapper.style.display = this.minimapVisible ? 'block' : 'none';
    }
    this._setPressed(['btn-map', 'btn-mobile-map'], this.minimapVisible);
    return this.minimapVisible;
  }

  updateMinimap(playerX, playerZ, playerAngle) {
    if (!this.minimapVisible || !this.minimapCtx) return;

    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = 0.42; // world units to canvas pixels

    ctx.clearRect(0, 0, w, h);

    // Save clip to circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.clip();

    // Background terrain fill
    ctx.fillStyle = '#1c1813';
    ctx.fillRect(0, 0, w, h);

    // Center and rotate canvas to match player heading
    ctx.save();
    ctx.translate(cx, cy);
    // Heading up. Yaw grows to the left and canvas angles grow clockwise, so the
    // map turns WITH the yaw; the opposite sign was right only when facing north
    // or south and pointed the visitor the wrong way everywhere else.
    ctx.rotate(playerAngle);

    // 1. Draw Waters
    if (this.cityData.WATERS) {
      ctx.strokeStyle = '#4a7a8a';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (const water of this.cityData.WATERS) {
        if (water.points && water.points.length > 1) {
          ctx.beginPath();
          ctx.moveTo((water.points[0].x - playerX) * scale, (water.points[0].z - playerZ) * scale);
          for (let i = 1; i < water.points.length; i++) {
            ctx.lineTo((water.points[i].x - playerX) * scale, (water.points[i].z - playerZ) * scale);
          }
          ctx.stroke();
        } else if (water.radius) {
          ctx.fillStyle = '#3a6a7a';
          ctx.beginPath();
          ctx.arc((water.x - playerX) * scale, (water.z - playerZ) * scale, water.radius * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 2. Draw Streets
    if (this.cityData.STREETS) {
      ctx.strokeStyle = 'rgba(210, 190, 150, 0.45)';
      ctx.lineCap = 'round';
      for (const street of this.cityData.STREETS) {
        ctx.lineWidth = Math.max(2, (street.width || 14) * scale * 0.5);
        ctx.beginPath();
        const pts = street.points;
        ctx.moveTo((pts[0][0] - playerX) * scale, (pts[0][1] - playerZ) * scale);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo((pts[i][0] - playerX) * scale, (pts[i][1] - playerZ) * scale);
        }
        ctx.stroke();
      }
    }

    // 3. Draw Buildings
    if (this.cityData.BUILDINGS) {
      for (const b of this.cityData.BUILDINGS) {
        const bx = (b.x - playerX) * scale;
        const bz = (b.z - playerZ) * scale;
        const bw = Math.max(3, (b.w || 10) * scale);
        const bd = Math.max(3, (b.d || 10) * scale);

        // Don't render out-of-bounds
        if (Math.abs(bx) > cx + 40 || Math.abs(bz) > cy + 40) continue;

        if (this.evidenceActive && b.evidence) {
          ctx.fillStyle = this.evidenceColors[b.evidence.level] || '#c69a4b';
        } else {
          ctx.fillStyle = '#8f7e65';
        }

        ctx.save();
        ctx.translate(bx, bz);
        ctx.fillRect(-bw / 2, -bd / 2, bw, bd);
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-bw / 2, -bd / 2, bw, bd);
        ctx.restore();
      }
    }

    ctx.restore(); // Restore world transform

    // 4. Player Marker (fixed at center pointing UP)
    ctx.fillStyle = '#d3a65a';
    ctx.strokeStyle = '#12100c';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx + 6, cy + 6);
    ctx.lineTo(cx, cy + 3);
    ctx.lineTo(cx - 6, cy + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore(); // Restore circular clip

    // Circular gold bezel border
    ctx.strokeStyle = '#d3a65a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  /* ── Evidence Mode ──────────────────────────────────────── */

  toggleEvidence() {
    this.evidenceActive = !this.evidenceActive;
    if (this.evidencePanel) {
      if (this.evidenceActive) {
        this._evidenceOpener = document.activeElement;
        this.evidencePanel.classList.remove('hidden');
        this.btnCloseEvidence?.focus({ preventScroll: true });
      } else {
        this.hideEvidencePanel();
      }
    }
    this._setPressed(['btn-evidence'], this.evidenceActive);
    return this.evidenceActive;
  }

  hideEvidencePanel() {
    if (!this.evidencePanel || this.evidencePanel.classList.contains('hidden')) return false;
    const hadFocus = this.evidencePanel.contains(document.activeElement);
    this.evidencePanel.classList.add('hidden');
    // Hiding the focused close button would drop a keyboard visitor back to the top of the page.
    if (hadFocus) (this._evidenceOpener?.isConnected ? this._evidenceOpener : document.getElementById('btn-evidence'))?.focus?.({ preventScroll: true });
    return true;
  }

  _populateEvidenceList() {
    if (!this.monumentsList || !this.cityData.BUILDINGS) return;
    this.monumentsList.innerHTML = '';

    const sorted = [...this.cityData.BUILDINGS].sort((a, b) => a.name.localeCompare(b.name));
    // Everything that is not a monument comes last and says plainly what it is.
    for (const b of [...sorted, ...(this.cityData.CONTEXT_LAYERS || [])]) {
      const item = document.createElement('div');
      item.className = 'monument-item';
      const level = b.evidence?.level || 'plausible';

      item.innerHTML = `
        <div class="monument-item__header">
          <span class="monument-item__name">${b.name}</span>
          <span class="badge evidence-${level}">${level}</span>
        </div>
        <div class="monument-item__detail">${b.detail || ''}</div>
      `;
      this.monumentsList.appendChild(item);
    }
  }

  /* ── Teleport / Fast Travel ─────────────────────────────── */

  toggleTeleportMenu(opener = document.activeElement) {
    if (!this.teleportMenu) return;
    if (this.teleportMenu.classList.contains('hidden')) {
      // Clearing the field must also clear the filter it left on the list.
      if (this.teleportSearch) this.teleportSearch.value = '';
      for (const item of this.teleportList?.querySelectorAll('li') || []) item.style.display = '';
      if (this.teleportEmpty) this.teleportEmpty.hidden = true;
      return this.openModal(this.teleportMenu, opener, this.teleportSearch);
    } else {
      return this.hideTeleportMenu();
    }
  }

  hideTeleportMenu() {
    return this.closeModal(this.teleportMenu);
  }

  _populateTeleportMenu() {
    if (!this.teleportList) return;
    this.teleportList.innerHTML = '';

    const list = this.cityData.TELEPORTS || [];
    this.teleportEmpty = document.createElement('p');
    this.teleportEmpty.className = 'teleport-empty';
    this.teleportEmpty.setAttribute('role', 'status');
    this.teleportEmpty.textContent = 'No landmark with that name.';
    this.teleportEmpty.hidden = true;
    this.teleportList.after?.(this.teleportEmpty);

    for (const item of list) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'teleport-item';
      button.setAttribute('aria-label', `Travel to ${item.name}`);

      const name = document.createElement('span');
      name.className = 'teleport-list__name';
      name.textContent = item.name;
      const action = document.createElement('span');
      action.className = 'teleport-list__action';
      action.textContent = 'Go there ➔';
      button.append(name, action);

      button.addEventListener('click', () => {
        if (this.onTeleport) {
          this.onTeleport(item.id);
        }
      });

      li.appendChild(button);
      this.teleportList.appendChild(li);
    }
  }

  /* ── Research / Sources Dialog ──────────────────────────── */

  showSourcesModal(opener = document.activeElement) {
    if (!this.researchModal || !this.modalBody) return;

    let html = `
      <h2 class="sources-title">Sources & Reconstruction Notes</h2>
      <p class="sources-note">
        This reconstruction rests on the pages below, most of them by the archaeologists who dig at Aizanoi. Where we guessed or added something for atmosphere, the evidence label says so.
      </p>
      <div class="sources-list">
    `;

    const sources = this.cityData.SOURCES || [];
    for (const src of sources) {
      html += `
        <div class="source-row">
          <a href="${src.url}" target="_blank" rel="noopener noreferrer" class="source-row__link">
            <span>${src.title}</span>
            <span class="source-row__kind">↗ Reference</span>
          </a>
        </div>
      `;
    }

    html += `</div>`;
    this.modalBody.innerHTML = html;
    return this.openModal(this.researchModal, opener, this.btnCloseModal);
  }

  hideSourcesModal() {
    return this.closeModal(this.researchModal);
  }

  /* ── Info Card (Monument Inspection) ────────────────────── */

  showInfoCard(building, sources = []) {
    if (!this.infoCard || !building) return;

    const titleEl = this.infoCard.querySelector('.info-title');
    const metaEl = this.infoCard.querySelector('.info-meta');
    const descEl = this.infoCard.querySelector('.info-desc');
    const linkEl = this.infoCard.querySelector('.info-link');

    if (titleEl) titleEl.textContent = building.name;

    const level = building.evidence?.level || 'plausible';
    if (metaEl) {
      metaEl.innerHTML = `
        <span>${TYPE_NAMES[building.type] || 'Structure'}</span>
        <span class="badge evidence-${level}">${level}</span>
      `;
    }

    if (descEl) descEl.textContent = building.detail || 'No further note on this one.';

    if (linkEl) {
      const srcObj = sources.find((s) => s.id === building.source);
      if (srcObj && srcObj.url) {
        linkEl.href = srcObj.url;
        linkEl.target = '_blank';
        linkEl.rel = 'noopener noreferrer';
        linkEl.hidden = false;
        linkEl.style.display = 'inline-block';
        linkEl.textContent = `View source: ${srcObj.title} ➔`;
      } else {
        linkEl.hidden = true;
        linkEl.style.display = 'none';
        linkEl.removeAttribute('href');
      }
    }

    this.infoCard.classList.remove('hidden');

    this._scheduleInfoCardClose();
  }

  _scheduleInfoCardClose() {
    clearTimeout(this.infoCardTimer);
    this.infoCardTimer = setTimeout(() => this.hideInfoCard(), 9000);
  }

  hideInfoCard() {
    clearTimeout(this.infoCardTimer);
    if (!this.infoCard || this.infoCard.classList.contains('hidden')) return false;
    this.infoCard.classList.add('hidden');
    return true;
  }

  /** One short line for things that need saying but no dialog. */
  announce(text, ms = 3000) {
    const toast = document.getElementById('world-toast');
    if (!toast) return;
    toast.textContent = text;
    toast.classList.add('is-shown');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      toast.classList.remove('is-shown');
      toast.textContent = '';
    }, ms);
  }

  /* ── Place Name HUD ─────────────────────────────────────── */

  updatePlaceName(playerX, playerZ) {
    if (!this.placeNameEl && !this.placeDetailEl) return;

    // 1. Detect District
    let currentRegion = null;
    if (this.cityData.REGIONS) {
      for (const r of this.cityData.REGIONS) {
        const halfW = r.w / 2;
        const halfD = r.d / 2;
        if (
          playerX >= r.x - halfW && playerX <= r.x + halfW &&
          playerZ >= r.z - halfD && playerZ <= r.z + halfD
        ) {
          currentRegion = r;
          break;
        }
      }
    }

    // 2. Nearest Landmark
    let nearest = null;
    let minDist = Infinity;
    if (this.cityData.BUILDINGS) {
      for (const b of this.cityData.BUILDINGS) {
        const dx = b.x - playerX;
        const dz = b.z - playerZ;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < minDist) {
          minDist = dist;
          nearest = b;
        }
      }
    }

    // No distance in metres: the plan is compressed by different factors along
    // and across the valley, so no figure from it would be true.
    const place = currentRegion ? currentRegion.name : (this.cityData.CITY?.title || '');
    if (this.placeNameEl && this.placeNameEl.textContent !== place) this.placeNameEl.textContent = place;
    const detail = nearest ? `Near ${nearest.name}` : '';
    if (this.placeDetailEl && this.placeDetailEl.textContent !== detail) this.placeDetailEl.textContent = detail;
  }

  /* ── Per-frame HUD update (throttled DOM flush) ──────────── */

  updateHud(dt, playerX, playerZ, playerAngle) {
    // Flush player-driven HUD elements at ~12.5 Hz instead of every animation
    // frame, and repaint the minimap at 30. Accumulator-based so the throttle is
    // frame-rate independent.
    this._hudAccumulator += dt;
    this._mapAccumulator = (this._mapAccumulator || 0) + dt;
    const flush = this._hudAccumulator >= 0.08;
    if (flush) this._hudAccumulator = 0;
    if (this._mapAccumulator >= 0.032) {
      this._mapAccumulator = 0;
      this.updateMinimap(playerX, playerZ, playerAngle);
    }
    if (flush) {
      this.updatePlaceName(playerX, playerZ);
      this.updateCompass(playerAngle);
    }
  }

  updateCompass(angle) {
    const compassEl = document.getElementById('compass');
    if (!compassEl) return;
    const deg = Math.round((-angle * 180 / Math.PI + 360) % 360);
    let card = 'N';
    if (deg >= 45 && deg < 135) card = 'E';
    else if (deg >= 135 && deg < 225) card = 'S';
    else if (deg >= 225 && deg < 315) card = 'W';
    compassEl.textContent = `${card} ${deg}°`;
  }
}
