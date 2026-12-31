/** The glass of tea a taxi driver has on the dashboard, small above the map: it sways with the car, and a rough drive empties it. */
import { G } from '../core/g.js';
import { FULL, glass, sway } from '../game/tearules.js';
import { installStyle } from './hud.js';

const W = 96, H = 118;
/** Half the width of the glass at a height, 0 the bottom, 1 the rim: the narrow waist of an ince belli. */
const half = (t) => 15 + 9.5 * Math.cos((t - 0.12) * 4.6) * (0.55 + 0.45 * t) + 6 * t * t;

export class TeaGlass {
  constructor() {
    installStyle('stunt');
    this.state = glass();
    this.node = document.createElement('canvas');
    this.node.className = 'bc-tea';
    this.node.width = W * 2;
    this.node.height = H * 2;
    this.node.setAttribute('aria-hidden', 'true');
    document.getElementById('ui').append(this.node);
    this.c = this.node.getContext('2d');
    this.next = 0;
  }
  get level() {
    return this.state.level;
  }
  /** Returns what was spilt in this step. */
  update(dt, v) {
    const fall = v.onGround === false ? 0 : (v.sp?.hv ?? 0) * 3;
    const lost = sway(this.state, { side: v.side ?? 0, ahead: v.accel ?? 0, jolt: Math.abs(fall) > 0.9 ? fall : 0 }, dt);
    if (G.time >= this.next || G.time < this.next - 1) {
      this.next = G.time + 0.04;
      this.draw();
    }
    return lost;
  }
  /** A crash: a good part of it goes over at once. */
  knock(dv) {
    const { state: s } = this;
    s.level = Math.max(0, s.level - Math.min(0.35, dv * 0.05));
    s.lost = 1;
    s.vx += 4;
  }
  draw() {
    const { c, state: s } = this;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, W, H);
    const cx = W / 2, floor = H - 17, tall = 76;
    const y = (t) => floor - t * tall;
    const shape = () => {
      c.beginPath();
      for (let i = 0; i <= 20; i++) c.lineTo(cx - half(i / 20), y(i / 20));
      for (let i = 20; i >= 0; i--) c.lineTo(cx + half(i / 20), y(i / 20));
      c.closePath();
    };
    // Saucer
    c.fillStyle = 'rgba(0,0,0,.28)';
    c.beginPath();
    c.ellipse(cx, floor + 8, 39, 8, 0, 0, 7);
    c.fill();
    c.fillStyle = '#f3ede0';
    c.beginPath();
    c.ellipse(cx, floor + 4, 38, 7.5, 0, 0, 7);
    c.fill();
    c.strokeStyle = '#b3392f';
    c.lineWidth = 1.6;
    c.beginPath();
    c.ellipse(cx, floor + 3.4, 32, 5.4, 0, 0, 7);
    c.stroke();
    if (s.level < FULL) {
      // What went over lies in the saucer.
      c.fillStyle = `rgba(150,52,16,${Math.min(0.75, (1 - s.level) * 1.4)})`;
      c.beginPath();
      c.ellipse(cx, floor + 3.6, 18 + 12 * (1 - s.level), 3.6, 0, 0, 7);
      c.fill();
    }
    // Tea
    c.save();
    shape();
    c.clip();
    const top = y(0.06 + 0.8 * s.level);
    // To the left the ground pulls, to the right the tea climbs.
    const rise = Math.tan(Math.max(-0.9, Math.min(0.9, s.x))) * 34, swell = s.z * 9;
    const fill = c.createLinearGradient(cx - 26, 0, cx + 26, 0);
    fill.addColorStop(0, '#7d2408');
    fill.addColorStop(0.45, '#d4581a');
    fill.addColorStop(1, '#8c2c0a');
    c.fillStyle = fill;
    if (s.level > 0.01) {
      c.beginPath();
      c.moveTo(0, top - rise - swell);
      c.quadraticCurveTo(cx, top + swell * 0.6, W, top + rise - swell);
      c.lineTo(W, H);
      c.lineTo(0, H);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(255,196,120,.85)';
      c.lineWidth = 1.6;
      c.stroke();
    }
    c.restore();
    // Glass
    shape();
    c.fillStyle = 'rgba(235,246,250,.1)';
    c.fill();
    c.strokeStyle = 'rgba(245,250,252,.85)';
    c.lineWidth = 1.7;
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.5)';
    c.lineWidth = 2.4;
    c.beginPath();
    for (let i = 3; i <= 17; i++) c.lineTo(cx - half(i / 20) + 5, y(i / 20));
    c.stroke();
    if (s.lost > 0.02) {
      const e = s.x > 0 ? 1 : -1;
      c.fillStyle = `rgba(206,88,26,${Math.min(1, s.lost * 1.6)})`;
      for (const [dx, dy, r] of [[8, -4, 3], [13, 6, 2.4], [5, 12, 2]]) {
        c.beginPath();
        c.arc(cx + e * (half(1) + dx - 6), y(1) + dy, r, 0, 7);
        c.fill();
      }
    }
  }
  remove() {
    this.node.remove();
  }
}
