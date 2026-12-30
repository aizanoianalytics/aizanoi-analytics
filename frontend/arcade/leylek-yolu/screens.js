// Menus, cards and the map. Plain DOM; one screen at a time, focus kept inside.
import { LEGS, TURN, TILE_COUNT } from './sim/legs.js';
import { paintTile, paintBorder, drawStork } from './ornament.js';
import { paintMap, paintIcon, paintEnding, paintHome } from './mapart.js';
import { tilesFound } from './save.js';
import { EGG_IDS } from './eggs.js';

export const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'on') for (const [n, fn] of Object.entries(v)) e.addEventListener(n, fn);
    else if (k === 'class') e.className = v;
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
};
const feathers = (n, t) =>
  h(
    'span',
    { class: 'feathers', role: 'img', 'aria-label': `${t.feathers}: ${n}/3` },
    [0, 1, 2].map((i) => h('i', { class: i < n ? 'on' : '' })),
  );
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Screens {
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this.name = null;
    this.icons = new Map();
    const strip = document.createElement('canvas');
    strip.width = 512;
    strip.height = 64;
    paintBorder(strip.getContext('2d'), 512, 64);
    document.documentElement.style.setProperty('--strip', `url(${strip.toDataURL()})`);
    root.addEventListener('keydown', (e) => this.#keys(e));
    addEventListener('focus', () => {
      if (this.name && !root.contains(document.activeElement)) this.target?.focus({ preventScroll: true });
    });
    this.observer = new ResizeObserver(() => {
      if (this.name === 'map') this.#map();
    });
    this.observer.observe(root);
  }
  get t() {
    return this.app.t;
  }

  #keys(e) {
    if (e.key === 'Escape' && this.escape) {
      e.preventDefault();
      e.stopPropagation();
      this.escape();
      return;
    }
    const move = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key],
      tab = e.key === 'Tab';
    if (!move && !tab) return;
    if (move && e.target.matches?.('input,select')) return;
    const list = [...this.root.querySelectorAll('button:not(:disabled),input,select,a[href]')].filter(
      (x) => x.offsetParent,
    );
    if (!list.length) return;
    const i = list.indexOf(document.activeElement);
    if (move) {
      e.preventDefault();
      list[(i + move + list.length) % list.length].focus();
    } else if (!e.shiftKey && i === list.length - 1) {
      e.preventDefault();
      list[0].focus();
    } else if (e.shiftKey && i <= 0) {
      e.preventDefault();
      list[list.length - 1].focus();
    }
  }

  show(name, node, { focus, escape = null } = {}) {
    this.name = name;
    this.escape = escape;
    this.root.replaceChildren(node);
    document.getElementById('game').dataset.screen = name;
    const target = focus ? node.querySelector(focus) : node.querySelector('.primary') || node.querySelector('button');
    this.target = target;
    if (window === parent || document.hasFocus()) target?.focus({ preventScroll: true });
  }
  clear() {
    this.name = null;
    this.escape = null;
    this.root.replaceChildren();
    document.getElementById('game').dataset.screen = 'fly';
    document.activeElement?.blur?.();
  }
  btn(label, fn, cls = '', extra = {}) {
    return h(
      'button',
      {
        type: 'button',
        class: cls,
        on: {
          click: () => {
            this.app.sound.play('tap');
            fn();
          },
        },
        ...extra,
      },
      label,
    );
  }
  page(cls, title, ...body) {
    const id = `t-${cls.split(' ')[0]}`;
    return h(
      'section',
      { class: `page ${cls}`, role: 'dialog', 'aria-labelledby': id },
      h('div', { class: 'strip', 'aria-hidden': 'true' }),
      h('div', { class: 'page-in' }, title && h('h2', { id }, title), ...body),
      h('div', { class: 'strip low', 'aria-hidden': 'true' }),
    );
  }

  title() {
    const { t, app } = this,
      s = app.state,
      has = Object.keys(s.reached).length > 1 || s.legs.uluabat,
      item = (label, sub, fn, cls) => this.btn([h('b', {}, label), h('small', {}, sub)], fn, cls);
    const streak = s.daily?.streak > 1 ? ` · ${s.daily.streak} ${t.streak}` : '';
    const best =
      s.daily?.date === app.today()
        ? `${t.best}: ${(s.daily.distance / 1000).toFixed(1)} ${t.km}${streak}`
        : t.dailySub;
    this.show(
      'title',
      h(
        'section',
        { class: 'title', 'aria-label': t.title },
        h(
          'div',
          { class: 'title-head' },
          h('p', { class: 'logo', 'aria-hidden': 'true', on: { click: () => this.#knock() } }, t.title),
          h('p', { class: 'saying' }, t.saying),
        ),
        h(
          'nav',
          { class: 'menu', 'aria-label': t.title },
          item(has ? t.journeyGo : t.journey, t.journeySub, () => (has ? this.map() : app.brief(0)), 'primary'),
          item(t.daily, best, () => app.daily()),
          item(t.free, t.freeSub, () => app.wander()),
        ),
        h(
          'div',
          { class: 'menu-small' },
          this.btn(`${t.tiles} ${tilesFound(s)}/${TILE_COUNT}`, () => this.wall()),
          Object.keys(s.eggs).length > 0 &&
            this.btn(`${t.book} ${Object.keys(s.eggs).length}/${EGG_IDS.length}`, () => this.book()),
          this.btn(t.how, () => this.how()),
          this.btn(t.settings, () => this.settings(() => this.title())),
          this.btn(
            t === undefined ? '' : app.lang === 'tr' ? 'English' : 'Türkçe',
            () => app.setLang(app.lang === 'tr' ? 'en' : 'tr'),
            '',
            { lang: app.lang === 'tr' ? 'en' : 'tr' },
          ),
        ),
      ),
    );
  }

  /** Knock seven times. */
  #knock() {
    const now = performance.now();
    this.knocks = now - (this.knockAt || 0) < 1500 ? (this.knocks || 0) + 1 : 1;
    this.knockAt = now;
    if (this.knocks < 7) return;
    this.knocks = 0;
    this.app.blush();
    this.title();
  }

  /** The notebook: what was stumbled on, and a hint for what was not. */
  book() {
    const { t, app } = this,
      back = () => this.title(),
      n = EGG_IDS.filter((id) => app.state.eggs[id]).length;
    this.show(
      'book',
      this.page(
        'book',
        `${t.book} ${n}/${EGG_IDS.length}`,
        h('p', { class: 'lead' }, n === EGG_IDS.length ? t.bookFull : t.bookText),
        h(
          'ul',
          { class: 'eggs' },
          EGG_IDS.map((id, i) => {
            const on = app.state.eggs[id],
              cv = h('canvas', { width: 96, height: 96, 'aria-hidden': 'true' }),
              c = cv.getContext('2d');
            if (on) paintTile(c, 96, 24 + i);
            else {
              c.fillStyle = '#e6d6b2';
              c.fillRect(0, 0, 96, 96);
              c.fillStyle = '#8d7350';
              c.font = '400 60px Fondamento, serif';
              c.textAlign = 'center';
              c.fillText('?', 48, 68);
            }
            const [name, line, hint] = t.eggs[id];
            return h(
              'li',
              { class: on ? 'on' : '' },
              cv,
              h('div', {}, h('b', {}, on ? name : '…'), h('p', {}, on ? line : hint)),
            );
          }),
        ),
        h('div', { class: 'row' }, this.btn(t.back, back, 'primary')),
      ),
      { escape: back },
    );
  }

  how(back = () => this.title()) {
    const { t } = this;
    this.show(
      'how',
      this.page(
        'how',
        t.how,
        h(
          'ol',
          { class: 'how-list' },
          t.howList.map(([a, b], i) => h('li', {}, this.#sketch(i), h('div', {}, h('b', {}, a), h('p', {}, b)))),
        ),
        h(
          'div',
          { class: 'keys' },
          [t.howKeys, t.howTouch, t.howMouse, t.howPad].map((x) => h('p', {}, x)),
        ),
        h('div', { class: 'row' }, this.btn(t.back, back, 'primary')),
      ),
      { escape: back },
    );
  }
  #sketch(i) {
    const cv = h('canvas', { width: 160, height: 120, 'aria-hidden': 'true' }),
      c = cv.getContext('2d');
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const gold = '#d9962b',
      ink = '#1c3f7c';
    const spiral = (x, y, r, ht) => {
      c.strokeStyle = gold;
      c.lineWidth = 4;
      c.beginPath();
      for (let k = 0; k <= 80; k++) {
        const a = (k / 80) * 18,
          yy = y - (k / 80) * ht;
        c.lineTo(x + Math.cos(a) * r, yy + Math.sin(a) * r * 0.26);
      }
      c.stroke();
    };
    const bird = (x, y, s, a = 0) => {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      drawStork(c, s);
      c.restore();
    };
    const cloud = (x, y, s) => {
      c.fillStyle = '#fffdf6';
      c.strokeStyle = ink;
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(x - 30 * s, y);
      c.bezierCurveTo(x - 46 * s, y - 14 * s, x - 22 * s, y - 28 * s, x - 14 * s, y - 18 * s);
      c.bezierCurveTo(x - 6 * s, y - 38 * s, x + 18 * s, y - 32 * s, x + 16 * s, y - 16 * s);
      c.bezierCurveTo(x + 36 * s, y - 24 * s, x + 44 * s, y - 4 * s, x + 30 * s, y);
      c.closePath();
      c.fill();
      c.stroke();
    };
    if (i === 0) {
      c.strokeStyle = '#2aa3a3';
      c.lineWidth = 4;
      c.setLineDash([2, 10]);
      c.beginPath();
      c.moveTo(10, 26);
      c.bezierCurveTo(50, 40, 60, 100, 96, 88);
      c.bezierCurveTo(120, 80, 130, 40, 150, 24);
      c.stroke();
      bird(82, 78, 34, 0.25);
    }
    if (i === 1) {
      cloud(82, 34, 0.9);
      spiral(80, 112, 30, 70);
      bird(110, 66, 24, -0.2);
    }
    if (i === 2) {
      spiral(44, 108, 18, 74);
      for (const [x, y] of [
        [34, 44],
        [60, 58],
        [40, 74],
      ])
        bird(x, y, 11);
      bird(118, 82, 30, -0.12);
    }
    if (i === 3) {
      bird(66, 74, 38);
      c.strokeStyle = '#cf4430';
      c.lineWidth = 4;
      for (const r of [16, 27, 38]) {
        c.beginPath();
        c.arc(108, 72, r, -0.7, 0.7);
        c.stroke();
      }
    }
    if (i === 4) {
      c.strokeStyle = gold;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(80, 128, 78, Math.PI * 1.12, Math.PI * 1.88);
      c.stroke();
      c.fillStyle = gold;
      c.beginPath();
      c.arc(130, 68, 12, 0, 7);
      c.fill();
      c.strokeStyle = ink;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(10, 98);
      c.lineTo(150, 98);
      c.stroke();
      bird(104, 92, 18);
    }
    return cv;
  }

  settings(back) {
    const { t, app } = this,
      s = app.state.settings,
      save = () => app.settingsChanged();
    const range = (key, label, min = 0, max = 1) =>
      h(
        'label',
        { class: 'set' },
        h('span', {}, label),
        h('input', {
          type: 'range',
          min: String(min),
          max: String(max),
          step: '0.05',
          value: String(s[key]),
          on: {
            input: (e) => {
              s[key] = Number(e.target.value);
              save();
            },
            change: () => app.sound.play('choose'),
          },
        }),
      );
    const check = (label, value, fn, sub) =>
      h(
        'label',
        { class: 'set' },
        h('span', {}, label, sub && h('small', {}, sub)),
        h('input', {
          type: 'checkbox',
          checked: value,
          on: {
            change: (e) => {
              fn(e.target.checked);
              save();
            },
          },
        }),
      );
    const pick = (label, value, opts, fn) =>
      h(
        'label',
        { class: 'set' },
        h('span', {}, label),
        h(
          'select',
          { on: { change: (e) => fn(e.target.value) } },
          opts.map(([v, n]) => h('option', { value: v, selected: v === value }, n)),
        ),
      );
    const ask = h('div', { class: 'ask' }),
      idle = () =>
        ask.replaceChildren(
          this.btn(
            t.reset,
            () => {
              ask.replaceChildren(
                h('p', {}, t.resetSure),
                h(
                  'div',
                  { class: 'row' },
                  this.btn(t.resetYes, () => app.reset(), 'danger'),
                  this.btn(t.resetNo, idle),
                ),
              );
              ask.querySelector('button:last-child').focus();
            },
            'quiet',
          ),
        );
    idle();
    this.show(
      'settings',
      this.page(
        'settings',
        t.settings,
        check(
          t.assist,
          s.assist,
          (v) => {
            s.assist = v;
          },
          t.assistSub,
        ),
        check(
          t.ease,
          s.ease,
          (v) => {
            s.ease = v;
          },
          t.easeSub,
        ),
        range('feel', t.feel, 0.5, 1.5),
        check(t.left, s.left, (v) => {
          s.left = v;
        }),
        check(
          t.ghost,
          s.ghost,
          (v) => {
            s.ghost = v;
          },
          t.ghostSub,
        ),
        'vibrate' in navigator &&
          matchMedia('(pointer: coarse)').matches &&
          check(t.haptic, s.haptic, (v) => {
            s.haptic = v;
          }),
        range('music', t.music),
        range('sound', t.sound),
        check(t.invert, s.invert, (v) => {
          s.invert = v;
        }),
        check(t.calm, app.calm, (v) => {
          s.calm = v;
        }),
        pick(
          t.quality,
          s.quality,
          [
            ['auto', t.auto],
            ['high', t.high],
            ['low', t.low],
          ],
          (v) => {
            s.quality = v;
            save();
          },
        ),
        pick(
          t.lang,
          app.lang,
          [
            ['tr', 'Türkçe'],
            ['en', 'English'],
          ],
          (v) => {
            app.setLang(v, () => this.settings(back));
          },
        ),
        app.flight?.live ? null : ask,
        h('div', { class: 'row' }, this.btn(t.back, back, 'primary')),
      ),
      { focus: 'input', escape: back },
    );
  }

  wall() {
    const { t, app } = this,
      back = () => this.title(),
      found = app.state.tiles,
      n = tilesFound(app.state),
      walls = [t.autumn, t.spring].map((name, k) =>
        h('div', { class: `wall ${k ? 'april' : ''}`, role: 'img', 'aria-label': `${name}: ${t.tiles}` }),
      );
    let i = 0;
    for (const [at, leg] of LEGS.entries())
      for (let k = 0; k < leg.tiles.length; k++, i++) {
        const on = found[leg.id]?.includes(k),
          cv = h('canvas', { width: 160, height: 160, class: on ? 'on' : '' });
        if (on) paintTile(cv.getContext('2d'), 160, i);
        cv.title = t.legs[leg.id][0];
        walls[at < TURN ? 0 : 1].append(cv);
      }
    this.show(
      'wall',
      this.page(
        'wallpage',
        t.tiles,
        h('p', { class: 'lead' }, n === TILE_COUNT ? t.tilesFull : t.tilesText),
        walls,
        h('div', { class: 'row' }, this.btn(t.back, back, 'primary')),
      ),
      { escape: back },
    );
  }

  map(season) {
    const { t, app } = this,
      back = () => app.home(),
      reached = LEGS.filter((l) => app.state.reached[l.id]).length - 1,
      box = h('div', { class: 'mapbox' }, h('canvas', { 'aria-hidden': 'true' }));
    this.season = season || (reached >= TURN ? 'spring' : 'autumn');
    const spring = this.season === 'spring',
      other = spring ? 'autumn' : 'spring';
    LEGS.forEach((leg, i) => {
      if (i >= TURN !== spring) return;
      const open = i <= reached,
        done = app.state.legs[leg.id],
        cv = h('canvas', { width: 132, height: 132, 'aria-hidden': 'true' });
      paintIcon(cv.getContext('2d'), 132, i, open ? 'open' : 'locked');
      box.append(
        h(
          'button',
          {
            type: 'button',
            class: `stop ${open ? '' : 'locked'} ${i === reached || (!spring && reached >= TURN && i === TURN - 1) ? 'here' : ''}`,
            disabled: !open,
            'data-i': i,
            on: {
              click: () => {
                app.sound.play('tap');
                app.brief(i);
              },
            },
          },
          cv,
          h('span', {}, h('b', {}, t.legs[leg.id][0]), done ? feathers(done.feathers, t) : null),
        ),
      );
    });
    this.show(
      'map',
      h(
        'section',
        { class: 'map', role: 'dialog', 'aria-label': t.journey },
        box,
        h(
          'header',
          { class: 'map-head' },
          this.btn(t.home, back, 'quiet'),
          reached >= TURN
            ? this.btn(t[other], () => this.map(other), 'turn')
            : h('p', {}, app.state.home ? t.mapDone : t.journey),
          h('span', { class: 'map-flock' }, `${app.state.reached[LEGS[reached].id].flock} ${t.birds}`),
        ),
      ),
      { focus: '.here', escape: back },
    );
    this.#map();
  }
  #map() {
    const box = this.root.querySelector('.mapbox');
    if (!box) return;
    const w = this.root.clientWidth,
      H = this.root.clientHeight;
    if (!w || !H) return;
    // The bar along the bottom covers part of the scroll: on a low screen, leave it room.
    const tall = w < 720 || w / H < 0.95,
      hh = tall ? Math.max(H, w * 2.3) : Math.max(H, 470);
    box.style.height = `${hh}px`;
    box.classList.toggle('tall', tall);
    box.parentElement.classList.toggle('scrolls', hh > H);
    const cv = box.querySelector('canvas');
    cv.style.width = `${w}px`;
    cv.style.height = `${hh}px`;
    const spring = this.season === 'spring',
      all = LEGS.filter((l) => this.app.state.reached[l.id]).length - 1,
      reached = spring ? all - TURN : Math.min(all, TURN - 1),
      stops = paintMap(cv, w, hh, Math.min(2, devicePixelRatio || 1), reached, tall, spring);
    for (const b of box.querySelectorAll('.stop')) {
      const [x, y] = stops[b.dataset.i - (spring ? TURN : 0)];
      b.style.left = `${x * 100}%`;
      b.style.top = `${y * 100}%`;
    }
    if (hh > H) box.parentElement.scrollTop = stops[reached][1] * hh - H * 0.5;
  }

  brief(leg, index, start) {
    const { t, app } = this,
      [name, story, tip] = t.legs[leg.id],
      back = () => (leg.endless ? app.home() : this.map()),
      cv = h('canvas', { width: 220, height: 220, class: 'brief-icon', 'aria-hidden': 'true' });
    if (!leg.endless) paintIcon(cv.getContext('2d'), 220, index, 'open');
    else {
      const c = cv.getContext('2d');
      c.translate(105, 125);
      drawStork(c, 88);
    }
    const run = app.state.reached[leg.id];
    this.show(
      'brief',
      this.page(
        'brief',
        name,
        cv,
        !leg.endless &&
          h(
            'p',
            { class: 'eyebrow' },
            `${index < TURN ? t.autumn : t.spring} · ${t.leg} ${index < TURN ? index + 1 : index + 1 - TURN}/${index < TURN ? TURN : LEGS.length - TURN}`,
          ),
        h('p', { class: 'lead' }, story),
        tip && h('p', { class: 'tipline' }, tip),
        run?.perks.length
          ? h(
              'ul',
              { class: 'perk-list' },
              run.perks.map((p) => h('li', { title: t.perks[p][1] }, t.perks[p][0])),
            )
          : null,
        h('div', { class: 'row' }, this.btn(t.back, back, 'quiet'), this.btn(t.start, start, 'primary')),
      ),
      { escape: back },
    );
  }

  pause(flight) {
    const { t, app } = this,
      go = () => app.resume();
    this.show(
      'pause',
      this.page(
        'pause small',
        t.paused,
        h('p', { class: 'lead' }, t.legs[flight.leg.id][0]),
        h(
          'div',
          { class: 'stack' },
          this.btn(t.resume, go, 'primary'),
          !flight.leg.zen && this.btn(t.restart, () => app.restart()),
          this.btn(t.photo, () => app.shoot()),
          this.btn(t.how, () => this.how(() => this.pause(flight))),
          this.btn(t.settings, () => this.settings(() => this.pause(flight))),
          this.btn(flight.leg.endless ? t.home : t.quit, () => app.leave(), 'quiet'),
        ),
      ),
      { escape: go },
    );
  }

  result(r) {
    const { t, app } = this,
      f = r.flight,
      name = t.legs[f.leg.id][0],
      stat = (k, v) => h('div', {}, h('dt', {}, k), h('dd', {}, v));
    let body, title, actions;
    if (f.leg.endless) {
      title = `${(f.distance / 1000).toFixed(1)} ${t.km}`;
      body = [
        h('p', { class: 'lead' }, f.scattered ? t.scatterText : t.dayDone),
        r.record && h('p', { class: 'record' }, t.record),
        h('dl', {}, stat(t.flock, f.flock), stat(t.best, `${(r.best / 1000).toFixed(1)} ${t.km}`)),
        r.streak > 1 && h('p', { class: 'eyebrow' }, `${r.streak} ${t.streak}`),
      ];
      actions = [this.btn(t.home, () => app.home(), 'quiet'), this.btn(t.again, () => app.restart(), 'primary')];
    } else if (r.win) {
      title = app.lang === 'tr' ? `${name}: ${t.reached}` : `${name} ${t.reached}`;
      const rows = [
        [t.f1, true],
        [t.f2, r.grew],
        [t.f3, r.clean],
      ];
      body = [
        h(
          'div',
          { class: 'big-feathers' },
          rows.map(([label, on], i) =>
            h('div', { class: on ? 'on' : '', 'data-d': i }, h('i', {}), h('span', {}, label)),
          ),
        ),
        r.quicker && h('p', { class: 'record' }, t.record),
        h(
          'dl',
          {},
          stat(t.flock, `${r.from} → ${f.flock}`),
          stat(t.joinedAll, f.met),
          stat(t.lostAll, f.lost),
          stat(t.time, clock(f.time)),
        ),
      ];
      actions = [
        this.btn(t.restart, () => app.restart(), 'quiet'),
        this.btn(t.next, () => app.afterWin(r), 'primary'),
      ];
    } else {
      title = f.scattered ? t.scatterTitle : t.nightTitle;
      body = [h('p', { class: 'lead' }, f.scattered ? t.scatterText : t.nightText)];
      actions = [this.btn(t.quit, () => app.toMap(), 'quiet'), this.btn(t.retry, () => app.restart(), 'primary')];
    }
    if (r.win || f.leg.endless) {
      const name2 = f.leg.endless ? title : name,
        line = f.leg.endless ? `${name} · ${f.flock} ${t.birds}` : `${f.flock} ${t.birds} · ${clock(f.time)}`;
      actions.unshift(this.btn(t.card, () => app.photo.send(app.photo.card(name2, line), name), 'quiet'));
    }
    this.show('result', this.page('result', title, body.flat(), h('div', { class: 'row' }, actions)));
  }

  perk(options, choose) {
    const { t } = this;
    this.show(
      'perk',
      this.page(
        'perk',
        t.adviceTitle,
        h('p', { class: 'lead' }, t.adviceSub),
        h(
          'div',
          { class: 'perks' },
          options.map((id) =>
            h(
              'button',
              { type: 'button', on: { click: () => choose(id) } },
              this.#seal(id),
              h('b', {}, t.perks[id][0]),
              h('span', {}, t.perks[id][1]),
            ),
          ),
        ),
      ),
      { focus: '.perks button' },
    );
  }
  #seal(id) {
    const cv = h('canvas', { width: 150, height: 150, 'aria-hidden': 'true' });
    const keys = [
        'kanat',
        'gogus',
        'goz',
        'duzen',
        'ruzgar',
        'laklak',
        'sicak',
        'dalis',
        'misafir',
        'erken',
        'inis',
        'firtina',
        'sofra',
      ],
      c = cv.getContext('2d');
    c.save();
    c.beginPath();
    c.arc(75, 75, 70, 0, 7);
    c.clip();
    paintTile(c, 150, (keys.indexOf(id) % 4) + 6 * (keys.indexOf(id) % 3));
    c.restore();
    c.beginPath();
    c.arc(75, 75, 41, 0, 7);
    c.fillStyle = '#fbf3df';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = '#d9a441';
    c.stroke();
    c.beginPath();
    c.arc(75, 75, 70, 0, 7);
    c.lineWidth = 6;
    c.strokeStyle = '#1f57a8';
    c.stroke();
    c.translate(75, 75);
    c.strokeStyle = '#1c3f7c';
    c.fillStyle = '#cf4430';
    c.lineWidth = 5;
    c.lineCap = c.lineJoin = 'round';
    const P = (d, fill) => {
      const p = new Path2D(d);
      if (fill) c.fill(p);
      c.stroke(p);
    };
    ({
      kanat: () => P('M-30 6C-18-16-6-14 0 0 6-14 18-16 30 6'),
      gogus: () => P('M0 22C-34-2-18-24 0-8 18-24 34-2 0 22Z', 1),
      goz: () => {
        P('M-28 0C-14-20 14-20 28 0 14 20-14 20-28 0Z');
        P('M7 0A7 7 0 1 1-7 0 7 7 0 0 1 7 0', 1);
      },
      duzen: () => P('M-26 16 0-16 26 16M-12 18 0 4 12 18'),
      ruzgar: () => P('M-28-8H12C24-8 22-24 10-20M-28 4H22C32 4 30 20 18 16M-28 16H2'),
      laklak: () => P('M-24-4 24-14-4 0M-24 6 24 14-4 4'),
      sicak: () => P('M-18 22C-30 8 30 6 14-2-2-10-22-6-10-16 0-24 14-20 10-28'),
      dalis: () => P('M-20-22 18 18M18 18V-4M18 18H-4'),
      misafir: () => {
        P('M-26 14V-2L0-22 26-2V14Z');
        P('M-6 14V2H6V14', 1);
      },
      erken: () => {
        P('M-28 14H28M-14 14A14 14 0 0 1 14 14', 1);
        P('M0-10V-22M-20-2-28-10M20-2 28-10');
      },
      firtina: () => {
        P('M-26-4C-34-20-14-28-8-18-2-32 22-26 18-12 32-12 30 2 20 2H-18Z');
        P('M2 4-8 18H4L-4 30', 0);
      },
      sofra: () => {
        P('M-28 0H28C26 18 14 24 0 24S-26 18-28 0Z', 1);
        P('M-14-8C-18-16-10-18-14-26M2-8C-2-16 6-18 2-26M18-8C14-16 22-18 18-26');
      },
      inis: () => P('M-26 18H26M-20-18C-8-16 0-6 2 10M2 10-8 2M2 10 12 0'),
    })[id]?.();
    return cv;
  }

  ending(kind, flock, then) {
    const { t, app } = this,
      narrow = this.root.clientWidth < 640,
      size = narrow ? [760, 620] : [1320, 560],
      cv = h('canvas', { width: size[0], height: size[1], class: 'end-art', 'aria-hidden': 'true' });
    const home = kind === 'home';
    (home ? paintHome : paintEnding)(cv.getContext('2d'), ...size, flock);
    this.show(
      'ending',
      this.page(
        'ending',
        home ? t.homeTitle : t.endTitle,
        cv,
        h('p', { class: 'record' }, `${flock} ${t.birds}`),
        h('p', { class: 'lead' }, home ? t.homeText : t.endText),
        h('div', { class: 'row' }, this.btn(home ? t.homeBtn : t.endBtn, then, 'primary')),
      ),
    );
  }
  fatal(text) {
    const { t } = this;
    this.show(
      'fatal',
      this.page(
        'small',
        t.title,
        h('p', { class: 'lead' }, text),
        h(
          'div',
          { class: 'row' },
          h('button', { type: 'button', class: 'primary', on: { click: () => location.reload() } }, t.reload),
        ),
      ),
    );
  }
}
