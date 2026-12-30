/**
 * Taking a car somebody sits in: the hand on his collar, him out through the open door the way he would get out by
 * himself (the tracks of boarding.js, run fast), a shove, and then he runs, or comes back for his car.
 */
import * as THREE from '../vendor/three.module.min.js';
import { G, rnd } from '../core/g.js';
import { BARKS } from '../data/barks.js';

/** Of ten drivers this many come back to fight, never those who saw a weapon. */
const BRAVE = 0.24;
const at = new THREE.Vector3();

/** Where the thief stands while the other one comes out: clear of him, behind the open door. */
const stance = (v) => v.point(v.width / 2 + 1.25, 0, (v.look.model.at.seat_fl?.z ?? v.look.model.at.seat?.z ?? 0) - 0.55, at);

/** Pulls `d` out of the seat of `v`. Resolves when the way in is free; false when it came to nothing. */
export async function drag(who, v, d) {
  const ok = () => who.boarding === v && who.state === 'foot' && who.health > 0 && !v.gone;
  v.stop?.();
  v.engine.on = v.engine.on && !!d;
  if (v.bike || v.id === 'citybus') {
    who.play('push', { from: 0.1, to: 0.7, rate: 1.7 });
    await who.wait(0.3);
    if (!ok() || v.driver !== d) return false;
    d.climbOut(true);
    shove(who, v, d, 2.6);
    await who.wait(0.35);
    return ok();
  }
  who.play('interact', { from: 0.12, to: 0.5, rate: 1.7 });
  await who.wait(0.12);
  if (!ok() || v.driver !== d) return false;
  v.door('fl', true);
  G.audio?.play?.('door_open', { at: v.pos });
  await who.wait(0.26);
  if (!ok() || v.driver !== d) return false;
  // One step back to make room, both hands on him.
  const p = stance(v);
  const to = { x: p.x, z: p.z };
  const from = { x: who.pos.x, z: who.pos.z };
  who.heading = Math.atan2(v.pos.x - who.pos.x, v.pos.z - who.pos.z);
  // Arms stretched out to him while he comes.
  who.body.overlay('push', 0.4);
  who.body.overTime = 0.6;
  d.bark?.('carjacked', 0) || d.say?.(BARKS.carjacked?.[Math.floor(rnd(0, BARKS.carjacked.length))]);
  const out = d.climbOut();
  if (d.busy) d.busy.rate = 3.4;
  let done = false;
  out.then(() => (done = true));
  for (let t = 0; t < 1.3 && !done; t += 0.05) {
    const k = Math.min(1, t / 0.3);
    if (ok()) {
      who.pos.x = from.x + (to.x - from.x) * k;
      who.pos.z = from.z + (to.z - from.z) * k;
    }
    await who.wait(0.05);
    if (d.gone) break;
  }
  who.body.overlay(null);
  who.play('push', { from: 0.15, to: 0.6, rate: 1.9, fade: 0.08 });
  if (!d.gone) shove(who, v, d, 3.1);
  v.door('fl', true);
  await who.wait(0.3);
  return ok();
}

/** Down he goes, along the car and away from the door; and what he does about it. */
function shove(who, v, d, power) {
  const s = Math.sin(v.heading), c = Math.cos(v.heading);
  G.audio?.play?.('body_hit', { at: d.pos, volume: 0.5 });
  d.ragdoll?.({ x: c * power * 0.75 + s * power * 0.8, y: 0.9, z: -s * power * 0.75 + c * power * 0.8 }, { power: 0.3 });
  const armed = /pistol|shotgun|bat|wrench/.test(G.combat?.weapon ?? '');
  const fights = !armed && !d.lawOfficer && !/_old|f_/.test(d.model) && Math.random() < BRAVE;
  d.robbed = v;
  d.wait(fights ? 2.4 : 2.8).then(() => {
    if (d.gone || d.health <= 0) return;
    if (!fights) return d.flee?.(who, 14);
    d.say?.(['That is my car! Get out!', 'Not my car, you don’t!', 'Hey! I am still paying for that!'][Math.floor(rnd(0, 3))]);
    d.attack?.(who);
  });
}
