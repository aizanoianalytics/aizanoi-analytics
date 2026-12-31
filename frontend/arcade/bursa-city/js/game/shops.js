import { G, clamp, money } from '../core/g.js';
import { OWN } from '../data/shops.js';

const DAY = 86400000;
const WEEK = 7 * DAY;
// Effective dates and prices: r7 §1 (counter goods) and r5 §7 (fuel).
const simit = [['2024-01-01', 12.50], ['2024-08-19', 15], ['2025-06-16', 20]];
const bread = [['2024-01-01', 10, 250], ['2024-05-15', 10, 200], ['2025-01-07', 15, 240],
  ['2025-08-01', 15, 200], ['2026-04-01', 17.50, 200]];
const tea = [['2024-05-11', 10], ['2026-02-03', 15], ['2026-06-04', 20], ['2026-07-02', 22.50]];
const pumps = [
  ['2024-05-11', 42.65, 41.30, 21.80],
  ['2024-07-31', 45.10, 45.92, 23.15],
  ['2024-12-06', 42.77, 43.94, 25.29], ['2024-12-14', 43.76, 43.99, 25.59],
  ['2024-12-22', 43.80, 44.61, 25.59], ['2025-07-13', 51.96, 54.32, 25.37],
  ['2025-07-15', 52.05, 54.42, 25.46], ['2025-07-31', 52.14, 54.52, 25.97],
  ['2026-04-01', 61.50, 64.20, 33.40], ['2026-07-01', 66.80, 71.40, 38.20],
  ['2026-12-09', 73.80, 86.80, 45.90], ['2026-12-12', 75.90, 86.78, 47.39],
  ['2026-12-23', 78.40, 90.19, 47.39],
];
const weekdays = [1, 2, 3, 4, 5];
const marketDays = [1, 2, 3, 4, 5, 6];
const barberDays = [0, 2, 3, 4, 5, 6];
const shops = {
  grocer: { name: 'Chestnut Corner Grocer', kind: 'grocer', hours: [7, 22] },
  bakery: { name: 'First Light Bakery', kind: 'bakery', hours: [6, 20] },
  barber: { name: 'Blue Chair Barber', kind: 'barber', hours: [9, 20], days: barberDays, off: 'Closed Mondays' },
  clothes: { name: 'Elm Street Clothing', kind: 'clothes', hours: [10, 20] },
  phoneshop: { name: 'Signal Corner', kind: 'phone', hours: [9, 21] },
  weapons: { name: 'Pine Ridge Outdoor Supplies', kind: 'hunting', hours: [9, 23] },
  garage: { name: 'Zafer’s Garage', kind: 'garage', hours: [8, 19], days: marketDays, off: 'Closed Sundays', radius: 12 },
  fuel: { name: 'Crossroads Fuel', kind: 'fuel', radius: 14 },
  fuel_north: { name: 'North Gate Fuel', kind: 'fuel', radius: 14 },
  fuel_karaman: { name: 'İzmir Yolu East Fuel', kind: 'fuel', radius: 14 },
  fuel_sogukkuyu: { name: 'Soğukkuyu Fuel', kind: 'fuel', radius: 14 },
  fuel_cali_road: { name: 'Çalı Road Fuel', kind: 'fuel', radius: 14 },
  fuel_ucevler: { name: 'Üçevler Fuel', kind: 'fuel', radius: 14 },
  fuel_izmir_west: { name: 'İzmir Yolu West Fuel', kind: 'fuel', radius: 14 },
  fuel_sanayi: { name: 'Küçük Sanayi Fuel', kind: 'fuel', radius: 14 },
  cali_grocer: { name: 'Village Square Grocer', kind: 'grocer', hours: [7, 22] },
  cali_bakery: { name: 'Stone Oven Bakery', kind: 'bakery', hours: [5, 20] },
  cali_tea: { name: 'Çınaraltı Coffeehouse', kind: 'tea', hours: [6, 24] },
  cali_barber: { name: 'Köşe Barber', kind: 'barber', hours: [9, 20], days: barberDays, off: 'Closed Mondays' },
  cali_garage: { name: 'Çalı Auto Service', kind: 'garage', hours: [8, 19], days: marketDays, off: 'Closed Sundays', radius: 12 },
  yaylacik_tea: { name: 'Yaylacık Coffeehouse', kind: 'tea', hours: [6, 24] },
  ucevler_bakery: { name: 'Three Houses Bakery', kind: 'bakery', hours: [6, 20] },
  karaman_garage: { name: 'Karaman Tyre & Service', kind: 'garage', hours: [8, 19], days: marketDays, off: 'Closed Sundays', radius: 12 },
  konak_garage: { name: 'Beşevler Road Auto Service', kind: 'garage', hours: [8, 19], days: marketDays, off: 'Closed Sundays', radius: 12 },
  karaman_bakery: { name: 'Karaman Corner Bakery', kind: 'bakery', hours: [6, 20] },
  odunluk_clothes: { name: 'Odunluk Avenue Outfitters', kind: 'clothes', hours: [10, 21] },
  fsm_clothes: { name: 'Boulevard Tailor & Wear', kind: 'clothes', hours: [10, 21] },
  hurriyet_tea: { name: 'Plane Tree Tea Garden', kind: 'tea', hours: [7, 23] },
  ihsaniye_kebab: { name: 'İhsaniye Ocakbaşı', kind: 'kebab', hours: [11, 23] },
  teahouse: { name: 'Copper Kettle Teahouse', kind: 'tea', hours: [6, 23] },
  bank: { name: 'Plane Tree Bank', kind: 'bank', hours: [9, 17.5], days: weekdays, off: 'Weekdays' },
  estate: { name: 'Elm Court Property Office', kind: 'estate', hours: [9, 18], days: marketDays,
    off: 'Closed Sundays', fallback: 'defne_office' },
};

