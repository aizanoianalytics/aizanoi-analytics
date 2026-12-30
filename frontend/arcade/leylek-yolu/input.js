// Keyboard, touch, mouse and gamepad, folded into { x, y, flap, call }.
import { clamp } from './sim/noise.js';
const KEYS = {
  ArrowLeft: 'l',
  KeyA: 'l',
  ArrowRight: 'r',
  KeyD: 'r',
  ArrowUp: 'u',
  KeyW: 'u',
  ArrowDown: 'd',
  KeyS: 'd',
  Space: 'flap',
  KeyE: 'call',
  KeyF: 'call',
  ShiftLeft: 'call',
  ShiftRight: 'call',
};

export class Input {
  constructor(surface, stick, { onPause, onDevice }) {
    this.out = { x: 0, y: 0, flap: false, call: false };
    this.held = new Set();
    this.active = false;
    this.invert = false;
    this.ax = 0;
    this.ay = 0;
    this.pointer = null;
    this.touchFlap = false;
    this.mouseFlap = false;
    this.feel = 1;
    this.tapAt = 0;
    this.callQueued = false;
    this.device = 'key';
    this.stick = stick;
    this.knob = stick.firstElementChild;
    this.onPause = onPause;
    this.onDevice = onDevice;
    this.padPause = false;
    const use = (d) => {
      if (this.device !== d) {
        this.device = d;
        onDevice(d);
      }
    };
    this.use = use;
    addEventListener('keydown', (e) => {
      if (!this.active || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        if (!e.repeat) onPause();
        return;
      }
      const k = KEYS[e.code];
      if (!k) return;
      e.preventDefault();
      use('key');
      if (k === 'call') {
        if (!e.repeat) this.callQueued = true;
      } else this.held.add(k);
    });
    addEventListener('keyup', (e) => {
      const k = KEYS[e.code];
      if (k) this.held.delete(k);
    });
    addEventListener('blur', () => this.release());
    surface.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      if (this.pointer || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      // Two quick taps anywhere are a clatter.
      const near = Math.hypot(e.clientX - this.tapX, e.clientY - this.tapY) < 60;
      if (e.timeStamp - this.tapAt < 320 && near && !this.dragged) this.callQueued = true;
      this.tapAt = e.timeStamp;
      this.tapX = e.clientX;
      this.tapY = e.clientY;
      this.dragged = false;
      use(e.pointerType === 'mouse' ? 'mouse' : 'touch');
      try {
        surface.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointers cannot be captured */
      }
      this.pointer = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 };
      this.#draw(e.clientX, e.clientY, true);
    });
    surface.addEventListener('pointermove', (e) => {
      const p = this.pointer;
      if (!p || p.id !== e.pointerId) return;
      const R = 58;
      let dx = e.clientX - p.x0,
        dy = e.clientY - p.y0;
      const l = Math.hypot(dx, dy);
      if (l > 14) this.dragged = true;
      if (l > R * 1.25) {
        p.x0 += dx * (1 - (R * 1.25) / l);
        p.y0 += dy * (1 - (R * 1.25) / l);
        dx = e.clientX - p.x0;
        dy = e.clientY - p.y0;
      }
      const shape = (v) => {
        const a = Math.min(1, (Math.abs(v) / R) * this.feel);
        return a < 0.09 ? 0 : Math.sign(v) * ((a - 0.09) / 0.91) ** 1.25;
      };
      p.x = shape(dx);
      p.y = shape(dy);
      this.#draw(e.clientX, e.clientY, false);
    });
    const end = (e) => {
      if (this.pointer?.id === e.pointerId) {
        this.pointer = null;
        stick.hidden = true;
      }
    };
    // The right button flaps, also while the left one steers.
    surface.addEventListener('mousedown', (e) => {
      if (this.active && e.button === 2) this.mouseFlap = true;
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 2) this.mouseFlap = false;
    });
    surface.addEventListener('pointerup', end);
    surface.addEventListener('pointercancel', end);
    surface.addEventListener('lostpointercapture', end);
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  #draw(x, y) {
    const p = this.pointer,
      s = this.stick;
    s.hidden = false;
    s.style.transform = `translate(${p.x0}px,${p.y0}px)`;
    const dx = x - p.x0,
      dy = y - p.y0,
      l = Math.max(1, Math.hypot(dx, dy) / 58);
    this.knob.style.transform = `translate(${dx / l}px,${dy / l}px)`;
  }
  release() {
    this.held.clear();
    this.pointer = null;
    this.touchFlap = false;
    this.mouseFlap = false;
    this.callQueued = false;
    this.stick.hidden = true;
    this.ax = this.ay = 0;
  }
  /** True while a gamepad button that means "yes" is newly pressed. */
  read(dt) {
    const o = this.out,
      h = this.held;
    let x = (h.has('r') ? 1 : 0) - (h.has('l') ? 1 : 0),
      y = ((h.has('u') ? 1 : 0) - (h.has('d') ? 1 : 0)) * (this.invert ? -1 : 1),
      flap = h.has('flap') || this.touchFlap || this.mouseFlap;
    const ease = (a, b, r) => (Math.abs(b - a) < r * dt ? b : a + Math.sign(b - a) * r * dt);
    this.ax = ease(this.ax, x, x === 0 || Math.sign(x) !== Math.sign(this.ax) ? 7 : 3.6 * this.feel);
    this.ay = ease(this.ay, y, 5);
    x = this.ax;
    y = this.ay;
    if (this.pointer) {
      x = this.pointer.x;
      y = this.pointer.y * (this.invert ? 1 : -1);
    }
    let pads = [];
    try {
      pads = navigator.getGamepads?.() || [];
    } catch {
      /* blocked by policy */
    }
    for (const g of pads) {
      if (!g?.connected) continue;
      const dz = (v) => (Math.abs(v) < 0.16 ? 0 : (Math.sign(v) * (Math.abs(v) - 0.16)) / 0.84);
      const gx = dz(g.axes[0] || 0),
        gy = dz(g.axes[1] || 0),
        b = (i) => !!g.buttons[i]?.pressed;
      if (gx || gy || b(0) || b(2)) this.use('pad');
      if (gx || gy) {
        x = gx;
        y = -gy * (this.invert ? -1 : 1);
      }
      if (b(0) || b(7)) flap = true;
      const c = b(2) || b(1);
      if (c && !this.padCall) this.callQueued = true;
      this.padCall = c;
      if (b(9) && !this.padPause && this.active) this.onPause();
      this.padPause = b(9);
    }
    o.x = clamp(x, -1, 1);
    o.y = clamp(y, -1, 1);
    o.flap = flap;
    o.call = this.callQueued;
    this.callQueued = false;
    return o;
  }
}
