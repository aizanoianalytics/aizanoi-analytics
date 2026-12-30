import { Scene } from './render/scene.js';
import { FlockView } from './render/flockview.js';
import { LEGS, TURN, endlessLeg } from './sim/legs.js';
import { Flight } from './sim/flight.js';
import { Pilot } from './sim/pilot.js';
import { Assist } from './sim/assist.js';
import { Ghost, Recorder } from './sim/ghost.js';
import { Eggs, EGG_IDS, festive } from './eggs.js';
import { Photo } from './photo.js';
import { offer } from './sim/perks.js';
import { rng } from './sim/noise.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Screens } from './screens.js';
import { Sound } from './audio.js';
import { TEXT } from './i18n.js';
import * as Save from './save.js';
import { drawStork } from './ornament.js';

const $ = (id) => document.getElementById(id);
const canvas = $('sky'),
  veil = $('veil'),
  hudRoot = $('hud'),
  params = new URLSearchParams(location.search);

class App {
  constructor() {
    this.state = Save.load();
    this.lang = this.state.lang || ((navigator.language || 'en').toLowerCase().startsWith('tr') ? 'tr' : 'en');
    this.t = TEXT[this.lang];
    this.sound = new Sound(this.state.settings);
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.scene = null;
    this.flight = null;
    this.view = null;
    this.pilot = null;
    this.mode = 'boot';
    this.paused = false;
    this.running = false;
    this.tries = {};
    this.assist = new Assist();
    this.eggs = null;
    this.wear = {};
    this.tierDrop = matchMedia('(pointer: coarse)').matches ? 1 : 0;
    this.screens = new Screens($('screens'), this);
    document.documentElement.lang = this.lang;
    const c = $('veil-art').getContext('2d');
    c.translate(125, 100);
    drawStork(c, 74);
  }
  get calm() {
    return this.state.settings.calm ?? this.reduced.matches;
  }
  today() {
    return Save.daySeed();
  }
  save() {
    Save.store(this.state);
  }

