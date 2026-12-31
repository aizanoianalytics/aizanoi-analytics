import { G } from '../core/g.js';
import { CITY } from '../world/bounds.js';
import { comfortFrom } from '../core/comfort.js';

const version = 2;
const settingsVersion = 1;
const prefix = 'bursa-city:';
const settingsKey = `${prefix}settings`;
const slotKey = (slot) => `${prefix}save:${slot}`;
/** 0 is the autosave, 9 the autosave as it was before the last new game. */
const slotIds = [0, 1, 2, 3, 4, 5, 6, 9];
const home = { kerem: 'kerem_home', defne: 'defne_office' };
const weather = ['clear', 'fair', 'overcast', 'drizzle', 'rain', 'storm', 'fog', 'snow', 'lodos'];
const quality = ['lowest', 'low', 'medium', 'high', 'ultra'];
const defaults = {
  quality: 'high', shadows: true, scale: 1, fov: 65, sens: 1, invertY: false,
  master: 1, music: 0.7, sfx: 0.9, engine: 0.9, ambience: 0.9, voices: 0.9, radio: 0.7, speaker: 'auto',
  subtitles: true, blood: false, roadline: true, aimhelp: false, touch: 'auto',
  ...comfortFrom(null),
};
export const DEFAULTS = Object.freeze({ ...defaults });
const volumes = ['master', 'music', 'sfx', 'engine', 'ambience', 'voices', 'radio'];
const number = (value, low = 0, high = Number.MAX_SAFE_INTEGER) =>
  Number.isFinite(value) && value >= low && value <= high;
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const key = (value) => typeof value === 'string' && value.length > 0 &&
  !['__proto__', 'prototype', 'constructor'].includes(value);
const ids = (value) => Array.isArray(value) && value.every(key);
// The player is turned back a few metres beyond the edge, not on it.
const position = (value) => number(value?.x, CITY[0] - 20, CITY[2] + 20) && number(value?.z, CITY[1] - 20, CITY[3] + 20);
const cash = (value) => number(value, 0, Number.MAX_SAFE_INTEGER / 100);
const hour = (value) => number(value) && value < 24;
const date = (value) => Number.isSafeInteger(value) && Number.isFinite(new Date(value).getTime());
const scalar = (value) => value === null || typeof value === 'string' ||
  typeof value === 'boolean' || Number.isFinite(value);

function json(value, depth = 0) {
  return scalar(value) || (depth < 24 && (Array.isArray(value)
    ? value.every((item) => json(item, depth + 1))
    : record(value) && Object.entries(value).every(([name, item]) => key(name) && json(item, depth + 1))));
}

// Phones and tablets start modestly. Until somebody chooses a quality, the picture finds its own (gfx/post.js).
function settingsFrom(value) {
  const saved = value?.version === settingsVersion ? value : {};
  const settings = { ...defaults, ...comfortFrom(saved) };
  if (globalThis.matchMedia?.('(pointer: coarse)').matches) settings.quality = 'low';
  Object.defineProperty(settings, 'picked', { writable: true, value: quality.includes(saved.quality) });
  for (const name of ['shadows', 'invertY', 'subtitles', 'blood', 'roadline']) {
    if (typeof saved[name] === 'boolean') settings[name] = saved[name];
  }
  if (typeof saved.aimhelp === 'boolean') settings.aimhelp = saved.aimhelp;
  for (const name of volumes) if (number(saved[name], 0, 1)) settings[name] = saved[name];
  if (quality.includes(saved.quality)) settings.quality = saved.quality;
  if (number(saved.scale, 0.25, 3)) settings.scale = saved.scale;
  if (number(saved.fov, 30, 120)) settings.fov = saved.fov;
  if (number(saved.sens, 0.05, 10)) settings.sens = saved.sens;
  if (['auto', 'phone', 'full'].includes(saved.speaker)) settings.speaker = saved.speaker;
  if (['auto', 'on', 'off', true, false].includes(saved.touch)) settings.touch = saved.touch;
  const volume = {};
  for (const name of volumes) {
    Object.defineProperty(volume, name, { enumerable: true, get: () => settings[name],
      set: (value) => { if (number(value, 0, 1)) settings[name] = value; } });
  }
  Object.defineProperty(settings, 'volume', { value: volume });
  return settings;
}

