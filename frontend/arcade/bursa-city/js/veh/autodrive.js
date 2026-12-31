/**
 * Hands off the wheel while the film camera runs, and the car drives itself: along the marked way if there is one, else
 * wherever the streets lead, by the rules. The first touch of the wheel or a pedal is the driver's again.
 */
import { G } from '../core/g.js';
import { StopPilot, stopCentre, stopLegs } from '../game/transit/roads.js';
import { TEMPER } from './flow.js';

/** Seconds without a hand on anything before it begins, and the least speed (m/s): a car that stands is left standing. */
const REST = 1;
const ROLLS = 2.5;
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class AutoDrive {
  constructor() {
    this.on = false;
    this.idle = 0;
    this.car = null;
    for (const type of ['load', 'newGame', 'death', 'arrested', 'missionStart', 'jobStart', 'switchChar']) G.on(type, () => this.end());
    G.on('exitVehicle', (e) => e.by === G.player && this.end());
  }

  /** Is anything pressed? The "gas stays down" of the settings is no hand. */
  hands() {
    const i = G.input;
    const gas = Math.max(i.down('forward') ? 1 : 0, i.pad?.rt ?? 0, i.touch.gas);
    return Math.abs(i.axis('steer')) > 0.25 || gas > 0.15 || i.axis('brake') > 0.15 || i.down('handbrake');
  }
  may(v) {
    return !!v && v.driver === G.player && !v.aircraft && !v.wrecked && !v.burning && v.id !== 'bicycle' && G.player.free && !G.missions?.active && !G.activities?.active && !G.police?.level && !G.race?.race && !G.dares?.on && !G.fares?.on && !G.duty?.on;
  }

  begin(v) {
    const n = G.world.nearestRoad(v.pos.x, v.pos.z);
    if (!n || n.d > n.road.width / 2 + 2.5) return false;
    this.on = true;
    this.car = v;
    this.go(v, n);
    return true;
  }
  go(v, start = null) {
    const way = G.state.waypoint;
    this.way = way ? { x: way.x, z: way.z } : null;
    this.there = false;
    // As a taxi driver goes there: round the block rather than turning round in the street.
    const stop = way && G.transit.road.placeStop(this.way, v);
    if (stop && stopLegs(G.world, v.pos, stop, v.heading)) {
      v.arrived = v.asleep = false;
      v.pilot = new StopPilot(v, { to: stopCentre(stop), stop, lane: 0, style: 'calm' });
    } else v.drive({ roam: true, start: start ?? G.world.nearestRoad(v.pos.x, v.pos.z), fromCurb: true });
    const { pilot } = v;
    pilot.mind = TEMPER.calm;
    pilot.near = pilot.foot = pilot.pace = 1;
    pilot.giving = true;
    // He honks himself.
    pilot.mute = true;
  }
  /** `taken`: somebody has the wheel again and wants to see the road. */
  end(taken = false) {
    if (!this.on) return;
    const v = this.car;
    this.on = false;
    this.idle = 0;
    this.car = null;
    if (v && !v.gone && v.pilot) {
      v.pilot = null;
      v.blink = 0;
      v.arrived = false;
    }
    if (taken) G.cam.unfilm();
  }

  update(dt) {
    const v = G.player.vehicle;
    const film = G.cam.view === 3;
    const hands = this.hands();
    if (!this.on) {
      const { flags } = G.state;
      if (film && !flags.tip_film && this.may(v)) {
        flags.tip_film = true;
        G.ui.help('Film camera. Roll and let go of everything: the car drives itself, along the marked way if there is one. Any pedal or steering takes over.', 9);
      }
      this.idle = film && !hands && this.may(v) && v.speed > ROLLS && v.onGround ? this.idle + dt : 0;
      if (this.idle > REST && !this.begin(v)) this.idle = -3;
      return;
    }
    if (v !== this.car || !v.pilot || !this.may(v)) return this.end();
    if (hands) return this.end(true);
    if (!film) return this.end();
    const way = G.state.waypoint;
    if (way && (!this.way || flat(way, this.way) > 1)) return this.go(v);
    // Off the streets the pilot would steer straight at the mark.
    if (v.pilot.free) return this.end();
    // There, or the mark taken away on the road: on to nowhere in particular.
    if (!way && this.way && !this.there) {
      if (flat(v.pos, this.way) < 60) this.there = true;
      else this.go(v);
    }
  }
}
export const installAutoDrive = () => (G.auto = new AutoDrive());
