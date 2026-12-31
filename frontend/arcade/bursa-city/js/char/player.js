/** Kerem or Defne: walking, climbing, stealing cars, driving, all from the input. */
import { helped } from '../veh/steerhelp.js';
import { keySteer } from '../veh/keysteer.js';
import { G, clamp, damp, dampAngle, rnd, wrap } from '../core/g.js';
import { SURF } from '../world/data.js';
import { Person, blocked, doorPoint } from './person.js';
import { PLAYER, breathe, taken as worn } from '../game/tough.js';
import { drag } from './jack.js';

const OUTFITS = { default: 0, sport: 1, smart: 2 };
const NAMES = { kerem: 'Kerem', defne: 'Defne' };
const ARMS = ['fists', 'bat', 'wrench', 'bottle', 'pistol', 'shotgun', 'torpil'];
/** How a weapon is carried by who stands or walks; whoever runs lets the arms swing. */
const READY = { pistol: ['pistol_idle', 2.2], shotgun: ['rifle_idle', 99], bat: ['bat_idle', 4.6], wrench: ['bat_idle', 2.2] };
const GUNS = { pistol: 'pistol_aim', shotgun: 'rifle_aim' };
const RELOAD = { pistol: ['pistol_reload', 1.35], shotgun: ['rifle_reload', 1.8] };
/** Unharmed for this many seconds, wounds close at this many points a second. */
export const REST = 5;
export const MEND = 5;
const PACE = { walk: 1.5, jog: 3.2, sprint: 6.2, crouch: 1.3, aim: 1.6 };

export class Player extends Person {
  constructor(id, place) {
    super(id, place);
    this.isPlayer = true;
    this.body.main = true;
    this.id = id;
    this.name = NAMES[id] ?? id;
    this.stamina = 1;
    this.crouching = false;
    this.walking = false;
    this.locks = 0;
    this.going = 0;
    this.stride = 0;
    this.quiet = 0;
    this.air = 0;
    this.surface = 'asphalt';
    this.enabled = true;
    // Blows and shots lower the health themselves and only report it.
    G.on('hurt', ({ amount, by, part }) => {
      this.quiet = 0;
      this.jolt(by, amount, part);
      G.input.rumble(clamp(amount / 40, 0.2, 1), 0.2);
    });
  }

  /** The same place, another person. */
  become(id) {
    if (this.id === id) return;
    this.id = this.model = id;
    this.name = NAMES[id] ?? id;
    this.outfit(G.state?.chars[id]?.outfit);
  }
  outfit(name = 'default') {
    this.body.set(this.id, OUTFITS[name] ?? 0);
  }
  setHaircut(id) {
    this.haircut = id;
  }

  /** Scenes, dialogues and rides take the controls away. */
  control(on) {
    this.enabled = !!on;
    if (!on) {
      this.going = 0;
      this.crouching = false;
      const v = this.vehicle;
      if (v?.driver === this) Object.assign(v.control, { throttle: 0, steer: 0, brake: Math.abs(v.speed) > 0.6 ? 0.6 : 0, hand: true });
    }
  }
  get free() {
    return this.enabled && !this.resting && G.mode === 'play' && !G.paused && !G.phone?.shown && this.health > 0;
  }

  // ---- vehicles -----------------------------------------------------------------------------------------------------
  /** At once, for missions and saved games; F uses `board`. */
  enter(vehicle, seat = 0) {
    if (!vehicle || vehicle.gone || this.health <= 0) return Promise.resolve(false);
    if (this.vehicle === vehicle && this.seat === seat) return Promise.resolve(true);
    if (this.vehicle) this.detach();
    this.attach(vehicle, seat);
    vehicle.lock?.(false);
    this.entered(vehicle, { authorized: true });
    return Promise.resolve(true);
  }
  entered(vehicle, how = {}) {
    this.crouching = false;
    this.body.held = this.holding = this.pose = null;
    this.body.overlay(null);
    vehicle.parked = false;
    if (this.seat === 0) this.ride = vehicle;
    G.emit('enterVehicle', { vehicle, by: this, ...how });
  }
  exit() {
    const vehicle = this.vehicle;
    if (!vehicle) return Promise.resolve(false);
    const left = this.climbOut();
    // Out of it at speed the car goes on without him.
    if (Math.hypot(vehicle.vx, vehicle.vz) > 6) vehicle.coast = G.time + 8;
    Object.assign(vehicle.control, { throttle: 0, brake: 0, steer: 0, hand: !(vehicle.coast > G.time) });
    G.emit('exitVehicle', { vehicle, by: this });
    return left;
  }

