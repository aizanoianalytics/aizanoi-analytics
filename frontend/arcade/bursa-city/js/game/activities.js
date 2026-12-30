import { G, money } from '../core/g.js';
import { JobEnd, JobRun } from './activities/run.js';
import { gap, legal, offsetPoints, resolve } from './activities/locations.js';
import taxi from './activities/taxi.js';
import minibus from './activities/minibus.js';
import bus from './activities/bus.js';
import bakery from './activities/bakery.js';
import water from './activities/water.js';
import parcel from './activities/parcel.js';
import tow from './activities/tow.js';
import ambulance from './activities/ambulance.js';
import race from './activities/race.js';
import trial from './activities/trial.js';
import notice from './activities/notice.js';
import rent from './activities/rent.js';
import penalties from './activities/penalties.js';
import tavla from './activities/tavla.js';
import okey from './activities/okey.js';
import arcade from './activities/arcade.js';
import fight from './activities/fight.js';
import theft from './activities/theft.js';
import photos from './activities/photos.js';
import railrun from './activities/railrun.js';
import keepie from './activities/keepie.js';
import wrestling from './activities/wrestling.js';
import harvest from './activities/harvest.js';

export const JOBS = [taxi, minibus, bus, bakery, water, parcel, tow, ambulance, race, trial,
  notice, rent, penalties, tavla, okey, arcade, fight, theft, photos, railrun, keepie, wrestling, harvest];
const medals = ['bronze', 'silver', 'gold'];
const notify = (text) => G.ui?.notify?.(text, { title: 'Jobs', seconds: 4 });

/** The titles are jokes; the prompt on the street says what the work is. */
const KIND = {
  ambulance: 'ambulance shift', arcade: 'arcade games', bakery: 'bread round', bus: 'bus shift', fight: 'fight night', harvest: 'farm work',
  keepie: 'keepie-uppie', minibus: 'minibus shift', notice: 'handing out notices', okey: 'okey table', parcel: 'parcel round',
  penalties: 'penalty shoot-out', photos: 'photo walk', race: 'street races', railrun: 'metro stamps', rent: 'showing flats',
  tavla: 'tavla table', taxi: 'taxi shift', theft: 'car orders', tow: 'tow truck', trial: 'time trials', water: 'water delivery',
  wrestling: 'oil wrestling'
};

/** Work that waits for its hour: the phone says when, so that nobody has to stumble over it at night. */
const HOURS = { bakery: '04:45–08:00', fight: '19:00–02:00', race: '21:00–04:00', theft: '21:00–05:00' };

export function medalRank(seconds, par) {
  if (seconds <= par) return 3;
  if (seconds <= par * 1.35) return 2;
  return 1;
}

export class Activities {
  constructor() {
    G.activities?.remove?.();
    this.list = JOBS;
    this.active = null;
    this.run = null;
    this.markers = new Map();
    this.spots = new Map();
    this.spotPlaces = null;
    this.picker = null;
    this.hintKey = '';
    this.hintIn = 0;
    this.off = [
      ...['death', 'arrested', 'switchChar', 'newGame', 'load'].map((type) => G.on(type, () => {
        this.closePicker();
        this.clearMarkers();
        this.cancel({ death: 'You died.', arrested: 'You were arrested.' }[type]);
      })),
      G.on('missionStart', () => { this.closePicker(); this.clearMarkers(); }),
    ];
    G.jobs = { list: () => this.available().map((job) => ({ ...job, start: () => this.start(job.id) })),
      later: () => (G.state?.char === 'defne' ? [] : this.list.filter((job) => HOURS[job.id] && !job.unlock())
        .map((job) => ({ title: job.title, brief: job.brief, hours: HOURS[job.id], where: G.places?.[job.place]?.name ?? '' }))) };
  }

  available() { return this.list.filter((job) => job.unlock() && this.known(job.place)); }

