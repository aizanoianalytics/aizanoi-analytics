/** The photo mode: the city stands still, the camera flies, the sun goes where one wants it, and the picture is saved on the player's own device. */
import { G, clamp } from '../core/g.js';
import { FILTERS, fileName, tether } from '../game/funrules.js';
import { LEAF } from '../world/trees.js';
import { el, installStyle } from './hud.js';

const POSES = [['As you were', null], ['Wave', 'wave'], ['Arms folded', 'idle_fold'], ['Hands up', 'hands_up'], ['Dance', 'dance'], ['Halay', 'halay'], ['Look round', 'idle_look'], ['Sit', 'sit']];
const SPEED = 5;
const MOVES = { KeyW: [0, 0, 1], KeyS: [0, 0, -1], KeyA: [-1, 0, 0], KeyD: [1, 0, 0], KeyE: [0, 1, 0], KeyQ: [0, -1, 0] };
const TURNS = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const clock = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;

export class PhotoMode {
  constructor() {
    this.on = false;
    this.shots = 0;
    this.keys = new Set();
    this.onKey = (e) => this.key(e);
    this.onUp = (e) => this.keys.delete(e.code);
  }
  get may() {
    const p = G.player;
    return !this.on && G.mode === 'play' && p.health > 0 && !G.cam.still && !G.incident && !G.map.isOpen && !G.phone.shown && !G.shops.active && !G.ui.choosing && !p.boarding && !G.transit.ride;
  }

  open() {
    if (!this.may) return false;
    installStyle('fun');
    this.on = true;
    G.pause(true);
    const { cam, sky, player: p } = G;
    const c = G.camera;
    this.was = { hour: sky.hour, date: new Date(+sky.date), view: cam.view, fov: cam.fov, loop: p.body.loop, invisible: p.invisible, held: p.body.held };
    this.centre = { x: p.pos.x, y: p.pos.y + 1.2, z: p.pos.z };
    this.yaw = cam.yaw;
    this.pitch = cam.pitch;
    this.roll = 0;
    this.fov = Math.round(c.fov);
    this.filter = 0;
    this.pose = 0;
    // From the driver's seat one begins behind the car.
    if (cam.view === 2 && p.vehicle) {
      cam.view = 0;
      c.position.set(this.centre.x - Math.sin(this.yaw) * 6, this.centre.y + 1.4, this.centre.z - Math.cos(this.yaw) * 6);
    }
    p.invisible = cam.close = false;
    this.pos = c.position.clone();
    LEAF.uClear.value.w = 0;
    G.ui.hud(false);
    this.build();
    addEventListener('keydown', this.onKey, true);
    addEventListener('keyup', this.onUp, true);
    return true;
  }
  close() {
    if (!this.on) return;
    this.on = false;
    removeEventListener('keydown', this.onKey, true);
    removeEventListener('keyup', this.onUp, true);
    this.keys.clear();
    this.layer.remove();
    const { cam, sky, player: p } = G;
    if (sky.hour !== this.was.hour) sky.setTime(this.was.hour, this.was.date);
    cam.view = this.was.view;
    p.body.held = this.was.held;
    if (this.pose) p.play(this.was.loop ?? 'idle', { loop: true, fade: 0.05 });
    p.invisible = false;
    cam.fresh = true;
    G.camera.up.set(0, 1, 0);
    G.post.look = null;
    G.input.clear();
    G.ui.hud(true);
    G.pause(false);
  }

  // ---- the panel ----------------------------------------------------------------------------------------------------
  build() {
    const layer = (this.layer = G.ui.layer('bc-photo'));
    const glass = el('div', 'bc-photo-glass');
    const panel = el('section', 'bc-photo-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Photo mode');
    const button = (parent, text, run, cls = '') => {
      const b = el('button', cls, text);
      b.type = 'button';
      b.addEventListener('click', () => {
        G.audio?.ui?.('click');
        run();
        b.blur();
      });
      parent.append(b);
      return b;
    };
    const slide = (name, lo, hi, step, value, say, set) => {
      const row = el('label', 'bc-photo-slide');
      const input = el('input');
      const out = el('output', '', say(value));
      Object.assign(input, { type: 'range', min: lo, max: hi, step, value });
      input.addEventListener('input', () => {
        set(input.valueAsNumber);
        out.textContent = say(input.valueAsNumber);
      });
      input.addEventListener('change', () => input.blur());
      row.append(el('span', '', name), input, out);
      sliders.append(row);
      return { put(v) { input.value = v; out.textContent = say(v); } };
    };
    const looks = el('div', 'bc-photo-row');
    this.looks = FILTERS.map((f, i) => button(looks, f.name, () => this.look(i)));
    const sliders = el('div', 'bc-photo-sliders');
    this.time = slide('Time of day', 0, 23.75, 0.25, G.sky.hour, clock, (h) => this.setHour(h));
    this.zoom = slide('Zoom', 18, 90, 1, this.fov, (v) => `${v}°`, (v) => (this.fov = v));
    this.tilt = slide('Tilt', -45, 45, 1, 0, (v) => `${v}°`, (v) => (this.roll = v));
    const acts = el('div', 'bc-photo-row');
    button(acts, 'Take the picture', () => this.shoot(), 'is-main');
    this.poses = button(acts, `Pose: ${POSES[0][0]}`, () => this.strike());
    this.hide = button(acts, 'Hide yourself', () => this.vanish());
    button(acts, 'Back to the street', () => this.close());
    this.note = el('p', 'bc-photo-note', 'W A S D fly · Q E down, up · drag or arrows look · wheel zooms · 1 to 6 filters · Space takes the picture · Esc goes back');
    this.note.setAttribute('aria-live', 'polite');
    panel.append(looks, sliders, acts, this.note);
    const flash = (this.flash = el('div', 'bc-photo-flash'));
    layer.append(glass, panel, flash);
    let from = null;
    glass.addEventListener('pointerdown', (e) => {
      from = e;
      glass.setPointerCapture(e.pointerId);
    });
    glass.addEventListener('pointermove', (e) => {
      if (!from) return;
      this.turn((e.clientX - from.clientX) * 0.0042 * (this.fov / 65), (e.clientY - from.clientY) * 0.0042 * (this.fov / 65));
      from = e;
    });
    for (const t of ['pointerup', 'pointercancel']) glass.addEventListener(t, () => (from = null));
    layer.addEventListener('wheel', (e) => {
      this.fov = clamp(this.fov + Math.sign(e.deltaY) * 3, 18, 90);
      this.zoom.put(this.fov);
    }, { passive: true });
    this.look(0);
  }
  key(e) {
    if (!this.on || e.ctrlKey || e.metaKey || e.altKey) return;
    e.stopImmediatePropagation();
    const slider = e.target?.type === 'range';
    if (e.code === 'Escape') this.close();
    else if (e.code === 'Tab' || (slider && /^Arrow/.test(e.code)) || (e.code === 'Enter' && e.target?.tagName === 'BUTTON')) return;
    else if (MOVES[e.code] || TURNS[e.code] || /^Shift/.test(e.code)) this.keys.add(e.code);
    else if (e.repeat) return void e.preventDefault();
    else if (e.code === 'Space' || e.code === 'Enter') void this.shoot();
    else if (/^Digit[1-6]$/.test(e.code)) this.look(+e.code.slice(5) - 1);
    else return;
    e.preventDefault();
  }