  /** Out of the seat at once and hard: a crash or a blast. */
  eject(velocity, harm = 0, by = null) {
    const vehicle = this.vehicle;
    if (!vehicle) return;
    this.pos.y += this.place.y * 0.6;
    this.ragdoll(velocity);
    G.emit('exitVehicle', { vehicle, by: this });
    if (harm) this.hurt(harm, by);
  }

  /** The way of the street: walk to the door, throw out whoever sits there, break a window if need be. */
  async board() {
    const found = G.vehicles.reach(this.pos.x, this.pos.z, this.pos.y, 3);
    if (!found || this.boarding) return;
    const v = G.vehicles.wake(found);
    if (!v || v.wrecked) return;
    this.boarding = v;
    try {
      const passenger = v.driver && (v.mission || v.driver.friend) && !v.driver.hostile;
      const seat = passenger ? 1 : 0;
      if (!passenger && v.driver) G.emit('boarding', { vehicle: v, by: this });
      const way = await this.approach(v, seat);
      if (!way) return;
      const mine = v.owned || v.authorized;
      let stolen = false;
      if (!passenger && v.driver) {
        stolen = !mine;
        if (!(await this.pull(v))) return;
        v.lock?.(false);
      } else if (v.locked && !mine) {
        stolen = true;
        if (!(await this.breakIn(v))) return;
      } else if (v.parked && !mine && !v.mission && !v.stolen) stolen = true;
      if (this.boarding !== v || this.state !== 'foot' || this.health <= 0 || v.gone) return;
      if (!(await this.climbIn(v, seat, way === 'over'))) return;
      if (stolen) {
        v.stolen = true;
        G.emit('vehicleTheft', { vehicle: v });
      }
      this.entered(v, { stolen, owned: !!mine, authorized: !!v.mission });
    } finally {
      if (this.boarding === v) this.boarding = null;
    }
  }

  /** To the door; 'over' when only the one on the other side can be reached. */
  async approach(v, seat) {
    const two = !v.bike && v.id !== 'citybus' && seat < 2 && !v.riders.some((q) => q.seat === (seat ^ 1));
    const shut = (s) => { const p = doorPoint(v, s); p.y = G.world.height(p.x, p.z, v.pos.y + 0.8); return blocked(p, v.pos); };
    let over = two && shut(seat) && !shut(seat ^ 1);
    let still = 0;
    const last = this.pos.clone();
    const across = (at) => !v.bike && v.local(this.pos.x, this.pos.z)[0] * v.local(at.x, at.z)[0] < 0;
    const far = across(doorPoint(v, seat)) || over ? v.length / 2 + 2 : 0;
    let late = false;
    const give = this.wait(3.5 + far).then(() => (late = true));
    for (;;) {
      const to = doorPoint(v, over ? seat ^ 1 : seat);
      const d = Math.hypot(to.x - this.pos.x, to.z - this.pos.z);
      if (this.boarding !== v || !this.enabled || G.phone?.shown || !(this.state === 'foot' || this.over) || v.gone) return false;
      if (this.over) {
        await this.wait(0.05);
        continue;
      }
      const done = over ? 'over' : true;
      if (d < 0.35) return done;
      if (late || Math.abs(v.speed) > 4) return d < 1.7 && done;
      // Something in the way round: in on this side.
      if (this.pos.distanceTo(last) > 0.25) {
        last.copy(this.pos);
        still = 0;
      } else if (++still > 9) {
        if (d < 1.2) return done;
        // A guard rail or a low wall on the way is climbed.
        const rail = this.obstacle();
        if (rail) this.vault(rail);
        else if (two && !over) over = true;
        still = 0;
      }
      if (G.input.axis('moveX') || G.input.axis('moveY')) {
        // A new wish ends the old one, once the key that led here was let go.
        if (this.fresh) return false;
      } else this.fresh = true;
      this.goal = { x: to.x, z: to.z };
      if (far && d > 1 && across(to)) {
        // From the wrong side: round the nearer end, not into the metal.
        const [x, z] = v.local(this.pos.x, this.pos.z);
        const end = (z < 0 ? -1 : 1) * (v.length / 2 + 0.7);
        const { x: gx, z: gz } = Math.abs(z) < v.length / 2 + 0.3 ? v.point(x, 0, end * 1.05) : v.point(-Math.sign(x) * (v.width / 2 + 0.5), 0, end);
        this.goal = { x: gx, z: gz };
      }
      await Promise.race([this.wait(0.05), give]);
      this.goal = null;
      if (this.gone) return false;
    }
  }

