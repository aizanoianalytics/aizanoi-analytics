/** Sixty blue beads against the evil eye hang about the city, on roofs and in quiet places: found, they bring luck. */
import * as THREE from '../vendor/three.module.min.js';
import { G, hash, money } from '../core/g.js';
import { SURF } from '../world/data.js';
import { inCity } from '../world/bounds.js';
import { BEADS, GIFTS, LUCK, spreadOut } from './roamrules.js';

const HIGH = 24;
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** The eye as it is painted on every one of them. */
function picture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  for (const [r, col] of [[64, '#12309c'], [44, '#f3f6fa'], [30, '#63b4e8'], [15, '#0b1030']]) {
    x.fillStyle = col;
    x.beginPath();
    x.arc(64, 64, r, 0, 7);
    x.fill();
  }
  x.fillStyle = '#ffffffcc';
  x.beginPath();
  x.arc(46, 40, 7, 0, 7);
  x.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Beads {
  constructor() {
    this.shown = new Map();
    this.list = this.place();
    for (const type of ['load', 'newGame']) G.on(type, () => {
      for (const m of this.shown.values()) m.removeFromParent();
      this.shown.clear();
      this.gifts = 0;
    });
  }
  /** The same places on every visit: the highest flat roofs far from each other, then corners without traffic. */
  place() {
    const w = G.world;
    const roofs = w.buildings.filter((b) => !b.own && !b.roof && b.top - b.base > 12 && b.x1 - b.x0 > 7 && b.z1 - b.z0 > 7 && this.middle(b))
      .map((b) => {
        // Beside the head of the stairs, not in it.
        const q = { x: b.x, z: b.z };
        for (const [x, z] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3]]) {
          const o = w.roofs.at(b.x + x, b.z + z);
          if (o?.b !== b || o.near < 1.2 || !this.clear(b.x + x, b.z + z, b.top)) continue;
          Object.assign(q, { x: b.x + x, z: b.z + z });
          break;
        }
        return { ...q, y: b.top + 1.25, roof: true };
      });
    const high = spreadOut(roofs, HIGH, G.places.kerem_home);
    const low = [];
    for (let i = -52; i < 42; i++) for (let j = -12; j < 53; j++) {
      const k = hash(i * 977 + j * 31337 + 5);
      const x = i * 115 + k * 90, z = j * 115 + hash(i * 71 + j * 131) * 90;
      if (!inCity(x, z, 25) || ![SURF.lawn, SURF.yard, SURF.paved, SURF.concrete].includes(w.surface(x, z))) continue;
      const n = w.nearestRoad(x, z);
      if (!n || n.d < n.road.width / 2 + 9 || n.d > 58) continue;
      const q = { x, z };
      if (w.solid.push(q, 0.7, w.terrain(x, z))) continue;
      low.push({ x, z, y: w.height(x, z) + 1.15 });
    }
    return [...high, ...spreadOut(low, BEADS - high.length, G.places.station_bes)].map((p, i) => ({ ...p, id: `bead_${String(i + 1).padStart(2, '0')}` }));
  }
  clear(x, z, y) {
    let ok = true;
    G.world.solid.near(x, z, 2.6, (s) => {
      if (s.ref !== 'stairhouse' || Math.abs(s.y0 - y) > 1.5) return;
      const mx = (s.ax + s.bx) / 2 - x, mz = (s.az + s.bz) / 2 - z;
      if (mx * mx + mz * mz < 7) ok = false;
    });
    return ok;
  }
  middle(b) {
    const q = G.world.roofs?.at(b.x, b.z);
    return q?.b === b && q.near > 2.4;
  }
  get found() {
    const c = G.state?.collected ?? {};
    let n = 0;
    for (const b of this.list) if (c[b.id]) n++;
    return n;
  }
  mesh() {
    if (!this.shape) {
      const eye = new THREE.MeshStandardMaterial({ map: picture(), roughness: 0.12, metalness: 0.1, emissive: '#2f66d8', emissiveIntensity: 0.55 });
      const rim = new THREE.MeshStandardMaterial({ color: '#12309c', roughness: 0.1, emissive: '#12309c', emissiveIntensity: 0.6 });
      this.shape = [new THREE.CylinderGeometry(0.3, 0.3, 0.07, 28).rotateX(Math.PI / 2), [rim, eye, eye]];
      this.halo = new THREE.SpriteMaterial({ map: this.glow(), color: '#6fb0ff', transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
    }
    const m = new THREE.Mesh(...this.shape);
    m.castShadow = true;
    const s = new THREE.Sprite(this.halo);
    s.scale.setScalar(1.7);
    m.add(s);
    G.scene.add(m);
    return m;
  }
  glow() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, '#ffffffaa');
    g.addColorStop(0.35, '#ffffff44');
    g.addColorStop(1, '#ffffff00');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  take(b) {
    G.state.collected[b.id] = true;
    this.shown.get(b.id)?.removeFromParent();
    this.shown.delete(b.id);
    const n = this.found;
    G.audio?.play?.('tea_glass', { at: null, volume: 0.9, rate: 1.25 });
    G.audio?.ui?.('ok');
    const luck = LUCK.find((l) => l.at === n);
    const pay = luck?.pay ?? 100;
    G.econ.add(pay, 'Blue bead');
    if (luck) {
      G.ui.banner(`${n} blue beads`, `+${money(pay)}${luck.gift ? ` · ${GIFTS[luck.gift]}` : ''}`, { color: '#4f8df0' });
      G.audio?.ui?.('win');
    } else G.ui.notify(`${n} of ${BEADS}. The evil eye looks elsewhere.`, { title: 'Blue bead', seconds: 3 });
    G.emit('bead', { id: b.id, n });
  }
  /** What luck has put by the front door: once in a day of the game. */
  porch() {
    const home = G.places[G.state.char === 'defne' ? 'defne_office' : 'kerem_home'];
    if (flat(home, G.player.pos) > 7 || G.player.vehicle || G.missions.active) return;
    const n = this.found;
    const day = Math.floor(G.sky.date / 864e5);
    const flags = G.state.flags;
    if (n < 10 || flags.porch === day) return;
    flags.porch = day;
    const got = [];
    if (n >= 10) (G.player.armor = 100), got.push('a vest');
    if (n >= 20) G.combat.give('torpil', 6), got.push('bangers');
    if (n >= 30) G.combat.give('pistol', 24), got.push('rounds');
    G.audio?.play?.('pickup', { volume: 0.8 });
    G.ui.notify(`By the door: ${got.join(', ')}.`, { title: 'Luck of the beads', seconds: 5 });
  }
  update() {
    if (G.mode !== 'play' || !G.state) return;
    const p = G.player;
    const at = p.vehicle?.pos ?? p.pos;
    if (G.frame % 20 === 11) {
      for (const b of this.list) {
        const near = flat(b, G.camera.position) < 230 && !G.state.collected[b.id];
        const m = this.shown.get(b.id);
        if (near && !m) {
          const q = this.mesh();
          q.position.set(b.x, b.y, b.z);
          this.shown.set(b.id, q);
        } else if (!near && m) {
          m.removeFromParent();
          this.shown.delete(b.id);
        }
      }
      this.porch();
    }
    for (const b of this.list) {
      const m = this.shown.get(b.id);
      if (!m) continue;
      m.rotation.y = G.time * 1.6;
      m.position.y = b.y + 0.08 * Math.sin(G.time * 2 + b.x);
      const r = p.vehicle?.aircraft ? 4.5 : p.vehicle || p.state === 'fly' ? 2.6 : 1.5;
      if (flat(b, at) < r && Math.abs(at.y + 1 - b.y) < r + 0.6 && p.health > 0) this.take(b);
    }
  }
}
export const installBeads = () => (G.beads = new Beads());
