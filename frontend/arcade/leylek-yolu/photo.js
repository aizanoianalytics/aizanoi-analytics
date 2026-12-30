// The still camera and the postcard. Everything is drawn on this device; a card
// leaves it only through the visitor's own share or save.
import { h } from './screens.js';
import { paintBorder } from './ornament.js';
import { clamp } from './sim/noise.js';

export class Photo {
  constructor(app) {
    this.app = app;
  }

  open() {
    const { app } = this,
      { t, screens, scene } = app,
      surface = document.getElementById('sky');
    const shot = (scene.shot = { yaw: 0.5, pitch: 0.12, dist: 30, rise: 0 });
    const hands = new Map();
    let pinch = 0;
    const off = new AbortController(),
      on = (n, fn, extra) => surface.addEventListener(n, fn, { signal: off.signal, ...extra });
    const zoom = (k) => {
      shot.dist = clamp(shot.dist * k, 9, 160);
    };
    const turn = (x, y) => {
      shot.yaw -= x;
      shot.pitch = clamp(shot.pitch + y, -0.6, 1.35);
    };
    on('pointerdown', (e) => hands.set(e.pointerId, [e.clientX, e.clientY]));
    on('pointermove', (e) => {
      const was = hands.get(e.pointerId);
      if (!was) return;
      if (hands.size === 1) turn((e.clientX - was[0]) * 0.006, (e.clientY - was[1]) * 0.005);
      hands.set(e.pointerId, [e.clientX, e.clientY]);
      if (hands.size === 2) {
        const [a, b] = [...hands.values()],
          d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) zoom(pinch / Math.max(1, d));
        pinch = d;
      }
    });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave'])
      on(n, (e) => {
        hands.delete(e.pointerId);
        pinch = 0;
      });
    on('wheel', (e) => zoom(Math.exp(e.deltaY * 0.0012)), { passive: true });
    const back = () => {
      off.abort();
      scene.shot = null;
      screens.pause(app.flight);
    };
    const key = (e) => {
      const m = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
      if (m) turn(...m);
      else if (e.key === '+' || e.key === '=') zoom(0.88);
      else if (e.key === '-') zoom(1.14);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    const note = h('p', { class: 'photo-help' }, t.photoHelp);
    const bar = h(
      'section',
      { class: 'photo', role: 'dialog', 'aria-label': t.photo, on: { keydown: key } },
      note,
      h(
        'div',
        { class: 'row' },
        screens.btn(t.back, back, 'quiet'),
        screens.btn(
          t.shoot,
          async () => {
            app.sound.play('shutter');
            const name = t.legs[app.flight.leg.id][0];
            await this.send(this.card(name, `${app.flight.flock} ${t.birds}`), name);
            note.textContent = t.saved;
          },
          'primary',
        ),
      ),
    );
    screens.show('photo', bar, { escape: back });
  }

  /** The scene as it stands, on a card with a tiled border and a line of writing. */
  card(title, line) {
    const { scene, view, flight, mode } = this.app,
      still = scene.shot || mode === 'fly' ? 'chase' : 'orbit';
    // Drawn large and copied in one breath: the canvas keeps nothing between frames.
    const { scale, msaa, detail } = scene,
      { clientWidth: cw, clientHeight: ch } = scene.canvas;
    Object.assign(scene, { scale: 1, msaa: 4, detail: 1 });
    scene.resize(cw, ch, 1440 / Math.max(cw, ch));
    scene.render(0, view, { mode: still, goalAlpha: 0 });
    const src = scene.canvas,
      tall = src.height > src.width,
      W = tall ? 1080 : 1440,
      H = tall ? 1440 : 1080,
      edge = 54,
      foot = 132;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d');
    c.fillStyle = '#fbf3df';
    c.fillRect(0, 0, W, H);
    const w = W - edge * 2,
      ph = H - edge * 2 - foot,
      k = Math.max(w / src.width, ph / src.height),
      sw = w / k,
      sh = ph / k;
    c.imageSmoothingQuality = 'high';
    c.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, edge, edge, w, ph);
    Object.assign(scene, { scale, msaa, detail });
    scene.resize(cw, ch, this.app.dpr || 1);
    c.lineWidth = 3;
    c.strokeStyle = '#d9a441';
    c.strokeRect(edge + 1, edge + 1, w - 2, ph - 2);
    const strip = document.createElement('canvas');
    strip.width = Math.max(W, H);
    strip.height = 40;
    paintBorder(strip.getContext('2d'), strip.width, 40);
    for (const [x, y, a, len] of [
      [0, 0, 0, W],
      [W, H, Math.PI, W],
      [W, 0, Math.PI / 2, H],
      [0, H, -Math.PI / 2, H],
    ]) {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      c.drawImage(strip, 0, 0, len, 40, 0, 0, len, 40);
      c.restore();
    }
    const y = H - edge - foot / 2 + 6;
    c.textBaseline = 'middle';
    c.fillStyle = '#1b4e93';
    c.font = "400 58px Fondamento, 'Palatino Linotype', serif";
    c.fillText(title, edge + 8, y);
    c.textAlign = 'right';
    c.fillStyle = '#7a4a45';
    c.font = "400 38px Fondamento, 'Palatino Linotype', serif";
    c.fillText(line, W - edge - 8, y - 22);
    c.fillStyle = '#6d5f5a';
    c.font = "600 24px 'Source Sans 3', sans-serif";
    c.fillText('Leylek Yolu · aizanoianalytics.com', W - edge - 8, y + 24);
    this.last = { flight: flight.leg.id, width: W, height: H };
    return cv;
  }

  /** Hands the card to the system's share sheet, or saves it. */
  async send(cv, name) {
    const blob = await new Promise((done) => cv.toBlob(done, 'image/png'));
    if (!blob) return false;
    const plain = name
        .toLowerCase()
        .replace(/ı/g, 'i')
        .normalize('NFD')
        .replace(/[^a-z0-9]+/g, '-'),
      file = new File([blob], `leylek-yolu-${plain}.png`, { type: 'image/png' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Leylek Yolu', text: `${this.app.t.shareText}: ${name}` });
        return true;
      } catch (error) {
        if (error.name === 'AbortError') return false;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
    return true;
  }
}