  async pull(v) {
    let d = v.driver;
    // Out by himself in the meantime.
    if (!d) return this.boarding === v;
    if (v.id === 'citybus') {
      v.door(this.doorName(v, 0), true);
      G.audio?.play?.('bus_doors', { at: v.pos });
      await this.wait(0.4);
      if (this.boarding !== v || v.driver !== d) return false;
    }
    if (!d.climbOut) {
      // Buses and taxis on the move only carry a name at the wheel; now somebody has to be there.
      const at = v.point(0, 0, 0);
      d = G.peds.spawn(d.name === 'Taxi driver' ? 'm_adult2' : 'm_adult', { x: at.x, z: at.z, heading: v.heading, name: d.name });
      d.attach(v, 0);
      G.peds.join(d);
    }
    return drag(this, v, d);
  }

  async breakIn(v) {
    this.play('hook', {});
    await this.wait(0.22);
    if (this.boarding !== v || this.state !== 'foot' || v.gone) return false;
    if (!v.bike) {
      v.glassBroken = true;
      G.audio?.play?.('glass', { at: this.pos });
      G.cam.shake(0.12, 0.2);
      G.emit('noise', { at: this.pos.clone(), by: this });
      if (Math.random() < 0.4) G.carlife?.alarm(v);
    }
    await this.wait(v.bike ? 1.4 : 0.6);
    if (this.boarding !== v) return false;
    v.lock(false);
    return !v.gone;
  }
  drive(dt) {
    const v = this.vehicle;
    const i = G.input;
    if (v.aircraft) return; // game/air.js has the stick
    if (v.driver !== this) {
      if (this.free && i.hit('enter')) this.exit();
      return;
    }
    const c = v.control;
    if (!this.free) {
      Object.assign(c, { throttle: 0, steer: 0, brake: Math.abs(v.speed) > 0.6 ? 0.6 : 0, hand: Math.abs(v.speed) < 1 });
      return;
    }
    c.throttle = i.axis('throttle');
    c.brake = i.axis('brake');
    c.steer = helped(i.axis('steer'), v);
    // The keys, not the stick or the thumb: those can do it by themselves.
    const key = (i.down('right') ? 1 : 0) - (i.down('left') ? 1 : 0);
    this.turning = key && c.steer === key ? keySteer(this.turning ?? 0, key, v.speed, v.speed > 4 ? Math.atan2(v.arc?.lat ?? 0, v.speed) : 0, dt) : 0;
    if (this.turning) c.steer = this.turning;
    c.hand = i.down('handbrake');
    // On two wheels: leaning back lifts the front one; on a bicycle it is standing on the pedals, and the jump key hops.
    c.lean = v.bike && (i.device === 'pad' ? (i.pad?.y ?? 0) > 0.55 : i.down('sprint')) ? 1 : 0;
    if (v.id === 'bicycle') {
      c.hand = false;
      if (i.hit('jump')) v.hop();
    }
    if (i.hit('horn')) v.honk(0.45);
    else if (!i.down('horn')) this.horn = 0;
    else if ((this.horn = (this.horn ?? 0) + dt) > 0.4) {
      this.horn = 0;
      v.honk(0.5);
    }
    if (i.hit('lights')) {
      const on = v.lights || (v.lights === false && G.sky.night > 0.35);
      v.lights = on ? 0 : true;
      if (v.police) v.siren = !v.siren;
    }
    if (i.hit('enter')) this.exit();
  }

