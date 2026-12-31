/** The settings, sorted by what one looks for. Every choice lies open and takes effect at once. */
import { G, clamp } from '../core/g.js';
import { COMFORT } from '../core/comfort.js';
import { Touch } from '../core/touch.js';
import { canFull, isFull, toggleFull } from './comfort.js';
import { el, installStyle } from './hud.js';

const volume = [0, 1, 0.05];
/** What was there before the comforts: name: [choices or [least, most, step]]. */
const OLD = {
  quality: [['lowest', 'low', 'medium', 'high', 'ultra']], scale: [[0.5, 2, 0.05]], fov: [[45, 100, 1]], sens: [[0.1, 4, 0.05]],
  touch: [['auto', 'on', 'off']], master: [volume], music: [volume], sfx: [volume], radio: [volume], voices: [volume], engine: [volume], ambience: [volume], speaker: [['auto', 'full', 'phone']],
};
const may = (key) => COMFORT[key]?.[1] ?? OLD[key]?.[0];
/** What the choices are called where a capital letter does not do. */
const SAY = {
  lang: { auto: 'Automatic', en: 'English', tr: 'Türkçe' },
  speaker: { auto: 'Automatic', full: 'Headphones, big speakers', phone: 'Phone' },
  steerhelp: { auto: 'Automatic' }, motion: { auto: 'As the device says' }, touch: { auto: 'Automatic' },
  hud: { full: 'Everything', quiet: 'Only when it matters', off: 'Almost nothing' },
  markers: { standard: 'Standard', safe: 'Colour-blind safe' },
  touchsteer: { stick: 'Stick', buttons: 'Arrows', tilt: 'Tilt the phone' },
  sprintmode: { toggle: 'Press once' }, aimmode: { toggle: 'Press once' },
};
/** Sections: [title, rows of [setting, name, what it means]]. */
const PAGES = [
  ['Game', [
    ['lang', 'Language'],
    ['police', 'Police', 'Calm: they overlook more and give up sooner.'],
    ['fights', 'Fights', 'How much a blow or a shot hurts you.'],
    ['aimpad', 'Aim help on gamepad and touch'],
    ['aimhelp', 'Aim help with the mouse'],
    ['steerhelp', 'Steering help', 'Keeps the car along the road while you let go of the wheel. Automatic: with a gamepad and on touch.'],
    ['autogas', 'Gas stays down', 'One touch of the gas is enough until you brake to a stop.'],
    ['speed', 'Speed of the game', 'Slower gives you more time for everything.'],
    ['tips', 'Tips for new players'],
    ['roadline', 'Route arrows on the road'],
    ['pausefocus', 'Pause when the window loses focus'],
    ['blood', 'Show blood'],
  ]],
  ['Screen', [
    ['quality', 'Graphics quality'],
    ['scale', 'Render scale'],
    ['shadows', 'Shadows'],
    ['fov', 'Field of view', 'Wider helps if the picture makes you dizzy.'],
    ['hud', 'What stands on the screen'],
    ['hudsize', 'Size of the display'],
    ['subtitles', 'Subtitles'],
    ['textsize', 'Size of subtitles and tips'],
    ['markers', 'Marker colours'],
    ['shake', 'Camera shake'],
    ['motion', 'Movement in menus and camera'],
  ]],
  ['Sound', [
    ['master', 'Master volume'], ['music', 'Music volume'], ['radio', 'Radio volume'], ['engine', 'Engine volume'], ['ambience', 'City ambience'], ['voices', 'Voices of people'], ['sfx', 'Sound effects'],
    ['speaker', 'Sound made for', 'Phone: thinner bass, clearer voices for small speakers.'],
  ]],
  ['Mouse and keys', [
    ['sens', 'Mouse sensitivity'],
    ['sensaim', 'Speed while aiming'],
    ['invertY', 'Invert vertical look'],
    ['invertX', 'Invert horizontal look'],
    ['rawmouse', 'Without mouse acceleration', 'In Chrome and Edge. Counts from the next time the mouse is caught.'],
    ['sprintmode', 'Running'],
    ['aimmode', 'Aiming'],
  ], 'keys'],
  ['Gamepad', [
    ['senspad', 'Stick sensitivity'],
    ['deadzone', 'Dead zone of the sticks', 'Raise it if the view drifts by itself.'],
    ['padswap', 'Swap the sticks'],
    ['invertY', 'Invert vertical look'],
    ['rumble', 'Vibration'],
  ], 'pad'],
  ['Touch', [
    ['touch', 'Touch controls'],
    ['touchsteer', 'Steering'],
    ['autogas', 'Gas stays down', 'One touch of the gas is enough until you brake to a stop.'],
    ['senstouch', 'Speed of the view'],
    ['touchsize', 'Size of the buttons'],
    ['touchfade', 'How clearly they show'],
    ['lefty', 'Left-handed'],
    ['rumble', 'Vibration'],
  ]],
];
const capital = (v) => v[0].toUpperCase() + v.slice(1);
const show = (key, v) => (key === 'fov' ? `${v}°` : /^sens/.test(key) ? `${v.toFixed(2)}×` : `${Math.round(v * 100)}%`);
let page = 0;

