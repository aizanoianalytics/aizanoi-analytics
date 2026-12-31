import { G, clamp, money } from '../core/g.js';
import { CAST } from '../data/cast.js';
import { RADIO } from '../data/radio.js';
import { pixels, side as fromSide } from '../game/feel.js';
import { calm as reduced } from '../core/calm.js';
import { deed, metres } from '../game/guide.js';

const art = {
  star: 'M12 2l3.05 6.18 6.82.99-4.94 4.81 1.17 6.79L12 17.56l-6.1 3.21 1.17-6.79-4.94-4.81 6.82-.99z',
  health: 'M12 20 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6z',
  armor: 'M12 2 21 6v6c0 5-5 8-9 10-4-2-9-5-9-10V6z',
  radio: 'M3 8h18v12H3zM3 8l15-5m-6 9h6m-6 4h6m-11-4v4',
  weapon: 'M3 6h18v5h-8l-2 3H9l-1 5H4l2-8H3z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 3v6l4 2',
  mark: 'M12 21c-3-4-7-7-7-12a7 7 0 1 1 14 0c0 5-4 8-7 12zM12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  phone: 'M6 2h12v20H6zM10 18h4',
  breath: 'M13 2 5 14h6l-1 8 8-12h-6z',
  left: 'M9 5 4 10l5 5M4 10h9a5 5 0 0 1 5 5v5',
  right: 'M15 5l5 5-5 5m5-5h-9a5 5 0 0 0-5 5v5',
  back: 'M9 4 4 9l5 5M4 9h10a5 5 0 0 1 0 11H9',
  straight: 'M12 21V4M6 10l6-6 6 6',
  cross: 'M12 2v5m0 10v5M2 12h5m10 0h5m-10-1v2',
};
const weather = { clear: 'Clear', fair: 'Fair', overcast: 'Overcast', drizzle: 'Drizzle', rain: 'Rain',
  storm: 'Storm', fog: 'Fog', snow: 'Snow', lodos: 'Lodos wind' };
const sound = (name) => G.audio?.ui?.(name);
const label = (value) => String(value ?? '').replace(/[_-]/g, ' ').replace(/^./, (letter) => letter.toUpperCase());
const show = (node, yes) => { if (node.hidden === yes) node.hidden = !yes; };
const written = new WeakMap();
/** Writes only what is new. What stands in the page may be a translation of it, so it is not asked. */
const text = (node, value) => {
  if (written.get(node) === value) return;
  written.set(node, value);
  node.textContent = value;
};

export function el(tag, cls, value) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (value != null) node.textContent = String(value);
  return node;
}

export function installStyle(name) {
  const href = new URL(`../../css/${name}.css`, import.meta.url).href;
  // What another sheet brings along is there already; a second copy at the end would overrule all that came after it.
  const has = (sheet) => sheet.href === href || Array.from(sheet.cssRules ?? []).some((r) => r.styleSheet && has(r.styleSheet));
  if (Array.from(document.styleSheets).some(has) ||
      Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some((link) => link.href === href)) return;
  const link = el('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.append(link);
}

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'bc-hud-icon');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', art[name] ?? art.mark);
  svg.append(path);
  return svg;
}

function meter(name, badge) {
  const node = el('div', 'bc-hud-meter');
  const track = el('div', 'bc-hud-track');
  const fill = el('span');
  const value = el('span', 'bc-hud-meter-value');
  node.role = 'progressbar';
  node.setAttribute('aria-label', name);
  node.setAttribute('aria-valuemin', '0');
  node.setAttribute('aria-valuemax', '100');
  track.append(fill);
  node.append(badge ? icon(badge) : el('span', 'bc-hud-meter-name', name), track, value);
  if (badge) node.classList.add(`bc-hud-${badge}`);
  let old = -1;
  let said = '';
  // `text` stands beside the bar instead of the percentage: "1:24".
  return { node, set(n, text) {
    const next = Math.round(clamp(n, 0, 1) * 100);
    const now = text ?? String(next);
    if (now !== said) {
      value.textContent = said = now;
      if (text) node.setAttribute('aria-valuetext', text);
    }
    if (next === old) return;
    old = next;
    fill.style.width = `${next}%`;
    node.setAttribute('aria-valuenow', next);
  } };
}