  /** Whether a place can be stood at: looked up once, for it means going through all houses. */
  known(place) {
    if (this.seenPlaces !== G.places) {
      this.seenPlaces = G.places;
      this.found = new Map();
    }
    let p = this.found.get(place);
    if (p === undefined) this.found.set(place, (p = !!resolve(place)));
    return p;
  }

  jobsAt(placeId) {
    if (!placeId) return [];
    return this.available().filter((job) => job.place === placeId);
  }

  markerSpot(job) {
    if (this.spotPlaces !== G.places) {
      this.spots.clear();
      this.spotPlaces = G.places;
    }
    const cached = this.spots.get(job.place);
    if (cached !== undefined) return cached;
    const p = resolve(job.place);
    if (!p) { this.spots.set(job.place, null); return null; }
    const shopList = G.shops?.list ?? {};
    const nearShop = (q) => Object.entries(shopList).some(([id, s]) => {
      const sp = G.places?.[id] ?? (s.fallback ? G.places?.[s.fallback] : null);
      return sp && gap(sp, q) < (s.radius ?? 5) + 1.4;
    });
    let spot = p;
    if (nearShop(p)) {
      for (const q of offsetPoints(p, 20, 2)) {
        if (!nearShop(q) && legal(q)) { spot = q; break; }
      }
    }
    this.spots.set(job.place, spot);
    return spot;
  }

  clearMarkers() {
    this.groupsAt = 0;
    for (const m of this.markers.values()) m?.remove?.();
    this.markers.clear();
    this.hintKey = '';
  }

  closePicker() {
    if (!this.picker) return;
    const { layer, onKey, player } = this.picker;
    this.picker = null;
    globalThis.window?.removeEventListener?.('keydown', onKey, true);
    layer?.remove?.();
    if (player === G.player && (!G.mode || G.mode === 'play') && !this.run && !G.missions?.active && !G.shops?.active) {
      player?.control?.(true);
    }
  }