  // ---- what one can change ------------------------------------------------------------------------------------------
  look(i) {
    this.filter = i;
    G.post.look = i ? FILTERS[i] : null;
    this.looks.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  }
  setHour(h) {
    G.sky.setTime(h);
  }
  strike() {
    const p = G.player;
    if (p.vehicle || p.resting) return void (this.note.textContent = 'Poses are for people on their feet.');
    this.pose = (this.pose + 1) % POSES.length;
    const [name, clip] = POSES[this.pose];
    p.body.held = clip ? null : this.was.held;
    p.body.overlay(null);
    void p.play(clip ?? this.was.loop ?? 'idle', { loop: true, fade: 0.2 });
    this.poses.textContent = `Pose: ${name}`;
  }
  vanish() {
    const p = G.player;
    p.invisible = !p.invisible;
    this.hide.textContent = p.invisible ? 'Show yourself' : 'Hide yourself';
  }
  turn(x, y) {
    this.yaw += x;
    this.pitch = clamp(this.pitch + y, -1.45, 1.45);
  }
  async shoot() {
    if (this.busy) return;
    this.busy = true;
    try {
      const { width: w, height: h } = G.renderer.domElement;
      const k = Math.max(1, 1600 / w);
      const blob = await G.captureFrame(Math.round(w * k), Math.round(h * k));
      if (!blob?.size) throw new Error('empty');
      const url = URL.createObjectURL(blob);
      const a = el('a');
      a.href = url;
      a.download = fileName(G.sky.date, G.sky.hour, ++this.shots);
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 20000);
      this.flash.classList.remove('is-on');
      void this.flash.offsetWidth;
      this.flash.classList.add('is-on');
      G.audio?.ui?.('ok');
      this.note.textContent = `Saved to your downloads as ${a.download}`;
      G.emit('photo', { url: a.download, mode: true });
    } catch {
      this.note.textContent = 'The picture could not be saved.';
    } finally {
      this.busy = false;
    }
  }

  // ---- every frame, while the game stands still ---------------------------------------------------------------------
  update(dt) {
    const { keys, pos } = this;
    const fast = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 3 : 1;
    let [x, y, z] = [0, 0, 0];
    for (const k of keys) {
      if (MOVES[k]) {
        x += MOVES[k][0];
        y += MOVES[k][1];
        z += MOVES[k][2];
      } else if (TURNS[k]) this.turn(TURNS[k][0] * dt * 1.3, TURNS[k][1] * dt * 0.9);
    }
    const pad = G.input.pad;
    if (pad) {
      x += pad.x;
      z -= pad.y;
      y += pad.rt - pad.lt;
      this.turn(-pad.lx * dt * 1.8, -pad.ly * dt * 1.2);
      if (G.input.hit('ok')) void this.shoot();
      if (G.input.hit('cancel')) return this.close();
    }
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const [sp, cp] = [Math.sin(this.pitch), Math.cos(this.pitch)];
    const go = SPEED * fast * dt;
    pos.x += (s * cp * z - c * x) * go;
    pos.z += (c * cp * z + s * x) * go;
    pos.y += (y + sp * z) * go;
    tether(pos, this.centre, G.world.height(pos.x, pos.z, pos.y + 0.5));
    const cam = G.camera;
    cam.position.copy(pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(pos.x + s * cp, pos.y + sp, pos.z + c * cp);
    cam.rotateZ((this.roll * Math.PI) / 180);
    G.cam.lens(this.fov);
    cam.updateMatrixWorld();
    // The city goes on being drawn from where the camera is now.
    G.frame++;
    G.sky.update(1e-5);
    G.city.update(1e-5);
    G.peds.still(this.pose ? dt : 0);
  }
}
export const installPhotoMode = () => (G.photomode = new PhotoMode());