  // ---- on foot ------------------------------------------------------------------------------------------------------
  walkAbout(dt) {
    const i = G.input;
    const free = this.free && !this.busy;
    const yaw = G.cam.yaw;
    let x = free ? i.axis('moveX') : 0;
    let y = free ? -i.axis('moveY') : 0;
    let push = Math.min(1, Math.hypot(x, y));
    let dir = push > 0.05 ? yaw + Math.atan2(-x, y) : this.heading;
    let want = 0;
    let sprint = false;
    const aim = free && !!G.cam.aiming;
    if (free) {
      if (i.hit('walk')) this.walking = !this.walking;
      if (i.hit('crouch')) this.crouching = !this.crouching;
      if (i.hit('enter')) {
        this.fresh = push < 0.05;
        void this.board();
      }
    }
    if (this.goal) {
      dir = Math.atan2(this.goal.x - this.pos.x, this.goal.z - this.pos.z);
      push = 1;
      want = 2.6;
    } else if (push > 0.05) {
      sprint = i.down('sprint') && !aim && !this.load && this.stamina > 0.02 && !this.tired;
      if (sprint) this.crouching = false;
      want = aim ? PACE.aim : this.crouching ? PACE.crouch : sprint ? PACE.sprint : this.walking ? PACE.walk : PACE.jog;
      // Half a stick is a stroll.
      if (push < 0.95 && !sprint) want = Math.min(want, PACE.walk + (want - PACE.walk) * clamp((push - 0.45) / 0.5, 0, 1));
    }
    this.stamina = breathe(this.stamina, push > 0.05, sprint, dt);
    if (this.stamina <= 0.02) this.tired = true;
    else if (this.stamina > 0.25) this.tired = false;

    if (this.dashing) {
      const d = this.dashing;
      d.t -= dt;
      this.move(Math.sin(d.dir) * d.speed, Math.cos(d.dir) * d.speed, dt);
      d.speed = damp(d.speed, 1, 4, dt);
      if (d.t <= 0) this.dashing = null;
      return;
    }

    this.body.crouch = damp(this.body.crouch, this.crouching ? 1 : 0, 12, dt);
    this.going = damp(this.going, want, want > this.going ? (this.onGround ? 7 : 1.5) : this.onGround ? 11 : 0.6, dt);
    if (this.going < 0.04) this.going = 0;
    if (aim) {
      this.heading = dampAngle(this.heading, yaw, 16, dt);
      const a = wrap(dir - this.heading);
      const back = Math.abs(a) > 1.75;
      this.body.strafe = dampAngle(this.body.strafe, this.going ? (back ? wrap(a + Math.PI) : a) : 0, 10, dt);
      this.travel = dir;
      this.real = this.move(Math.sin(dir) * this.going, Math.cos(dir) * this.going, dt);
      this.speed = (back ? -1 : 1) * Math.min(this.real, this.going);
    } else {
      this.body.strafe = damp(this.body.strafe, 0, 12, dt);
      if (push > 0.05) {
        const before = this.heading;
        this.heading = dampAngle(this.heading, dir, this.onGround ? (this.going > 4.5 ? 7 : 11) : 2.5, dt);
        // Sharp turns cost speed, and the body leans into bends.
        const left = Math.abs(wrap(dir - this.heading));
        if (left > 1.6) this.going = damp(this.going, 0.6, 9, dt);
        this.body.lean = damp(this.body.lean, clamp((-wrap(this.heading - before) / Math.max(dt, 1e-3)) * this.going * 0.008, -0.16, 0.16), 8, dt);
      } else this.body.lean = damp(this.body.lean, 0, 8, dt);
      this.real = this.move(Math.sin(this.heading) * this.going, Math.cos(this.heading) * this.going, dt);
      this.speed = damp(this.speed, Math.min(this.going, this.real + 0.2), 14, dt);
      if (this.speed < 0.05) this.speed = 0;
    }
    if (this.real > 0.05) this.brush(dt);
    // Pressed a moment too early or just over the edge, it still counts.
    if (i.hit('jump')) this.leap = G.time + 0.16;
    if (free && this.leap > G.time && (this.onGround || (this.air < 0.12 && this.vel.y < 0.5)) && !aim && !i.down('block') && !G.combat?.threat) {
      this.leap = 0;
      this.jump();
    }
    if (this.onGround) {
      if (this.air > 0.25 && this.body.loop === 'fall') this.body.play('idle', { loop: true, fade: 0.12 });
      this.air = 0;
      this.steps(dt, this.crouching ? 0.5 : 1);
    } else if ((this.air += dt) > 0.45 && this.body.loop !== 'fall' && this.vel.y < -3) this.body.play('fall', { loop: true, fade: 0.25 });
  }

