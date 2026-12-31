import { G, clamp, money } from '../core/g.js';
import { padName } from '../core/pads.js';
import { el, installStyle } from './hud.js';
import { free, mayFree } from '../game/unstuck.js';
import { showBook } from './bookpage.js';
import { showCheats } from './cheatpage.js';
import { download, upload } from './savefile.js';
import { showSettings as settingsPage } from './settings.js';
import { nextBox } from './spatial.js';
import { spoken } from './words.js';
import { DEFAULTS } from '../game/state.js';

const tabs = ['Map', 'City Book', 'Brief', 'Stats', 'Settings', 'Save/Load', 'Controls', 'Cheats', 'Quit to title'];
const actions = 'forward back left right sprint jump interact enter attack aim block crouch handbrake kick horn lights radio nearby gesture map phone photo keys camera switch pause up down ok cancel'.split(' ');
const labels = {
  next: 'Next weapon', kick: 'Kick', photo: 'Photo mode', keys: 'All keys on one card', nearby: 'Nearest food, garage, station …', gesture: 'Gestures: tap repeats, held: all', walk: 'Walk slowly (on / off)', crouch: 'Crouch / look behind at the wheel', block: 'Guard', camera: 'Camera distance / seat',
  enter: 'Enter / exit vehicle', switch: 'Switch character', ok: 'Confirm', cancel: 'Back / cancel',
};
const keyNames = {
  Mouse0: 'Left mouse', Mouse1: 'Middle mouse', Mouse2: 'Right mouse', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl',
  AltLeft: 'Alt', AltRight: 'Right Alt', Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', BracketLeft: '[', BracketRight: ']',
};
const facts = [
  // docs/research/r5-today-transport.md §1–3, 9.
  [null, 'BursaRay’s first stretch opened in 2002. Ataevler and Beşevler were on it.'],
  [null, 'The M1 extension reached Geçit/Balat on 28 March 2024, one stop beyond Emek.'],
  [null, 'Work on the M2 extension from Uludağ Üniversitesi towards Görükle began in January 2023.'],
  [null, 'The lift and escalator at Beşevler / Barış went into service on 1 May 2016.'],
  [null, 'Bursa-made GreenCity trains began joining the BursaRay fleet in 2016.'],
  [null, 'Shared electric kick scooters reached Bursa in September 2021.'],
  // docs/research/r6-today-places.md §3–4.
  [null, 'Since November 2023, owners holding more than half the land shares can decide on a renewal project under Law 6306.'],
  [null, 'After the November 2023 change to Law 6306, dissenting owners have 15 days to consider the offer for their shares.'],
  [null, 'The dome of Edebali Camii spans the prayer hall without central columns. The mosque opened in 2007.'],
  [null, 'İbrahim Yazıcı Stadyumu opened in May 2018, just south of Beşevler.'],
  [null, 'Beşevler’s gymnastics hall opened in November 2017 with solar panels on the roof.'],
  [null, 'The Barış youth centre and sports hall opened on the İbrahim Uyar school grounds on 19 May 2015.'],
  [null, 'Uğur Mumcu Sahnesi opened in July 2006 inside Basın Kültür Sarayı. It seats 298.'],
  [null, 'Akkılıç Kütüphanesi opened in December 2007 with 7,500 donated books.'],
  [null, 'Work to replace the old open Ataevler market with a covered hall was already under way in 2022.'],
  [null, 'The Ataevler Gençlik ve Spor Kulübü facility opened in August 2015.'],
  // docs/research/r7-today-culture.md §2–3, 5.
  ['2024-05-16', 'Görükle’s youth festival drew more than a thousand participants on 16 May 2024.'],
  ['2024-06-19', 'Kurban Bayramı fell on 16–19 June in 2024.'],
  ['2024-07-31', 'The 62nd International Bursa Festival ran from 5 to 31 July 2024.'],
  ['2024-09-09', 'The 2024–25 school year began on Monday, 9 September.'],
  ['2024-11-23', 'A strong lodos hit Bursa on 23 November 2024.'],
  ['2024-12-31', 'Nilüfer’s December 2024 New Year festival brought an ice rink and a carousel to Cumhuriyet Meydanı.'],
  ['2025-02-21', 'Heavy snow closed Bursa’s schools on 21 February 2025.'],
  ['2025-04-20', 'The Bursa Book Fair moved to Merinos AKKM in April 2025.'],
  // docs/research/r5-today-transport.md §4–5.
  ['2024-08-01', 'A full BursaRay boarding cost 20 lira from 1 August 2024, before any refund.'],
  ['2025-02-01', 'From 1 February 2025, a BursaRay rider could reclaim 6.50 lira after a trip of up to five stops.'],
  ['2025-04-22', 'B9 began serving its revised route to Küçük Sanayi İstasyonu on 22 April 2025.'],
  ['2025-07-07', 'On 7 July 2025, the full BursaRay boarding fare rose to 35 lira.'],
  // docs/research/r7-today-culture.md §2–3, 5.
  ['2025-07-28', 'On 28 July 2025, forest fires forced the postponement of the remaining Bursa Festival events.'],
  ['2025-09-26', 'On 26 September 2025, Bursa’s main reservoirs had less than four percent of their combined capacity left.'],
  ['2025-10-01', 'Bursa began rotating 12-hour water cuts on 1 October 2025.'],
  ['2025-11-30', 'The second Bursa International Literature Festival took place in November 2025 under the theme “Cesaret”: courage.'],
  ['2026-01-02', 'Schools in Bursa closed again for snow on 2 January 2026.'],
  ['2026-03-22', 'In 2026, Ramazan Bayramı fell on the three-day weekend of 20–22 March.'],
  ['2026-04-01', 'Commercial 5G launched in all 81 provincial centres of Türkiye on 1 April 2026.'],
  ['2026-06-25', 'The free Nilüfer Jazz Festival called at 23 Nisan Parkı on 25 June 2026.'],
  // docs/research/r6-today-places.md §4.1; docs/research/r5-today-transport.md §4, 6.2.
  ['2026-07-20', 'Ataevler’s new covered market opened in July 2026 on the old market site.'],
  ['2026-10-01', 'From 1 October 2026, BursaRay’s 50-lira fare refunded 12 lira for one to five stops and 5 lira for six to eleven.'],
  ['2026-10-11', 'From 11 October 2026, the minimum city-centre taxi fare in Bursa was 190 lira.'],
];
const keyActions = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const gamepadButtons = { up: 12, down: 13, left: 14, right: 15, ok: 0, cancel: 1, pause: 9 };
const focusSelector = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]';
const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });

