/**
 * The player's own songs as the last station of the dial. They come from files he picks, are kept in this browser
 * (IndexedDB) and go nowhere else. One <audio> element plays them through the radio of the car, so that doors, distance and
 * the volume of the radio count as for the others; a whole song is never unpacked into memory.
 *
 * Songs picked by the player as a station of their own are an idea of raphaelaxiom/raphael-drive (MIT, lib/mymusic.ts); the
 * code is our own.
 */
import { G } from '../core/g.js';
import { RADIO } from '../data/radio.js';

const ID = 'own';
const STATION = { id: ID, name: 'Your own tape', freq: 'USB', style: 'The songs you have picked, in any order', dj: '', own: true, idents: [], talk: [], ads: [], news: [] };
/** More would fill the room a browser gives to a page. */
export const MOST = 60;
const SIZE = 40 * 1024 * 1024;

const ask = (request) => new Promise((yes, no) => {
  request.onsuccess = () => yes(request.result);
  request.onerror = () => no(request.error);
});
async function store(mode, work) {
  const open = indexedDB.open('bursa-city-tape', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('songs', { autoIncrement: true });
  const db = await ask(open);
  try {
    return await work(db.transaction('songs', mode).objectStore('songs'));
  } finally {
    db.close();
  }
}
/** 'Artist - 07 Song_name.mp3' -> 'Artist - 07 Song name' */
export const title = (file) => String(file ?? '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_+/g, ' ').trim().slice(0, 70);

export class Tape {
  constructor(audio, out) {
    this.a = audio;
    this.out = out;
    this.keys = [];
    this.order = [];
    this.now = '';
    this.wrong = 0;
    void store('readonly', (s) => ask(s.getAllKeys())).then((keys) => this.set(keys), () => {});
  }
  get count() {
    return this.keys.length;
  }
  /** Is this station his? */
  is(index) {
    return !!RADIO[index]?.own;
  }
  set(keys) {
    this.keys = [...keys];
    this.order = [];
    const at = RADIO.indexOf(STATION);
    if (keys.length && at < 0) RADIO.push(STATION);
    else if (!keys.length && at >= 0) {
      this.stop();
      RADIO.splice(at, 1);
    }
  }
  /** Files he picked: how many of them were taken. */
  async add(files) {
    const list = [...files].filter((f) => (/^audio\//.test(f.type) || /\.(mp3|m4a|aac|ogg|opus|flac|wav)$/i.test(f.name)) && f.size < SIZE).slice(0, Math.max(0, MOST - this.count));
    let n = 0;
    for (const f of list) {
      try {
        // As plain bytes: a file on a stick may be gone tomorrow.
        const data = await f.arrayBuffer();
        await store('readwrite', (s) => ask(s.add({ name: title(f.name), type: f.type || 'audio/mpeg', data })));
        n++;
      } catch {
        break;
      }
    }
    this.set(await store('readonly', (s) => ask(s.getAllKeys())).catch(() => this.keys));
    return n;
  }
  async clear() {
    await store('readwrite', (s) => ask(s.clear())).catch(() => {});
    this.set([]);
  }

  // ---- playing ------------------------------------------------------------------------------------------------------
  element() {
    if (this.el) return this.el;
    const el = (this.el = new Audio());
    el.preload = 'auto';
    el.addEventListener('ended', () => this.next());
    el.addEventListener('error', () => el.src && this.on && ++this.wrong < 5 && this.next());
    el.addEventListener('playing', () => (this.wrong = 0));
    this.level = this.a.node(0.85);
    this.a.ctx.createMediaElementSource(el).connect(this.level).connect(this.out);
    return el;
  }
  async next() {
    const el = this.element();
    if (!this.order.length) this.order = this.keys.map((k) => [Math.random(), k]).sort((a, b) => a[0] - b[0]).map(([, k]) => k);
    const key = this.order.pop();
    const turn = (this.turn = (this.turn ?? 0) + 1);
    const song = key === undefined ? null : await store('readonly', (s) => ask(s.get(key))).catch(() => null);
    if (turn !== this.turn || !song || !this.on) return;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(new Blob([song.data], { type: song.type }));
    el.src = this.url;
    this.now = song.name;
    el.play().catch(() => {});
    if (G.mode === 'play' && !G.paused) G.ui?.notify?.(song.name, { title: STATION.name, seconds: 3, raw: true });
  }
  /** Every frame: `on` while the station is on and may be heard. */
  update(on) {
    on &&= this.count > 0;
    if (on === !!this.on) return;
    this.on = on;
    if (!on) this.el?.pause();
    else if (this.el?.src && !this.el.ended && this.el.error === null) this.el.play().catch(() => {});
    else void this.next();
  }
  stop() {
    this.on = false;
    this.el?.pause();
    this.el?.removeAttribute('src');
    this.now = '';
  }
}