  /** Past people, not through them: they give way to the side and one's own step shortens, though never to a standstill. */
  brush(dt) {
    const p = this.pos;
    const w = G.world.solid;
    for (const o of G.peds.list) {
      const q = o.pos;
      const x = q.x - p.x;
      const z = q.z - p.z;
      if (Math.abs(x) > 0.52 || Math.abs(z) > 0.52 || o.vehicle || o.seated || o.state !== 'foot' || o.health <= 0 || Math.abs(q.y - p.y) > 1) continue;
      const d = Math.hypot(x, z);
      const deep = 0.52 - d;
      if (deep <= 0) continue;
      const s = Math.sin(this.heading);
      const c = Math.cos(this.heading);
      const side = x * c - z * s < 0 ? -1 : 1;
      const nx = d > 0.05 ? x / d : c * side;
      const nz = d > 0.05 ? z / d : -s * side;
      const a = q.x;
      const b = q.z;
      const give = Math.min(deep, 2.4 * dt);
      q.x += nx * give * 0.5 + c * side * give * 0.8;
      q.z += nz * give * 0.5 - s * side * give * 0.8;
      w.push(q, 0.28, q.y);
      if (w.between(a, b, q.x, q.z, q.y + 0.5) || Math.abs(G.world.height(q.x, q.z, q.y + 0.5) - q.y) > 0.4) {
        q.x = a;
        q.z = b;
      }
      const back = Math.min(deep, this.real * dt * 0.55);
      p.x -= nx * back;
      p.z -= nz * back;
      w.push(p, 0.28, p.y);
    }
  }

  jump() {
    if (this.crouching) return (this.crouching = false);
    const over = this.obstacle();
    if (over) return void this.vault(over);
    if (this.stamina < 0.08) return;
    this.stamina -= 0.06;
    this.vel.y = G.cheats?.on.hop ? 13 : 4.6;
    this.onGround = false;
    this.pos.y += 0.02;
    this.body.play('jump', { from: 0.3, rate: 0.6, fade: 0.08, full: true });
  }

  /** A wall or fence in front that can be climbed: its top and the ground behind. */
  obstacle() {
    const w = G.world;
    const { solid } = w;
    const p = this.pos;
    const sx = Math.sin(this.heading);
    const sz = Math.cos(this.heading);
    let top = 0;
    let near = 1.15;
    for (let k = 0; k < 4; k++) {
      solid.hitSeg = null;
      const d = solid.ray(p.x, p.y + top + 0.35, p.z, sx, sz, 1.15);
      if (d >= 1.15 || !solid.hitSeg) break;
      near = Math.min(near, d);
      const h = solid.hitSeg.y1 - p.y;
      if (h <= top) break;
      top = h;
    }
    if (top < 0.45 || top > 2.35) return null;
    for (const far of [0.75, 1.1, 1.6]) {
      const to = { x: p.x + sx * (near + far), z: p.z + sz * (near + far) };
      if (w.surface(to.x, to.z) === SURF.building) return null;
      to.y = w.height(to.x, to.z, p.y + top + 0.3);
      // Nobody climbs over a parapet with a storey of air behind it.
      if (p.y - to.y > 3.2) return null;
      const q = { x: to.x, z: to.z };
      solid.push(q, 0.28, to.y);
      if (Math.hypot(q.x - to.x, q.z - to.z) < 0.2 && !G.vehicles.block(q, 0.28, to.y)) return { to, top: p.y + top, edge: { x: p.x + sx * near, z: p.z + sz * near } };
    }
    return null;
  }
  vault({ to, top, edge }) {
    const h = top - this.pos.y;
    this.state = 'climb';
    this.over = { t: 0, time: h > 1.25 ? 0.95 : 0.6, from: this.pos.clone(), to, top, edge };
    this.stamina = Math.max(0, this.stamina - 0.05);
    this.body.play(h > 0.9 ? 'climb' : 'jump_start', { rate: h > 1.25 ? 0.7 : h > 0.9 ? 1.1 : 1.5, from: h > 0.9 ? 0 : 0.2, to: h > 0.9 ? 1 : 0.9, full: true, fade: 0.1 });
  }
  climbing(dt) {
    const o = this.over;
    o.t = Math.min(1, o.t + dt / o.time);
    const up = clamp(o.t / 0.55, 0, 1);
    const on = clamp((o.t - 0.4) / 0.6, 0, 1);
    const e = on * on * (3 - 2 * on);
    this.pos.x = o.from.x + (o.to.x - o.from.x) * e;
    this.pos.z = o.from.z + (o.to.z - o.from.z) * e;
    const lift = o.from.y + (o.top + 0.05 - o.from.y) * Math.sin((up * Math.PI) / 2);
    this.pos.y = on > 0.5 ? lift + (Math.max(o.to.y, Math.min(lift, o.top - 0.3)) - lift) * (on - 0.5) * 2 : lift;
    if (o.t < 1) return;
    this.over = null;
    this.state = 'foot';
    this.onGround = this.pos.y - o.to.y < 0.25;
    this.vel.set(0, 0, 0);
  }

