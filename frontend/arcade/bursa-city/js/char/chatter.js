/** What people on the pavement say: remarks on the weather, the hour, the place, the player, and phone calls and talks overheard. */
import { G, dist2, pick, rnd } from '../core/g.js';
import { BARKS } from '../data/barks.js';
import { KIDS, PAIRS } from '../data/overheard.js';

const HEAR = 9;
/** Old village centres: x, z, radius. */
const VILLAGES = [[-3400, 5830, 420], [-4860, 5310, 400]];
export const inVillage = (x, z) => VILLAGES.some(([vx, vz, r]) => dist2(x, z, vx, vz) < r * r);
const lately = [];
let building;
const sites = (world) => (building ??= world.buildings.filter((b) => b.style === 'construction'));
const stations = (places) => Object.entries(places ?? {}).filter(([id]) => id.startsWith('station_')).map(([, p]) => p);

/** A line that was not heard among the last forty. */
function fresh(list) {
  let line = pick(list);
  for (let i = 0; i < 6 && lately.includes(line); i++) line = pick(list);
  lately.push(line);
  if (lately.length > 40) lately.shift();
  return line;
}

/** Topics that fit here and now, with their weights. */
export function topics(ped, { sky, world, player, combat, police, places }) {
  const { x, z } = ped.pos;
  const h = sky.hour;
  const model = ped.model ?? '';
  const list = [];
  const add = (kind, w) => BARKS[kind]?.length && list.push([kind, w]);
  add(/old/.test(model) ? 'idle_old' : /young|hoodie|fan/.test(model) ? 'idle_young' : 'idle_adult', 4);
  if (/rain|drizzle|storm/.test(sky.weather)) add('rain', 5);
  if (sky.weather === 'snow') add('snow', 6);
  if (sky.weather === 'lodos') add('lodos', 5);
  const month = sky.date.getUTCMonth();
  if (month >= 5 && month <= 8 && h > 11 && h < 18 && /fair|clear/.test(sky.weather)) add('heat', 3);
  if (h >= 22 || h < 5) add('night', 4);
  if (h >= 6 && h < 9.5) add('morning', 4);
  if (inVillage(x, z)) add('village', 12);
  if (sites(world).some((b) => dist2(x, z, b.x, b.z) < 60 ** 2)) add('building_talk', 7);
  if (ped.body?.held?.kind === 'tea' || ped.seated?.table) add('teahouse', 9);
  if (model === 'm_worker') add('mechanic', 1.5);
  if (stations(places).some((s) => dist2(x, z, s.x, s.z) < 90 ** 2)) add('metro', 7);
  if (world.stops?.some((s) => dist2(x, z, s.x, s.z) < 14 ** 2)) add('minibus', 6);
  if (player.body?.layer > 0) add('compliment', 1.5);
  if (police?.level > 1) add('chatter_police', 14);
  if (combat?.weapon && combat.weapon !== 'fists') return [['weapon', 1]];
  return list;
}

/** Two who belong together: they walk side by side, or stand and talk. */
function couple(p) {
  const mate = p.lead ?? p.mates?.find((m) => !m.gone && m.lead === p) ?? (p.chat || p.talks !== undefined ? p.near?.find((o) => (o.chat || o.talks !== undefined) && dist2(o.pos.x, o.pos.z, p.pos.x, p.pos.z) < 4) : null);
  return mate && !mate.gone && mate.health > 0 && mate.state === 'foot' ? (p.lead ? [mate, p] : [p, mate]) : [p, null];
}

function weighted(list) {
  let r = rnd(list.reduce((a, [, w]) => a + w, 0));
  for (const [kind, w] of list) if ((r -= w) <= 0) return kind;
  return list[0]?.[0];
}

export class Chatter {
  constructor() {
    this.next = 6;
    this.call = null;
    this.bumped = new WeakMap();
  }