function fresh() {
  const chars = {};
  for (const [id, place] of Object.entries(home)) {
    const start = G.places?.[place];
    const { x, z } = position(start) ? start : { x: 0, z: 0 };
    const heading = Number.isFinite(start?.heading) ? start.heading : 0;
    chars[id] = { x, z, heading, money: id === 'kerem' ? 5000 : 16000, health: 100, armor: 0,
      weapons: { fists: { ammo: 0 } }, outfit: 'default' };
  }
  // The first scene waits for Kerem by the front door. He comes home along the pavement: the first picture shows the street,
  // his house and the way to the door instead of a wall.
  if (chars.kerem.x) Object.assign(chars.kerem, { x: chars.kerem.x + 21.9, z: chars.kerem.z + 1.5, heading: -0.62 });
  return {
    version, date: Date.UTC(2024, 4, 11), hour: 17.2, weather: 'fair', playtime: 0,
    char: 'kerem', chars, done: [], chapter: 1, unlocked: ['kerem'],
    flags: {}, stats: { moneyEarned: 0, moneySpent: 0 }, owned: [], safehouses: [], garage: [],
    bank: { kerem: 0, defne: 0 }, collected: {}, jobs: {}, achievements: {}, phone: {}, waypoint: null,
  };
}

function validChar(char) {
  return record(char) && position(char) && Number.isFinite(char.heading) && cash(char.money) &&
    number(char.health, 0, 100) && number(char.armor, 0, 100) && key(char.outfit) &&
    record(char.weapons) && Object.values(char.weapons).every((weapon) =>
      record(weapon) && (weapon.ammo == null || (Number.isSafeInteger(weapon.ammo) && weapon.ammo >= 0)));
}

function validStats(stats) {
  return record(stats) && ['moneyEarned', 'moneySpent'].every((name) =>
    !Object.hasOwn(stats, name) || cash(stats[name])) &&
    ['jobMedals', 'collectionCounts'].every((name) => !Object.hasOwn(stats, name) ||
      (record(stats[name]) && Object.values(stats[name]).every((value) => Number.isSafeInteger(value) && value >= 0)));
}

function valid(state) {
  return record(state) && state.version === version && typeof state.char === 'string' && Object.hasOwn(home, state.char) &&
    record(state.chars) && Object.keys(home).every((id) => validChar(state.chars[id])) &&
    date(state.date) && hour(state.hour) && weather.includes(state.weather) && number(state.playtime) &&
    Number.isSafeInteger(state.chapter) && state.chapter >= 1 && ids(state.done) && ids(state.unlocked) &&
    ids(state.owned) && ids(state.safehouses) && Array.isArray(state.garage) &&
    state.garage.every((entry) => key(entry) || record(entry)) &&
    record(state.bank) && Object.keys(home).every((id) => cash(state.bank[id])) &&
    ['flags', 'collected', 'jobs', 'achievements', 'phone'].every((name) => record(state[name])) && validStats(state.stats) &&
    Object.values(state.achievements).every((earned) => typeof earned === 'boolean') &&
    (state.waypoint === null || (record(state.waypoint) && position(state.waypoint))) && json(state);
}

function read(name) {
  try {
    return JSON.parse(globalThis.localStorage.getItem(name));
  } catch {
    return null;
  }
}

function storageError(error, what) {
  const full = error?.name === 'QuotaExceededError' || error?.name === 'NS_ERROR_DOM_QUOTA_REACHED';
  G.ui?.notify?.(full ? `Could not save ${what}: browser storage is full.` : `Could not save ${what}.`,
    { title: 'Save failed', seconds: 4 });
}

