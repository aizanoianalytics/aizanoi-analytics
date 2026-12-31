import { G, clamp } from '../core/g.js';
import { FAR, RAYS, answer, behind, roomOf } from './room.js';

const EVERY = 0.11; // seconds between two feelers
const mean = (a, b, k) => a + (b - a) * k;

/** The place round the listener: houses that answer a shot, the vault under a road, walls between ear and sound. */
export class Space {
  constructor(audio) {
    this.a = audio;
    const ctx = audio.ctx;
    this.walls = new Array(8).fill(FAR);
    this.at = 0;
    this.i = 0;
    this.turn = 0;
    this.room = roomOf(this.walls);
    // Everything that happens goes in here; how much of it comes back depends on the place.
    this.input = audio.node(1);
    const low = ctx.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 170;
    this.input.connect(low);
    const conv = (seconds, o) => {
      const c = ctx.createConvolver(), b = ctx.createBuffer(2, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
      for (const side of [0, 1]) b.copyToChannel(answer(ctx.sampleRate, seconds, o, side), side);
      c.normalize = true;
      c.buffer = b;
      return c;
    };
    this.hall = audio.node(0);
    low.connect(this.hall).connect(conv(1.7, { early: [[0.013, 0.5], [0.021, 0.42], [0.034, 0.3]], tail: 0.55, dull: 0.7, start: 0.008 })).connect(audio.wet);
    this.street = audio.node(0);
    this.delay = ctx.createDelay(0.5);
    this.delay.delayTime.value = 0.08;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 2600;
    low.connect(this.street).connect(this.delay).connect(soft).connect(conv(0.85, { early: [[0.001, 1], [0.047, 0.55], [0.083, 0.35], [0.131, 0.24]], tail: 0.3, dull: 0.75, start: 0.02 })).connect(audio.wet);
  }

  /** One feeler at a time: walls round the head, then a wall between the head and one of the sounds. */
  update(dt, voices) {
    this.at += dt;
    if (this.at < EVERY) return;
    this.at = 0;
    const solid = G.world?.solid, p = G.player?.pos;
    if (!p) return;
    const cabin = this.a.inCabin(), indoors = !!(G.covered || G.shops?.active || G.transit?.ride?.inside);
    if (solid?.ray) {
      for (let k = 0; k < 2; k++) {
        const [dx, dz] = RAYS[this.i];
        this.walls[this.i] = solid.ray(p.x, p.y + 2.2, p.z, dx, dz, FAR);
        this.i = (this.i + 1) % 8;
      }
      this.listen(voices);
    }
    let roof = 0;
    if (!indoors && G.world.height && Math.abs(p.y) < 300) {
      const over = G.world.height(p.x, p.z) - p.y;
      if (over > 2.2 && over < 14) roof = over;
    }
    const room = roomOf(this.walls, { roof, indoors, station: this.a.ambience?.area === 'station' });
    this.room = room;
    const t = this.a.ctx.currentTime, dry = cabin ? 0.35 : 1;
    this.hall.gain.setTargetAtTime(0.75 * room.hall * dry, t, 0.25);
    this.street.gain.setTargetAtTime(0.8 * room.street * dry, t, 0.35);
    if (Math.abs(this.delay.delayTime.value - room.slap) > 0.02) this.delay.delayTime.setTargetAtTime(room.slap, t, 0.6);
  }

  listen(voices) {
    const list = [...voices].filter((v) => v.at && !v.stopping && !v.near);
    for (let k = Math.min(3, list.length); k--;) {
      const v = list[this.turn++ % list.length], shut = this.shut(v.at);
      v.wall = mean(v.wall ?? shut, shut, 0.55);
    }
  }

  /** Is there a wall between the head and a place? */
  shut(at) {
    const p = G.player?.pos, solid = G.world?.solid;
    if (!p || !at || !solid?.ray) return 0;
    const dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz);
    // Over the roofs a sound comes down freely: birds, a helicopter.
    if (d < 5 || d > 130 || (at.y ?? 0) - p.y > 9) return 0;
    return solid.ray(p.x, p.y + 1.6, p.z, dx / d, dz / d, d - 1.2) < d - 1.3 ? 1 : 0;
  }

  through(v, gain, cut) {
    if (!v.wall) return { gain, cut };
    const b = behind(clamp(v.wall, 0, 1), cut);
    return { gain: gain * b.gain, cut: b.cut };
  }
}
