/** Finding the corners of data/nooks.js on foot: noted once, kept in the save beside the other finds, drawn on the map. */
import { G } from '../core/g.js';
import { foundNooks, nookKey } from '../data/nooks.js';
import { cameUpon } from '../world/liferules.js';

const REWARD = 100;
let next = 0;
let state = null;

/** What the city could not build before the cars were there. */
export function installDiscover() {
  const w = G.world.wreck;
  if (w && G.field.has('car_shaheen')) G.field.add('car_shaheen', w.x, w.y + 0.02, w.z, w.heading, 1, 1, 1, [0.17, 0.075, 0.035], -0.03, 0.05);
}

export function discover() {
  const list = G.world?.nooks;
  const p = G.player;
  if (!list || !G.state || !p || G.mode !== 'play') return;
  if (state !== G.state) [state, next] = [G.state, 0];
  if (G.time < next) return;
  next = G.time + 0.4;
  if (p.vehicle || p.health <= 0 || G.missions?.active || G.activities?.active) return;
  const got = G.state.collected;
  const n = list.find((q) => !got[nookKey(q.id)] && cameUpon(p.pos, q));
  if (!n) return;
  got[nookKey(n.id)] = true;
  const count = foundNooks(list, got).length;
  G.econ?.add?.(REWARD, 'Something found');
  G.ui?.banner?.(n.name, `Found on foot · ${count} of ${list.length}`);
  G.ui?.help?.(n.text, 9);
  G.audio?.play?.('ui_ok', { volume: 0.5 });
  G.emit('discover', { id: n.id, n: count, total: list.length });
}
