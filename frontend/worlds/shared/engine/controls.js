/**
 * controls.js — Unified Desktop + Mobile Input System
 * Aizanoi Analytics unified worlds runtime
 *
 * Desktop: pointer lock or drag to look, WASD to move, left/right arrows to turn
 * Mobile:  virtual joystick (left) + touch-look (right)
 *
 * Exposes a unified input state consumed by the physics/movement loop.
 */

import * as THREE from '../vendor/three.module.js';

/* ── Constants ────────────────────────────────────────────── */

const MOVE_SPEED = 28;       // units/sec walking
const RUN_MULTIPLIER = 2.2;  // sprint factor
const JUMP_IMPULSE = 12;     // vertical velocity on jump
const TURN_SPEED = 1.9;      // rad/sec for the arrow keys
const MOUSE_SENSITIVITY = 0.002;
const TOUCH_SENSITIVITY = 0.004;
const JOYSTICK_DEADZONE = 0.08;
const JOYSTICK_RADIUS = 50;
const DOUBLE_TAP_MS = 300;
const TAP_SLOP = 24;         // px between two taps that still count as one spot
const PITCH_MIN = -Math.PI * 0.42;
const PITCH_MAX = Math.PI * 0.42;

/* ── Key bindings ─────────────────────────────────────────── */

// Bound to the physical key, so the same finger positions work on every layout.
// Reading the printed letter as well made one key do two things: on a Turkish F
// or Dvorak keyboard the key right of "S" prints "e", so walking right also
// fired Inspect. The letter is only used where a device reports no code.
const BINDINGS = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', KeyD: 'right',
  ArrowLeft: 'turnLeft', ArrowRight: 'turnRight',
  ShiftLeft: 'run', ShiftRight: 'run',
  Space: 'jump',
  KeyE: 'interact', KeyF: 'interact',
};
const LETTERS = {
  w: 'forward', s: 'back', a: 'left', d: 'right', e: 'interact', f: 'interact',
  arrowup: 'forward', arrowdown: 'back', arrowleft: 'turnLeft', arrowright: 'turnRight',
  shift: 'run', ' ': 'jump',
};
const MOVES = new Set(['forward', 'back', 'left', 'right', 'turnLeft', 'turnRight', 'jump']);

/** What a keyboard event asks for, or undefined. */
export function actionFor(event) {
  if (event.code) return BINDINGS[event.code];
  return LETTERS[event.key?.toLowerCase()];
}

const isTextField = (el) => el instanceof HTMLInputElement || el instanceof HTMLSelectElement
  || el instanceof HTMLTextAreaElement || Boolean(el?.isContentEditable);

/* ── Unified input state ──────────────────────────────────── */

export const inputState = {
  forward: 0,   // -1 to 1
  strafe: 0,    // -1 to 1
  yawDelta: 0,
  pitchDelta: 0,
  jump: false,
  run: false,
  interact: false,
};

/* ── Controls class ───────────────────────────────────────── */

