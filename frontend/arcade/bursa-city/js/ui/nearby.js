/** The panel behind one key: the nearest place of every kind, the way there on the road, or a taxi to where one has been before. */
import { G, money } from '../core/g.js';
import { metres } from '../game/guide.js';
import { SEEN, WANTS, byStreet, known, nearest, rideHours, status } from '../game/nearrules.js';
import { taxiFare } from '../game/transit/fares.js';
import { el, installStyle } from './hud.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const now = () => +(G.sky?.date ?? G.state?.date ?? 0) + (G.sky?.hour ?? 0) * 3600000;

/** Everything that answers to one of the wishes. */
function answers(w) {
  const out = [];
  const add = (id, p, name, more) => p && Number.isFinite(p.x) && out.push({ id, x: p.x, z: p.z, heading: p.heading, name: name ?? p.name, ...more });
  if (w.kinds) {
    for (const [id, shop] of Object.entries(G.shops?.list ?? {})) if (w.kinds.includes(shop.kind)) add(id, G.places[id], shop.name, { shop, open: G.shops.isOpen(shop) });
  } else if (w.places) {
    for (const [id, p] of Object.entries(G.places)) if (w.places.test(id)) add(id, p);
  } else if (w.id === 'dare') {
    for (const d of G.dares?.list ?? []) if (!((G.dares.best(d.id)?.[1] ?? 0) >= 3)) add(d.id, d, d.name);
  } else if (w.id === 'job') {
    if (G.state?.char !== 'defne') for (const job of G.activities?.available?.() ?? []) add(job.place, G.activities.markerSpot(job), job.title);
  } else if (w.id === 'car') {
    const v = G.player?.ride;
    if (v && !v.gone && !v.wrecked && v !== G.player.vehicle) add('car', v.pos, 'The last one you drove');
  }
  return out;
}

/** The nearest of each kind, seen from the player. */
export function around() {
  const { pos } = G.player;
  return WANTS.map((w) => ({ want: w, at: nearest(answers(w), pos) })).filter((r) => r.at);
}

const barred = () => {
  const p = G.player;
  return G.mode !== 'play' || G.police?.level || G.police?.booking || G.missions?.active || G.activities?.active || G.fares?.on || G.race?.race || G.dares?.on || G.transit?.ride || p.boarding || !p.enabled || p.resting || G.phone?.shown || p.health <= 0;
};
/** What a taxi straight there costs, or null when none goes: the place has to be known, and not round the corner. */
export function taxiTo(at) {
  if (!at || at.id === 'car' || barred() || !known(G.state?.flags, at.id)) return null;
  const d = byStreet(flat(G.player.pos, at));
  if (d < 250) return null;
  return { fare: taxiFare(now(), d), hours: rideHours(d) };
}
/** Black, and out of the taxi at the place. The car one came in stays where it is. */
export async function ride(at) {
  const cab = taxiTo(at);
  if (!cab) return false;
  if (cab.fare > G.econ.balance) return void G.ui.help(`A taxi there costs ${money(cab.fare)}. You don’t have enough.`, 4);
  const p = G.player;
  p.control(false);
  await G.ui.fade(true, 0.5);
  const stays = p.vehicle;
  if (stays) {
    p.detach();
    stays.engine.on = false;
    Object.assign(stays.control, { throttle: 0, brake: 0, steer: 0, hand: true });
  }
  G.econ.spend(cab.fare, 'Taxi fare');
  G.sky.pass(cab.hours);
  p.teleport(at.x, at.z, at.heading ?? p.heading);
  if (G.map.target && flat(G.map.target, at) < 30) G.map.clearRoute();
  G.peds.reset();
  G.cam.snap();
  p.control(true);
  await G.ui.fade(false, 0.5);
  if (stays) G.ui.notify('Your car waits where you left it. Zafer brings it if you call.', { seconds: 5 });
  return true;
}

export class Nearby {
  constructor() {
    this.next = 0;
  }
  /** Notes what one has come past, and listens for the key. */
  update() {
    if (G.time > this.next || G.time < this.next - 2) {
      this.next = G.time + 0.5;
      const { pos } = G.player;
      const seen = (G.state.flags.seenPlaces ??= {});
      for (const id in G.places) if (!seen[id] && flat(G.places[id], pos) < SEEN) seen[id] = true;
    }
    if (G.input.hit('nearby') && !G.cheats.typing && !G.phone.shown && !G.shops.active && !G.ui.choosing && !G.activities.picker) this.open();
  }
  open() {
    if (this.sheet || G.mode !== 'play' || G.paused || G.transit.ride) return false;
    installStyle('ease');
    G.pause(true);
    const close = () => this.sheet?.close();
    this.sheet = G.menu.sheet('nearby', 'Take me to …', 'Nearby', (parent, button) => {
      const grid = el('div', 'bc-near');
      for (const { want, at } of around()) {
        const row = el('div', 'bc-near-row');
        const go = button(row, '', () => {
          close();
          G.map.route(at.x, at.z, at.name);
          G.ui.notify(at.name, { title: `The way is marked · ${metres(at.d)}`, seconds: 3.5 });
        }, { cls: 'bc-near-go' });
        const badge = el('i', 'bc-near-badge', want.char);
        badge.style.backgroundColor = want.color;
        const words = el('span', 'bc-near-words');
        const sub = [at.shop ? status(at.shop, at.open) : ''].filter(Boolean);
        words.append(el('strong', '', want.name), el('span', '', at.name));
        if (sub.length) words.append(el('small', at.open === false ? 'is-shut' : '', sub[0]));
        go.append(badge, words, el('b', 'bc-near-far', metres(at.d)));
        const cab = taxiTo(at);
        if (cab) button(row, '', () => {
          close();
          void ride(at);
        }, { cls: 'bc-near-cab' }).append(el('strong', '', 'Taxi'), el('small', '', money(Math.round(cab.fare))));
        grid.append(row);
      }
      parent.append(grid);
      if (G.map.target) button(parent, 'Take my pin off the map', () => {
        close();
        G.map.clearRoute();
      });
    }, () => {
      this.sheet = null;
      G.pause(false);
    });
    return true;
  }
}
export const installNearby = () => (G.nearby = new Nearby());