function readSlot(slot) {
  if (!slotIds.includes(slot)) return null;
  const value = read(slotKey(slot));
  return valid(value) ? value : null;
}

const cents = (amount) => Math.round(amount * 100 + Number.EPSILON * amount * 100);
const wallet = () => G.state?.chars?.[G.state.char];

function changeMoney(amount, reason, debit) {
  const char = wallet();
  if (!Number.isFinite(amount) || !cash(Math.abs(amount)) || (debit && amount < 0) || !char) return false;
  const delta = cents(Math.abs(amount)) * (debit || amount < 0 ? -1 : 1);
  const balance = cents(char.money) + delta;
  if (!Number.isSafeInteger(balance) || balance < 0) return false;
  if (!delta) return true;
  char.money = balance / 100;
  const stat = debit ? 'moneySpent' : 'moneyEarned';
  const stats = G.state.stats;
  if (reason !== 'Bank deposit' && reason !== 'Bank withdrawal') {
    const total = (cash(stats[stat]) ? cents(stats[stat]) : 0) + (debit ? -delta : delta);
    stats[stat] = Math.max(0, Math.min(total, Number.MAX_SAFE_INTEGER)) / 100;
  }
  G.emit('money', { amount: delta / 100, balance: balance / 100, reason });
  return true;
}

/** The vehicle last driven, if it is still about and anybody's to keep: it stands there again after loading. */
function rideOf(player) {
  const v = player?.ride;
  if (!v?.pos || v.gone || v.wrecked || v.mission || v.police || v.taxi || v.burning || (v.driver && v.driver !== player) ||
    G.activities?.run?.cars?.has?.(v) || Math.hypot(v.pos.x - player.pos.x, v.pos.z - player.pos.z) > 150) return null;
  const ride = {
    id: v.id, plate: String(v.plate ?? ''), color: typeof v.color === 'string' ? v.color : null,
    livery: Number.isFinite(v.livery) ? v.livery : null, upgrades: { ...v.upgrades }, radio: v.radioStation ?? null, seated: player.vehicle === v && player.seat === 0,
    owned: !!v.owned, stolen: !!v.stolen,
  };
  for (const [name, value] of Object.entries({ x: v.pos.x, y: v.pos.y, z: v.pos.z, heading: v.heading, health: v.health, fuelLitres: v.fuelLitres })) {
    if (!Number.isFinite(value)) return null;
    ride[name] = Math.round(value * 1000) / 1000;
  }
  return position(ride) ? ride : null;
}