  /** The quick step sideways or back while fighting. */
  dash(dir) {
    if (this.stamina < 0.08) return false;
    this.stamina -= 0.08;
    this.dashing = { dir, t: 0.32, speed: 5.2 };
    const side = wrap(dir - this.heading);
    this.body.play(Math.abs(side) > 2.3 ? 'dodge_back' : Math.abs(side) < 0.8 ? 'jump_start' : side > 0 ? 'dodge_l' : 'dodge_r', { from: 0.06, to: 0.82, rate: 1.5, fade: 0.08 });
    return true;
  }

  landed(fall) {
    G.audio?.play?.('land', { at: this.pos, volume: clamp(fall / 9, 0.2, 1) });
    // On the run a hard landing is rolled off, and the run goes on.
    if (fall > 6 && fall < 12.5 && this.going > 4 && G.input.down('sprint') && this.enabled && !this.vehicle) {
      this.body.loop = null;
      void this.play('roll', { full: true, rate: 1.45, fade: 0.05 });
      G.cam.shake(clamp((fall - 4) * 0.03, 0, 0.25), 0.2);
      if (fall > 10) this.hurt((fall - 9.5) * 6, null);
      return;
    }
    if (fall > 5) {
      this.body.play('land', { from: 0.1, rate: 1.1, fade: 0.06, full: true });
      this.body.loop = null; // the fall is over
      G.cam.shake(clamp((fall - 4) * 0.05, 0, 0.5), 0.25);
    }
    if (fall > 8 && !G.cheats?.on.hop) this.hurt((fall - 7.5) * 9, null);
    if (fall > 10.5 && this.health > 0 && !G.cheats?.on.hop) this.ragdoll({ x: Math.sin(this.heading) * 2, y: 0, z: Math.cos(this.heading) * 2 });
  }