  async boot() {
    try {
      this.scene = new Scene(canvas);
    } catch (error) {
      console.warn('Leylek Yolu:', error.message);
      veil.hidden = true;
      this.screens.fatal(error.message === 'webgl2' ? this.t.noWebgl : `${this.t.noWebgl}`);
      return;
    }
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.dead = true;
      this.sound.hold(true);
      hudRoot.hidden = true;
      this.screens.fatal(this.t.lost);
    });
    this.input = new Input(canvas, $('stick'), { onPause: () => this.pause(), onDevice: () => {} });
    this.input.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'key';
    this.photo = new Photo(this);
    this.#buildHud();
    this.settingsChanged(false);
    this.#size();
    new ResizeObserver(() => {
      this.#size();
      if (!canvas.clientWidth) this.#away();
    }).observe(canvas);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.#away();
      else this.#back();
    });
    addEventListener('blur', () => {
      if (this.mode === 'fly' && !this.paused) this.pause();
    });
    addEventListener('pagehide', () => {
      this.sound.close();
      this.dead = true;
    });
    addEventListener('pageshow', (e) => {
      if (e.persisted) location.reload();
    });
    // Minimised or scrolled out of its AizanoiOS window: nothing keeps running.
    new IntersectionObserver((entries) => {
      const on = entries[entries.length - 1].isIntersecting;
      this.hidden = !on;
      if (on) this.#back();
      else this.#away();
    }).observe($('game'));
    for (const n of ['pointerdown', 'keydown'])
      addEventListener(
        n,
        () => {
          this.seenAt = performance.now();
          this.sound.unlock();
        },
        { capture: true },
      );
    addEventListener(
      'pointermove',
      () => {
        this.seenAt = performance.now();
      },
      { capture: true, passive: true },
    );
    this.reduced.addEventListener?.('change', () => this.settingsChanged(false));
    if (params.has('debug')) window.leylek = this;
    this.seenAt = performance.now();
    await this.home();
    this.last = performance.now();
    this.#loop();
  }
  #buildHud() {
    this.hud = new Hud(hudRoot, this.t, {
      onFlap: (v) => {
        this.input.touchFlap = v && this.input.active;
        if (v) this.input.use('touch');
      },
      onCall: () => {
        if (this.input.active) this.input.callQueued = true;
      },
      onPause: () => this.pause(),
    });
  }

  setLang(lang, then) {
    this.lang = lang;
    this.state.lang = lang;
    this.t = TEXT[lang];
    document.documentElement.lang = lang;
    this.save();
    this.#buildHud();
    if (this.flight?.live) this.#hudTiles();
    if (then) then();
    else this.screens.title();
  }
  settingsChanged(save = true) {
    const s = this.state.settings;
    if (save) this.save();
    this.sound.settings = s;
    this.sound.applyVolume();
    if (this.input) {
      this.input.invert = s.invert;
      this.input.feel = s.feel;
    }
    hudRoot.classList.toggle('left', s.left);
    if (this.scene) {
      this.scene.calm = this.calm;
      this.#quality();
    }
  }
  #quality() {
    const q = this.state.settings.quality,
      sc = this.scene;
    let tier = q === 'high' ? 0 : q === 'low' ? 3 : this.tierDrop;
    const px = canvas.clientWidth * canvas.clientHeight;
    this.dpr = Math.min(devicePixelRatio || 1, q === 'high' ? 2 : 1.5);
    if (px * this.dpr ** 2 > 3.4e6 && q !== 'high') this.dpr = Math.sqrt(3.4e6 / px);
    sc.scale = [1, 0.82, 0.68, 0.56][tier];
    sc.msaa = tier === 0 ? 4 : tier === 1 ? 2 : 1;
    sc.detail = tier < 3 ? 1 : 0.4;
    if (sc.plantKey) sc.plantKey = null;
    this.#size();
  }
  #size() {
    if (this.scene && canvas.clientWidth) this.scene.resize(canvas.clientWidth, canvas.clientHeight, this.dpr || 1);
  }
  get #golden() {
    return EGG_IDS.every((id) => this.state.eggs[id]);
  }
  /** A tap in the palm, on phones that can. */
  #buzz(pattern) {
    if (this.state.settings.haptic && this.input.device === 'touch') navigator.vibrate?.(pattern);
  }
  /** Shows the pink flock, or puts it away. */
  blush() {
    this.state.pink = !this.state.pink;
    this.sound.play(this.state.pink ? 'joined' : 'tap');
    if (this.state.pink) this.#egg({ id: 'flamingo', fresh: !this.state.eggs.flamingo });
    this.save();
    this.#dress();
  }
  #dress() {
    this.scene.look = this.state.pink ? 2 : this.#golden ? 4 : 0;
  }

  #away() {
    this.sound.hold(true);
    if (this.mode === 'fly' && !this.paused) this.pause(true);
  }
  #back() {
    if (!document.hidden && !this.hidden && !this.dead) {
      this.sound.hold(false);
      this.last = performance.now();
    }
  }

  /* ---------- loading and leaving ---------- */
  async #open(leg, opts, live) {
    this.mode = 'load';
    this.input.active = false;
    this.input.release();
    hudRoot.hidden = true;
    if (live) this.screens.clear();
    $('game').dataset.screen = 'load';
    veil.hidden = false;
    veil.classList.remove('gone');
    $('veil-text').textContent = this.t.loading;
    const token = (this.token = {});
    const f = new Flight(leg, opts);
    f.live = live;
    let mark = performance.now();
    for (const p of this.scene.load(f)) {
      $('veil-bar').style.transform = `scaleX(${p})`;
      if (performance.now() - mark > 24) {
        await new Promise((r) => setTimeout(r));
        mark = performance.now();
      }
      if (token !== this.token) return null;
    }
    this.flight = f;
    this.view = new FlockView(f);
    this.view.tileBase = Math.max(0, LEGS.indexOf(leg)) * 3;
    this.eggs = new Eggs(f, this.state.eggs);
    this.view.actors = this.eggs.actors;
    this.view.extras = this.eggs.extras;
    this.wear = {};
    this.scene.milk = this.scene.bow = this.scene.night = 0;
    this.scene.skyward = false;
    this.#dress();
    this.acc = 0;
    this.paused = false;
    this.last = performance.now();
    this.#quality();
    return f;
  }
  #unveil() {
    veil.classList.add('gone');
    setTimeout(() => {
      if (veil.classList.contains('gone')) veil.hidden = true;
    }, 700);
  }

  async home() {
    if (this.mode !== 'title') {
      const leg = endlessLeg(this.today() + 5, { zen: true, biome: 'ova' });
      const f = await this.#open(leg, { flock: 26 }, false);
      if (!f) return;
      const hour = new Date().getHours();
      f.time = f.daylight * 0.5;
      // Late visitors find the flock under the stars.
      this.scene.night = hour >= 21 || hour < 6 ? 1 : 0;
      this.scene.skyward = this.scene.night > 0 || festive();
      this.pilot = new Pilot({ tour: true });
      this.mode = 'title';
      this.sound.setMood('title');
      this.#unveil();
    }
    this.screens.title();
  }
  brief(i) {
    this.legIndex = i;
    const leg = LEGS[i];
    this.screens.brief(leg, i, () => this.fly(leg, i));
  }
  daily() {
    const leg = endlessLeg(this.today());
    this.screens.brief(leg, -1, () => this.fly(leg, -1));
  }
  wander() {
    const seen = LEGS.filter((l) => this.state.reached[l.id]),
      biome = {
        uluabat: 'gol',
        uludag: 'dag',
        aizanoi: 'ova',
        frig: 'frig',
        tuzgolu: 'tuz',
        toros: 'toros',
        korfez: 'deniz',
        nil: 'col',
        savan: 'savan',
        sina: 'sina',
        kapadokya: 'kapa',
        kutahya: 'bahar',
        yuva: 'bahar',
      }[seen[Math.floor(Math.random() * seen.length)].id];
    const leg = endlessLeg(Math.floor(Math.random() * 1e6) + 1, { zen: true, biome });
    this.screens.brief(leg, -1, () => this.fly(leg, -1));
  }

  async fly(leg, index) {
    await this.sound.unlock();
    this.current = { leg, index };
    const run = this.state.reached[leg.id];
    // Every nest has storks waiting, so nobody starts a stop nearly alone.
    this.from = Math.max(run ? run.flock : 0, leg.flock);
    const tries = this.tries[leg.id] || 0;
    const f = await this.#open(
      leg,
      {
        flock: this.from,
        perks: run ? run.perks : [],
        taken: this.state.tiles[leg.id] || [],
        seed: 1 + Math.floor(Math.random() * 999),
        extra: leg.endless ? 0 : Math.min(3, tries) * 40,
        ease: this.state.settings.ease && leg.id !== 'gunluk',
      },
      true,
    );
    if (!f) return;
    this.pilot = params.has('auto') ? new Pilot({}) : null;
    this.mode = 'fly';
    this.assist = new Assist();
    this.recorder = leg.zen ? null : new Recorder();
    const kept = this.state.settings.ghost && (leg.id !== 'gunluk' || this.state.daily?.date === this.today());
    const trail = kept && !leg.zen ? this.state.ghosts[leg.id] : null;
    this.ghost = trail ? new Ghost(trail) : null;
    this.ghostSaid = false;
    $('game').dataset.screen = 'fly';
    this.input.active = true;
    hudRoot.hidden = false;
    this.lesson = leg.id === 'uluabat' && !this.state.legs.uluabat ? { step: 0, t: 0, y0: f.y } : null;
    this.nag = 0;
    this.tipT = 0;
    this.hurryT = 60;
    this.paceDone = false;
    this.pacing = null;
    this.ended = 0;
    this.hud.target = null;
    this.#hudTiles();
    this.hud.hint('');
    this.hud.say(this.t.legs[leg.id][0], 'name', 3.4);
    $('say').textContent = `${this.t.legs[leg.id][0]}. ${this.t.legs[leg.id][2]}`;
    this.sound.setMood(leg.id);
    this.#unveil();
    canvas.focus({ preventScroll: true });
  }
  #hudTiles() {
    const f = this.flight;
    if (f) this.hud.setTiles(f.world.tiles.map((t) => t.old || t.taken));
  }
  /** The still camera from the rest page. */
  shoot() {
    this.photo.open();
  }
  pause(quiet = false) {
    if (this.mode !== 'fly' || this.paused || this.ended) return;
    this.paused = true;
    this.input.active = false;
    this.input.release();
    hudRoot.hidden = true;
    if (!quiet) this.sound.play('tap');
    this.screens.pause(this.flight);
  }
  resume() {
    this.paused = false;
    this.screens.clear();
    hudRoot.hidden = false;
    this.input.active = true;
    this.last = performance.now();
    this.sound.hold(false);
  }
  restart() {
    this.fly(this.current.leg.id === 'gunluk' ? endlessLeg(this.today()) : this.current.leg, this.current.index);
  }
  leave() {
    if (this.flight.leg.endless) {
      this.mode = 'left';
      this.home();
    } else this.toMap();
  }
  async toMap() {
    this.mode = 'left';
    await this.home();
    this.screens.map();
  }
  reset() {
    const { lang, settings } = this.state;
    this.state = Save.clean({ lang, settings });
    this.save();
    this.#dress();
    this.screens.title();
  }

  /* ---------- end of a flight ---------- */
  #finish() {
    const f = this.flight,
      leg = f.leg,
      r = { flight: f, from: this.from, win: f.mode === 'arrived' };
    if (leg.endless) {
      const date = this.today(),
        prev = this.state.daily?.date === date ? this.state.daily.distance : 0;
      r.record = f.distance > this.state.best && this.state.best > 0;
      this.state.best = Math.max(this.state.best, Math.floor(f.distance));
      if (f.distance > prev) {
        // Days in a row: yesterday's flight carries the count on.
        const was = this.state.daily,
          day = new Date();
        day.setDate(day.getDate() - 1);
        const streak =
          was?.date === date ? was.streak || 1 : was?.date === Save.daySeed(day) ? (was.streak || 1) + 1 : 1;
        this.state.daily = { date, distance: Math.floor(f.distance), flock: f.flock, streak };
        this.state.ghosts.gunluk = this.recorder.text();
      }
      r.streak = this.state.daily?.streak || 1;
      r.best = this.state.best;
    } else if (!r.win) {
      this.tries[leg.id] = (this.tries[leg.id] || 0) + 1;
    } else {
      this.tries[leg.id] = 0;
      const old = this.state.legs[leg.id];
      r.quicker = old && Math.round(f.time) < old.time;
      if (!old || r.quicker || !this.state.ghosts[leg.id]) this.state.ghosts[leg.id] = this.recorder.text();
      r.feathers = f.grade(this.from);
      r.grew = f.flock >= this.from + (leg.id === 'uluabat' ? 4 : 5);
      r.clean = f.dayT < 0.9 && f.landings === 0;
      this.state.legs[leg.id] = {
        feathers: Math.max(old?.feathers || 0, r.feathers),
        flock: Math.max(old?.flock || 0, f.flock),
        time: old ? Math.min(old.time, Math.round(f.time)) : Math.round(f.time),
      };
    }
    this.save();
    this.input.active = false;
    this.input.release();
    hudRoot.hidden = true;
    this.mode = 'over';
    this.screens.result(r);
  }
  afterWin(r) {
    const i = this.current.index,
      next = LEGS[i + 1],
      here = this.state.reached[this.current.leg.id];
    if (!next) {
      this.state.home = true;
      this.save();
      this.sound.play('arrived');
      this.screens.ending('home', r.flight.flock, () => this.screens.map());
      return;
    }
    if (i === TURN - 1 && !r.seen) {
      r.seen = true;
      this.state.finished = true;
      this.save();
      this.sound.play('arrived');
      this.screens.ending('nile', r.flight.flock, () => this.afterWin(r));
      return;
    }
    const known = this.state.reached[next.id];
    const go = (perks) => {
      if (!known || r.flight.flock >= known.flock) this.state.reached[next.id] = { flock: r.flight.flock, perks };
      this.save();
      this.toMap();
    };
    if (known) {
      go(known.perks);
      return;
    }
    // The next leg opens now, so closing the tab on the choice does not cost the flight.
    this.state.reached[next.id] = { flock: r.flight.flock, perks: [...here.perks] };
    this.save();
    const options = offer(here.perks, rng(r.flight.flock * 31 + i * 977 + Math.floor(r.flight.time)));
    if (!options.length) {
      this.toMap();
      return;
    }
    this.screens.perk(options, (id) => {
      this.sound.play('choose');
      go([...here.perks, id]);
    });
  }

  /* ---------- the frame ---------- */
  #loop() {
    const tick = (now) => {
      if (this.dead) return;
      requestAnimationFrame(tick);
      if (this.hidden || document.hidden || !canvas.clientWidth) {
        this.last = now;
        return;
      }
      const raw = (now - this.last) / 1000;
      this.last = now;
      if (!this.flight || this.mode === 'load') return;
      // An unattended menu rests as a still picture.
      if (this.mode !== 'fly' && now - (this.seenAt || 0) > 75000) {
        if (!this.resting) {
          this.resting = true;
          this.sound.hold(true);
        }
        return;
      }
      if (this.resting) {
        this.resting = false;
        this.sound.hold(false);
      }
      const dt = Math.min(0.05, Math.max(0.0005, raw));
      this.#pace(raw);
      this.frame(dt);
    };
    requestAnimationFrame(tick);
  }
  frame(dt) {
    const f = this.flight,
      still = this.paused;
    if (!still) {
      const input =
        this.pilot && this.mode !== 'over'
          ? this.pilot.steer(f)
          : this.mode === 'fly'
            ? this.input.read(dt)
            : { x: 0, y: 0 };
      const easy = this.mode === 'fly' && !this.pilot && this.state.settings.assist;
      f.step(dt, easy ? this.assist.steer(f, input, dt) : input);
      const events = f.drain();
      this.view.sync(f, events);
      for (const e of events) this.#event(e);
      this.view.update(dt, f);
      this.#company(dt, f, events);
      if (this.mode === 'title') {
        if (f.mode === 'night') f.time = f.daylight * 0.3;
      }
      if (this.mode === 'fly') {
        if (f.mode === 'arrived' || f.mode === 'night') {
          this.ended += dt;
          hudRoot.classList.add('ending');
          if (this.ended > (f.mode === 'arrived' ? 5.5 : 3.6)) {
            hudRoot.classList.remove('ending');
            this.#finish();
          }
        } else hudRoot.classList.remove('ending');
        this.hud.update(
          dt,
          f,
          this.scene,
          this.input.device,
          this.ghost?.lead(-f.distance, f.time) ?? null,
          this.assist.circling,
        );
        this.#coach(dt, f, input);
        if (f.flap > 0.5 && f.mode === 'fly') {
          this.beat = (this.beat || 0) + dt;
          if (this.beat > 0.43) {
            this.beat = 0;
            this.sound.play('flap');
          }
        } else this.beat = 0.4;
      }
    }
    const orbit = this.mode === 'title' || this.mode === 'over' || (this.mode === 'fly' && f.mode === 'arrived');
    this.scene.render(still ? 0 : dt, this.view, {
      mode: orbit ? 'orbit' : 'chase',
      goalAlpha: this.mode === 'fly' && f.mode === 'fly' ? 1 : 0,
    });
    this.sound.update(this.mode === 'fly' && !still ? f : null);
  }
  /** Everything around the flight: the remembered bird, the weather's colours, and surprises. */
  #company(dt, f, events) {
    const s = this.scene,
      fly = this.mode === 'fly';
    if (fly && f.mode !== 'arrived' && f.mode !== 'night') this.recorder?.add(f);
    this.view.ghost = fly && f.mode !== 'arrived' ? this.ghost?.at(f.time) || null : null;
    if (this.view.ghost && !this.ghostSaid && f.time > 4) {
      this.ghostSaid = true;
      if (!this.state.seen.ghost) {
        this.state.seen.ghost = true;
        this.hud.say(this.t.tips.best, 'good', 4);
      }
    }
    let shower = 0;
    for (const w of f.world.storms)
      if (w.kind === 'rain' && f.air.storm !== w && Math.hypot(w.x - f.x, w.z - f.z) < 1100) shower = 1;
    s.bow += (shower - s.bow) * Math.min(1, dt * 0.5);
    this.wear.milk = Math.max(0, (this.wear.milk || 0) - dt);
    s.milk += ((this.wear.milk > 0 ? 1 : 0) - s.milk) * Math.min(1, dt * 1.6);
    if (this.eggs && fly) {
      for (const e of this.eggs.update(
        dt,
        events.some((x) => x.type === 'call'),
      ))
        this.#egg(e);
      if (this.eggs.shell) {
        const n = this.eggs.shell;
        this.eggs.shell = 0;
        this.#shell(n, f);
      }
      if (this.wear.ears) {
        const e = this.wear.ears,
          k = 2.12;
        e.x = f.x + Math.sin(f.yaw) * k;
        e.y = f.y + 0.16 + Math.sin(f.pitch) * k;
        e.z = f.z - Math.cos(f.yaw) * k;
        e.rot = f.yaw;
      }
    } else if (this.mode === 'title' && festive()) {
      this.shellT = (this.shellT ?? 1.5) - dt;
      if (this.shellT <= 0) {
        this.shellT = 0.6 + Math.random() * 1.6;
        this.#shell(Math.floor(Math.random() * 97), f);
      }
    }
  }
  #shell(n, f) {
    const a = this.scene.cam.yaw + (((n * 0.618) % 1) - 0.5) * 1.5,
      d = 260 + ((n * 47) % 180);
    this.scene.firework(f.x + Math.sin(a) * d, f.y + 60 + ((n * 31) % 90), f.z - Math.cos(a) * d, n);
    if (this.mode === 'fly') this.sound.play('firework');
  }
  #egg(e) {
    const f = this.flight,
      [name, line] = this.t.eggs[e.id];
    if (e.fresh) {
      this.state.eggs[e.id] = true;
      this.save();
      this.#dress();
    }
    this.#buzz([30, 60, 30, 60, 80]);
    this.sound.play(e.id);
    if (this.mode === 'fly') {
      this.hud.note(name, line);
      $('say').textContent = `${name}. ${line}`;
      this.scene.burst(f.x, f.y, f.z, 60);
    }
    if (e.id === 'yaren') {
      f.flock++;
      f.met++;
      this.view.sync(f, [{ type: 'joined', n: 1, x: e.x, y: e.y, z: e.z }]);
      this.hud.plus(1);
    }
    if (e.id === 'hoca') this.wear.milk = 24;
    if (e.id === 'midas') this.view.actors.push((this.wear.ears = { kind: 'ears', x: 0, y: 0, z: 0, rot: 0 }));
    if (e.id === 'tribun')
      for (let i = 0; i < 6; i++) this.scene.firework(f.x + (i - 2.5) * 22, f.y + 26, f.z - 60, i);
  }
  /**
   * Trades resolution for smoothness when the picture setting is automatic.
   * A step down has to earn its keep: where frames are late for another reason,
   * such as a phone that caps itself at 30 a second, the finer picture comes back.
   */
  #pace(raw) {
    if (this.state.settings.quality !== 'auto' || raw > 0.25 || this.paused || this.paceDone) return;
    const p = (this.pacing ||= { n: -20, sum: 0, before: 0 });
    if (p.n++ < 0) return;
    p.sum += raw;
    if (p.n < 90) return;
    const mean = p.sum / p.n;
    Object.assign(p, { n: -20, sum: 0 });
    if (p.before && mean > p.before * 0.92) {
      this.tierDrop--;
      this.paceDone = true;
    } else if (mean > 0.0215 && this.tierDrop < 3) {
      p.before = mean;
      this.tierDrop++;
    } else {
      p.before = 0;
      return;
    }
    this.#quality();
  }

  #event(e) {
    const f = this.flight,
      t = this.t.tips,
      live = this.mode === 'fly',
      s = this.scene;
    if (!live) return;
    const once = (key, text) => {
      if (!this.state.seen[key]) {
        this.state.seen[key] = true;
        this.save();
        this.hud.hint(text);
        this.tipT = 5;
      }
    };
    switch (e.type) {
      case 'crown':
        this.sound.play('crown');
        this.#buzz(18);
        this.hud.say(t.crown, '', 2.4);
        break;
      case 'bump':
        this.sound.play('bump');
        this.#buzz([40, 30, 40]);
        if (e.n) this.hud.plus(-e.n);
        this.hud.say(t.bump, 'bad');
        break;
      case 'feast':
        this.sound.play('feast');
        this.#buzz([15, 25, 15, 25, 15]);
        this.hud.plus(e.n);
        this.hud.say(`${t.feast}: +${e.n}`, 'good');
        $('say').textContent = `${t.feast}, +${e.n}`;
        s.burst(f.x, f.y, f.z, 34);
        break;
      case 'joined':
        this.sound.play('joined');
        this.#buzz(24);
        this.hud.plus(e.n);
        this.hud.say(`+${e.n} ${t.joined}`, 'good');
        $('say').textContent = `${e.n} ${t.joined}`;
        s.burst(f.x, f.y, f.z, 26);
        break;
      case 'strayed':
        this.sound.play('strayed');
        this.hud.plus(-e.n);
        this.hud.say(t.strayed, 'bad');
        break;
      case 'call':
        this.sound.play('call');
        s.burst(f.x, f.y, f.z, 14);
        if (!e.scared) this.hud.say(e.found ? t.called : t.calledNone, '', 1.8);
        break;
      case 'tile': {
        this.sound.play('tile');
        this.#buzz([20, 40, 60]);
        this.hud.say(e.fresh ? t.tile : t.tileOld, 'good');
        s.burst(f.x, f.y, f.z, 40);
        const id = f.leg.id,
          list = (this.state.tiles[id] ||= []);
        if (!list.includes(e.id)) list.push(e.id);
        this.save();
        this.#hudTiles();
        break;
      }
      case 'eagle':
        this.sound.play('eagle');
        this.hud.say(t.eagle, 'bad', 3.4);
        break;
      case 'scared':
        this.sound.play('scared');
        this.hud.say(t.scared, 'good');
        break;
      case 'struck':
        this.sound.play('struck');
        this.#buzz([90, 40, 60]);
        this.hud.plus(-e.n);
        this.hud.say(t.struck, 'bad');
        s.burst(f.x, f.y, f.z, 30, 1);
        break;
      case 'outflown':
        this.hud.say(t.outflown);
        break;
      case 'ribbon':
        this.sound.play('ribbon');
        once('ribbon', t.ribbon);
        break;
      case 'storm':
        {
          const text = e.kind === 'dust' ? t.dust : e.kind === 'rain' ? t.rain : t.storm;
          once(e.kind, text);
          this.hud.say(text, e.kind === 'rain' ? '' : 'bad');
        }
        break;
      case 'thunder':
        this.sound.play('thunder', e.d);
        if (e.d < 900 && !this.calm) s.flash = Math.max(s.flash, 1 - e.d / 1000);
        break;
      case 'winded':
        this.hud.say(t.winded);
        break;
      case 'landed':
        this.sound.play(e.wet ? 'wet' : 'landed');
        this.#buzz(70);
        if (e.lost) this.hud.plus(-e.lost);
        this.hud.say(f.flock < 3 && !f.leg.zen ? t.few : e.wet ? t.wet : t.landed, 'bad', 3);
        s.burst(f.x, f.y, f.z, 24, 1);
        break;
      case 'aloft':
        this.hud.say(t.aloft);
        break;
      case 'arrived':
        this.sound.play('arrived');
        this.#buzz([30, 50, 30, 50, 120]);
        this.hud.say(this.t.arrived, 'name', 5);
        this.hud.hint('');
        $('say').textContent = this.t.arrived;
        break;
      case 'night':
        this.sound.play('night');
        this.hud.hint('');
        break;
      default:
    }
  }

  #nearestLift(f) {
    let best = null,
      least = 1100;
    for (const t of f.world.thermals) {
      const d = Math.hypot(t.x - f.x, t.z - f.z) + (t.z > f.z ? 300 : 0);
      if (d < least) [best, least] = [t, d];
    }
    return best;
  }

  /** Teaches by watching: each hint leaves once the player has done the thing. */
  #coach(dt, f, input) {
    const t = this.t.tips,
      L = this.lesson;
    if (f.mode !== 'fly') {
      if (f.mode === 'ground') this.hud.hint('');
      return;
    }
    if (f.air.agl < 42 && f.climbing < 1 && !f.winded) this.lowT = 0.8;
    this.lowT = Math.max(0, (this.lowT || 0) - dt);
    if (this.lowT > 0) {
      this.hud.hint(t.low, 'flap');
      return;
    }
    if (L) {
      L.t += dt;
      const done = () => {
        L.step++;
        L.t = 0;
        L.n = 0;
      };
      const climbing = f.air.core > 0.25 && f.climbing > 1.5;
      if (L.step === 0) {
        this.hud.hint(t.steer, 'x');
        L.n = (L.n || 0) + (Math.abs(input.x) > 0.3 ? dt : 0);
        if (L.n > 0.9) done();
      } else if (L.step === 1) {
        this.hud.hint(t.pitch, 'y');
        L.n = (L.n || 0) + (Math.abs(input.y) > 0.3 ? dt : 0);
        if (L.n > 1.1 || L.t > 9 || climbing) done();
      } else if (L.step === 2) {
        this.hud.hint(t.lift);
        this.hud.target = this.#nearestLift(f);
        if (L.t < 0.05) for (const q of f.world.thermals) q.known = Math.max(q.known, 14);
        if (climbing) {
          done();
          L.y0 = f.y;
        }
      } else if (L.step === 3) {
        this.hud.hint(this.state.settings.assist ? t.turnEasy : t.turn, this.state.settings.assist ? '' : 'turn');
        this.hud.target = null;
        L.out = f.air.core > 0.05 ? 0 : (L.out || 0) + dt;
        if (f.y - L.y0 > 90) done();
        else if (L.out > 5) {
          // Slipped out of the lift: back to finding it.
          Object.assign(L, { step: 2, t: 0, out: 0 });
        }
      } else if (L.step === 4) {
        this.hud.hint(t.callIt, 'call');
        if (f.pulse > 0 || L.t > 14) done();
      } else if (L.step === 5) {
        this.hud.hint(t.glide);
        if (L.t > 7) {
          this.hud.hint('');
          this.lesson = null;
          this.tipT = 0;
        }
      }
      return;
    }
    this.tipT -= dt;
    this.nag -= dt;
    if (f.strain > 0.6 && this.nag <= 0) {
      this.nag = 12;
      this.hud.say(t.strain, 'bad');
    }
    if (f.dayT > 0.86 && !this.duskSaid && !f.leg.zen) {
      this.duskSaid = true;
      this.hud.say(t.dusk);
    }
    if (f.dayT < 0.5) this.duskSaid = false;
    // Climbing too long is the easiest way to lose the race: say so while there is time.
    this.hurryT -= dt;
    const g = f.world.goal;
    if (g && this.hurryT <= 0 && f.dayT - f.leg.dawn > f.progress + 0.22 && f.air.agl > 170) {
      this.hurryT = 45;
      this.hud.say(t.hurry, '', 4);
    }
    if (!this.state.seen.guests && f.air.thermal?.guests && !f.air.thermal.guests.joined) {
      this.state.seen.guests = true;
      this.save();
      this.hud.hint(t.guests);
      this.tipT = 6;
    }
    if (this.tipT <= 0) this.hud.hint('');
  }
}

const app = new App();
app.boot();