export function installState() {
  let lastSavedAt = G.time;
  G.settings = settingsFrom(read(settingsKey));
  G.saveSettings = () => {
    let ok = false;
    try {
      const settings = settingsFrom({ ...G.settings, version: settingsVersion });
      globalThis.localStorage.setItem(settingsKey, JSON.stringify({ ...settings, quality: G.settings.picked ? settings.quality : undefined, version: settingsVersion }));
      ok = true;
    } catch (error) {
      storageError(error, 'settings');
    }
    G.emit('settings', G.settings);
    return ok;
  };
  G.econ = {
    get balance() { return wallet()?.money ?? 0; },
    add(amount, reason) { return changeMoney(amount, reason, false); },
    spend(amount, reason) { return changeMoney(amount, reason, true); },
  };

  function apply(state) {
    G.missions?.cancel?.();
    G.activities?.cancel?.();
    G.state = state;
    lastSavedAt = G.time;
    G.sky?.setTime?.(state.hour, new Date(state.date));
    G.sky?.setWeather?.(state.weather, true);
    const player = G.player;
    if (player && (player.id == null || player.id === state.char)) {
      const char = state.chars[state.char];
      if (player.vehicle) player.exit?.();
      player.teleport?.(char.x, char.z, char.heading);
      player.health = char.health;
      player.armor = char.armor;
      player.outfit?.(char.outfit);
      const haircut = state.flags?.shopsByChar?.[state.char]?.haircut;
      if (haircut) player.setHaircut?.(haircut);
    }
    return state;
  }

  /** `roam`: both people and some money at once, a fine morning, and nobody waiting at the door. The story stays where it is. */
  G.newGame = ({ roam = false } = {}) => {
    const start = fresh();
    try {
      const old = globalThis.localStorage.getItem(slotKey(0));
      if (old) globalThis.localStorage.setItem(slotKey(9), old);
    } catch { /* No room for a second one: the new game matters more. */ }
    if (roam) {
      Object.assign(start, { hour: 9.5, weather: 'clear', unlocked: ['kerem', 'defne'], flags: { roam: true } });
      start.chars.kerem.money = 15000;
      start.chars.defne.money = 20000;
    }
    const state = apply(start);
    G.emit('newGame', { state });
    return state;
  };
  G.save = (slot = 0) => {
    if (!slotIds.includes(slot) || !G.state) return false;
    try {
      const state = G.state;
      const elapsed = number(G.time) && number(lastSavedAt) ? Math.max(0, G.time - lastSavedAt) : 0;
      const player = G.player;
      const char = { ...state.chars[state.char] };
      const skyDate = G.sky?.date;
      const time = skyDate instanceof Date ? skyDate.getTime() : skyDate;
      if (player && (player.id == null || player.id === state.char)) {
        if (position(player.pos)) ({ x: char.x, y: char.y, z: char.z } = player.pos);
        if (Number.isFinite(player.heading)) char.heading = player.heading;
        for (const name of ['health', 'armor']) if (number(player[name], 0, 100)) char[name] = player[name];
      }
      // What a mission under way has paid so far is only settled when it is passed.
      const { money } = char;
      char.money = Math.max(0, cents(money) - cents(G.missions?.unsettled ?? 0) + cents(G.activities?.run?.staked ?? 0)) / 100;
      const ride = rideOf(player);
      const snapshot = {
        ...state, savedAt: Date.now(), chars: { ...state.chars, [state.char]: char },
        playtime: state.playtime + elapsed,
        date: date(time) ? time : state.date,
        hour: hour(G.sky?.hour) ? G.sky.hour : state.hour,
        weather: weather.includes(G.sky?.weather) ? G.sky.weather : state.weather,
        ...(ride || state.ride ? { ride } : {}),
      };
      if (!valid(snapshot)) throw new TypeError('Invalid saved game');
      globalThis.localStorage.setItem(slotKey(slot), JSON.stringify(snapshot));
      Object.assign(state, { date: snapshot.date, hour: snapshot.hour, weather: snapshot.weather, playtime: snapshot.playtime });
      Object.assign(state.chars[state.char], char, { money });
      lastSavedAt = G.time;
      G.emit('saved', { slot });
      return true;
    } catch (error) {
      storageError(error, 'the game');
      return false;
    }
  };
  G.load = (slot) => {
    const state = readSlot(slot);
    if (!state) return false;
    apply(state);
    G.emit('load', { slot, state });
    return true;
  };
  G.readSlot = readSlot;
  /** A game from a file. False when it is not one, or there is no room. */
  G.putSlot = (slot, state) => {
    if (!slotIds.includes(slot) || !valid(state)) return false;
    try {
      globalThis.localStorage.setItem(slotKey(slot), JSON.stringify(state));
      return true;
    } catch (error) {
      storageError(error, 'the game');
      return false;
    }
  };
  G.slots = () => slotIds.map((slot) => {
    const state = readSlot(slot);
    if (!state) return null;
    const { savedAt, date, hour, char, chapter, playtime, done } = state;
    return { slot, savedAt, date, hour, char, chapter, playtime, money: state.chars[char].money, done: done.length };
  });
  G.state = fresh();
  return G.state;
}
