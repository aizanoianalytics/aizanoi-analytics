/**
 * intro.js — Cinematic Flyover & Opening Sequence
 *
 * The world owns the path: main.js sets .curve and .lookAtCurve before start().
 */

export class IntroSequence {
  constructor(camera, scene, controls, opts = {}) {
    this.camera = camera;
    this.scene = scene;
    this.controls = controls;

    // Per-world overlay text (defaults to Aizanoi, the only product using this shared runtime).
    this.heading  = opts.heading  || 'AIZANOI';
    this.subtitle = opts.subtitle || '';
    /** Cut straight to the arrival for visitors who asked for less motion. */
    this.reducedMotion = Boolean(opts.reducedMotion);

    this.isComplete = false;
    this.isRunning = false;
    this.onComplete = null;
    this.progress = 0;
    this.duration = 7.5; // 7.5 second cinematic flyover

    this.curve = null;
    this.lookAtCurve = null;

    this._createIntroOverlay();
  }

  _createIntroOverlay() {
    this.overlay = document.createElement('div');
    this.overlay.id = 'cinematic-title';
    this.overlay.className = 'cinematic-title';
    this.overlay.innerHTML = `
      <p class="cinematic-title__heading"></p>
      <p class="cinematic-title__subtitle"></p>
      <div class="cinematic-title__skip">[Press Esc, click or tap to skip]</div>
    `;
    // The overlay itself is pointer-events:none (it must never block the HUD).
    // The skip listener is installed by start(), after the Enter button's own
    // pointerdown has completed, so that opening tap cannot consume it.
    this._skipHandler = null;
    document.body.appendChild(this.overlay);
  }

  start() {
    if (this.isRunning) return false;
    this.isComplete = false;
    this.isRunning = true;
    this.progress = 0;
    this._startWallTime = performance.now();
    this.controls.disable();

    // Touch devices have no Escape key. Arm this only after start() is called:
    // the pointerdown that produced the Enter click has already bubbled away.
    if (!this._skipHandler) {
      this._skipHandler = () => this.skipIntro();
      window.addEventListener('pointerdown', this._skipHandler);
    }

    // Controls announces a movement key even while it is disabled. (A second,
    // one-shot keydown listener here was used up by the first key of any kind.)
    this._moveHandler = () => this.skipIntro();
    window.addEventListener('player-movement-start', this._moveHandler);

    // Apply per-world text on each start() so the same instance can be reused
    if (this.overlay) {
      const h = this.overlay.querySelector('.cinematic-title__heading');
      const s = this.overlay.querySelector('.cinematic-title__subtitle');
      if (h) h.textContent = this.heading;
      if (s) s.textContent = this.subtitle;
      this.overlay.style.display = 'block';
      setTimeout(() => { if (this.isRunning) this.overlay.style.opacity = '1'; }, 200);
    }

    if (this.reducedMotion || !this.curve) {
      this.skipIntro();
      return true;
    }

    // Hard fallback: if the render loop's rAF is throttled/paused (headless
    // captures, background tabs, aggressive mobile power saving), update() never
    // reaches 1.0 and the player stays stranded mid-flight with controls locked.
    // A wall-clock timer guarantees the flyover ends no matter what.
    if (this._fallbackTimer) clearTimeout(this._fallbackTimer);
    this._fallbackTimer = setTimeout(() => {
      if (!this.isComplete) this.skipIntro();
    }, (this.duration * 1.2 + 2.0) * 1000);
    return true;
  }

  skipIntro() {
    if (!this.isRunning || this.isComplete) return false;
    this.progress = 1.0;
    this.finish();
    return true;
  }

  update(dt) {
    if (!this.isRunning) return;

    // Frame-rate independence: advance by wall-clock time, not raw frame delta.
    // On slow renderers (software GL, throttled Safari tabs) clamped per-frame dt
    // made the flyover crawl along at 2-3 fps and left players stuck mid-air on
    // the curve for 30+ seconds — the "can't get into the game" symptom.
    if (this._startWallTime !== undefined) {
      const elapsed = (performance.now() - this._startWallTime) / 1000;
      const wallProgress = elapsed / this.duration;
      // Take the larger of delta-accumulated and wall-clock progress so fast
      // renderers keep the smooth eased path, but slow ones still finish on time.
      this.progress = Math.max(this.progress + dt / this.duration, wallProgress);
    } else {
      this.progress += dt / this.duration;
    }

    // Fade out title halfway through
    if (this.progress > 0.45 && this.overlay && this.overlay.style.opacity === '1') {
      this.overlay.style.opacity = '0';
    }

    if (this.progress >= 1.0) {
      this.finish();
      return;
    }

    // Cubic smooth step for camera curve progress
    const t = this.progress;
    const easeT = t * t * (3.0 - 2.0 * t);

    const pos = this.curve.getPoint(easeT);
    this.camera.position.copy(pos);

    const lookTarget = this.lookAtCurve.getPoint(easeT);
    this.camera.lookAt(lookTarget);
  }

  finish() {
    if (this.isComplete) return;
    this.isComplete = true;
    this.isRunning = false;

    if (this._skipHandler) {
      window.removeEventListener('pointerdown', this._skipHandler);
      this._skipHandler = null;
    }
    window.removeEventListener('player-movement-start', this._moveHandler);
    if (this._fallbackTimer) {
      clearTimeout(this._fallbackTimer);
      this._fallbackTimer = null;
    }

    if (this.overlay) {
      this.overlay.style.opacity = '0';
      setTimeout(() => { if (this.overlay) this.overlay.style.display = 'none'; }, 800);
    }

    if (this.onComplete) {
      this.onComplete();
    }
  }
}