  /** What the hands hold: the phone, a `load` carried for somebody, the chosen weapon, the raised gun. */
  arm() {
    const i = G.input;
    const c = G.combat;
    const foot = this.state === 'foot';
    if (c && this.free && foot) {
      ARMS.forEach((id, n) => i.hit(`weapon${n + 1}`) && c.select(id));
      const have = ARMS.filter((id) => c.weapons[id]);
      // The wheel goes through what he carries; with bare hands only it moves the camera instead.
      const turn = i.hit('next') ? 1 : have.length > 1 && G.activities?.active?.id !== 'fight' ? Math.sign(i.turn) : 0;
      if (turn) c.select(have[(have.indexOf(c.weapon) + turn + have.length) % have.length]);
    }
    const weapon = c?.weapon ?? 'fists';
    const phone = foot && !!G.phone?.shown;
    const load = foot && !phone ? this.load : null;
    const gun = foot && !phone && !load && this.free && GUNS[weapon] && (G.cam.aiming || G.time < (this.raised ?? 0)) ? GUNS[weapon] : null;
    if (gun && i.hit('attack')) this.raised = G.time + 1;
    const [ready, pace] = foot && this.free && this.onGround ? READY[weapon] ?? [] : [];
    const slot = c?.reload;
    if (slot && slot !== this.loading && RELOAD[weapon] && foot && !/reload/.test(this.body.action?.name)) {
      const [clip, time] = RELOAD[weapon];
      this.body.play(clip, { rate: this.clips[clip].length / time, fade: 0.12, full: false });
    }
    this.loading = slot;
    const guard = foot && !!c?.guards?.get(this);
    const fights = foot && this.fighting();
    this.body.stance = this.speed || phone || load ? null : fights && !GUNS[weapon] ? 'guard' : this.health < 25 && !weapon.startsWith('p') ? 'idle_hurt' : null;
    const pose = phone ? 'phone' : load ? 'walk_carry' : gun ?? (guard ? 'block' : null) ?? (fights && weapon === 'bat' && this.speed < 2.2 ? 'bat_ready' : null) ?? (ready && this.speed < pace ? ready : null);
    if (pose !== this.pose) {
      this.pose = pose;
      this.body.overlay(pose);
    }
    this.body.aimPitch = gun ? G.cam.pitch : damp(this.body.aimPitch, 0, 10, G.dt);
    const kind = phone ? 'phone' : load ? load : foot && weapon !== 'fists' && !G.transit?.ride ? weapon : null;
    if (kind !== this.holding) {
      this.holding = kind;
      this.body.held = kind ? { kind, hand: 'right', lit: phone } : null;
    }
  }

  /** Is somebody who means him within a few steps? */
  fighting() {
    const list = G.combat?.fights;
    if (!list?.size) return false;
    for (const [p, f] of list) if (f.target === this && p.pos.distanceToSquared(this.pos) < 30) return true;
    return false;
  }

  // ---- health -------------------------------------------------------------------------------------------------------
  hurt(amount, by) {
    if (this.health <= 0 || G.police?.booking || !(amount > 0) || G.cheats?.on.safe) return;
    amount = worn(amount, PLAYER);
    const taken = Math.min(this.armor, amount * 0.7);
    this.armor -= taken;
    this.health = Math.max(0, this.health - (amount - taken));
    G.emit('hurt', { amount, by });
    if (this.health <= 0) this.dead(by);
  }
  dead(by) {
    if (this.died) return;
    this.died = true;
    this.health = 0;
    if (this.vehicle) this.exitDead = this.vehicle;
    if (!this.doll) this.ragdoll();
    G.emit('death', { char: this.id, by });
  }
  revive(health = 100) {
    this.unride();
    this.died = false;
    this.health = health;
    this.stamina = 1;
    this.over = this.dashing = this.goal = this.busy = this.boarding = null;
    this.crouching = this.walking = this.tired = false;
    this.stand();
    this.body.play('idle', { loop: true });
  }
  teleport(x, z, heading, y) {
    G.leisure?.rise(true);
    this.unride();
    this.over = this.dashing = this.goal = this.busy = this.boarding = null;
    this.going = 0;
    super.teleport(x, z, heading, y);
    if (this.state !== 'foot') this.state = 'foot';
    G.cam?.snap();
  }

  /** Movement only; the crowd draws the player together with everybody else. */
  update(dt) {
    this.tick(dt);
    if (this.health <= 0) {
      this.dead(null);
      return;
    }
    if ((this.quiet += dt) > REST && this.health < 100) this.health = Math.min(100, this.health + MEND * dt);
    if (this.vehicle) return this.drive(dt);
    if (this.over) return this.climbing(dt);
    // On a bench: game/leisure.js has the say.
    if (this.resting) return void (this.going = this.speed = 0);
    if (this.state === 'foot') {
      if (G.frame % 30 === 0 && G.world.surface(this.pos.x, this.pos.z) === SURF.building && this.pos.y < 300) {
        const out = G.world.solid.outside(this.pos.x, this.pos.z, this.pos.y);
        if (out) this.pos.set(out.x, G.world.height(out.x, out.z, this.pos.y + 0.6), out.z);
      }
      if (!G.transit?.ride) this.walkAbout(dt);
    } else this.going = this.speed = 0;
    this.body.look = this.watch ?? null;
    this.arm();
    if (!this.going && G.frame % 900 === 899 && !this.body.loop && rnd(0, 1) < 0.4) this.body.play('idle_fold', { loop: false });
  }
}
