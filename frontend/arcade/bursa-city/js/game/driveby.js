/** The pistol out of the window: aim with the mouse while the other hand steers. Called by combat.js for whoever sits. */
import { G, clamp, damp, wrap } from '../core/g.js';
import { DRY, filled } from './feel.js';

const DELAY = 0.34;
/** How far round somebody in a seat can point, to either side. */
const REACH = 1.95;

/** Which keys aim and fire at the wheel: the triggers of a pad are the pedals there. */
export function hands(i) {
  if (i.device === 'pad') return { aim: i.down('block'), fire: i.down('block') && i.down('next') };
  if (i.device === 'touch') return { aim: i.touch.held.has('next'), fire: i.touch.held.has('next') };
  return { aim: i.down('aim'), fire: i.down('attack') };
}

export class DriveBy {
  constructor(combat) {
    this.c = combat;
    this.on = false;
    this.w = 0;
  }
  /** The shoulder the arm comes from: out of the nearer window, never through the roof. */
  origin(v, to) {
    const p = G.player;
    const at = p.place ?? { x: 0.36, y: 0.9, z: 0.2 };
    const side = v.bike ? 0 : Math.sign(at.x || 1) * (v.width / 2 + 0.12);
    const o = v.point(side || at.x, at.y + 0.62, at.z + 0.1);
    // Forward and back the arm is long.
    o.x += to.x * 0.35;
    o.z += to.z * 0.35;
    return o;
  }
  stop() {
    this.w = damp(this.w, 0, 9, G.dt);
    if (!this.on) return;
    this.on = false;
    const p = G.player;
    p.body.overlay(null);
    p.body.held = p.holding = null;
    p.body.aimYaw = 0;
    this.c.over = null;
    this.c.reload = null;
  }
  update(dt) {
    const { c } = this;
    const p = G.player, v = p.vehicle, i = G.input;
    const slot = c.weapons.pistol;
    const can = v && p.free && slot && !v.wrecked && !G.phone?.shown && !G.shops?.active && !G.transit?.ride && !G.stunts?.view;
    const h = can && G.duty?.on?.kind !== 'courier' ? hands(i) : null;
    if (!h || !h.aim && !h.fire) return this.stop();
    if (c.weapon !== 'pistol') c.select('pistol');
    if (!this.on) {
      this.on = true;
      this.cool = 0.16;
      p.body.held = { kind: 'pistol', hand: 'right' };
      p.holding = 'pistol';
      p.body.overlay('pistol_aim');
      const flags = (G.state.flags ??= {});
      if (!flags.tip_driveby) {
        flags.tip_driveby = true;
        G.ui.help({ pad: `The right stick aims, ${i.label('next')} fires. Tyres and engines give way.`, touch: 'Hold Fire: he aims at whoever is nearest to the middle of the view. Tyres and engines give way.' }[i.device] ?? 'The mouse aims, the keys go on driving. Tyres and engines give way.', 6);
      }
    }
    // The view stays where it is pointed as long as the gun is out.
    G.cam.free = Math.max(G.cam.free, 0.6);
    slot.loaded ??= filled(8, slot.ammo);
    const { o, d } = c.aim(p, true, this.origin(v, { x: Math.sin(G.cam.yaw), z: Math.cos(G.cam.yaw) }));
    const turn = wrap(Math.atan2(d.x, d.z) - v.heading);
    p.body.aimYaw = damp(p.body.aimYaw ?? 0, clamp(turn, -REACH, REACH), 16, dt);
    p.body.aimPitch = clamp(Math.asin(clamp(d.y, -1, 1)), -0.6, 0.6);
    this.w = damp(this.w, !v.bike && turn * Math.sign(p.place?.x || 1) > 0.25 ? 1 : 0, 9, dt);
    this.cool -= dt;
    if ((this.look = (this.look ?? 0) - dt) <= 0) {
      this.look = 0.1;
      const hit = c.trace(o, d, 70, p);
      c.over = hit.ped ?? (hit.car && (hit.car.police || hit.car.hostile) ? { police: true } : null);
    }
    if (c.reload) {
      if ((c.reload.wait -= dt) > 0) return;
      slot.loaded = filled(8, slot.ammo);
      c.reload = null;
    }
    if (!slot.loaded) {
      this.dry = (this.dry ?? 0) + dt;
      if (this.dry > DRY && slot.ammo > 0) c.fill(p, 'pistol');
      else if (!slot.ammo && h.fire && this.cool <= 0) {
        this.cool = 0.5;
        G.audio?.play?.('empty', { at: p.pos });
        G.ui.help('Out of ammunition.', 1.6);
      }
      return;
    }
    this.dry = 0;
    // On glass he waits a moment for somebody to come into the sights, then he just shoots.
    this.wait = i.device === 'touch' && h.fire && !c.over ? (this.wait ?? 0) + dt : 0;
    const fire = h.fire && (i.device !== 'touch' || !!c.over || this.wait > 0.5);
    if (!fire || this.cool > 0 || Math.abs(turn) > REACH + 0.5) return;
    this.cool = DELAY;
    if (c.fire(p, 'pistol', { o, d })) {
      slot.loaded--;
      slot.ammo--;
    }
  }
}