  openPicker(jobs) {
    if (this.picker || !G.ui?.layer || !G.player) return;
    const layer = G.ui.layer('bursa-job-choice');
    const doc = layer.ownerDocument;
    const panel = doc.createElement('section');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Choose a shift');
    const heading = doc.createElement('h2');
    heading.textContent = 'Available shifts';
    panel.append(heading);
    const items = [...jobs.map((job) => ({ label: job.title, go: () => this.start(job.id) })), { label: 'Cancel', go: () => {} }];
    let selected = 0;
    const buttons = items.map((item, i) => {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'bc-shops-row';
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        this.closePicker();
        G.audio?.ui?.('click');
        item.go();
      });
      btn.addEventListener('focus', () => select(i));
      panel.append(btn);
      return btn;
    });
    const select = (next, focus = false) => {
      buttons[selected]?.classList.remove('is-selected');
      selected = (next + buttons.length) % buttons.length;
      buttons[selected]?.classList.add('is-selected');
      if (focus) buttons[selected]?.focus();
    };
    layer.append(panel);
    const player = G.player;
    player.control?.(false);
    G.input?.unlock?.();
    const onKey = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault(); e.stopImmediatePropagation();
        G.audio?.ui?.('back');
        this.closePicker();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault(); e.stopImmediatePropagation();
        select(selected - 1, true); G.audio?.ui?.('move');
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'Tab') {
        e.preventDefault(); e.stopImmediatePropagation();
        select(selected + (e.shiftKey ? -1 : 1), true); G.audio?.ui?.('move');
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault(); e.stopImmediatePropagation();
        buttons[selected]?.click();
      } else if (/^[1-9]$/.test(e.key) && Number(e.key) <= buttons.length) {
        e.preventDefault(); e.stopImmediatePropagation();
        buttons[Number(e.key) - 1]?.click();
      }
    };
    globalThis.window?.addEventListener?.('keydown', onKey, true);
    this.picker = { layer, onKey, player, buttons, select };
    select(0, true);
    G.audio?.ui?.('click');
  }

  start(id) {
    if (this.run || G.missions?.active || G.shops?.active || !G.state || !G.player || G.paused || G.incident || G.police?.level) return false;
    const job = this.list.find((entry) => entry.id === id);
    if (!job?.unlock()) return false;
    const start = resolve(job.place);
    if (!start) return false;
    this.closePicker();
    this.clearMarkers();
    this.active = job;
    const run = new JobRun(job);
    this.run = run;
    const state = G.state;
    const char = state.char;
    run.char = char;
    run.own(() => {
      G.ui?.objective?.('');
      G.ui?.help?.('', 0);
      G.ui?.subtitle?.('', '', 0);
    });
    G.emit('jobStart', { job, id, place: start });
    return this.play(run, start, state, char);
  }

  async play(run, start, state, char) {
    const { job } = run;
    try {
      await run.goto(start, { r: 9, text: `Report for ${job.title}.` });
      const result = await job.run(run);
      run.guard();
      if (G.state !== state || G.state.char !== char) run.fail('The shift was interrupted.');
      const rank = Math.min(result.grade ?? 3, run.par ? medalRank(run.timed, run.par) : 3);
      const medal = medals[rank - 1];
      const board = result.board ? `${job.id}:${result.board}` : job.id;
      const jobs = G.state.jobs;
      const prev = jobs[board] ?? {};
      const seconds = Math.round((run.par ? run.timed : run.elapsed) * 100) / 100;
      const score = result.score ?? 0;
      const reward = result.reward ?? 0;
      const metres = Math.round(run.metres);
      const thresholds = run.par ? { gold: run.par, silver: run.par * 1.35 } : null;
      jobs[board] = {
        runs: (prev.runs ?? 0) + 1, medal: medals[Math.max(rank - 1, medals.indexOf(prev.medal))],
        best: Math.min(prev.best ?? seconds, seconds), score: Math.max(prev.score ?? 0, score),
      };
      if (job.id === 'notice') G.state.flags.noticePhotos = result.cards;
      if (reward && G.econ) G.econ.add(reward, job.title);
      else if (reward) run.fail('The wallet is not available.');
      G.emit('jobPass', { id: job.id, job, medal, seconds, metres, thresholds, reward, score, board });
      G.ui?.banner?.(job.title, reward ? `${medal.toUpperCase()} · ${money(reward)}` : medal.toUpperCase(), { color: ['#c88859', '#c4cfda', '#edc66c'][rank - 1] });
      G.audio?.ui?.(rank === 3 ? 'win' : 'ok');
      if (reward) G.audio?.ui?.('cash');
      return true;
    } catch (err) {
      if (!(err instanceof JobEnd)) console.error('Activity failed:', job.id, err);
      const reason = err instanceof JobEnd ? err.message : 'That shift could not finish.';
      // Another game was loaded meanwhile: it knows nothing of this shift.
      if (G.state !== state) return false;
      G.audio?.ui?.('lose');
      notify(reason);
      G.emit('jobFail', { id: job.id, job, reason });
      return false;
    } finally {
      run.close();
      if (this.run === run) {
        this.active = null;
        this.run = null;
      }
    }
  }

  cancel(text = 'Shift cancelled.') {
    this.closePicker();
    if (!this.run || this.run.signal.aborted) return false;
    const run = this.run;
    this.active = null;
    this.run = null;
    run.close(new JobEnd(text));
    return true;
  }

  update(dt) {
    if (G.paused) return;
    if (this.picker) {
      if (G.incident || G.missions?.active || G.shops?.active || G.phone?.shown || G.police?.level || G.player?.health <= 0) {
        this.closePicker();
        return;
      }
      const hit = (k) => G.input?.hit?.(k);
      if (hit('cancel')) { G.audio?.ui?.('back'); this.closePicker(); }
      else if (hit('up') || hit('left')) { this.picker.select(this.picker.buttons.findIndex((b) => b.classList.contains('is-selected')) - 1, true); G.audio?.ui?.('move'); }
      else if (hit('down') || hit('right')) { this.picker.select(this.picker.buttons.findIndex((b) => b.classList.contains('is-selected')) + 1, true); G.audio?.ui?.('move'); }
      else if (hit('ok')) { this.picker.buttons.find((b) => b.classList.contains('is-selected'))?.click(); }
      return;
    }
    if (this.run) {
      if (G.state?.char !== this.run.char) return this.cancel();
      if (G.mode !== 'minigame' && !G.phone?.shown && !this.run.choosing && G.input?.hit?.('cancel') &&
          // B is also the handbrake of a gamepad.
          !(G.input.device === 'pad' && G.player?.vehicle)) return this.cancel();
      this.run.update(dt);
      return;
    }
    if (!G.player || !G.state || (G.mode && G.mode !== 'play') || G.missions?.active || G.shops?.active ||
        G.phone?.shown || G.incident || G.police?.level || G.player.health <= 0) {
      if (this.markers.size) this.clearMarkers();
      return;
    }
    const pos = G.player.pos;
    // What is on offer changes with the hour, not with the frame.
    if (!(G.time < this.groupsAt) || this.groupsOf !== G.state) {
      this.groupsAt = G.time + 0.5;
      this.groupsOf = G.state;
      this.groups = new Map();
      for (const job of this.available()) {
        const spot = this.markerSpot(job);
        if (!spot) continue;
        const entry = this.groups.get(job.place);
        if (entry) entry.jobs.push(job);
        else this.groups.set(job.place, { spot, jobs: [job] });
      }
    }
    const { groups } = this;
    for (const [key, mark] of this.markers) {
      const entry = groups.get(key);
      if (!entry || gap(pos, entry.spot) > 85) {
        mark?.remove?.();
        this.markers.delete(key);
      }
    }
    let nearest = null;
    let best = 3.6;
    for (const [key, entry] of groups) {
      const d = gap(pos, entry.spot);
      if (d < 65 && !this.markers.has(key) && G.marker) {
        this.markers.set(key, G.marker({ x: entry.spot.x, z: entry.spot.z, r: 2.2, color: '#efae63', kind: 'job' }));
      }
      if (d < best && Math.abs(G.player.vehicle?.speed ?? 0) <= 2) {
        best = d;
        nearest = { key, spot: entry.spot, jobs: entry.jobs };
      }
    }
    this.hintIn = Math.max(0, (this.hintIn ?? 0) - dt);
    if (!nearest || G.shops?.closest?.() || G.fares?.on || G.dares?.on || G.leisure?.sat) { this.hintKey = ''; return; }
    if (this.hintKey !== nearest.key || this.hintIn === 0) {
      this.hintKey = nearest.key;
      this.hintIn = 1.5;
      const text = nearest.jobs.length === 1 ? `Interact: ${nearest.jobs[0].title}${KIND[nearest.jobs[0].id] ? ` · ${KIND[nearest.jobs[0].id]}` : ''}`
        : `Interact: Shifts (${nearest.jobs.map((j) => j.title).join(' / ')})`;
      G.ui?.help?.(text, 1.6);
    }
    if (G.input?.hit?.('interact')) {
      G.input?.eat?.('interact');
      if (nearest.jobs.length === 1) this.start(nearest.jobs[0].id);
      else this.openPicker(nearest.jobs);
    }
  }

  nearby(radius = 9) {
    if (!G.player) return [];
    return this.available().filter((job) => gap(G.player.pos, resolve(job.place)) <= radius);
  }

  remove() {
    this.closePicker();
    this.clearMarkers();
    this.cancel();
    for (const off of this.off) off();
    if (G.activities === this) G.activities = null;
  }
}

export function installActivities() {
  return (G.activities = new Activities());
}

if (!G.activities) G.activities = new Activities();
