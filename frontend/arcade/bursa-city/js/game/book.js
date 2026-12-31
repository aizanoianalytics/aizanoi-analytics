/** The City Book: everything roaming has to offer, counted by itself, paid at each mark, shown on one page of the pause menu. Rules in funrules.js. */
import { G, money } from '../core/g.js';
import { foundNooks } from '../data/nooks.js';
import { DARES, FIRST, FIRST_ALL, FIRST_PAY, GOALS, WHOLE, due, line, nextFirst, openBook, percent } from './funrules.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const HUBS = ['station_ata', 'station_bes', 'station_fsm', 'station_nil', 'station_bag', 'station_ihs', 'station_kar', 'station_kuc', 'taxi_nilufer', 'taxi_stadyum', 'cali_square', 'yaylacik_square'];

export class Book {
  constructor() {
    this.next = this.told = 0;
    this.pin = null;
    const plus = (id) => () => this.add(id);
    G.on('helped', plus('people'));
    G.on('streetGoal', plus('goals'));
    G.on('photo', (e) => e?.url && this.add('photos'));
    G.on('streetRaceEnd', (e) => e?.won && this.add('races'));
    G.on('enterVehicle', (e) => e.by === G.player && this.step('car'));
    G.on('stunt', () => this.step('jump'));
    G.on('flight', () => this.step('fly'));
    G.on('landing', (e) => {
      this.add('flights');
      if (e.metres) G.stunts?.record('glide', e.metres);
    });
    G.on('heist', plus('tills'));
    for (const type of ['load', 'newGame']) G.on(type, () => {
      this.pin?.remove();
      this.pin = this.shown = null;
      this.next = G.time + 3;
      this.told = G.time + 4;
    });
  }

  /** What the save knows, tidied once per game. */
  get data() {
    const flags = (G.state.flags ??= {});
    if (!flags.book || this.of !== flags.book) {
      const old = flags.book;
      flags.book = this.of = openBook(old);
      if (!old && flags.races > 0) this.of.count.races = flags.races;
    }
    return this.of;
  }
  get roaming() {
    return G.state?.flags?.roam === true;
  }
  add(id, n = 1) {
    const { count } = this.data;
    count[id] = (count[id] ?? 0) + n;
    this.next = 0;
  }
  counts() {
    const { count, dares } = this.data;
    return {
      ...count, corners: foundNooks(G.world?.nooks, G.state.collected).length, jumps: G.stunts?.found ?? 0,
      stations: G.state.flags.visitedHubs?.length ?? 0, dares: Object.values(dares).filter((d) => d[1] > 0).length,
      beads: G.beads?.found ?? 0, streets: G.streetsbook?.whole ?? 0, firms: G.business?.owned.length ?? 0, radars: G.radars?.found ?? 0,
    };
  }
  list() {
    const counts = this.counts();
    return { percent: percent(counts, this.data.paid), goals: GOALS.map((g) => ({ ...g, ...line(g, counts[g.id], this.data.paid[g.id]) })), first: FIRST.map((s) => ({ ...s, done: !!this.data.first[s.id] })) };
  }
  /** The nearest thing of a kind that is still to be found, for the pin on the map; a corner is only given away roughly. */
  nearest(id) {
    const p = G.player.pos;
    const { dares } = this.data;
    const got = G.state.collected;
    const list = {
      corners: () => (G.world.nooks ?? []).filter((n) => !got[`nook_${n.id}`]).map((n) => ({ x: n.x + 24 * Math.sin(n.x), z: n.z + 24 * Math.cos(n.x), name: 'Somewhere near here' })),
      jumps: () => G.stunts.list().jumps.filter((j) => !j.best).map((j) => ({ x: j.x, z: j.z, name: 'A ramp' })),
      dares: () => (G.dares?.list ?? DARES).filter((d) => !(dares[d.id]?.[1] > 0)).map((d) => ({ x: d.x, z: d.z, name: d.name })),
      stations: () => HUBS.filter((h) => !G.state.flags.visitedHubs?.includes(h)).map((h) => G.places[h]).filter(Boolean),
      teas: () => G.world.tables ?? [],
      beads: () => G.beads.list.filter((b) => !got[b.id]).map((b) => ({ x: b.x, z: b.z, name: b.roof ? 'A blue bead, high up' : 'A blue bead' })),
      radars: () => G.radars.list.filter((r) => !G.radars.book[r.id]).map((r) => ({ x: r.x, z: r.z, name: r.name })),
      flights: () => G.air.stands,
      duty: () => G.duty.stands.filter((q) => q.spot && q.id !== 'taxi').map((q) => ({ ...q.spot, name: q.label })),
      firms: () => G.business.spots.filter((q) => !G.business.owns(q.f.id)).map((q) => ({ x: q.x, z: q.z, name: q.f.name })),
    }[id]?.() ?? [];
    return list.reduce((best, q) => (!best || flat(q, p) < flat(best, p) ? q : best), null);
  }