const properties = [
  { id: 'flat_ata', name: 'Linden Court flat', placeId: 'kerem_home', price: 1100000 },
  { id: 'flat_bes', name: 'Station View flat', placeId: 'station_bes', price: 1450000, rent: 3250 },
  { id: 'flat_park', name: 'Parkside Garden flat', placeId: 'park', price: 1590000, rent: 3625 },
  { id: 'flat_fsm', name: 'Boulevard studio', placeId: 'fsm', price: 1690000, rent: 4000 },
  { id: 'flat_karaman', name: 'Karaman back-street flat', placeId: 'kerem_safehouse_east', price: 1350000 },
  { id: 'flat_odunluk', name: 'Odunluk avenue flat', placeId: 'defne_safehouse_east', price: 2100000 },
  { id: 'flat_cali', name: 'Çalı village flat', placeId: 'cali_safehouse', price: 980000 },
  { id: 'flat_ucevler', name: 'Üçevler back-street flat', placeId: 'ucevler_safehouse', price: 1240000, rent: 2750 },
  { id: 'bay_industry', name: 'Foundry Lane garage bay', placeId: 'industry', price: 212500, bay: true },
  { id: 'bay_station', name: 'Station Road garage bay', placeId: 'station_ata', price: 275000, bay: true },
];
/** The weapon counter, in lira. A new game starts with 5,000. */
export const GOODS = { bat: 450, pistol: 2600, rounds: 240 };
const BANGERS = 180;
const WASH = 120;
const fuelNames = { petrol: '95-octane petrol', diesel: 'Diesel', lpg: 'LPG' };
const dieselModels = new Set(['transa', 'minibus', 'citybus', 'kamyon', 'ambulans', 'tractor', 'dobla', 'lineo', 'fluans', 'duster', 'estate', 'merzes', 'w123']);
const noFuel = new Set(['bicycle']);
const noConversion = new Set(['scooter', 'courier', 'motor']);
const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'up', ArrowRight: 'down', Enter: 'ok', Escape: 'cancel' };
const directions = { up: -1, down: 1, left: -1, right: 1 };
const accents = {
  grocer: '#9dcc98', bakery: '#ffd285', barber: '#9ecfff', clothes: '#d5bcff', phone: '#91dfda',
  hunting: '#c4cb9a', garage: '#ffba86', fuel: '#ffcb74', tea: '#efa28a', kebab: '#e6835c', bank: '#a0dabc',
  estate: '#ddbf96', safehouse: '#ddbf96',
};