function label(key) {
  const text = String(key).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2').replace(/[_-]/g, ' ');
  return Object.hasOwn(labels, key) ? labels[key] : text.charAt(0).toUpperCase() + text.slice(1);
}

function keyLabel(value) {
  if (Array.isArray(value)) return value.map(keyLabel).join(' / ') || 'Unbound';
  if (value && typeof value === 'object') return keyLabel(value.keys ?? value.key ?? value.code ?? value.keyboard);
  if (Object.hasOwn(keyNames, value ?? '')) return keyNames[value];
  return value == null || value === '' ? 'Unbound' : String(value).replace(/^Key([A-Z])$/, '$1').replace(/^Digit([0-9])$/, '$1');
}

function duration(secs) {
  if (!Number.isFinite(secs)) return '—';
  const mins = Math.floor(Math.max(0, secs) / 60);
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
}

function slotDetails(info) {
  const date = new Date(info.date ?? NaN);
  const mins = Number.isFinite(info.hour) ? Math.floor(info.hour * 60) : null;
  const time = mins == null ? '' : `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  const done = Array.isArray(info.done) ? info.done.length : info.done;
  return [
    info.char ? label(info.char) : '', info.chapter != null ? `Chapter ${info.chapter}` : '',
    [Number.isFinite(date.getTime()) ? dateFormat.format(date) : '', time].filter(Boolean).join(' · '),
    Number.isFinite(info.playtime) ? `${duration(info.playtime)} played` : '',
    Number.isFinite(info.money) ? money(info.money) : '', Number.isFinite(done) ? `${done} mission${done === 1 ? '' : 's'} done` : '',
  ].filter(Boolean).join(' · ') || 'Saved game';
}

function slots() {
  const found = G.slots?.() ?? [];
  const result = Array(10).fill(null);
  if (Array.isArray(found)) found.forEach((info, index) => {
    if (!info || typeof info !== 'object') return;
    const slot = info.slot ?? index;
    if (Number.isInteger(slot) && slot >= 0 && slot < result.length) result[slot] = info;
  });
  return result;
}

function latestSlot(saves) {
  const stamp = (info) => {
    const at = info.savedAt ?? info.timestamp;
    return (typeof at === 'number' ? at : Date.parse(at)) || 0;
  };
  return Object.keys(saves).map(Number).filter((i) => saves[i]).sort((a, b) => {
    const first = saves[a];
    const second = saves[b];
    return (stamp(second) - stamp(first)) || ((second.playtime ?? 0) - (first.playtime ?? 0)) || a - b;
  })[0];
}

function statValue(value) {
  if (typeof value === 'number') return value.toLocaleString('en-GB');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value ?? '—');
}

export function createMenus() {
  installStyle('menu');
  const stack = [];
  let main;
  let loadScreen;
  let creditFile;
  let bindCapture;
  let frame = 0;
  let nextFact = 0;
  let lastKeyboard = -Infinity;
  const held = new Set();
  let stickDirection = '';
  let stickRepeat = 0;

  const top = () => stack.at(-1);
  const sound = (name) => G.audio?.ui?.(name);
  const focus = (node) => node?.focus?.({ preventScroll: true });
  const readControls = () => G.input?.bindings?.() ?? {};
  const focusables = (view) => [...view.panel.querySelectorAll(focusSelector)]
    .filter((node) => node.getClientRects().length && !node.closest('[inert]'));

  function defaultFocus(view) {
    view.panel.scrollTop = 0;
    focus(focusables(view)[0] ?? view.panel);
  }

  function overlay(name, heading, kicker = 'Bursa City') {
    const className = `bc-menu-layer${name ? ` bc-menu-${name}` : ''}`;
    const layer = G.ui?.layer?.(className) ?? el('div', className);
    const panel = el('section', 'bc-menu-panel');
    panel.tabIndex = -1;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', heading);
    const title = el('h1', 'bc-menu-heading', heading);
    const nav = el('nav', 'bc-menu-nav');
    const content = el('div', 'bc-menu-content');
    const footer = el('div', 'bc-menu-actions');
    const over = el('p', 'bc-menu-kicker', kicker);
    // For capitals: an i of Nilüfer keeps its dot, the one of City has none.
    if (/^Ataevler|^Bursa City$/.test(kicker)) over.lang = kicker[0] === 'A' ? 'tr' : 'en';
    if (heading === 'Bursa City') title.lang = 'en';
    panel.append(over, title, nav, content, footer);
    layer.append(panel);
    const view = { layer, panel, title, nav, content, footer, prior: document.activeElement, padReady: performance.now() + 220 };
    if (top()) top().panel.inert = true;
    if (!layer.isConnected) document.body.append(layer);
    stack.push(view);
    if (!frame) {
      document.addEventListener('keydown', onKey, true);
      frame = requestAnimationFrame(poll);
    }
    return view;
  }

  function remove(view) {
    const index = stack.indexOf(view);
    if (index < 0) return;
    const wasTop = view === top();
    const above = stack[index + 1];
    if (above && view.layer.contains(above.prior)) above.prior = view.prior;
    stack.splice(index, 1);
    if (view === main) main = null;
    if (view === loadScreen) loadScreen = null;
    if (bindCapture?.view === view) bindCapture = null;
    view.cleanup?.();
    view.layer.remove();
    if (wasTop) {
      if (top()) top().panel.inert = false;
      if (view.prior?.isConnected && (!top() || top().panel.contains(view.prior))) focus(view.prior);
      else if (top()) defaultFocus(top());
    }
    if (!stack.length) {
      cancelAnimationFrame(frame);
      frame = 0;
      document.removeEventListener('keydown', onKey, true);
      held.clear();
      stickDirection = '';
    }
  }

  function button(parent, text, run, { disabled = false, cls = '' } = {}) {
    const node = el('button', cls, text);
    node.type = 'button';
    node.disabled = disabled;
    node.addEventListener('click', () => {
      if (node.closest('[inert]')) return;
      sound('click');
      run();
    });
    parent.append(node);
    return node;
  }

  function note(parent, text) {
    const node = el('p', 'bc-menu-note', text);
    parent.append(node);
    return node;
  }

  function row(parent, text, detail, card = false) {
    const node = el('div', card ? 'bc-menu-card' : 'bc-menu-row');
    node.append(el('strong', '', text));
    if (detail) note(node, detail);
    parent.append(node);
    return node;
  }

  function setPage(view, heading, render) {
    if (bindCapture?.view === view) bindCapture = null;
    exitMap(view);
    view.title.textContent = heading;
    view.panel.setAttribute('aria-label', heading);
    view.content.replaceChildren();
    view.footer.replaceChildren();
    const result = render();
    view.content.scrollTop = 0;
    return result;
  }

  function exitMap(view) {
    if (!view.map) return;
    view.map.close?.();
    view.map = null;
  }

  /** By where the buttons stand; at the edge round to the other end of the list. */
  function navigate(view, way) {
    const buttons = focusables(view);
    if (!buttons.length) return;
    const index = buttons.indexOf(document.activeElement);
    let next = -1;
    if (index >= 0 && typeof way === 'string') {
      const boxes = buttons.map((b) => {
        const r = b.getBoundingClientRect();
        return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };
      });
      // Rows scrolled out of sight come before what stands below the list.
      const list = buttons[index].closest('.bc-menu-content');
      next = nextBox(boxes[index], boxes, way, (i) => (list && !list.contains(buttons[i]) ? 6000 : 0));
    }
    const delta = way === 'up' || way === 'left' || way === -1 ? -1 : 1;
    if (next < 0) next = index < 0 ? (delta > 0 ? 0 : buttons.length - 1) : (index + delta + buttons.length) % buttons.length;
    if (buttons[next] !== document.activeElement) {
      sound('move');
      buttons[next].focus();
      buttons[next].scrollIntoView?.({ block: 'nearest' });
    }
  }

  function dispatch(view, action, pad = false) {
    if (action === 'cancel' || action === 'pause') {
      if (bindCapture?.view === view) cancelBinding();
      else view.back?.();
      return;
    }
    const active = document.activeElement;
    if (view.map && view.content.contains(active)) return;
    if (view.wheelMove && action !== 'ok') {
      view.wheelMove(action === 'left' || action === 'up' ? -1 : 1);
    } else if (action === 'ok') {
      if (view.panel.contains(active) && active.matches('button, a, input[type="checkbox"]')) active.click();
      else if (view.panel.contains(active) && active.matches('input, select')) navigate(view, 1);
      else focus(focusables(view)[0] ?? view.panel);
    } else if (pad && active.matches('select, input[type="range"], input[type="number"]') && (action === 'left' || action === 'right')) {
      const delta = action === 'right' ? 1 : -1;
      if (active.tagName === 'SELECT') active.selectedIndex = clamp(active.selectedIndex + delta, 0, active.length - 1);
      else if (delta > 0) active.stepUp();
      else active.stepDown();
      active.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      navigate(view, action);
    }
  }

  function onKey(event) {
    const view = top();
    if (!view || event.isComposing) return;
    lastKeyboard = performance.now();
    const active = document.activeElement;
    if (bindCapture?.view === view) {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (event.key === 'Escape') cancelBinding();
      else if (!['Control', 'Alt', 'AltGraph', 'Meta'].includes(event.key) && event.code) applyBinding(event.code);
      return;
    }
    if (event.key === 'Tab') {
      const buttons = focusables(view);
      const index = buttons.indexOf(active);
      if (index < 0 || (event.shiftKey ? index === 0 : index === buttons.length - 1)) {
        event.preventDefault();
        focus((event.shiftKey ? buttons.at(-1) : buttons[0]) ?? view.panel);
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) dispatch(view, 'cancel');
      return;
    }
    if (view.map && view.content.contains(active)) return;
    const upDown = active.matches('input[type="checkbox"], input[type="range"]') && /^Arrow(Up|Down)$/.test(event.key);
    if (active.matches('input, select, textarea') && !upDown) return;
    if (view.wheelNumber && /^[1-9]$/.test(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) view.wheelNumber(Number(event.key) - 1);
    } else if (Object.hasOwn(keyActions, event.key)) {
      event.preventDefault();
      event.stopPropagation();
      dispatch(view, keyActions[event.key]);
    } else if (event.key === 'Enter' || event.key === ' ') {
      // The browser clicks the button itself, unless the game's own keys get to swallow the press.
      event.stopPropagation();
      if (!view.panel.contains(active)) {
        event.preventDefault();
        defaultFocus(view);
      }
    }
  }

  function poll(now) {
    const view = top();
    if (!view) { frame = 0; return; }
    frame = requestAnimationFrame(poll);
    const pad = G.input?.standard?.();
    const nativeStick = pad && Math.hypot(pad.axes[0], pad.axes[1]) > 0.28;
    const x = nativeStick ? pad.axes[0] : G.input?.axis?.('moveX') || 0;
    const y = nativeStick ? pad.axes[1] : G.input?.axis?.('moveY') || 0;
    const direction = Math.hypot(x, y) < 0.55 ? '' : Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
    const allowContract = now - lastKeyboard > 130;
    if (view.wheelAim && direction && (nativeStick || allowContract)) view.wheelAim(x, y);
    for (const action of Object.keys(gamepadButtons)) {
      const hit = !!G.input?.hit?.(action);
      const native = !!pad?.buttons[gamepadButtons[action]]?.pressed;
      const pressed = (native || (allowContract && hit)) && !held.has(action);
      if (hit || native) held.add(action); else held.delete(action);
      if (pressed && top() === view && (now >= view.padReady || (action !== 'cancel' && action !== 'pause' && action !== 'ok'))) {
        dispatch(view, action, true);
      }
    }
    if (top() === view) view.tick?.();
    if (top() !== view) return;
    if (!view.wheelAim && direction && (nativeStick || allowContract) && (direction !== stickDirection || now >= stickRepeat)) {
      dispatch(view, direction, true);
      stickRepeat = now + (direction === stickDirection ? 135 : 300);
    }
    stickDirection = direction;
    if (view.fact && now >= view.factAt) showFact(view, now);
  }

  function confirm(text, detail, acceptLabel, accept) {
    const view = overlay('confirm', text);
    note(view.content, detail);
    view.back = () => { sound('back'); remove(view); };
    button(view.footer, 'Cancel', view.back);
    button(view.footer, acceptLabel, () => { remove(view); accept(); });
    defaultFocus(view);
  }

  async function run(view, task, success, failure) {
    if (view.busy) return;
    view.busy = true;
    view.panel.setAttribute('aria-busy', 'true');
    const old = view.content.querySelector('.bc-menu-error');
    old?.remove();
    try {
      const result = await task();
      if (result === false || result === null) throw new Error(failure);
      if (!stack.includes(view)) return;
      view.busy = false;
      view.panel.removeAttribute('aria-busy');
      sound('ok');
      success?.();
    } catch {
      view.busy = false;
      view.panel.removeAttribute('aria-busy');
      if (!stack.includes(view)) return;
      sound('error');
      const message = el('p', 'bc-menu-note bc-menu-error', failure);
      message.setAttribute('role', 'alert');
      view.content.prepend(message);
    }
  }

  function resume(view) {
    if (view.busy) return;
    remove(view);
    G.pause?.(false);
  }

  function load(view, slot) {
    if (view.busy || typeof G.load !== 'function') return;
    const start = () => run(view, () => G.load(slot), () => resume(view), 'Could not load this save.');
    if (view.kind === 'pause') confirm('Load this game?', 'Unsaved progress will be lost.', 'Load', start);
    else start();
  }

  function showSaves(view, canSave) {
    const saves = slots();
    const redo = (what) => {
      view.content.replaceChildren();
      showSaves(view, canSave);
      focus(view.content.querySelector(what) ?? view.panel);
    };
    for (const slot of [0, 9, 1, 2, 3, 4, 5, 6]) {
      const info = saves[slot];
      if (slot === 9 && !info || !canSave && slot > 3 && !info) continue;
      const card = row(view.content, slot === 9 ? 'Before the last new game' : slot ? `Slot ${slot}` : 'Autosave', info ? slotDetails(info) : 'Empty', true);
      const buttons = el('div', 'bc-menu-actions');
      card.append(buttons);
      const name = slot === 9 ? 'the game before the last new one' : slot ? `slot ${slot}` : 'autosave';
      const loadButton = button(buttons, 'Load', () => load(view, slot), { disabled: !info || typeof G.load !== 'function' });
      loadButton.setAttribute('aria-label', `Load ${name}`);
      if (!canSave || !slot || slot === 9) continue;
      const save = () => run(view, () => G.save(slot), () => redo(`[data-save="${slot}"]`), 'Could not save your game.');
      const saveButton = button(buttons, 'Save', () => {
        if (view.busy) return;
        if (info) confirm(`Overwrite slot ${slot}?`, 'The existing save in this slot will be replaced.', 'Overwrite', save);
        else save();
      }, { disabled: typeof G.save !== 'function' });
      saveButton.dataset.save = slot;
      saveButton.setAttribute('aria-label', `Save ${name}`);
    }
    const files = el('div', 'bc-menu-actions');
    view.content.append(el('h2', '', 'As a file'), note(view.content, 'Browsers forget: keep a copy, or take your games to another device.'), files);
    button(files, 'Download my games', () => { if (!download(G.readSlot)) sound('error'); }, { disabled: !saves.some(Boolean) });
    button(files, 'Open a file', async () => {
      const n = await upload(G.putSlot);
      if (n === null || !stack.includes(view)) return;
      redo('button');
      const said = el('p', `bc-menu-note${n ? '' : ' bc-menu-error'}`, n ? n === 1 ? 'One game came in from the file.' : `${n} games came in from the file.` : 'There are no Bursa City games in that file.');
      said.setAttribute('role', 'status');
      view.content.prepend(said);
      sound(n ? 'ok' : 'error');
    });
  }

  function showBriefs(parent, view) {
    const system = G.missions;
    const source = system?.list;
    const list = Array.isArray(source) ? source : source instanceof Map ? [...source.values()] : Object.values(source ?? {});
    const known = new Map(list.map((item) => [item?.id, item]));
    const done = G.state?.done ?? [];
    const available = system?.available?.(true) ?? [];
    const active = system?.active;
    const brief = (value) => {
      const item = typeof value === 'string' ? known.get(value) ?? { id: value } : value;
      if (!item) return;
      const title = item.side ? `Side story · ${item.title ?? item.id}` : (item.title ?? item.id ?? 'Mission');
      row(parent, title, item.brief || 'No brief recorded.', true);
    };
    if (active) {
      parent.append(el('h2', '', 'Under way'));
      brief(active);
      button(parent.lastElementChild, 'Abandon mission', () => {
        confirm('Abandon this mission?', 'You can start it again from its marker.', 'Abandon', () => {
          system.cancel();
          resume(view);
        });
      });
    }
    const shift = !active && G.activities?.run;
    if (shift) {
      parent.append(el('h2', '', 'Under way'));
      row(parent, shift.job?.title ?? 'Side job', shift.text || 'On shift.', true);
      button(parent.lastElementChild, 'End shift', () => {
        confirm('End this shift?', 'What you have not been paid for yet is lost.', 'End shift', () => {
          G.activities.cancel();
          resume(view);
        });
      });
    }
    parent.append(el('h2', '', 'Open missions'));
    const open = available.filter((item) => (item.id ?? item) !== (active?.id ?? active));
    if (open.length) open.forEach(brief);
    else note(parent, 'No missions open for this character.');
    parent.append(el('h2', '', 'Completed'));
    if (done.length) done.forEach(brief);
    else note(parent, 'No missions completed.');
  }

  function showStats(parent) {
    const state = G.state;
    if (!state) { note(parent, 'No game in progress.'); return; }
    row(parent, 'Character', state.char ? label(state.char) : '—');
    row(parent, 'Chapter', statValue(state.chapter));
    row(parent, 'Time played', duration(state.playtime));
    const list = Array.isArray(G.missions?.list) ? G.missions.list : [];
    const sideIds = new Set(list.filter((m) => m.side).map((m) => m.id));
    const isSide = (id) => sideIds.has(id) || /^s\d+$/.test(id);
    const done = state.done ?? [];
    const storyDone = done.filter((id) => !isSide(id)).length;
    const sideDone = done.filter(isSide).length;
    const storyTotal = list.filter((m) => !m.side).length || 28;
    const sideTotal = sideIds.size || 3;
    row(parent, 'Story progress', `${Math.min(100, Math.round((storyDone / storyTotal) * 100))}% (${storyDone}/${storyTotal})`);
    row(parent, 'Side stories', `${sideDone}/${sideTotal}`);
    const balance = G.econ?.balance ?? state.chars?.[state.char]?.money;
    if (Number.isFinite(balance)) row(parent, 'Cash', money(balance));
    function addStats(stats, prefix = '') {
      for (const [key, value] of Object.entries(stats ?? {})) {
        const name = prefix + label(key);
        if (value && typeof value === 'object' && !Array.isArray(value)) addStats(value, `${name} · `);
        else row(parent, name, Array.isArray(value) ? value.map(statValue).join(', ') || '—' : statValue(value));
      }
    }
    addStats(state.stats);
    if (G.business) {
      parent.append(el('h2', '', `Shares in the city ${G.business.owned.length}/${G.business.spots.length}`));
      for (const { f, x, z } of G.business.spots) row(parent, f.name, G.business.owns(f.id) ? `yours · ${money(G.business.cash(f))} in the till` : `${money(f.price)} · ${G.world.street(x, z) || G.world.district(x, z)}`);
    }
    const wheels = G.stunts?.list();
    if (!wheels) return;
    parent.append(el('h2', '', `Stunt jumps ${wheels.found}/${wheels.total}`));
    for (const j of wheels.jumps) row(parent, j.best ? j.name : 'Not found yet', j.best ? `${j.best[0]} m · ${j.best[1]} s${j.best[2] ? ` · ${j.best[2]}×` : ''}` : `near ${G.world.street(j.x, j.z) || G.world.district(j.x, j.z)}`);
    const words = { far: ['Longest flight', 'm'], air: ['Longest in the air', 's'], drift: ['Longest drift', 'm'], wheelie: ['Longest wheelie', 'm'], near: ['Close passes in a row', ''], speed: ['Top speed', 'km/h'], radar: ['Fastest past a speed camera', 'km/h'], streak: ['Best run', 'TL'], glide: ['Longest flight under a wing', 'm'] };
    parent.append(el('h2', '', 'Best at the wheel'));
    for (const [key, [name, unit]] of Object.entries(words)) if (wheels.best[key]) row(parent, name, `${wheels.best[key]} ${unit}`.trim());
  }

  function saveSettings() {
    if (G.saveSettings) G.saveSettings();
    else G.emit('settings', G.settings);
  }

  function cancelBinding() {
    const capture = bindCapture;
    if (!capture) return;
    bindCapture = null;
    capture.button.textContent = capture.text;
    capture.button.setAttribute('aria-label', `${label(capture.action)}: ${capture.text}. Rebind`);
    keepBindingNote(capture.hint);
  }

  function keepBindingNote(hint, message = 'Select an action, then press the new key. Escape cancels.') {
    hint.textContent = message;
  }

  function applyBinding(key) {
    const capture = bindCapture;
    if (!capture) return;
    cancelBinding();
    try {
      if (G.input?.bind?.(capture.action, key) === false) throw new Error('Binding rejected');
      saveSettings();
      capture.update();
      keepBindingNote(capture.hint, `${label(capture.action)} bound to ${keyLabel(key)}.`);
      sound('ok');
    } catch {
      keepBindingNote(capture.hint, `Could not bind ${keyLabel(key)}.`);
      sound('error');
    }
  }

  /** What every button of the controller does, by the names on the one in use. */
  function padButtons(parent) {
    const list = parent.appendChild(el('div', 'bc-menu-keys'));
    const f = G.input.family ?? 'xbox';
    for (const [button, does] of [['Left stick', 'Walk, steer'], ['Right stick', 'Look round'], [0, 'Jump'], [2, 'Use, talk / reload'], [3, 'Get in, get out'], [1, 'Kick'],
      [7, 'Strike, fire / gas'], [6, 'Aim / brake'], [4, 'Guard'], [5, 'Next weapon, held: all / handbrake'], [10, 'Run / horn'], [11, 'Crouch / look behind'],
      [12, 'Phone'], [13, 'Nearest places, held: other character'], [14, 'Gestures / lights'], [15, 'Next radio station'], [8, 'Camera, held: map'], [9, 'Pause']]) {
      const item = row(list, does, '');
      item.classList.add('bc-menu-key');
      item.append(el('span', '', typeof button === 'number' ? padName(button, f) : button));
    }
  }

  function showBindings(view, edit, parent = view.content, kind = '') {
    const source = readControls();
    const keys = [...new Set([...actions, ...(source instanceof Map ? source.keys() : Object.keys(source))])];
    const binding = (data, key) => data instanceof Map ? data.get(key) : data[key];
    const canBind = edit && typeof G.input?.bind === 'function';
    let hint;
    const controls = new Map();
    const update = () => {
      const data = readControls();
      for (const [key, node] of controls) {
        const text = keyLabel(binding(data, key));
        node.textContent = text;
        node.setAttribute('aria-label', `${label(key)}: ${text}. Rebind`);
      }
    };
    if (kind === 'pad') {
      parent.append(el('h2', '', 'Buttons'));
      padButtons(parent);
      return;
    }
    if (edit) {
      parent.append(el('h2', '', 'Key bindings'));
      hint = note(parent, canBind ? '' : 'Key rebinding is not available.');
      hint.setAttribute('aria-live', 'polite');
      if (canBind) keepBindingNote(hint);
    } else {
      note(parent, 'Menus: Tab or arrow keys to move, Enter to select, Escape to go back. On a controller, use the stick or D-pad, confirm and back. On touch, tap the options.');
      note(parent, 'On foot: the mouse wheel changes the weapon, guard and jump together step aside, a guard raised just before the blow parries. In talks, hold the interact key to skip to the end.');
      if (G.input.pad) {
        parent.append(el('h2', '', 'Gamepad'));
        padButtons(parent);
        parent.append(el('h2', '', 'Keys'));
      }
    }
    if (typeof G.input?.bindings !== 'function' && !canBind) {
      note(parent, 'In-game bindings are not available.');
      return;
    }
    const list = parent.appendChild(el('div', 'bc-menu-keys'));
    for (const key of keys) {
      const item = row(list, key === 'radio' ? 'Radio station' : label(key), '');
      item.classList.add('bc-menu-key');
      const text = keyLabel(binding(source, key));
      if (!canBind || G.input.fixed?.(key)) item.append(el('span', '', text));
      else {
        const control = button(item, text, () => {
          cancelBinding();
          bindCapture = { view, action: key, button: control, text: control.textContent, hint, update };
          control.textContent = 'Press a key…';
          control.setAttribute('aria-label', `${label(key)}: press a key`);
          keepBindingNote(hint, `Press a key for ${label(key)}. Escape cancels.`);
        });
        controls.set(key, control);
      }
    }
    if (canBind) {
      button(parent, 'Restore default keys', () => {
        cancelBinding();
        G.input.restore();
        update();
        keepBindingNote(hint, 'Default keys restored.');
      });
      update();
    }
  }

  function showSettings(view) {
    settingsPage(view, { button, note, sound, save: saveSettings, defaults: DEFAULTS, bindings: (parent, kind) => showBindings(view, true, parent, kind) });
  }

  function changePauseTab(view, tab, moveFocus = false) {
    if (view.busy) return;
    view.tab = tab;
    for (const item of view.nav.children) {
      const current = item.dataset.tab === tab;
      if (current) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
      if (current && moveFocus) focus(item);
    }
    setPage(view, tab, () => {
      switch (tab) {
        case 'Map':
          if (G.map?.open) {
            view.map = G.map;
            view.map.open(view.content);
            view.nav.querySelector('[aria-current]')?.focus({ preventScroll: true });
          } else note(view.content, 'The city map is not available yet.');
          break;
        case 'City Book': showBook(view.content, { button, resume: () => resume(view) }); break;
        case 'Cheats': showCheats(view.content, { button, resume: () => resume(view) }); break;
        case 'Brief': showBriefs(view.content, view); break;
        case 'Stats': showStats(view.content); break;
        case 'Settings': showSettings(view); break;
        case 'Save/Load': showSaves(view, true); break;
        case 'Controls': showBindings(view, false); break;
        case 'Quit to title':
          note(view.content, 'Unsaved progress will be lost.');
          button(view.content, 'Quit to title', () => {
            confirm('Quit to title?', 'Unsaved progress will be lost.', 'Quit', title);
          });
          break;
      }
      button(view.footer, 'Resume', () => resume(view));
      button(view.footer, 'Photo mode', () => {
        resume(view);
        if (!G.photomode.open()) G.ui.help('Not just now.', 2);
      });
      button(view.footer, 'Keys', () => {
        resume(view);
        G.keycard.open();
      });
      button(view.footer, 'Stuck? Back to the street', () => {
        resume(view);
        if (!free()) G.ui?.help?.('No street to set you down on near here.', 3);
      }, { disabled: !mayFree() });
    });
  }

  function pause() {
    if (main?.kind === 'pause') return;
    if (main) remove(main);
    G.pause?.(true);
    const view = overlay('pause', 'Map', 'Paused · Bursa City');
    main = view;
    view.kind = 'pause';
    view.back = () => { if (!view.busy) { sound('back'); resume(view); } };
    view.cleanup = () => exitMap(view);
    view.nav.setAttribute('aria-label', 'Pause sections');
    for (const tab of tabs) button(view.nav, tab, () => changePauseTab(view, tab, true)).dataset.tab = tab;
    changePauseTab(view, 'Map');
    defaultFocus(view);
  }

  function title() {
    if (main?.kind === 'title') { titlePage(main); return; }
    if (main) remove(main);
    G.toTitle?.();
    const view = overlay('title', 'Bursa City', 'Ataevler · Nilüfer · 2024–2026');
    main = view;
    view.kind = 'title';
    titlePage(view);
  }

  function titlePage(view, page = 'Bursa City', restore) {
    if (view.busy) return;
    view.nav.replaceChildren();
    view.back = page === 'Bursa City' ? null : () => { sound('back'); titlePage(view, 'Bursa City', page); };
    setPage(view, page, () => {
      if (page === 'Load') showSaves(view, false);
      else if (page === 'Settings') showSettings(view);
      else {
        const slot = latestSlot(slots());
        const newGame = (roam) => run(view, () => G.newGame({ roam }), () => resume(view), 'Could not start a new game.');
        const begin = (roam) => {
          if (view.busy) return;
          if (slot != null) confirm(roam ? 'Roam the city afresh?' : 'Start a new game?', 'Your saved slots remain. The autosave of now is kept under Load as “Before the last new game”.', roam ? 'Roam Freely' : 'New Game', () => newGame(roam));
          else newGame(roam);
        };
        view.nav.setAttribute('aria-label', 'Main menu');
        // Whoever has played before goes on where he was.
        const go = () => button(view.nav, 'Continue', () => load(view, slot), { disabled: slot == null || typeof G.load !== 'function' });
        if (slot != null) go();
        const off = { disabled: typeof G.newGame !== 'function' };
        button(view.nav, 'Roam Freely', () => begin(true), off).append(el('small', '', 'The whole city, money in your pocket, no story in the way'));
        button(view.nav, 'New Game: the story', () => begin(false), off).append(el('small', '', 'Kerem, Defne and the forged building files'));
        if (slot == null) go();
        button(view.nav, 'Load', () => titlePage(view, 'Load')).dataset.page = 'Load';
        button(view.nav, 'Settings', () => titlePage(view, 'Settings')).dataset.page = 'Settings';
        button(view.nav, 'Credits', credits);
        // In its own words, for whoever does not read the one the game speaks.
        const other = spoken() === 'tr' ? 'en' : 'tr';
        const flag = button(view.nav, { tr: 'Türkçe', en: 'English' }[other], () => {
          G.settings.lang = other;
          saveSettings();
          titlePage(view);
        });
        flag.lang = other;
        flag.dataset.raw = '';
      }
      if (view.back) button(view.footer, 'Back', view.back);
    });
    if (restore) focus([...view.nav.children].find((node) => node.dataset.page === restore));
    else if (page === 'Bursa City') defaultFocus(view);
    else focus(view.panel);
  }

  function credits() {
    const view = overlay('credits', 'Credits');
    view.back = () => { sound('back'); remove(view); };
    button(view.footer, 'Back', view.back);
    note(view.content, 'Loading credits…');
    defaultFocus(view);
    creditFile ??= fetch(new URL('../../data/credits.json', import.meta.url))
      .then((response) => response.ok ? response.json() : null)
      .catch(() => null);
    return creditFile.then((sections) => {
      if (!stack.includes(view)) return;
      view.content.replaceChildren();
      if (!Array.isArray(sections) || !sections.length) { note(view.content, 'No additional credits are listed.'); return; }
      for (const section of sections) {
        if (!section || !Array.isArray(section.items)) continue;
        view.content.append(el('h2', '', section.title ?? 'Credits'));
        for (const item of section.items) {
          if (!item) continue;
          const card = row(view.content, item.name ?? 'Untitled', [item.by, item.licence].filter(Boolean).join(' · '), true);
          if (item.url) {
            try {
              const url = new URL(item.url, document.baseURI);
              if (!['https:', 'http:'].includes(url.protocol)) continue;
              const link = el('a', '', 'Source');
              link.href = url.href;
              link.target = '_blank';
              link.rel = 'noopener noreferrer';
              link.setAttribute('aria-label', `Source for ${item.name ?? 'credit'}`);
              card.append(link);
            } catch { /* The credit is still readable without its link. */ }
          }
        }
      }
    });
  }

  /** `until`: chosen as soon as that is true (the key was let go); `first`: where it stands at the start. */
  function wheel(items, { heading = 'Quick select', until = null, first = -1 } = {}) {
    if (!Array.isArray(items) || !items.some((item) => item != null && !item.disabled)) return Promise.resolve(null);
    return new Promise((resolve) => {
      const view = overlay('radial', heading);
      const dial = el('div', 'bc-menu-wheel');
      const selectedLabel = el('span', 'bc-menu-wheel-label');
      selectedLabel.setAttribute('aria-live', 'polite');
      dial.append(selectedLabel);
      view.content.append(dial);
      let chosen = -1;
      let result = null;
      let buttons;
      const finish = (index) => {
        result = index;
        remove(view);
      };
      const name = (item, index) => typeof item === 'string' || typeof item === 'number' ? String(item)
        : item?.label ?? item?.name ?? item?.title ?? item?.id ?? `Option ${index + 1}`;
      function select(index, moveFocus = false, speak = true) {
        const current = buttons[index];
        if (!current || current.disabled) return;
        if (index !== chosen) {
          buttons[chosen]?.setAttribute('aria-pressed', 'false');
          chosen = index;
          current.setAttribute('aria-pressed', 'true');
          selectedLabel.textContent = name(items[index], index);
          if (speak) sound('move');
        }
        if (moveFocus && current !== document.activeElement) focus(current);
      }
      buttons = Array.from(items, (item, index) => {
        const angle = index * 2 * Math.PI / items.length;
        const radius = 37;
        const option = button(dial, name(item, index), () => finish(index), {
          cls: 'bc-menu-wheel-item', disabled: item == null || !!item.disabled,
        });
        option.style.left = `${50 + radius * Math.sin(angle)}%`;
        option.style.top = `${50 - radius * Math.cos(angle)}%`;
        option.setAttribute('aria-pressed', 'false');
        option.addEventListener('focus', () => select(index));
        return option;
      });
      const aim = (x, y) => {
        const turn = Math.atan2(x, -y) / (2 * Math.PI);
        return (Math.round(turn * buttons.length) + buttons.length) % buttons.length;
      };
      view.wheelAim = (x, y) => select(aim(x, y), true);
      view.wheelMove = (delta) => {
        for (let i = 1; i <= buttons.length; i += 1) {
          const index = (chosen + delta * i + buttons.length) % buttons.length;
          if (!buttons[index].disabled) { select(index, true); break; }
        }
      };
      view.wheelNumber = (index) => { if (buttons[index] && !buttons[index].disabled) buttons[index].click(); };
      dial.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'touch') return;
        const hovered = buttons.indexOf(event.target.closest('button'));
        if (hovered >= 0) { select(hovered, true); return; }
        const box = dial.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width - 0.5;
        const y = (event.clientY - box.top) / box.height - 0.5;
        if (Math.hypot(x, y) > 0.12) select(aim(x, y), true);
      });
      view.back = () => { sound('back'); finish(null); };
      view.cleanup = () => resolve(result);
      button(view.footer, 'Cancel', view.back);
      select(buttons[first] && !buttons[first].disabled ? first : buttons.findIndex((item) => !item.disabled), true, false);
      view.tick = until && (() => { if (until()) finish(chosen); });
    });
  }

  function showFact(view, now) {
    const day = +(G.sky?.date ?? G.state?.date ?? Date.UTC(2024, 4, 11));
    while (facts[nextFact][0] && Date.parse(facts[nextFact][0]) > day) nextFact = (nextFact + 1) % facts.length;
    view.fact.textContent = facts[nextFact][1];
    nextFact = (nextFact + 1) % facts.length;
    view.factAt = now + 5100;
  }

  function loading(progress, line) {
    if (progress == null || progress >= 1) {
      if (loadScreen) remove(loadScreen);
      return;
    }
    const value = Number.isFinite(progress) ? clamp(progress, 0, 1) : 0;
    if (!loadScreen) {
      const view = overlay('loading', 'Loading', 'On the streets of Bursa');
      loadScreen = view;
      view.line = note(view.content, '');
      view.line.setAttribute('role', 'status');
      view.progress = el('progress', 'bc-menu-progress');
      view.progress.max = 1;
      view.progress.setAttribute('aria-label', 'Loading progress');
      view.content.append(view.progress);
      view.content.append(el('p', 'bc-menu-kicker', 'About the quarter'));
      view.fact = note(view.content, '');
      showFact(view, performance.now());
      focus(view.panel);
    }
    const text = line ?? 'Loading the city…';
    if (loadScreen.said !== text) loadScreen.line.textContent = loadScreen.said = text;
    if (loadScreen.progress.value !== value || !loadScreen.progress.hasAttribute('value')) loadScreen.progress.value = value;
  }

  function incident(which, detail) {
    // The street behind the screen goes on; the keys belong to the screen.
    G.incident = true;
    G.input?.unlock?.();
    return new Promise((resolve) => {
      const view = overlay(`incident bc-menu-${which.toLowerCase()}`, which, 'Bursa City');
      note(view.content, detail);
      view.padReady = performance.now() + 350;
      view.cleanup = () => {
        G.incident = false;
        resolve();
      };
      view.back = () => remove(view);
      button(view.footer, 'Continue', view.back);
      sound('lose');
      defaultFocus(view);
    });
  }

  /** A page of somebody else in the frame of the menus: keys, gamepad and fingers work in it as they do here. */
  function sheet(name, heading, kicker, fill, done) {
    const view = overlay(name, heading, kicker);
    view.back = () => { sound('back'); remove(view); };
    view.cleanup = done;
    fill(view.content, button);
    button(view.footer, 'Back', view.back);
    defaultFocus(view);
    return { close: () => remove(view) };
  }

  function close() {
    while (top()) remove(top());
  }

  return {
    title, pause, wheel, loading, credits, close, sheet,
    busted: () => incident('Busted', 'The police have taken you into custody.'),
    wasted: () => incident('Wasted', 'The hospital patches you up. Your things stay with you.'),
  };
}