export function createUI(root = document.body) {
  installStyle('hud');
  const shell = el('div', 'bc-hud');
  const grid = el('div', 'bc-hud-grid');
  const box = (cls, tag = 'div') => el(tag, `bc-hud-box bc-hud-${cls}`);
  const side = el('div', 'bc-hud-feed');
  const notices = el('div', 'bc-hud-notices');
  notices.setAttribute('aria-live', 'polite');
  const helpBox = box('help');
  side.append(helpBox, notices);
  const dash = el('div', 'bc-hud-dash');
  const balance = box('money');
  const gain = el('div', 'bc-hud-gain');
  gain.setAttribute('aria-hidden', 'true');
  const saved = box('saved');
  saved.textContent = 'Saved';
  const stars = box('stars');
  const starIcons = Array.from({ length: 5 }, () => {
    // The outline, and the light in it that runs out while nobody sees the player.
    const star = icon('star');
    const light = star.firstChild.cloneNode();
    light.setAttribute('class', 'bc-hud-light');
    star.prepend(light);
    return star;
  });
  stars.append(...starIcons);
  const weapon = box('weapon');
  const weaponName = el('span');
  weapon.append(icon('weapon'), weaponName);
  const time = box('time');
  const clock = el('span');
  time.append(icon('clock'), clock);
  dash.append(balance, gain, stars, weapon, time, saved);
  const bannerBox = box('banner');
  const bannerTitle = el('strong');
  const bannerSub = el('span');
  bannerBox.append(bannerTitle, bannerSub);
  const mini = box('mini');
  const map = el('canvas');
  // A finger on the little map opens the big one.
  mini.addEventListener('click', () => { if (!G.phone?.shown && !G.shops?.active) G.input?.tap?.('map'); });
  map.width = map.height = 384;
  map.setAttribute('aria-label', 'Minimap');
  const mapCtx = map.getContext('2d');
  const health = meter('Health', 'health');
  const armor = meter('Armour', 'armor');
  const breath = meter('Breath', 'breath');
  mini.append(map, health.node, armor.node, breath.node);
  const drive = el('div', 'bc-hud-drive');
  const turn = box('turn');
  const turnIcon = icon('straight');
  const turnFar = el('strong');
  const turnTo = el('span');
  turn.append(turnIcon, turnFar, turnTo);
  const place = box('place');
  const street = el('strong');
  const district = el('span');
  place.append(street, district);
  const radio = box('radio');
  const station = el('span');
  radio.append(icon('radio'), station);
  const speed = box('speed');
  const kmh = el('strong');
  const gear = el('span');
  const care = el('span', 'bc-hud-care');
  speed.append(kmh, gear, care);
  drive.append(turn, place, radio, speed);
  const captions = el('div', 'bc-hud-captions');
  const subtitleBox = box('subtitle');
  subtitleBox.setAttribute('aria-live', 'polite');
  const goal = box('objective');
  /** Some jobs say the same line as objective and as help. */
  const twice = () => !goal.hidden && written.get(goal) === said;
  const interaction = box('prompt', 'button');
  let asks = 'interact';
  interaction.type = 'button';
  const keycap = el('kbd');
  const hint = el('span');
  interaction.append(keycap, hint);
  interaction.addEventListener('click', () => {
    sound('click');
    interaction.blur();
    G.input?.tap?.(asks);
  });
  // What the key does right here (a counter, somebody to talk to) stands in the middle as well, not among the tips.
  const ask = box('prompt', 'button');
  ask.classList.add('bc-hud-ask');
  ask.type = 'button';
  const askKey = el('kbd');
  const askText = el('span');
  ask.append(askKey, askText);
  ask.addEventListener('click', () => {
    sound('click');
    ask.blur();
    G.input?.tap?.('interact');
  });
  const bars = el('div', 'bc-hud-bars');
  captions.append(bars, interaction, ask, goal, subtitleBox);
  const choiceBox = el('section', 'bc-hud-choice');
  choiceBox.setAttribute('aria-label', 'Dialogue choices');
  const cross = el('div', 'bc-hud-cross');
  const strokes = icon('cross');
  strokes.firstChild.setAttribute('d', 'M4 4l5 5M20 4l-5 5M4 20l5-5M20 20l-5-5');
  strokes.setAttribute('class', 'bc-hud-hit');
  cross.append(...['up', 'right', 'down', 'left'].map((way) => el('i', `bc-hud-line is-${way}`)), el('i', 'bc-hud-dot'), el('i', 'bc-hud-refill'), strokes);
  const hurtArc = el('div', 'bc-hud-from');
  const low = el('div', 'bc-hud-low');
  const damage = el('div', 'bc-hud-damage');
  const boxTop = el('div', 'bc-hud-letter bc-hud-letter-top');
  const boxBottom = el('div', 'bc-hud-letter bc-hud-letter-bottom');
  const black = el('div', 'bc-hud-black');
  grid.append(side, dash, bannerBox, mini, captions, drive, choiceBox);
  shell.append(damage, low, hurtArc, boxTop, boxBottom, grid, cross, black);
  root.append(shell);
  for (const node of [gain, saved, breath.node, turn, helpBox, stars, bannerBox, place, radio, speed, subtitleBox, goal, interaction, ask, choiceBox, cross, hurtArc, low]) show(node, false);

  let now = 0;
  let hintUntil = 0;
  let asking = '';
  let said = '';
  let subUntil = 0;
  let bannerUntil = 0;
  let placeUntil = 0;
  let radioUntil = 0;
  let nextPlace = 0;
  let nextMap = 0;
  let lastVehicle;
  let lastStation;
  let lastStreet;
  let lastDistrict;
  let shownBalance;
  let lastMoney;
  let gained = { sum: 0, until: 0 };
  let savedUntil = 0;
  let weaponUntil = 0;
  let lastTurn = '';
  let lastMinute;
  let lastWeather;
  let lastWeapon;
  let lastAmmo;
  let lastSpeed;
  let lastGear;
  let lastStars = -1;
  let lastDamage = -1;
  let hurt = 0;
  let arc = null;
  let lowTime = 0;
  let lastGap = -1;
  let lastDrain = -1;
  let shown = true;
  let wide = false;
  let active = null;
  let fading = null;
  const stack = [];
  const keyActions = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
  let keyAt = -Infinity;
  let control = '';
  let controlAt = -Infinity;

  function tune(value) {
    const id = typeof value === 'object' && value ? value.station ?? value.id ?? value.index : value;
    const row = RADIO[id] ?? RADIO.find((item) => item.id === id);
    text(station, value?.name ?? row?.name ?? (id == null || id === -1 || id === 'off' ? 'Radio off' : label(id)));
    radioUntil = now + 3.5;
  }

  G.on('hurt', ({ amount = 20, by } = {}) => {
    hurt = Math.max(hurt, clamp(amount / 35, .26, .9));
    const at = by?.vehicle?.pos ?? by?.pos, p = G.player?.pos;
    if (at && p && by !== G.player && Math.hypot(at.x - p.x, at.z - p.z) > .5) arc = { x: at.x, z: at.z, by, left: 1 };
  });

  /** The crosshair is as wide as the shot may go; a hit crosses it, a fresh magazine runs round it. */
  function aiming(live) {
    const c = G.combat, p = G.player;
    const seat = live && !!c?.driveby?.on;
    const armed = live && !!c?.gun && p?.state === 'foot' && !p.vehicle && p.free;
    const on = seat || armed && (!!G.input?.down?.('aim') || G.time < (p.raised ?? 0) || !!c.reload);
    show(cross, on);
    if (!on) return;
    const gap = Math.round(3 + pixels(c.spread(), G.camera?.fov ?? 60, innerHeight));
    if (gap !== lastGap) cross.style.setProperty('--gap', `${lastGap = gap}px`);
    cross.classList.toggle('is-foe', !!c.over && (c.over.police || c.isFoe(c.over)));
    const hit = G.time < c.marker.until;
    cross.classList.toggle('is-hit', hit);
    if (hit) cross.classList.toggle('is-down', c.marker.down);
    cross.classList.toggle('is-filling', !!c.reload);
    if (c.reload) cross.style.setProperty('--full', `${Math.round((1 - c.reload.wait / c.reload.time) * 360)}deg`);
  }

  /** Where the last blow or shot came from; it turns with the view until it fades. */
  function hurting(dt, live) {
    if (arc && (arc.left -= dt) <= 0) arc = null;
    show(hurtArc, live && !!arc);
    if (arc && live) {
      const at = arc.by?.gone ? arc : arc.by?.vehicle?.pos ?? arc.by?.pos ?? arc;
      const p = G.player.pos;
      hurtArc.style.transform = `translate(-50%, -50%) rotate(${fromSide(at.x - p.x, at.z - p.z, G.cam?.yaw ?? 0).toFixed(2)}rad)`;
      hurtArc.style.opacity = Math.min(1, arc.left * 1.6).toFixed(2);
    }
    // A reminder, not a siren: the edge beats for ten seconds at most.
    const health = G.player?.health ?? 100;
    lowTime = health < 25 && health > 0 ? lowTime + dt : 0;
    show(low, live && lowTime > 0 && lowTime < 10);
  }
  G.on('radio:set', tune);
  // What came in or went out, and for what: several sums in a moment are added up.
  G.on('money', ({ amount, reason }) => {
    if (!amount) return;
    if (now > gained.until || amount > 0 !== gained.sum > 0 || (reason ?? '') !== gained.why) gained.sum = 0;
    gained.why = reason ?? '';
    gained.sum += amount;
    gained.until = now + 3.2;
    text(gain, `${gained.sum > 0 ? '+' : ''}${money(gained.sum)}${reason ? ` · ${reason}` : ''}`);
    gain.classList.toggle('is-out', gained.sum < 0);
  });
  G.on('saved', ({ slot }) => { if (!slot) savedUntil = now + 2.2; });
  for (const event of ['newGame', 'load']) G.on(event, () => { gained = { sum: 0, until: 0 }; });

  function finish(index) {
    if (!active) return;
    const { resolve, focus } = active;
    active = null;
    show(choiceBox, false);
    if (focus?.isConnected && choiceBox.contains(document.activeElement)) focus.focus({ preventScroll: true });
    resolve(index);
  }

  function choose(index) {
    if (!active?.buttons[index]) return;
    sound('ok');
    finish(index);
  }

  function move(step) {
    if (!active) return;
    const { buttons, index } = active;
    buttons[(index + step + buttons.length) % buttons.length].focus();
    sound('move');
  }

  function blocked() {
    return G.phone?.shown || !!document.querySelector('.bc-menu-layer, .bc-map-screen, .mini');
  }

  window.addEventListener('keydown', (event) => {
    if (!active || blocked() || event.altKey || event.ctrlKey || event.metaKey) return;
    const { key } = event;
    if (!(key in keyActions) && !/^[1-4]$/.test(key) && !['Enter', ' ', 'Tab', 'Escape'].includes(key)) return;
    keyAt = performance.now();
    event.preventDefault();
    event.stopImmediatePropagation();
    if (key in keyActions) move(keyActions[key]);
    else if (key === 'Tab') move(event.shiftKey ? -1 : 1);
    else if (!event.repeat && /^[1-4]$/.test(key)) choose(Number(key) - 1);
    else if (key === 'Escape') { if (active.none != null) finish(active.none); }
    else if (!event.repeat) choose(active.index);
  }, true);

  /** `none` is the answer of whoever presses Escape or lets the time run out. */
  function choice(title, options, { seconds, signal, none } = {}) {
    finish(active?.index ?? 0);
    if (!options.length || signal?.aborted) return Promise.resolve(0);
    const focus = document.activeElement;
    const buttons = options.map((option, i) => {
      const button = el('button');
      button.type = 'button';
      button.append(el('kbd', '', i < 4 ? i + 1 : ''), el('span', '', option?.text ?? option?.label ?? option));
      button.addEventListener('click', () => choose(i));
      button.addEventListener('focus', () => { if (active) active.index = i; });
      return button;
    });
    choiceBox.replaceChildren(el('h2', '', title), ...buttons);
    show(choiceBox, true);
    G.input?.unlock?.();
    return new Promise((resolve) => {
      const abort = () => finish(active?.index ?? 0);
      const settle = (index) => { signal?.removeEventListener('abort', abort); resolve(index); };
      active = { resolve: settle, focus, buttons, none, index: 0, until: seconds > 0 ? now + seconds : Infinity };
      signal?.addEventListener('abort', abort, { once: true });
      if (!blocked()) buttons[0].focus();
    });
  }

  function fade(toBlack, seconds = .4, { signal } = {}) {
    if (signal?.aborted) return Promise.resolve();
    if (fading) {
      fading.resolve();
      black.removeEventListener('transitionend', fading.end);
      fading.signal?.removeEventListener('abort', fading.end);
      clearTimeout(fading.timer);
      fading = null;
    }
    const duration = reduced.matches || black.classList.contains('is-black') === !!toBlack ? 0 : Math.max(0, seconds);
    black.style.transitionDuration = `${duration}s`;
    black.classList.toggle('is-black', !!toBlack);
    if (!duration) return Promise.resolve();
    return new Promise((resolve) => {
      const end = () => {
        black.removeEventListener('transitionend', end);
        signal?.removeEventListener('abort', end);
        clearTimeout(fading?.timer);
        fading = null;
        resolve();
      };
      black.addEventListener('transitionend', end);
      signal?.addEventListener('abort', end, { once: true });
      fading = { end, resolve, signal, timer: setTimeout(end, duration * 1000 + 50) };
    });
  }

  function update(dt = 0) {
    now += dt;
    for (let i = stack.length - 1; i >= 0; i--) if (now >= stack[i].until) stack.splice(i, 1)[0].node.remove();
    show(helpBox, shown && !asking && now < hintUntil && !twice());
    show(ask, shown && !!asking && now < hintUntil);
    show(subtitleBox, G.settings?.subtitles !== false && now < subUntil);
    show(bannerBox, shown && now < bannerUntil);
    if (active && (G.paused || blocked())) active.until += dt;
    if (active && now >= active.until) active.none == null ? choose(active.index) : finish(active.none);
    if (active && !blocked() && performance.now() - keyAt > 100) {
      const input = G.input;
      const pad = input?.standard?.();
      const next = pad?.buttons[0]?.pressed ? 'ok'
        : pad?.buttons[12]?.pressed || pad?.buttons[14]?.pressed || pad?.axes[1] < -.5 || pad?.axes[0] < -.5 ? 'up'
          : pad?.buttons[13]?.pressed || pad?.buttons[15]?.pressed || pad?.axes[1] > .5 || pad?.axes[0] > .5 ? 'down' : '';
      const repeat = next && (next !== control || next !== 'ok' && now - controlAt > .23);
      if (repeat || input?.hit?.('up') || input?.hit?.('down') || input?.hit?.('left') || input?.hit?.('right') || input?.hit?.('ok')) {
        controlAt = now;
        if (next === 'ok' || input?.hit?.('ok')) choose(active.index);
        else move(next === 'up' || input?.hit?.('up') || input?.hit?.('left') ? -1 : 1);
      }
      control = next;
    }
    const player = G.player;
    const car = player?.vehicle;
    const live = shown && !wide && !G.paused;
    aiming(live && !active && !G.phone?.shown);
    hurting(dt, live && !active);
    hurt = Math.max(0, hurt - dt * 1.5);
    const shade = shown ? Math.round(hurt * 20) / 20 : 0;
    if (shade !== lastDamage) { damage.style.opacity = shade; lastDamage = shade; }
    if (!shown) return;
    if (car && (car !== lastVehicle || car.radioStation !== lastStation) && car.radioStation != null && car.id !== 'bicycle') tune(car.radioStation);
    lastVehicle = car;
    lastStation = car?.radioStation;
    show(radio, now < radioUntil);
    show(speed, !!car);
    show(gain, now < gained.until);
    show(saved, now < savedUntil);
    show(breath.node, !car && (player?.stamina ?? 1) < 0.96);
    breath.set(player?.stamina ?? 1);
    breath.node.classList.toggle('is-out', !!player?.tired);
    const way = car && car.driver === player && !G.auto?.on ? G.map?.guide?.() : null;
    show(turn, !!way);
    if (way) {
      // "In 80 m to the right"; far from the next corner only what is left of the way.
      const said = way.turn === 'back' ? 'Turn around' : metres(way.d);
      const line = `${way.turn}|${said}|${way.street}`;
      if (line !== lastTurn) {
        lastTurn = line;
        turnIcon.firstChild.setAttribute('d', art[way.turn === 'arrive' ? 'mark' : way.turn]);
        text(turnFar, said);
        text(turnTo, way.street);
      }
    }
    show(gear, car?.id !== 'bicycle');
    if (car) {
      const g = car.engine?.gear;
      const n = Math.round(Math.abs(car.speed ?? 0) * 3.6);
      if (n !== lastSpeed) { text(kmh, `${n} km/h`); lastSpeed = n; }
      if (car.aircraft) {
        text(gear, `${Math.max(0, Math.round(car.over || 0))} m up`);
        lastGear = null;
      } else if (g !== lastGear) {
        text(gear, `Gear ${g < 0 ? 'R' : g === 0 ? 'N' : g ?? '–'}`);
        lastGear = g;
      }
      // Only what asks for something: a garage or a pump.
      const worry = car.health < 35 && !car.bike ? 'Badly damaged' : car.fuelLitres / car.fuelCapacity < 0.1 && car.id !== 'bicycle' ? 'Fuel low' : '';
      show(care, !!worry);
      if (worry) text(care, worry);
    }
    if (player?.pos && now >= nextPlace) {
      nextPlace = now + .22;
      const { x, z } = player.pos;
      const a = G.world?.street?.(x, z) ?? '';
      const b = G.world?.district?.(x, z) ?? '';
      if (a !== lastStreet || b !== lastDistrict) {
        lastStreet = a;
        lastDistrict = b;
        text(street, a);
        text(district, b);
        placeUntil = a || b ? now + 4 : 0;
      }
    }
    show(place, now < placeUntil);
    const bank = G.econ?.balance ?? G.state?.chars?.[G.state.char]?.money ?? 0;
    shownBalance = shownBalance == null || reduced.matches ? bank : shownBalance + (bank - shownBalance) * (1 - Math.exp(-12 * dt));
    if (Math.abs(bank - shownBalance) < .06) shownBalance = bank;
    const value = shownBalance === bank ? bank : Math.round(shownBalance);
    if (value !== lastMoney) { text(balance, money(value)); lastMoney = value; }
    const police = G.police;
    const level = police?.level ?? 0;
    if (level !== lastStars) {
      show(stars, level > 0);
      stars.setAttribute('aria-label', `Wanted level: ${level} of 5`);
      starIcons.forEach((node, i) => {
        node.classList.toggle('is-lit', i < level);
        node.classList.toggle('is-last', i === level - 1);
      });
      if (level && level < lastStars && G.state?.flags && !G.state.flags.tip_starGone) {
        G.state.flags.tip_starGone = true;
        api.help('One star down. Stay out of sight.', 5);
      }
      lastStars = level;
    }
    const drain = Math.round((police?.losing ?? 0) * 40) / 40;
    if (drain !== lastDrain) stars.style.setProperty('--gone', `${(lastDrain = drain) * 100}%`);
    const losing = !!police?.losing;
    if (stars.classList.contains('is-losing') !== losing) stars.classList.toggle('is-losing', losing);
    const id = G.combat?.weapon ?? 'fists';
    const slot = G.combat?.weapons?.[id];
    // In the magazine / in the pockets.
    const loaded = Math.min(slot?.loaded ?? 0, slot?.ammo ?? 0);
    const ammo = G.combat?.gun && slot ? `${loaded} / ${(slot.ammo ?? 0) - loaded}` : G.combat?.thrown && slot ? `× ${slot.ammo ?? 0}` : '';
    // Empty hands are named only for a moment after the change.
    if (id !== lastWeapon && lastWeapon) weaponUntil = now + 1.8;
    show(weapon, id !== 'fists' || now < weaponUntil);
    if (id !== lastWeapon || ammo !== lastAmmo) {
      const name = id === 'torpil' ? 'Bangers' : label(id);
      text(weaponName, ammo ? `${name} ${ammo}` : name);
      weapon.classList.toggle('is-empty', !!ammo && !loaded && !slot?.ammo);
      lastWeapon = id;
      lastAmmo = ammo;
    }
    const mins = Math.floor((G.sky?.hour ?? 0) * 60) % 1440;
    const condition = G.sky?.weather;
    if (mins !== lastMinute || condition !== lastWeather) {
      text(clock, `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}${condition ? ` · ${weather[condition] ?? label(condition)}` : ''}`);
      lastMinute = mins;
      lastWeather = condition;
    }
    health.set((player?.health ?? 100) / 100);
    armor.set((player?.armor ?? 0) / 100);
    // Thirty pictures a second are plenty for the little map; its big sheets cost more than all the rest up here.
    if (now >= nextMap || G.paused) {
      nextMap = now + 0.03;
      G.map?.draw?.(mapCtx);
    }
  }

  const api = {
    update, choice, fade,
    get choosing() { return !!active; },
    layer(className = '') {
      const node = el('div', `bc-ui-layer ${className}`.trim());
      root.append(node);
      return node;
    },
    notify(message, { title, icon: badge, seconds = 4 } = {}) {
      const node = box('notice');
      if (badge) node.append(icon(badge));
      const copy = el('div');
      if (title) copy.append(el('strong', '', title));
      copy.append(el('span', '', message));
      node.append(copy);
      if (stack.length === 3) stack.shift().node.remove();
      stack.push({ node, until: now + seconds });
      notices.append(node);
    },
    /** The notices go at once: another game begins. */
    dismiss() { for (const { node } of stack.splice(0)) node.remove(); },
    subtitle(who, message, seconds = 4, hint = '') {
      const name = who?.name ?? CAST[who]?.name ?? (typeof who === 'string' ? who : '');
      subtitleBox.replaceChildren(...(message ? [...(name ? [el('b', '', `${name}: `)] : []), el('span', '', message)] : []));
      if (message && hint) subtitleBox.append(el('small', '', hint));
      subUntil = message ? now + seconds : now;
      show(subtitleBox, !!message && G.settings?.subtitles !== false);
    },
    /** Somebody's words are on the screen. */
    get speaking() { return now < subUntil; },
    objective(message) { text(goal, message || ''); show(goal, !!message); },
    /** What the help box says at the moment. */
    get helping() { return now < hintUntil ? said : ''; },
    /** Does this action (a key, a button under the thumb) do anything here? */
    asks(action) { return (!interaction.hidden && asks === action) || (action === 'interact' && now < hintUntil && !!asking); },
    /** Is there something the interact key does right here? */
    get asking() { return now < hintUntil && !!asking; },
    help(message, seconds = 5) {
      said = message || '';
      // Texts say Interact; the player reads the key that does it.
      const key = (word) => G.input?.label?.(word.toLowerCase());
      asking = deed(said);
      if (asking) {
        text(askKey, askKey.dataset.key = key('Interact') || 'E');
        text(askText, asking);
      } else text(helpBox, (message || '').replace(/\b(Hold |Press |press )?(Interact|Camera(?= or Interact))\b/g, (all, verb, word) => (key(word) ? `${verb ?? ''}${key(word)}` : all)));
      hintUntil = message ? now + seconds : now;
      show(helpBox, !!message && shown && !asking && !twice());
      show(ask, !!asking && shown);
    },
    banner(title, sub, { color } = {}) {
      text(bannerTitle, title || '');
      text(bannerSub, sub || '');
      show(bannerSub, !!sub);
      if (color) bannerBox.style.borderTopColor = color;
      else bannerBox.style.removeProperty('border-top-color');
      bannerUntil = title ? now + 4.5 : now;
      show(bannerBox, !!title && shown);
    },
    prompt(key, message, action = 'interact') {
      asks = action;
      if (key != null) { text(keycap, keycap.dataset.key = String(key)); text(hint, message ?? 'Interact'); }
      show(interaction, key != null);
    },
    bar(name) {
      const { node, set } = meter(name);
      bars.append(node);
      set(0);
      return { set, remove() { node.remove(); } };
    },
    letterbox(yes) {
      wide = !!yes;
      shell.classList.toggle('is-letterbox', wide);
    },
    hud(yes) {
      shown = !!yes;
      shell.classList.toggle('is-quiet', !shown);
    },
  };
  return api;
}
