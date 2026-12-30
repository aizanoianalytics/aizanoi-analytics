// The flight display: a sun on its arc, a bird on its road, and little else.
import { clamp } from './sim/noise.js';
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent?.append(e);
  return e;
};
const el = (tag, cls, parent, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  parent?.append(e);
  return e;
};
const BIRD = 'M-10 1C-6-3 0-3 4-1L12 0 4 2C0 4-6 4-10 1ZM1-2C0-7-4-11-9-13-8-8-7-4-4-2Z';

export class Hud {
  constructor(root, t, { onFlap, onCall, onPause }) {
    this.root = root;
    root.replaceChildren();
    this.t = t;
    const top = el('div', 'hud-top', root);
    this.flock = el('div', 'hud-flock', top);
    const fi = svg('svg', { viewBox: '-14 -15 28 22', 'aria-hidden': 'true' }, this.flock);
    svg('path', { d: BIRD }, fi);
    this.count = el('b', '', this.flock, '0');
    this.countLabel = el('span', 'sr', this.flock, t.birds);
    this.gain = el('i', 'hud-gain', this.flock);
    this.gain.setAttribute('aria-hidden', 'true');
    const sky = (this.sky = svg('svg', { viewBox: '0 0 260 62', class: 'hud-sky', role: 'img' }, top));
    sky.setAttribute('aria-label', '');
    svg('path', { d: 'M16 50A150 150 0 0 1 244 50', class: 'arc' }, sky);
    this.arc = svg('path', { d: 'M16 50A150 150 0 0 1 244 50', class: 'arc on', pathLength: '100' }, sky);
    svg('path', { d: 'M16 50H244', class: 'road' }, sky);
    this.gone = svg('path', { d: 'M16 50H16', class: 'road on' }, sky);
    this.end = svg('g', { transform: 'translate(244 50)', class: 'goal' }, sky);
    svg('circle', { r: 6.5 }, this.end);
    svg('circle', { r: 2.4 }, this.end);
    this.sun = svg('g', { class: 'sun' }, sky);
    let ray = '';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.2832;
      ray += `M${Math.cos(a) * 8.5} ${Math.sin(a) * 8.5}L${Math.cos(a) * 11.5} ${Math.sin(a) * 11.5}`;
    }
    svg('path', { d: ray }, this.sun);
    svg('circle', { r: 6.6 }, this.sun);
    this.bird = svg('path', { d: BIRD, class: 'bird' }, sky);
    this.dist = svg('text', { x: 130, y: 60, class: 'dist' }, sky);
    const pause = el('button', 'hud-pause', top);
    pause.type = 'button';
    pause.setAttribute('aria-label', t.pause);
    const ps = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, pause);
    svg('path', { d: 'M8 5v14M16 5v14' }, ps);
    pause.addEventListener('click', onPause);

    this.alt = svg('svg', { viewBox: '0 0 54 190', class: 'hud-alt', role: 'img', 'aria-label': t.height }, root);
    svg('path', { d: 'M27 12V176', class: 'pole' }, this.alt);
    svg('path', { d: 'M12 18c-4-6 3-12 8-8 2-7 13-7 15 0 7-3 12 6 6 9-7 3-22 3-29-1Z', class: 'cloud' }, this.alt);
    this.hill = svg('path', { d: '', class: 'hill' }, this.alt);
    this.vario = svg('path', { d: '', class: 'vario' }, this.alt);
    this.mark = svg('g', {}, this.alt);
    svg('path', { d: BIRD, class: 'bird' }, this.mark);
    const pad = el('div', 'hud-pad', root);
    const make = (cls, label, key, d) => {
      const b = el('button', `hud-btn ${cls}`, pad);
      b.type = 'button';
      b.setAttribute('aria-label', label);
      const s = svg('svg', { viewBox: '-40 -40 80 80', 'aria-hidden': 'true' }, b);
      svg('circle', { r: 33, class: 'face' }, s);
      svg('circle', { r: 36, class: 'track' }, s);
      const ring = svg('circle', { r: 36, class: 'ring', pathLength: '100', transform: 'rotate(-90)' }, s);
      svg('path', { d, class: 'glyph' }, s);
      el('span', 'hud-name', b, label);
      el('kbd', '', b, key);
      return { b, ring };
    };
    this.callBtn = make(
      'is-call',
      t.call,
      t.keyCall,
      'M-20-3C-12-12 0-12 6-8L25-13 8-2M-14 5C-6 8 2 7 7 4L24 11 4 11C-4 14-10 12-14 5M-14-3h.1',
    );
    this.flapBtn = make(
      'is-flap',
      t.flap,
      t.keyFlap,
      'M-24 8C-14-14-4-14 0 2 4-14 14-14 24 8 14 0 6 2 0 10-6 2-14 0-24 8',
    );
    const F = this.flapBtn.b,
      off = () => onFlap(false);
    F.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      onFlap(true);
    });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) F.addEventListener(n, off);
    F.addEventListener('contextmenu', (e) => e.preventDefault());
    this.callBtn.b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      onCall();
    });
    this.callBtn.b.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const b of [F, this.callBtn.b, pause]) b.tabIndex = -1; // flight keys cover these; focus stays out of the way
    this.tip = el('p', 'hud-tip', root);
    this.demo = el('span', 'demo', this.tip);
    this.demo.setAttribute('aria-hidden', 'true');
    const ring = svg('svg', { viewBox: '-30 -30 60 60' }, this.demo);
    svg('circle', { r: 26 }, ring);
    svg('circle', { r: 11, class: 'thumb' }, ring);
    for (const [cls, key] of [
      ['l', '←'],
      ['r', '→'],
      ['d', '↓'],
      ['u', '↑'],
    ])
      el('kbd', cls, this.demo, key);
    this.tipText = el('span', '', this.tip);
    this.target = null;
    this.toast = el('p', 'hud-toast', root);
    this.lead = el('p', 'hud-lead', root);
    this.found = el('div', 'hud-note', root);
    this.foundName = el('b', '', this.found);
    this.foundLine = el('span', '', this.found);
    this.arrow = svg('svg', { viewBox: '-20 -20 40 40', class: 'hud-arrow', 'aria-hidden': 'true' }, root);
    svg('path', { d: 'M-9-10L10 0-9 10-4 0Z' }, this.arrow);
    this.tiles = el('div', 'hud-tiles', root);
    this.tiles.setAttribute('aria-hidden', 'true');
    this.last = {};
    this.toastT = 0;
    this.gainT = 0;
  }
  #set(key, value, fn) {
    if (this.last[key] !== value) {
      this.last[key] = value;
      fn(value);
    }
  }
  say(text, kind = '', time = 2.6) {
    this.toast.textContent = text;
    this.toast.className = `hud-toast show ${kind}`;
    this.toastT = time;
  }
  /** A line of advice. `show` adds a little picture of the hand that does it, for those who do not read. */
  hint(text, show = '') {
    this.#set('hint', text || '', (v) => {
      if (v) this.tipText.textContent = v;
      this.tip.classList.toggle('show', !!v);
    });
    this.#set('demo', show, (v) => {
      this.demo.dataset.show = v;
      this.flapBtn.b.classList.toggle('wanted', v === 'flap');
      this.callBtn.b.classList.toggle('wanted', v === 'call');
    });
  }
  /** A line in the secret notebook. */
  note(name, line) {
    this.foundName.textContent = name;
    this.foundLine.textContent = line;
    this.found.classList.remove('show');
    void this.found.offsetWidth;
    this.found.classList.add('show');
  }
  plus(n) {
    this.gain.textContent = n > 0 ? `+${n}` : `−${-n}`;
    this.gain.className = `hud-gain ${n > 0 ? 'up' : 'down'}`;
    void this.gain.offsetWidth;
    this.gain.classList.add('go');
  }
  setTiles(list) {
    this.tiles.replaceChildren(
      ...list.map((on) => {
        const i = document.createElement('i');
        if (on) i.className = 'on';
        return i;
      }),
    );
  }

  update(dt, f, scene, device, lead = null, circling = false) {
    const whole = lead === null || Math.abs(lead) > 99 ? null : Math.round(lead);
    this.#set('lead', whole, (v) => {
      this.lead.classList.toggle('show', v !== null);
      this.lead.classList.toggle('late', v < 0);
      if (v !== null)
        this.lead.textContent = `${Math.abs(v)} ${this.t.seconds} ${v < 0 ? this.t.behind : this.t.ahead}`;
    });
    this.#set('circling', circling, (v) => this.alt.classList.toggle('circling', v));
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) this.toast.classList.remove('show');
    }
    this.#set('flock', f.flock, (v) => {
      this.count.textContent = v;
    });
    this.#set('strain', f.strain > 0.5 ? (f.strain > 0.85 ? 2 : 1) : 0, (v) => {
      this.flock.dataset.strain = v;
    });
    const d = f.dayT,
      a = -0.863 + d * 1.726,
      sx = 130 + Math.sin(a) * 150,
      sy = 147.5 - Math.cos(a) * 150 + 0;
    this.#set('sun', (d * 260) | 0, () => {
      this.sun.setAttribute('transform', `translate(${sx.toFixed(1)} ${Math.min(51, sy).toFixed(1)})`);
      this.arc.setAttribute('stroke-dasharray', `${(d * 100).toFixed(1)} 200`);
      this.sky.classList.toggle('late', d > 0.86);
    });
    if (f.leg.endless)
      this.#set('km', Math.floor(f.distance / 100), (v) => {
        this.sky.classList.add('endless');
        this.dist.textContent = `${(v / 10).toFixed(1)} km`;
      });
    else {
      this.sky.classList.remove('endless');
      this.#set('prog', Math.round(f.progress * 400), (v) => {
        const x = 16 + (v / 400) * 228;
        this.bird.setAttribute('transform', `translate(${x} 47) scale(.95)`);
        this.gone.setAttribute('d', `M16 50H${x}`);
      });
    }
    const top = f.leg.thermals.top + 60,
      y = (h) => 176 - clamp(h / top, 0, 1) * 152,
      gy = y(f.air.ground),
      my = Math.min(y(f.y), gy - 3);
    this.#set('hill', Math.round(gy), (v) =>
      this.hill.setAttribute('d', `M2 180V${v + 4}Q14 ${v - 4} 27 ${v}T52 ${v + 3}V180Z`),
    );
    this.#set('mark', Math.round(my * 2), () => this.mark.setAttribute('transform', `translate(25 ${my})`));
    const c = clamp(f.climbing, -14, 14);
    this.#set('vario', Math.round(c * 3), () => {
      const e = my - c * 3.4;
      this.vario.setAttribute(
        'd',
        Math.abs(c) < 0.8 ? '' : `M44 ${my}V${e}M40 ${e + Math.sign(c) * 5}L44 ${e}L48 ${e + Math.sign(c) * 5}`,
      );
      this.vario.classList.toggle('up', c > 0);
    });
    this.#set('low', f.air.agl < 45 && f.mode === 'fly', (v) => this.alt.classList.toggle('low', v));
    this.#set('stam', Math.round((f.stamina / f.maxStamina) * 100), (v) => {
      this.flapBtn.ring.setAttribute('stroke-dasharray', `${v} 200`);
    });
    this.#set('winded', !!f.winded, (v) => this.flapBtn.b.classList.toggle('empty', v));
    this.#set('flapping', f.flap > 0.4 && f.mode === 'fly', (v) => this.flapBtn.b.classList.toggle('on', v));
    const cd = f.call > 0 ? 100 - (f.call / (f.callMax || 9)) * 100 : 100;
    this.#set('cd', Math.round(cd), (v) => {
      this.callBtn.ring.setAttribute('stroke-dasharray', `${v} 200`);
      this.callBtn.b.classList.toggle('ready', v === 100);
    });
    const threat = f.world.eagles.some((e) => e.state === 'chase' && e.dist < 105);
    this.#set('threat', threat, (v) => this.callBtn.b.classList.toggle('now', v));
    this.#set('device', device, (v) => {
      this.root.dataset.device = v;
    });
    // Edge arrow toward the goal, or what the lesson points at, when it is off the page.
    const g = this.target || f.world.goal;
    let show = false;
    if (g && f.mode === 'fly') {
      const o = (this.o ||= {});
      scene.project(g.x, f.terrain.floor(g.x, g.z) + 120, g.z, o);
      if (o.behind || Math.abs(o.x) > 0.96) {
        show = true;
        const dir = Math.atan2(g.x - f.x, -(g.z - f.z)) - scene.cam.yaw,
          k = Math.atan2(Math.sin(dir), Math.cos(dir));
        const side = k > 0 ? 1 : -1;
        this.arrow.style.transform = `translate(${side > 0 ? 'calc(100vw - 58px)' : '78px'},42vh) scaleX(${side})`;
      }
    }
    this.#set('arrow', show, (v) => this.arrow.classList.toggle('show', v));
  }
}