  /** One of the first things to do is done. */
  step(id) {
    const { first } = this.data;
    if (first[id] || !FIRST.some((s) => s.id === id)) return;
    first[id] = true;
    this.pin?.remove();
    this.pin = this.shown = null;
    if (!this.roaming) return;
    const last = !nextFirst(first);
    G.econ.add(FIRST_PAY + (last ? FIRST_ALL : 0), 'First steps');
    if (last) G.ui.banner('The city is yours', `First steps done · +${money(FIRST_ALL)}`);
    G.audio?.ui?.('ok');
    this.told = G.time + (id === 'car' ? 14 : 6);
  }
  watch() {
    const { first } = this.data;
    if (!first.bat && G.combat.weapons?.bat) this.step('bat');
    if (!first.metro && G.transit.ride?.kind === 'rail') this.step('metro');
    const g = G.places.garage;
    if (!first.garage && g && flat(g, G.player.pos) < 9) this.step('garage');
  }
  /** Whoever began by roaming is told the next of the first steps, with a pin on the map, and now and then again. */
  lead() {
    if (!this.roaming || G.missions.active || G.activities.active || G.police.level || G.fares?.on || G.dares?.on || G.air?.flying) return;
    const step = nextFirst(this.data.first);
    if (!step) return;
    if (this.shown !== step.id) {
      this.shown = step.id;
      this.times = 0;
      const at = step.id === 'jump' ? this.nearest('jumps') : step.id === 'fly' ? this.nearest('flights') : G.places[step.at];
      this.pin?.remove();
      this.pin = at ? G.map.blip({ x: at.x, z: at.z, color: '#efae63', label: step.name, category: 'jobs' }) : null;
    }
    // Hints of other kinds go first, and nobody is told twice in a minute.
    if (G.time < this.told || G.ui.helping || G.phone.shown || G.shops.active || G.cam.still) return;
    // The pin on the map stays; words are for the first two times.
    this.times = (this.times ?? 0) + 1;
    this.told = G.time + (this.times < 2 ? 150 : 900);
    G.ui.help(`${step.name}: ${step.how[0].toLowerCase()}${step.how.slice(1)}`.replace('the enter key', G.input.label('enter')), 9);
  }

  /** Pays for new marks, one at a time so that each can be read. */
  settle() {
    const counts = this.counts();
    const { paid } = this.data;
    for (const g of GOALS) {
      const [mark] = due(g, counts[g.id], paid[g.id]);
      if (!mark) continue;
      const [level, pay] = mark;
      paid[g.id] = level;
      G.econ.add(pay, 'City Book');
      G.ui.notify(`${g.name}: ${g.marks[level - 1]} · +${money(pay)}`, { title: `City Book · ${percent(counts, this.data.paid)}%`, icon: 'star', seconds: 5 });
      G.audio?.ui?.('win');
      this.next = G.time + 4;
      return;
    }
    if (!this.data.whole && percent(counts, this.data.paid) >= 100) {
      this.data.whole = true;
      G.econ.add(WHOLE, 'The whole City Book');
      G.ui.banner('The whole city', `Every mark in the book · +${money(WHOLE)}`);
      G.audio?.ui?.('win');
    }
  }
  update() {
    if (G.mode !== 'play' || G.time < this.next || !G.state) return;
    this.next = G.time + 1;
    if (G.missions.active || G.player.health <= 0) return;
    this.watch();
    this.lead();
    this.settle();
  }
}
export const installBook = () => (G.book = new Book());