/** `tools`: what the menu lends (button, note, save, sound, bindings). */
export function showSettings(view, tools) {
  const { button, save, sound, bindings, note } = tools;
  installStyle('ease');
  const s = G.settings;
  const tabs = el('div', 'bc-set-tabs');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Groups of settings');
  const body = el('div', 'bc-set-body');
  view.content.append(tabs, body);
  const lists = PAGES.map(([title], i) => {
    const b = button(tabs, title, () => open(i));
    return b;
  });
  const put = (key, v) => {
    s[key] = v;
    if (key === 'quality') s.picked = true;
    save();
  };

  function row(key, title, hint) {
    const v = s[key];
    if (v === undefined) return;
    const range = may(key);
    const line = el(typeof v === 'boolean' || typeof v === 'number' ? 'label' : 'div', 'bc-menu-row bc-set-row');
    const words = el('span', 'bc-set-name', title);
    if (hint) words.append(el('small', '', hint));
    line.append(words);
    if (typeof v === 'boolean') {
      const box = el('input');
      box.type = 'checkbox';
      box.checked = v;
      box.addEventListener('change', () => put(key, box.checked));
      line.append(box);
    } else if (typeof v === 'number') {
      const [least, most, step] = range;
      const bar = el('input');
      Object.assign(bar, { type: 'range', min: least, max: most, step, valueAsNumber: v });
      const out = el('output', '', show(key, v));
      bar.addEventListener('input', () => (out.textContent = show(key, bar.valueAsNumber)));
      bar.addEventListener('change', () => {
        out.textContent = show(key, bar.valueAsNumber);
        put(key, clamp(bar.valueAsNumber, least, most));
      });
      line.append(bar, out);
    } else {
      const set = el('span', 'bc-set-choice');
      set.setAttribute('role', 'group');
      set.setAttribute('aria-label', title);
      const marks = range.map((c) => {
        const b = button(set, SAY[key]?.[c] ?? capital(c), () => {
          put(key, c);
          if (c === 'tilt') void Touch.ask();
          for (const m of marks) m.setAttribute('aria-pressed', String(m === b));
        });
        b.setAttribute('aria-pressed', String(c === s[key]));
        return b;
      });
      line.append(set);
    }
    body.append(line);
  }

  /** Songs from the player's own device. */
  function tape(place) {
    const own = G.audio?.radio?.tape;
    if (!globalThis.indexedDB) return;
    const line = place ?? el('div', 'bc-menu-row bc-set-row');
    if (!place) body.append(line);
    // The sound is set up with the first key one presses, which may have been the one that led here.
    if (!own) return void setTimeout(() => line.isConnected && tape(line), 400);
    const words = el('span', 'bc-set-name', 'Your own music');
    const small = el('small');
    words.append(small);
    const set = el('span', 'bc-set-choice');
    const pick = el('input');
    Object.assign(pick, { type: 'file', accept: 'audio/*', multiple: true, hidden: true });
    pick.setAttribute('aria-label', 'Choose songs');
    const choose = button(set, 'Choose songs', () => pick.click());
    const empty = button(set, 'Remove all', async () => {
      await own.clear();
      told();
    });
    const told = () => {
      small.textContent = own.count ? `${own.count} songs on the last station of the car radio. They stay on this device.` : 'Pick songs from this device: they become the last station of the car radio and are sent nowhere.';
      empty.hidden = !own.count;
      choose.disabled = false;
    };
    pick.addEventListener('change', async () => {
      choose.disabled = true;
      small.textContent = 'Putting them on tape…';
      const n = await own.add(pick.files);
      told();
      if (!n && pick.files.length) small.textContent = 'None of these could be kept.';
      pick.value = '';
    });
    told();
    line.append(words, set, pick);
  }

  function open(i, first = false) {
    page = i;
    lists.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    body.replaceChildren();
    const [title, rows, kind] = PAGES[i];
    for (const r of rows) row(...r);
    if (title === 'Screen' && canFull()) {
      const b = button(body, isFull() ? 'Leave full screen' : 'Full screen', async () => {
        await toggleFull();
        b.textContent = isFull() ? 'Leave full screen' : 'Full screen';
      });
    }
    if (title === 'Sound') tape();
    button(body, 'Back to the defaults', () => {
      for (const [key] of rows) if (tools.defaults[key] !== undefined) s[key] = tools.defaults[key];
      save();
      sound('ok');
      open(i);
    });
    if (kind) bindings(body, kind);
    if (!first) body.parentElement.scrollTop = 0;
  }
  if (!s) return void note(view.content, 'Settings are not available yet.');
  open(page, true);
}