const day = () => new Date(G.sky?.date ?? G.state?.date ?? Date.UTC(2024, 4, 11));
const clock = () => G.sky?.hour ?? G.state?.hour ?? 12;
const round = (value) => Math.round(value * 100) / 100;
const chars = () => G.state?.char ?? G.player?.id;
const owned = (id) => !!G.state?.owned?.includes(id);
const entry = (steps) => steps.findLast(([date]) => +day() >= Date.parse(date));
const priceAt = (steps) => (entry(steps) ?? steps[0])[1];
const priceOfSimit = () => priceAt(simit);
const fuelPrices = () => {
  const [, petrol, diesel, lpg] = entry(pumps) ?? [];
  return { petrol, diesel, lpg };
};
// Untracked retail items are prices at these fictional shops, not published Bursa tariffs.
function retail(early, middle, late) {
  return priceAt([['2024-05-11', early], ['2025-01-01', middle], ['2026-01-01', late]]);
}
const at = (id) => G.places?.[id];
const distance = (a, b) => a && b ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;
const driveUp = (shop) => shop.bay || ['fuel', 'garage'].includes(shop.kind);
const hhmm = (hour) => `${String(Math.floor(hour)).padStart(2, '0')}:${hour % 1 ? '30' : '00'}`;

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function installStyle() {
  const href = new URL('../../css/shops.css', import.meta.url).href;
  if ([...document.querySelectorAll('link[rel="stylesheet"]')].some((link) => link.href === href)) return;
  const link = el('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.append(link);
}

export class Shops {
  constructor() {
    G.shops?.destroy?.();
    G.shops = this;
    this.list = shops;
    this.active = null;
    const system = this;
    G.property = {
      get list() { return properties.map((item) => system.property(item.id)); },
      get: (id) => this.property(id),
      buy: (id) => this.buyProperty(id),
    };
    this.off = G.on('enterVehicle', ({ vehicle } = {}) => this.restoreVehicle(vehicle));
  }

  property(id) {
    const item = properties.find((entry) => entry.id === id);
    if (!item) return null;
    const location = at(item.id) ?? at(item.placeId);
    return { ...item, owned: owned(id), location, brief: item.rent
      ? `${money(item.rent)} rental income per game week` : item.bay ? 'Private garage bay and save point' : 'Flat deposit with a private save point' };
  }

  counter(id) {
    if (Object.hasOwn(shops, id)) {
      const shop = shops[id];
      return { ...shop, id, point: at(id) ?? at(shop.fallback) };
    }
    const item = this.property(id);
    if (!item || item.rent || !item.owned) return null;
    return { id, name: item.name, kind: 'safehouse', point: item.location, bay: item.bay, radius: item.bay ? 9 : 5 };
  }

  isOpen(shop) {
    if (typeof shop === 'string') shop = this.counter(shop);
    if (!shop) return false;
    if (G.heist?.shut(shop.id) && !G.heist.run) return false;
    if (!shop.hours) return true;
    return (!shop.days || shop.days.includes(day().getUTCDay())) &&
      clock() >= shop.hours[0] && clock() < shop.hours[1];
  }

  hours(shop) {
    if (!shop.hours) return 'Open 24 hours';
    return `${shop.hours.map(hhmm).join('–')}${shop.off ? ` · ${shop.off}` : ' daily'}`;
  }

  closest() {
    let best = Infinity;
    let result = null;
    for (const id of [...Object.keys(shops), ...(G.state?.safehouses ?? [])]) {
      // Most are at the other end of town: those cost no more than a look at the map.
      const known = Object.hasOwn(shops, id) && shops[id];
      if (known && distance(at(id) ?? at(known.fallback), G.player?.pos) > (known.radius ?? 5)) continue;
      const shop = this.counter(id);
      if (!shop) continue;
      if (G.player?.vehicle && !driveUp(shop)) continue;
      const dist = distance(shop.point, G.player?.pos);
      if (dist <= (shop.radius ?? 5) && dist < best) {
        best = dist;
        result = shop;
      }
    }
    return result;
  }

  busy() {
    return G.paused || G.incident || (G.mode && G.mode !== 'play') || G.missions?.active || G.activities?.active || G.phone?.shown ||
      G.player?.health <= 0 || G.police?.booking;
  }

  update(dt = 0) {
    const char = chars();
    if (G.state && char) {
      const now = Math.floor(+day() / DAY);
      if (this.incomeChar !== char || this.incomeState !== G.state || this.incomeDay !== now) {
        this.incomeDay = now;
        this.incomeState = G.state;
        this.incomeChar = char;
        this.collectRent();
      }
    }
    if (this.active) {
      const session = this.active;
      if (this.busy() || char !== session.char || session.state !== G.state ||
        distance(this.counter(session.id)?.point, G.player?.pos) > (session.radius ?? 5)) {
        this.close();
        return;
      }
      const open = this.isOpen(session);
      const date = Math.floor(+day() / DAY);
      if (session.open !== open || session.date !== date) this.render();
      if (this.keyHandled) { this.keyHandled = false; return; }
      for (const action of ['cancel', 'ok', 'up', 'down', 'left', 'right']) {
        if (G.input?.hit?.(action)) { this.drive(action); break; }
      }
      return;
    }
    // Somebody in the street has something to say first.
    if (this.busy() || G.encounters?.hint || G.dares?.on || G.business?.hint || G.heist?.run) return;
    if (G.leisure?.close) {
      if (this.hintId) G.ui?.help?.('', 0);
      return void (this.hintId = null);
    }
    this.hintIn = Math.max(0, (this.hintIn ?? 0) - dt);
    const shop = this.closest();
    if (!shop) { this.hintId = null; return; }
    if (this.hintId !== shop.id || this.hintIn === 0) {
      this.hintId = shop.id;
      this.hintIn = 1.5;
      const paint = shop.kind === 'garage' && G.carlife?.sprayText();
      const statusTag = paint ? `: ${paint}` : this.isOpen(shop) ? '' : shop.kind === 'bank' ? ' (24h ATM)' : ' (closed)';
      G.ui?.help?.(`Interact: ${shop.name}${statusTag}`, 1.6);
    }
    if (G.input?.hit?.('interact')) { G.input?.eat?.('interact'); this.open(shop.id); }
  }

  open(id) {
    if (this.active?.id === id) return true;
    const shop = this.counter(id);
    if (this.active || this.busy() || !shop?.point || !G.ui?.layer || !G.state ||
      distance(shop.point, G.player?.pos) > (shop.radius ?? 5)) return false;
    if (G.player?.vehicle && !driveUp(shop)) return false;
    if (Math.abs(G.player?.vehicle?.speed ?? 0) > 1) return this.warn('Stop the vehicle first.');
    installStyle();
    this.previousFocus = document.activeElement;
    this.active = { ...shop, char: chars(), state: G.state, amount: 500 };
    if (!G.player?.vehicle && shop.kind !== 'tea') G.audio?.play?.('house_door_open', { volume: 0.5 });
    this.layer = G.ui.layer('bc-shops-layer');
    this.panel = el('section', 'bc-shops');
    this.panel.setAttribute('role', 'dialog');
    this.panel.setAttribute('aria-modal', 'true');
    this.panel.setAttribute('aria-label', shop.name);
    this.panel.style.setProperty('--shop-accent', accents[shop.kind]);
    this.panel.tabIndex = -1;
    this.layer.append(this.panel);
    this.cursor = 0;
    this.keyHandled = false;
    this.player = G.player;
    this.player?.control?.(false);
    G.input?.unlock?.();
    this.keyListener = (event) => {
      const action = event.key === 'Tab' ? (event.shiftKey ? 'up' : 'down') : keys[event.key];
      if (!action || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.keyHandled = true;
      if (!event.repeat || directions[action]) this.drive(action);
    };
    window.addEventListener('keydown', this.keyListener, true);
    this.render();
    this.panel.focus({ preventScroll: true });
    G.audio?.ui?.('click');
    return true;
  }

  close() {
    if (!this.active) return;
    this.active = null;
    window.removeEventListener('keydown', this.keyListener, true);
    this.layer.remove();
    this.layer = this.panel = null;
    if (this.player === G.player && (!G.mode || G.mode === 'play') && !G.missions?.active && !G.activities?.active) {
      this.player?.control?.(true);
    }
    this.player = null;
    if (this.previousFocus?.isConnected) this.previousFocus.focus({ preventScroll: true });
    this.previousFocus = null;
    G.audio?.ui?.('back');
  }

  destroy() {
    this.close();
    this.off();
    if (G.shops === this) {
      delete G.shops;
      delete G.property;
    }
  }

  flags() { return G.state.flags ??= {}; }

  charFlags() {
    const all = this.flags().shopsByChar ??= {};
    return all[chars()] ??= {};
  }

  warn(text) {
    if (this.active && this.feedback) this.feedback.textContent = text;
    else G.ui?.notify?.(text, { title: 'Town services', seconds: 3 });
    G.audio?.ui?.('error');
    return false;
  }

  purchase(price, reason, apply, reply = `${reason} purchased.`) {
    if (this.active && G.business?.free(this.active.kind, reason)) price = 0;
    if (!G.econ?.spend?.(price, reason)) return this.warn(`You need ${money(price)} in cash.`);
    apply?.();
    G.audio?.ui?.('cash');
    return reply;
  }

  buyProperty(id) {
    const item = this.property(id);
    if (!item?.location || !G.state || !chars()) return this.warn('This property is not available.');
    if (item.owned) return this.warn('This listing is already secured.');
    if (this.active?.kind === 'estate' && !this.isOpen(this.active)) return this.warn('The property office is closed.');
    const message = this.purchase(item.price, item.name, () => {
      (G.state.owned ??= []).push(id);
      if (item.rent) {
        const rentals = this.flags().shopRentals ??= {};
        rentals[id] = { char: chars(), paidThrough: Math.floor(+day() / DAY) * DAY };
      } else {
        (G.state.safehouses ??= []).push(id);
        if (item.bay) (G.state.garage ??= []).push({ id, place: item.placeId });
      }
      G.emit('propertyBought', { id, char: chars(), price: item.price });
    }, item.rent ? 'Deposit paid. Rental income is paid weekly.' :
      `${item.bay ? 'Purchase complete' : 'Deposit paid'}. Your save point is available.`);
    if (message && !this.active) G.ui?.notify?.(message, { title: item.name, seconds: 3 });
    return message;
  }

  collectRent() {
    if (!G.econ?.add) return;
    const now = +day();
    for (const item of properties) {
      const entry = G.state?.flags?.shopRentals?.[item.id];
      if (!item.rent || !owned(item.id) || !entry || entry.char !== chars()) continue;
      const weeks = Math.floor((now - entry.paidThrough) / WEEK);
      if (!(weeks > 0)) continue;
      if (G.econ.add(item.rent * weeks, `Rent: ${item.name}`) !== false) entry.paidThrough += weeks * WEEK;
    }
  }

  select(index, focus = false) {
    this.rows[this.cursor]?.classList.remove('is-selected');
    this.cursor = (index + this.rows.length) % this.rows.length;
    const row = this.rows[this.cursor];
    row.classList.add('is-selected');
    if (focus) row.focus();
  }

  drive(action) {
    if (action === 'cancel') {
      if (this.active.confirm) { this.active.confirm = null; this.render(); }
      else this.close();
    } else if (action === 'ok') this.rows[this.cursor]?.click();
    else if (directions[action]) {
      this.select(this.cursor + directions[action], true);
      G.audio?.ui?.('move');
    }
  }

  note(text, cls = 'bc-shops-note') { this.body.append(el('p', cls, text)); }

  row(title, detail, price, action, disabled = false) {
    if (typeof price === 'number' && G.business?.free(this.active.kind, title)) price = 'Yours';
    const button = el('button', 'bc-shops-row');
    button.type = 'button';
    const copy = el('span', 'bc-shops-copy');
    copy.append(el('strong', '', title));
    if (detail) copy.append(el('small', '', detail));
    button.append(copy);
    if (price != null) button.append(el('b', 'bc-shops-price', typeof price === 'number' ? money(price) : price));
    button.disabled = disabled;
    if (!disabled) {
      const index = this.rows.push(button) - 1;
      const active = this.active;
      button.addEventListener('focus', () => this.select(index));
      button.addEventListener('click', () => {
        if (this.active !== active || G.state !== active.state || chars() !== active.char) return;
        if (this.busy() || distance(this.counter(active.id)?.point, G.player?.pos) > (active.radius ?? 5)) {
          this.close();
          return;
        }
        this.select(index);
        this.feedback.textContent = '';
        const atm = active.kind === 'bank' && !this.isOpen(active);
        if (title !== 'Leave counter' && !title.startsWith('Start shift:') && !atm && !this.isOpen(active)) {
          this.render('The counter is closed.');
          return;
        }
        const message = action?.();
        if (message !== false && this.active === active) this.render(message);
      });
    }
    this.body.append(button);
  }

  render(message = '') {
    const shop = this.active;
    const refocus = this.panel.contains(document.activeElement);
    const scroll = this.body?.scrollTop ?? 0;
    this.panel.replaceChildren();
    this.rows = [];
    const header = el('header', 'bc-shops-head');
    const title = el('div');
    const status = shop.open = this.isOpen(shop);
    const atm = shop.kind === 'bank' && !status;
    shop.date = Math.floor(+day() / DAY);
    title.append(el('p', 'bc-shops-kicker', `${OWN[shop.id] ? shop.name.toUpperCase() : shop.kind === 'safehouse' ? 'YOUR PROPERTY' : 'LOCAL COUNTER'}${shop.kind === 'safehouse' ? '' : ' / '}${shop.kind === 'safehouse' ? '' : status ? 'OPEN' : atm ? '24-HOUR ATM' : 'CLOSED'}`), el('h2', '', OWN[shop.id]?.[0] ?? shop.name),
      el('p', 'bc-shops-hours', this.hours(shop)));
    const close = el('button', 'bc-shops-close', '×');
    close.type = 'button';
    close.tabIndex = -1;
    close.setAttribute('aria-label', 'Leave counter');
    close.addEventListener('click', () => this.close());
    header.append(title, close);
    const strip = el('div', 'bc-shops-strip');
    strip.append(el('span', '', 'Cash on hand'), el('strong', '', money(G.econ?.balance ?? 0)));
    this.body = el('div', 'bc-shops-body');
    this.feedback = el('p', 'bc-shops-feedback', message);
    this.feedback.setAttribute('role', 'status');
    if (atm) this.bankMenu(true);
    else if (!status) this.note('The counter is closed. Come back during opening hours.');
    else this[`${shop.kind}Menu`]();
    const localJobs = G.activities?.jobsAt?.(shop.fallback ?? shop.id) ?? [];
    for (const job of localJobs) {
      // The baker starts before the shop does.
      if (!status && job.id !== 'bakery') continue;
      this.row(`Start shift: ${job.title}`, job.brief, 'Job', () => {
        this.close();
        G.activities?.start?.(job.id);
        return false;
      });
    }
    this.row(shop.kind === 'safehouse' ? 'Leave' : 'Leave counter', '', null, () => this.close());
    this.panel.append(header, strip, this.body, this.feedback,
      el('p', 'bc-shops-controls', '↑ ↓ / D-pad to browse · Enter / Confirm to choose · Esc / Back to leave'));
    this.body.scrollTop = scroll;
    this.select(Math.min(this.cursor, this.rows.length - 1));
    if (refocus) this.rows[this.cursor].focus({ preventScroll: true });
  }

  food(title, price, heal, stamina) {
    const { health = 0, stamina: breath = 0 } = G.player ?? {};
    const full = (!heal || health >= 100) && (!stamina || breath >= 1);
    this.row(title, `${full ? 'You are full of energy already.' : `Restore ${heal ? `${heal} health` : 'some stamina'}${heal && stamina ? ' and some stamina' : ''}.`}`, price,
      () => this.purchase(price, title, () => {
        const player = G.player;
        if (Number.isFinite(player?.health)) {
          player.health = clamp(player.health + heal, 0, 100);
          const saved = G.state.chars?.[chars()];
          if (saved) saved.health = player.health;
        }
        if (Number.isFinite(player?.stamina)) player.stamina = clamp(player.stamina + stamina, 0, 1);
      }, `${title} served.`), full);
  }

  grocerMenu() {
    this.food('500 ml bottled water', priceAt([['2024-05-11', 5], ['2026-02-03', 10]]), 0, 0.15);
    this.food('Ayran', retail(12, 20, 30), 8, 0.15);
    this.food('Cheese sandwich', retail(45, 65, 95), 30, 0.22);
  }

  bakeryMenu() {
    this.food('Simit', priceOfSimit(), 15, 0.12);
    const [, price, grams] = entry(bread) ?? bread[0];
    this.food(`White loaf · ${grams} g`, price, 18, 0.10);
    this.food('Poğaça', priceAt([['2024-05-11', 20], ['2025-04-09', 25]]), 25, 0.18);
  }

  teaMenu() {
    this.food('Glass of çay', priceAt(tea), 0, 0.18);
    this.food('Simit', priceOfSimit(), 15, 0.12);
    this.food('Toasted cheese sandwich', retail(55, 85, 120), 35, 0.22);
  }

  kebabMenu() {
    this.food('İskender kebab', retail(280, 360, 440), 80, 0.35);
    this.food('Adana dürüm', retail(160, 220, 280), 55, 0.28);
    this.food('Ayran', retail(15, 25, 35), 8, 0.18);
    this.food('Glass of çay', priceAt(tea), 0, 0.18);
  }

  barberMenu() {
    const flags = this.charFlags();
    const [trim, cut] = (entry([['2025-01-01', 500, 550], ['2026-01-22', 600, 700]]) ?? ['', 350, 400]).slice(1);
    for (const [title, price, id] of [['Short trim', trim, 'short'], ['Classic cut', cut, 'classic']]) {
      const current = flags.haircut === id;
      this.row(title, current ? 'Your usual. Ends with a hot towel and tea.' : 'Ends with a hot towel and tea: you leave in full health.', price, () => this.purchase(price, title, () => {
        G.player.health = 100;
        const saved = G.state.chars?.[chars()];
        if (saved) saved.health = 100;
        flags.haircut = id;
        G.player?.setHaircut?.(id);
        G.emit('haircut', { char: chars(), id });
      }, 'Sıhhatler olsun! You feel like new.'), current);
    }
  }

  clothesMenu() {
    const saved = G.state.chars?.[chars()];
    const wear = (id) => {
      if (saved) saved.outfit = id;
      G.player?.outfit?.(id);
    };
    const flags = this.charFlags();
    const wardrobe = flags.wardrobe ??= [];
    const defne = chars() === 'defne';
    for (const [title, price, id] of [['Everyday clothes', 0, 'default'],
      [defne ? 'Green top and jeans' : 'Blue jacket, dark trousers', retail(1100, 1500, 2000), 'sport'], [defne ? 'Petrol blue top and jeans' : 'Brown jacket and jeans', retail(2400, 3250, 4500), 'smart']]) {
      const paid = price === 0 || wardrobe.includes(id);
      const current = (saved?.outfit ?? 'default') === id;
      this.row(title, current ? 'Currently worn.' : paid ? 'Already in your wardrobe.' : 'Buy it once and change here for free.',
        paid ? 'Owned' : price, () => paid ? (wear(id), `Now wearing: ${title}.`) : this.purchase(price, title, () => {
          wardrobe.push(id);
          wear(id);
        }, `Now wearing: ${title}.`), current);
    }
  }

  phoneMenu() {
    const phone = G.state.phone ??= {};
    const customers = phone.shop ??= {};
    const account = customers[chars()] ??= { credit: 0 };
    const topUp = retail(200, 300, 400);
    const charger = retail(250, 350, 500);
    const phoneCase = retail(300, 400, 550);
    this.note(`Mobile data credit: ${money(account.credit)}.`);
    this.row('Mobile data top-up', `Add ${money(topUp)} in credit for prepaid data.`, topUp,
      () => this.purchase(topUp, 'Phone top-up', () => { account.credit = round(account.credit + topUp); }, 'Data credit added.'));
    this.row('USB-C charger', account.charger ? 'Already purchased.' : 'Wall adapter and USB-C cable.', charger,
      () => this.purchase(charger, 'Phone charger', () => { account.charger = true; }), account.charger);
    this.row('Protective case', account.case ? 'Already fitted.' : 'A plain case sized for your phone.', phoneCase,
      () => this.purchase(phoneCase, 'Phone case', () => { account.case = true; }), account.case);
  }

  huntingMenu() {
    const flags = this.charFlags();
    // Something for the street first: no licence, no waiting, within reach of a new game's wallet.
    const armed = G.combat?.weapons ?? {};
    const wanted = () => (G.police?.level ? this.warn('Not while the police are after you.') : true);
    const buy = (price, title, id, rounds, reply) => () => wanted() && this.purchase(price, title, () => {
      G.combat.give(id, rounds);
      G.combat.select(id);
    }, reply);
    this.row('Wooden bat', armed.bat ? 'Already purchased.' : 'Puts most people on the ground in a few blows.', GOODS.bat,
      buy(GOODS.bat, 'Wooden bat', 'bat', 0, 'Bat bought. The mouse wheel or the number keys change what you hold.'), !!armed.bat);
    this.row('Compact pistol', armed.pistol ? 'Already purchased.' : 'With 24 rounds. Pointing it at people brings the police.', GOODS.pistol,
      buy(GOODS.pistol, 'Compact pistol', 'pistol', 24, 'Pistol bought. Hold aim to raise it, attack to fire.'), !!armed.pistol);
    this.row('Pistol rounds · 24', armed.pistol ? `You have ${armed.pistol.ammo ?? 0}.` : 'Pistol required.', GOODS.rounds,
      () => wanted() && this.purchase(GOODS.rounds, 'Pistol rounds', () => G.combat.give('pistol', 24)), !armed.pistol);
    this.row('Bangers · 6', armed.torpil?.ammo ? `You have ${armed.torpil.ammo}.` : 'Light, throw, look innocent. Loud rather than deadly.', BANGERS,
      buy(BANGERS, 'Bangers', 'torpil', 6, 'Bangers bought. Hold attack, look where it should land, let go.'));
    const pending = flags.sportingPermitAt;
    const licensed = Number.isFinite(pending) && +day() >= pending;
    const canSell = licensed && !G.police?.level && !!G.combat?.give;
    this.note(licensed ? 'Sporting shotgun licence on file.' : Number.isFinite(pending)
      ? 'Licence application pending. Check back tomorrow.' : 'The sporting counter checks your licence before any sale.');
    if (!Number.isFinite(pending)) {
      this.row('Apply for sporting licence', 'Licence fee. Cleared by the local office the next game day.', 3000,
        () => G.police?.level ? this.warn('The office won’t clear paperwork while you’re wanted.') :
          this.purchase(3000, 'Sporting licence', () => {
            flags.sportingPermitAt = (Math.floor(+day() / DAY) + 1) * DAY;
          }, 'Application lodged. Check back tomorrow.'));
    }
    const hasShotgun = !!G.combat?.weapons?.shotgun;
    this.row('Basic sporting shotgun', hasShotgun ? 'Already purchased.' : 'Sporting licence required.', 12000,
      () => G.police?.level ? this.warn('No sporting sales while you’re wanted.') : this.purchase(12000, 'Sporting shotgun', () => {
        G.combat.give('shotgun', 0);
        flags.sportingShotgun = true;
      }), !canSell || hasShotgun);
    this.row('Sporting cartridges', 'Licence and shotgun required.', 375, () => G.police?.level
      ? this.warn('No sporting sales while you’re wanted.') : this.purchase(375, 'Sporting cartridges', () => G.combat.give('shotgun', 10)),
      !canSell || !hasShotgun);
  }

  bankMenu(atm = false) {
    const bank = G.state.bank ??= {};
    const char = chars();
    const balance = Number.isFinite(bank[char]) ? bank[char] : 0;
    const cash = G.econ?.balance ?? 0;
    if (atm) this.note('Branch counter is closed — 24-hour ATM is active.');
    this.note(`Current account: ${money(balance)}. Only the active character can move this money.`);
    for (const amount of [500, 2500, 12500, 25000]) {
      this.row(`Select ${money(amount)}`, this.active.amount === amount ? 'Selected transfer amount' : '', null, () => {
        this.active.amount = amount;
      });
    }
    const amount = this.active.amount;
    const deposit = (value) => value > 0 ? this.purchase(value, 'Bank deposit', () => {
      bank[char] = round((bank[char] ?? 0) + value);
    }, `${money(value)} deposited.`) : this.warn('You don’t have cash to deposit.');
    const withdraw = (value) => {
      if (!G.econ?.add || value <= 0 || value > bank[char]) return this.warn('Not enough in the account.');
      if (G.econ.add(value, 'Bank withdrawal') === false) return this.warn('The withdrawal did not go through.');
      bank[char] = round(bank[char] - value);
      G.audio?.ui?.('cash');
      return `${money(value)} withdrawn.`;
    };
    this.row('Deposit', 'Move cash into your account.', amount, () => deposit(amount), cash < amount);
    this.row('Withdraw', 'Move money from your account to cash.', amount, () => withdraw(amount), balance < amount);
    this.row('Deposit all cash', '', cash, () => deposit(G.econ?.balance ?? 0), cash <= 0);
    this.row('Withdraw full balance', '', balance, () => withdraw(bank[char]), balance <= 0);
  }

  serviceVehicle() {
    const vehicle = G.player?.vehicle;
    return vehicle && Math.abs(vehicle.speed ?? 0) <= 1 && !noFuel.has(vehicle.id) && vehicle.health > 0 ? vehicle : null;
  }

  fuelType(vehicle) {
    const spec = vehicle.spec ?? G.vehicles?.spec?.(vehicle.id);
    if (vehicle.fuelType === 'electric' || spec?.engine === 'electric') return 'electric';
    if (vehicle.upgrades?.lpg) return 'lpg';
    if (Object.hasOwn(fuelNames, vehicle.fuelType)) return vehicle.fuelType;
    return dieselModels.has(vehicle.id) ? 'diesel' : 'petrol';
  }

  vehicleRecord(vehicle) {
    if (typeof vehicle.plate !== 'string' || !vehicle.plate) return null;
    const records = this.flags().shopVehicles ??= {};
    const key = `${vehicle.id}:${vehicle.plate}`;
    return records[key] ??= {};
  }

  restoreVehicle(vehicle) {
    if (!vehicle?.plate || !G.state) return;
    const record = G.state.flags?.shopVehicles?.[`${vehicle.id}:${vehicle.plate}`];
    if (!record || (!record.color && !record.upgrades)) return;
    this.setVehicleOptions(vehicle, record);
  }

  setVehicleOptions(vehicle, record) {
    if (record.color) {
      if (typeof vehicle.setColor === 'function') vehicle.setColor(record.color);
      else if (typeof vehicle.color?.set === 'function') vehicle.color.set(record.color);
      else vehicle.color = record.color;
    }
    if (record.upgrades) {
      Object.assign(vehicle.upgrades ??= {}, record.upgrades);
      if (record.upgrades.lpg && this.fuelType(vehicle) !== 'electric') vehicle.fuelType = 'lpg';
      vehicle.setUpgrades?.(vehicle.upgrades);
    }
  }

  tank(vehicle) {
    const capacity = Number.isFinite(vehicle.fuelCapacity) && vehicle.fuelCapacity > 0 ? vehicle.fuelCapacity :
      /minibus|citybus|kamyon|tractor/.test(vehicle.id) ? 90 : noConversion.has(vehicle.id) ? 10 : 50;
    const litres = clamp(Number.isFinite(vehicle.fuelLitres) ? vehicle.fuelLitres :
      Number.isFinite(vehicle.fuel) ? vehicle.fuel * capacity : capacity / 2, 0, capacity);
    return { capacity, litres, space: Math.max(0, Math.floor((capacity - litres) * 100 + 1e-8) / 100) };
  }

  fuelMenu() {
    const dusty = this.serviceVehicle();
    if (dusty) this.row('Car wash', dusty.dirt > 0.08 ? 'Brushes, foam and a rinse.' : 'It shines already.', WASH, () => {
      if (dusty !== this.serviceVehicle()) return this.warn('Keep the vehicle stopped.');
      const done = this.purchase(WASH, 'Car wash');
      if (done === false) return false;
      this.close();
      void G.carlife.washCar(dusty);
      return false;
    }, dusty.dirt <= 0.08);
    const prices = fuelPrices();
    const anchor = entry(pumps)?.[0];
    if (anchor) this.note(`Rate board · ${anchor}`, 'bc-shops-pump');
    this.note(Object.entries(prices).map(([id, price]) => `${fuelNames[id]} ${price == null ? '—' : `${price.toFixed(2)} TL/L`}`)
      .join(' · '), 'bc-shops-pump');
    const vehicle = this.serviceVehicle();
    if (!vehicle) { this.note('Pull in and stop an operable motor vehicle at the service bay.'); return; }
    this.restoreVehicle(vehicle);
    const type = this.fuelType(vehicle);
    if (type === 'electric') { this.chargeMenu(vehicle); return; }
    if (prices[type] == null) { this.note('No posted price for this fuel.'); return; }
    const { litres, capacity, space } = this.tank(vehicle);
    this.note(`${fuelNames[type]} tank: ${litres.toFixed(1)} / ${capacity} L.`);
    for (const [title, amount] of [['Add up to 5 litres', Math.min(5, space)], ['Fill tank', space]]) {
      const cost = round(prices[type] * amount);
      this.row(title, `${amount.toFixed(2)} L of ${fuelNames[type]}`, cost, () => {
        if (vehicle !== this.serviceVehicle()) return this.warn('Keep the vehicle stopped at the pump.');
        const now = this.tank(vehicle);
        if (now.space + 1e-8 < amount || this.fuelType(vehicle) !== type || fuelPrices()[type] !== prices[type]) {
          this.render();
          return this.warn('The quote changed. Select a fuel amount again.');
        }
        return this.purchase(cost, 'Fuel', () => {
          vehicle.fuelLitres = Math.min(now.capacity, now.litres + amount);
          if ('fuel' in vehicle) vehicle.fuel = vehicle.fuelLitres / now.capacity;
          this.restart(vehicle);
          G.emit('refuel', { vehicle, type, litres: amount, price: cost });
        }, `${amount.toFixed(2)} L added.`);
      }, cost <= 0);
    }
  }

  chargeMenu(vehicle) {
    // EVs use the vehicle system's energy store, with capacity expressed in kWh.
    const capacity = vehicle.fuelCapacity;
    if (!Number.isFinite(capacity) || capacity <= 0 || !Number.isFinite(vehicle.fuelLitres)) {
      this.note('This vehicle cannot connect to the charger.');
      return;
    }
    const { litres: energy, space } = this.tank(vehicle);
    this.note(`Battery: ${energy.toFixed(1)} / ${capacity} kWh. Courtesy charging at this station.`);
    const amount = Math.min(10, space);
    this.row('Start charge', `Add ${amount.toFixed(2)} kWh.`, 'Free', () => {
      if (vehicle !== this.serviceVehicle() || this.fuelType(vehicle) !== 'electric') {
        return this.warn('Keep the electric vehicle stopped in the charging bay.');
      }
      const now = this.tank(vehicle);
      const added = Math.min(10, now.space);
      if (!added) return 'Battery full.';
      vehicle.fuelLitres = Math.min(now.capacity, now.litres + added);
      if ('fuel' in vehicle) vehicle.fuel = vehicle.fuelLitres / now.capacity;
      this.restart(vehicle);
      G.emit('charge', { vehicle, kWh: added, price: 0 });
      return `${added.toFixed(2)} kWh added.`;
    }, amount <= 0);
  }

  /** An engine that ran dry starts again under its driver. */
  restart(vehicle) {
    if (vehicle.engine && vehicle.driver === G.player && !vehicle.wrecked) vehicle.engine.on = true;
  }

  garageMenu() {
    const vehicle = this.serviceVehicle();
    if (!vehicle) { this.note('Bring an operable motor vehicle into the bay and come to a stop.'); return; }
    this.restoreVehicle(vehicle);
    const health = Math.ceil(clamp(vehicle.health, 0, 100));
    const repair = Math.max(500, Math.ceil((100 - vehicle.health) * 2) * 25);
    this.note(`Condition: ${health}%. Work is recorded against the vehicle plate.`);
    const service = (price, title, apply) => {
      if (vehicle !== this.serviceVehicle()) return this.warn('Keep the vehicle stopped in the bay.');
      return this.purchase(price, title, () => {
        apply();
        G.emit('vehicleService', { vehicle, service: title });
      }, `${title} complete.`);
    };
    this.row('Repair', 'Restore the car to full condition.', repair,
      () => service(repair, 'Repair', () => vehicle.repair()),
      vehicle.health >= 100 && !vehicle.dents && !vehicle.broken && !vehicle.punctured?.size && !vehicle.glassBroken);
    for (const [title, color] of [['Forest green', '#355f49'], ['Midnight blue', '#273a62'], ['Warm white', '#e7dfc9']]) {
      const current = (G.state.flags?.shopVehicles?.[`${vehicle.id}:${vehicle.plate}`]?.color ?? vehicle.color) === color;
      this.row(`Respray: ${title}`, current ? 'Current colour.' : 'Exterior paint.', 3250, () => service(3250, 'Respray', () => {
        const record = this.vehicleRecord(vehicle) ?? {};
        record.color = color;
        this.setVehicleOptions(vehicle, record);
      }), current);
    }
    for (const [title, id, price, detail] of [
      ['Engine tune', 'engine', 11250, 'Improve acceleration.'], ['Brake upgrade', 'brakes', 6750, 'Improve stopping power.'],
      ['Road tyres', 'tyres', 8000, 'Improve road grip.'], ['LPG conversion', 'lpg', 21250, 'Run on lower-priced LPG.'],
    ]) {
      const installed = !!vehicle.upgrades?.[id];
      const type = this.fuelType(vehicle);
      const incompatible = (id === 'engine' && type === 'electric') ||
        (id === 'lpg' && (type !== 'petrol' || noConversion.has(vehicle.id)));
      this.row(title, installed ? 'Already installed.' : incompatible ? 'Not compatible with this vehicle.' : detail,
        price, () => service(price, title, () => {
          const record = this.vehicleRecord(vehicle) ?? {};
          (record.upgrades ??= {})[id] = true;
          this.setVehicleOptions(vehicle, record);
        }), installed || incompatible);
    }
  }

  estateMenu() {
    const id = this.active.confirm;
    if (id) {
      const item = this.property(id);
      this.note(item.bay ? `Buy ${item.name} for ${money(item.price)}?` : `Put down ${money(item.price)} on ${item.name}?`);
      this.row(item.bay ? 'Confirm purchase' : 'Pay flat deposit', item.brief, item.price, () => {
        const result = this.buyProperty(id);
        if (result) this.active.confirm = null;
        return result;
      });
      this.row('Back to listings', '', null, () => { this.active.confirm = null; });
      return;
    }
    for (const item of G.property.list) {
      this.row(item.name, item.bay || !item.rent ? item.brief : `Flat deposit · ${item.brief}`,
        item.owned ? (item.bay ? 'Owned' : 'Deposit paid') : item.price,
        () => { this.active.confirm = item.id; this.cursor = 0; },
        item.owned || !item.location);
    }
  }

  safehouseMenu() {
    this.note(this.active.bay ? 'Private garage bay. Park a car, retrieve a stored car, or save here at any hour.' : 'You can rest or save here at any hour.');
    if (this.active.bay) {
      const garage = G.state.garage ??= [];
      let bay = garage.find((entry) => entry && typeof entry === 'object' && entry.id === this.active.id);
      if (!bay) {
        bay = { id: this.active.id, place: this.property(this.active.id)?.placeId ?? this.active.id };
        garage.push(bay);
      }
      const vehicle = this.serviceVehicle();
      if (vehicle) {
        const spec = G.vehicles?.spec?.(vehicle.id);
        const label = spec?.name ?? vehicle.id;
        this.row(`Park ${label} in bay`, bay.car ? 'Replaces the vehicle currently stored in this bay.' : 'Stores this vehicle and its paint/upgrades across saves.', null, () => {
          if (vehicle !== this.serviceVehicle()) return this.warn('Keep the vehicle stopped in the bay.');
          const rec = this.vehicleRecord(vehicle);
          bay.car = {
            id: vehicle.id,
            plate: typeof vehicle.plate === 'string' ? vehicle.plate : '',
            color: rec?.color ?? (typeof vehicle.color === 'string' ? vehicle.color : null),
            upgrades: rec?.upgrades ? { ...rec.upgrades } : (vehicle.upgrades ? { ...vehicle.upgrades } : null),
            health: Math.round(clamp(vehicle.health ?? 100, 1, 100)),
            fuelLitres: Number.isFinite(vehicle.fuelLitres) ? round(vehicle.fuelLitres) : null,
          };
          G.player.exit?.();
          vehicle.remove?.();
          G.audio?.ui?.('ok');
          return `${label} parked in the bay.`;
        });
      }
      if (bay.car?.id) {
        const spec = G.vehicles?.spec?.(bay.car.id);
        const label = spec?.name ?? bay.car.id;
        this.row(`Retrieve ${label}`, bay.car.plate ? `Plate ${bay.car.plate}` : 'Stored vehicle.', null, () => {
          if (G.player?.vehicle) return this.warn('Step out of your current vehicle first.');
          const p = this.active.point;
          const road = G.world?.nearestRoad?.(p.x, p.z);
          const at = road && road.d < 35 ? { x: road.x, z: road.z, heading: Math.atan2(road.tx, road.tz) } : { x: p.x, z: p.z, heading: p.heading ?? 0 };
          G.vehicles?.clear?.(at.x, at.z, 5, bay.car.id, at.heading);
          const spawned = G.vehicles?.spawn?.(bay.car.id, {
            x: at.x, z: at.z, heading: at.heading,
            ...(bay.car.color ? { color: bay.car.color } : {}),
            ...(bay.car.plate ? { plate: bay.car.plate } : {}),
            owned: true,
          });
          if (!spawned) return this.warn('Could not bring the vehicle out right now.');
          spawned.owned = true;
          if (Number.isFinite(bay.car.health)) spawned.health = bay.car.health;
          if (Number.isFinite(bay.car.fuelLitres)) {
            spawned.fuelLitres = bay.car.fuelLitres;
            if ('fuel' in spawned && spawned.fuelCapacity) spawned.fuel = spawned.fuelLitres / spawned.fuelCapacity;
          }
          this.setVehicleOptions(spawned, bay.car);
          delete bay.car;
          G.audio?.ui?.('ok');
          G.ui?.notify?.(`${label} is waiting outside the bay.`, { title: this.active.name, seconds: 3 });
          this.close();
          return `${label} retrieved.`;
        });
      }
    }
    if (!this.active.bay) {
      this.row('Sleep (6 hours)', 'Pass six hours and recover full health and stamina.', null, () => {
        G.sky?.pass?.(6);
        const player = G.player;
        if (Number.isFinite(player?.health)) {
          player.health = 100;
          const saved = G.state.chars?.[chars()];
          if (saved) saved.health = 100;
        }
        if (Number.isFinite(player?.stamina)) player.stamina = 1;
        G.audio?.ui?.('ok');
        G.ui?.notify?.('Rested for six hours.', { title: this.active.name, seconds: 3 });
        return 'Rested for six hours.';
      });
    }
    for (const slot of [1, 2, 3]) {
      this.row(`Save in slot ${slot}`, 'Replaces the existing save in this slot.', null, () => {
        if (!G.save) return this.warn('Saving is not available.');
        const result = G.save(slot);
        if (result === false) return this.warn('The save did not go through.');
        G.ui?.notify?.(`Saved in slot ${slot}.`, { title: this.active.name, seconds: 3 });
        this.close();
        return 'Saved.';
      });
    }
  }
}

export function installShops() {
  const system = G.shops ?? new Shops();
  // The one counter that sells something to defend oneself with stands out on the map.
  const { point } = system.counter('weapons');
  if (point) G.map?.blip?.({ x: point.x, z: point.z, category: 'weapons', label: 'Weapons · Pine Ridge' });
  return system;
}

if (!G.shops) G.shops = new Shops();