  quiet() {
    return G.mode !== 'play' || G.ui?.speaking || G.phone?.shown || G.shops?.active || G.cam?.still || G.encounters?.close || G.gestures?.dancers > 0;
  }

  update(dt) {
    const me = G.player;
    if (!me || me.vehicle || me.health <= 0) {
      this.call = null;
      return;
    }
    this.bump(me);
    if (this.call) return this.phone(dt, me);
    if ((this.next -= dt) > 0) return;
    this.next = rnd(7, 15);
    if (this.quiet()) return;
    const near = G.peds.crowd.filter((p) => !p.gone && p.health > 0 && !p.vehicle && p.state === 'foot' && p.order?.kind !== 'flee' &&
      p.order?.kind !== 'attack' && Math.abs(p.pos.y - me.pos.y) < 2.5 && dist2(p.pos.x, p.pos.z, me.pos.x, me.pos.z) < HEAR * HEAR);
    if (!near.length) return;
    const ped = pick(near);
    if (ped.body.over === 'phone' && Math.random() < 0.8) {
      this.call = { ped, lines: pick(BARKS.phone_call), i: 0, wait: 0 };
      return;
    }
    const [one, two] = couple(ped);
    if (two && Math.random() < 0.6) {
      const child = two.body.scale < 0.88 || one.body.scale < 0.88;
      const [a, b] = one.body.scale < 0.88 ? [two, one] : [one, two];
      this.call = { ped: a, other: b, lines: fresh(child ? KIDS : PAIRS), i: 0, wait: 0 };
      return;
    }
    const kind = weighted(topics(ped, G));
    if (!kind) return;
    const line = fresh(BARKS[kind]);
    // One of the remarks in the metro is about the downpour outside.
    if (/^Downpour/.test(line) && !/rain|storm/.test(G.sky?.weather)) return;
    ped.say(line);
    ped.nextWord = G.time + 8;
    // Somebody close by sometimes has an answer.
    const other = near.find((p) => p !== ped && dist2(p.pos.x, p.pos.z, ped.pos.x, ped.pos.z) < 9);
    if (other && Math.random() < 0.35) this.next = rnd(3.5, 5);
  }

  /** One side of a phone call, or two who talk in turn, line by line, as long as the player stays in earshot. */
  phone(dt, me) {
    const c = this.call;
    if ((c.wait -= dt) > 0) return;
    const ped = c.other && c.i % 2 ? c.other : c.ped;
    const parted = c.other && (c.ped.gone || c.ped.fear || c.other.fear || dist2(c.ped.pos.x, c.ped.pos.z, c.other.pos.x, c.other.pos.z) > 16);
    if (c.i >= c.lines.length || parted || ped.gone || ped.health <= 0 || this.quiet() ||
        dist2(ped.pos.x, ped.pos.z, me.pos.x, me.pos.z) > (HEAR + 4) ** 2) {
      this.call = null;
      this.next = rnd(6, 11);
      return;
    }
    const line = c.lines[c.i++];
    ped.say(line);
    if (c.other) {
      ped.lookAt(ped === c.ped ? c.other : c.ped);
      ped.nextWord = G.time + 8;
    }
    c.wait = Math.max(2, line.length * 0.062) + 0.5;
  }

  /** Running into somebody. */
  bump(me) {
    if (me.speed < 2.4 || this.quiet()) return;
    for (const p of G.peds.crowd) {
      if (p.seated || p.vehicle || p.state !== 'foot' || p.health <= 0 || dist2(p.pos.x, p.pos.z, me.pos.x, me.pos.z) > 0.72 ** 2) continue;
      if ((this.bumped.get(p) ?? 0) > G.time) continue;
      this.bumped.set(p, G.time + 12);
      p.lookAt?.(me);
      p.bark('bump', 6);
      p.jolt?.(me, 14);
      G.emit('bumped', { ped: p });
      this.next = Math.max(this.next, 4);
      return;
    }
  }
}