export class Controls {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} container - DOM container for UI elements
   */
  constructor(camera, canvas, container) {
    this.camera = camera;
    this.canvas = canvas;
    this.container = container;
    this.euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this.isMobile = this._detectMobile();
    this.isLocked = false;
    this.enabled = false;

    // Held actions, keyed by the physical key that holds them, so two keys for
    // the same action (W and Up) release independently.
    this._held = new Map();
    this._runButton = false;
    this._dragging = false;

    // Per-step scratch, so walking allocates nothing.
    this._velocity = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();

    // Touch state
    this._moveTouchId = null;
    this._lookTouchId = null;
    this._joystickOrigin = { x: 0, y: 0 };
    this._joystickCurrent = { x: 0, y: 0 };

    // DOM refs
    this._movePad = null;
    this._moveKnob = null;

    this._initDesktop();
    if (this.isMobile) this._initMobile();
    this._initFocusLoss();
  }

  /* ── Device detection ─────────────────────────────────── */

  _detectMobile() {
    const ua = navigator.userAgent || '';
    const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    // iPadOS 13+ identifies as Macintosh in desktop-class Safari. Width-based
    // detection misses landscape iPads, so use Apple's multi-touch signature.
    const isIPadOS = /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
    const isSmallTouch = (('ontouchstart' in window) || (navigator.maxTouchPoints > 0)) && window.innerWidth < 768;
    return isMobileUA || isIPadOS || isSmallTouch;
  }

  /* ═══════════════════════════════════════════════════════
     DESKTOP — Pointer Lock + Keyboard + Drag Look
     ═══════════════════════════════════════════════════════ */

  _initDesktop() {
    let prevMouseX = 0;
    let prevMouseY = 0;

    // Click to request PointerLock
    this.canvas.addEventListener('click', () => {
      if (!this.enabled || this.isMobile || this.isLocked) return;
      // Browsers refuse a new lock for about a second after Escape. That is a
      // normal answer, not an error: dragging still looks around meanwhile.
      try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* refused */ }
    });

    document.addEventListener('pointerlockchange', () => {
      this.isLocked = document.pointerLockElement === this.canvas;
    });

    // Mouse drag fallback (works even without pointer lock)
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0 || e.button === 2) {
        this._dragging = true;
        prevMouseX = e.clientX;
        prevMouseY = e.clientY;
      }
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mouseup', () => {
      this._dragging = false;
    });

    // Mouse move handling
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.isLocked) {
        inputState.yawDelta -= e.movementX * MOUSE_SENSITIVITY;
        inputState.pitchDelta -= e.movementY * MOUSE_SENSITIVITY;
      } else if (this._dragging) {
        const dx = e.clientX - prevMouseX;
        const dy = e.clientY - prevMouseY;
        prevMouseX = e.clientX;
        prevMouseY = e.clientY;
        inputState.yawDelta -= dx * MOUSE_SENSITIVITY * 1.2;
        inputState.pitchDelta -= dy * MOUSE_SENSITIVITY * 1.2;
      }
    });

    window.addEventListener('keydown', (e) => {
      const action = actionFor(e);
      if (!action) return;
      // Browser shortcuts (Ctrl+F, Cmd+S) are not movement. macOS also never
      // reports the release of a key pressed with Cmd, so it stayed held.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Typing in the fast-travel search must never drive the player.
      if (isTextField(e.target)) return;
      // Space on a focused button presses that button. Swallowing it here made
      // every HUD and dialog button dead to keyboard visitors.
      if (action === 'jump' && e.target instanceof HTMLButtonElement) return;
      // While a dialog, the intro or a lost context has the floor, keys are not
      // ours. The release handler still runs, so nothing can stay held.
      if (action === 'jump') e.preventDefault();
      if (MOVES.has(action)) window.dispatchEvent(new CustomEvent('player-movement-start'));
      if (!this.enabled) return;

      const first = !e.repeat && !this._held.has(e.code || e.key);
      this._held.set(e.code || e.key, action);
      if (action === 'jump') inputState.jump = true;
      // Edge-triggered: once per physical press. The main loop consumes the
      // flag; keyup does not clear it, so a tap shorter than a frame counts.
      if (action === 'interact' && first) inputState.interact = true;
    });

    window.addEventListener('keyup', (e) => {
      if (!this._held.delete(e.code)) this._held.delete(e.key);
      if (actionFor(e) === 'jump') inputState.jump = false;
      // Releasing Cmd ends the period in which macOS hides other releases.
      if (e.key === 'Meta') this.releaseAll();
    });
  }

  /**
   * A window that loses focus (alt-tab, a notification, a system overlay) or a
   * page that is hidden never sees the matching releases, and the player would
   * walk, look or run on alone after coming back.
   */
  _initFocusLoss() {
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseAll();
    });
  }

  /** Let go of every key, button and finger. */
  releaseAll() {
    this._held.clear();
    this._runButton = false;
    this._dragging = false;
    this._releaseJoystick();
    this._lookTouchId = null;
    document.getElementById('btn-mobile-run')?.classList.remove('active');
    inputState.forward = 0;
    inputState.strafe = 0;
    inputState.yawDelta = 0;
    inputState.pitchDelta = 0;
    inputState.jump = false;
    inputState.run = false;
    // interact survives: it is an unconsumed press, not a held key
  }

  /* ═══════════════════════════════════════════════════════
     MOBILE — Virtual Joystick + Touch Look
     ═══════════════════════════════════════════════════════ */

  _initMobile() {
    document.body.classList.add('mobile');

    const mobileUI = document.getElementById('mobile-controls');
    if (mobileUI) mobileUI.hidden = false;

    this._movePad = document.getElementById('movePad');
    this._moveKnob = document.getElementById('moveKnob');

    // Joystick now drives movement directly: bind touch listeners to the pad
    // element itself so the user's tap lands on the visible control. Canvas
    // listeners are kept ONLY for the right-half look area.
    const pad = this._movePad;
    if (pad) {
      pad.addEventListener('touchstart', (e) => this._onJoystickStart(e), { passive: false });
      pad.addEventListener('touchmove',  (e) => this._onJoystickMove(e),  { passive: false });
      pad.addEventListener('touchend',   (e) => this._onJoystickEnd(e),   { passive: false });
      pad.addEventListener('touchcancel',(e) => this._onJoystickEnd(e),   { passive: false });
    }

    // Right-half look: still canvas-scoped (no visible control there)
    this.canvas.addEventListener('touchstart', (e) => this._onLookStart(e), { passive: false });
    this.canvas.addEventListener('touchmove',  (e) => this._onLookMove(e),  { passive: false });
    this.canvas.addEventListener('touchend',   (e) => this._onLookEnd(e),   { passive: false });
    this.canvas.addEventListener('touchcancel',(e) => this._onLookEnd(e),   { passive: false });

    // Run: hold with a finger, or toggle with a click from assistive tech, which
    // sends no touch events.
    const runBtn = document.getElementById('btn-mobile-run');
    if (runBtn) {
      const setRun = (on) => {
        this._runButton = on;
        runBtn.classList.toggle('active', on);
        runBtn.setAttribute('aria-pressed', String(on));
      };
      runBtn.addEventListener('touchstart', (e) => { e.preventDefault(); setRun(true); }, { passive: false });
      for (const end of ['touchend', 'touchcancel']) runBtn.addEventListener(end, () => setRun(false));
      runBtn.addEventListener('click', () => setRun(!this._runButton));
    }

    // Inspect: a click, whatever produced it. The touch pair used to clear the
    // request again on release, so a quick tap between two frames did nothing.
    document.getElementById('btn-mobile-inspect')?.addEventListener('click', () => {
      if (this.enabled) inputState.interact = true;
    });

    // Jump on double-tap (right side), two taps in one spot. Without the
    // distance check two quick looks around also jumped.
    let lastTap = { at: -Infinity, x: 0, y: 0 };
    this.canvas.addEventListener('touchstart', (e) => {
      const touch = e.changedTouches[0];
      if (!this.enabled || touch.clientX <= window.innerWidth * 0.5) return;
      const now = performance.now();
      const near = Math.hypot(touch.clientX - lastTap.x, touch.clientY - lastTap.y) < TAP_SLOP;
      if (near && now - lastTap.at < DOUBLE_TAP_MS) {
        inputState.jump = true;
        lastTap = { at: -Infinity, x: 0, y: 0 };
      } else {
        lastTap = { at: now, x: touch.clientX, y: touch.clientY };
      }
    }, { passive: true });
  }

  _onJoystickStart(e) {
    if (!this.enabled) return;
    e.preventDefault();
    if (this._moveTouchId !== null) return;
    const touch = e.changedTouches[0];
    this._moveTouchId = touch.identifier;
    this._joystickOrigin.x = touch.clientX;
    this._joystickOrigin.y = touch.clientY;
    this._joystickCurrent.x = touch.clientX;
    this._joystickCurrent.y = touch.clientY;

    if (this._movePad) {
      const halfWidth = (this._movePad.offsetWidth || 120) / 2;
      const halfHeight = (this._movePad.offsetHeight || 120) / 2;
      this._movePad.style.left = `${touch.clientX - halfWidth}px`;
      this._movePad.style.top = `${touch.clientY - halfHeight}px`;
      this._movePad.classList.add('active');
    }
  }

  _onJoystickMove(e) {
    if (!this.enabled) return;
    e.preventDefault();

    for (const touch of e.changedTouches) {
      if (touch.identifier !== this._moveTouchId) continue;
      this._joystickCurrent.x = touch.clientX;
      this._joystickCurrent.y = touch.clientY;

      const dx = touch.clientX - this._joystickOrigin.x;
      const dy = touch.clientY - this._joystickOrigin.y;
      const maxRadius = JOYSTICK_RADIUS;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const clampDist = Math.min(dist, maxRadius);
      const angle = Math.atan2(dy, dx);
      const knobX = Math.cos(angle) * clampDist;
      const knobY = Math.sin(angle) * clampDist;

      if (this._moveKnob) {
        this._moveKnob.style.transform = `translate(calc(-50% + ${knobX}px), calc(-50% + ${knobY}px))`;
      }
    }
  }

  _onJoystickEnd(e) {
    for (const touch of e.changedTouches) {
      if (touch.identifier !== this._moveTouchId) continue;
      Controls.prototype._releaseJoystick.call(this);
    }
  }

  _releaseJoystick() {
    this._moveTouchId = null;
    if (this._moveKnob) this._moveKnob.style.transform = '';
    if (this._movePad) {
      this._movePad.style.left = '';
      this._movePad.style.top = '';
      this._movePad.classList.remove('active');
    }
  }

  _onLookStart(e) {
    if (!this.enabled) return;
    e.preventDefault();
    if (this._lookTouchId !== null) return;
    for (const touch of e.changedTouches) {
      if (touch.clientX >= window.innerWidth * 0.5) {
        this._lookTouchId = touch.identifier;
        document.body.classList.add('has-looked');
        this._lastLookX = touch.clientX;
        this._lastLookY = touch.clientY;
        break;
      }
    }
  }

  _onLookMove(e) {
    if (!this.enabled) return;
    e.preventDefault();
    for (const touch of e.changedTouches) {
      if (touch.identifier !== this._lookTouchId) continue;
      const dx = touch.clientX - this._lastLookX;
      const dy = touch.clientY - this._lastLookY;
      inputState.yawDelta   -= dx * TOUCH_SENSITIVITY;
      inputState.pitchDelta -= dy * TOUCH_SENSITIVITY;
      this._lastLookX = touch.clientX;
      this._lastLookY = touch.clientY;
    }
  }

  _onLookEnd(e) {
    for (const touch of e.changedTouches) {
      if (touch.identifier === this._lookTouchId) {
        this._lookTouchId = null;
        break;
      }
    }
  }

  /* ═══════════════════════════════════════════════════════
     UPDATE — Called every frame to sync input state
     ═══════════════════════════════════════════════════════ */

  /* ── Camera look (display-rate) ─────────────────────── */

  /**
   * Apply pending look deltas to the camera orientation. Split from update()
   * so render loops can run look at display rate (zero latency) while the
   * movement simulation runs at a fixed rate. Safe to call alongside update().
   */
  applyLook() {
    this.euler.setFromQuaternion(this.camera.quaternion);
    this.euler.y += inputState.yawDelta;
    this.euler.x += inputState.pitchDelta;
    this.euler.x = Math.max(PITCH_MIN, Math.min(PITCH_MAX, this.euler.x));
    this.camera.quaternion.setFromEuler(this.euler);

    // Reset deltas after consumption
    inputState.yawDelta = 0;
    inputState.pitchDelta = 0;
  }

  /**
   * Read the held keys, the joystick and the run button into inputState.
   * Look is applied separately, at display rate, by applyLook().
   * @param {number} dt seconds
   */
  update(dt) {
    inputState.forward = 0;
    inputState.strafe = 0;
    inputState.run = false;
    if (!this.enabled) {
      inputState.yawDelta = 0;
      inputState.pitchDelta = 0;
      return;
    }

    let turn = 0;
    for (const action of this._held.values()) {
      if (action === 'forward') inputState.forward = Math.min(1, inputState.forward + 1);
      else if (action === 'back') inputState.forward = Math.max(-1, inputState.forward - 1);
      else if (action === 'left') inputState.strafe = Math.max(-1, inputState.strafe - 1);
      else if (action === 'right') inputState.strafe = Math.min(1, inputState.strafe + 1);
      else if (action === 'turnLeft') turn += 1;
      else if (action === 'turnRight') turn -= 1;
      else if (action === 'run') inputState.run = true;
    }
    inputState.yawDelta += turn * TURN_SPEED * dt;
    // The phone's run button used to be overwritten here on every step, so it
    // had never made anyone run.
    if (this._runButton) inputState.run = true;

    if (this._moveTouchId !== null) {
      const axis = (offset) => {
        const n = Math.max(-1, Math.min(1, offset / JOYSTICK_RADIUS));
        return Math.abs(n) > JOYSTICK_DEADZONE ? n : 0;
      };
      const x = axis(this._joystickCurrent.x - this._joystickOrigin.x);
      const y = axis(this._joystickCurrent.y - this._joystickOrigin.y);
      if (x || y) {
        inputState.strafe = x;
        inputState.forward = -y;
      }
    }

    // Two keys at once are a direction, not extra speed.
    const length = Math.hypot(inputState.forward, inputState.strafe);
    if (length > 1) {
      inputState.forward /= length;
      inputState.strafe /= length;
    }
  }

  /* ── Movement vector (world-space) ──────────────────── */

  /**
   * Returns the desired movement velocity vector in world space.
   * Does NOT apply collision — that's handled by collision.js. The returned
   * vector is reused by the next call.
   */
  getMovementVector(dt) {
    const distance = MOVE_SPEED * (inputState.run ? RUN_MULTIPLIER : 1) * dt;
    const forward = this.camera.getWorldDirection(this._forward);
    forward.y = 0;
    forward.normalize();
    this._right.set(-forward.z, 0, forward.x);
    return this._velocity.set(0, 0, 0)
      .addScaledVector(forward, inputState.forward * distance)
      .addScaledVector(this._right, inputState.strafe * distance);
  }

  /**
   * Get jump impulse if jump was requested.
   */
  getJumpImpulse() {
    if (inputState.jump) {
      inputState.jump = false;
      return JUMP_IMPULSE;
    }
    return 0;
  }

  /* ── Enable/disable ─────────────────────────────────── */

  enable() {
    this.enabled = true;
    if (this.isMobile) {
      const mobileUI = document.getElementById('mobile-controls');
      if (mobileUI) mobileUI.hidden = false;
    }
  }

  disable() {
    this.enabled = false;
    this.releaseAll();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /* ── Camera position helpers ────────────────────────── */

  /** Frame a target and keep the internal YXZ Euler in sync with the camera. */
  teleportFacing(x, z, targetX, targetY, targetZ, y = 1.7) {
    this.camera.position.set(x, y, z);
    this.camera.lookAt(targetX, targetY, targetZ);
    this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
  }

  /**
   * Fly the camera to an arrival pose ({x,y,z,target}), over the rooftops.
   * @returns {{update:(dt:number)=>boolean}} update() returns whether the
   *          flight is still on; the last call lands exactly on the pose.
   */
  flyTo(pose, duration = 2) {
    const from = this.camera.position.clone();
    const to = new THREE.Vector3(pose.x, pose.y, pose.z);
    const fromTurn = this.camera.quaternion.clone();
    const view = new THREE.Matrix4().lookAt(to, new THREE.Vector3(pose.target.x, pose.target.y, pose.target.z), this.camera.up);
    const toTurn = new THREE.Quaternion().setFromRotationMatrix(view);
    // High enough to clear houses on a long leg, a gentle hop on a short one.
    const lift = Math.min(26, from.distanceTo(to) * 0.3);
    let elapsed = 0;
    return {
      update: (dt) => {
        elapsed += dt;
        const t = duration > 0 ? Math.min(1, elapsed / duration) : 1;
        const ease = t * t * (3 - 2 * t);
        this.camera.position.lerpVectors(from, to, ease);
        this.camera.position.y += Math.sin(Math.PI * ease) * lift;
        this.camera.quaternion.slerpQuaternions(fromTurn, toTurn, ease);
        this.euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
        return t < 1;
      },
    };
  }
}

/* ── Export constants for external use ─────────────────── */
export { MOVE_SPEED, RUN_MULTIPLIER, JUMP_IMPULSE };
