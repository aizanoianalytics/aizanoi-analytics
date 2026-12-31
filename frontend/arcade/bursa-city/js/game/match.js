/** What an evening at the ground looks and sounds like. Rules in matchrules.js. */
import * as THREE from '../vendor/three.module.min.js';
import { G, clamp, damp, dist2, hash, pick, rnd } from '../core/g.js';
import { patch } from '../gfx/shading.js';
import { HOME, evening, heard, phase, score } from './matchrules.js';

/** Rows of the bowl as world/landmarks/stadium.js builds them: half axes of the first and of the last, heights, steps. */
const TIERS = [[42, 60, 26, 1.3, 11.1, 11], [65.5, 83.5, 30.5, 17.8, 14.6, 13]];
const SECTORS = 56;
const NEAR = 460;
const FAN_AREA = 330;
const oval = (ax, az, a) => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [Math.sign(c) * Math.abs(c) ** 0.82 * ax, Math.sign(s) * Math.abs(s) ** 0.82 * az];
};
const COATS = [0x168a3e, 0x168a3e, 0x0f6b30, 0xf0f1eb, 0xf0f1eb, 0x1c2024, 0x27324a, 0x5a3420, 0x7c2622];

export class MatchNight {
  constructor() {
    this.wait = 1;
    this.phase = null;
    this.joy = 0;
    this.gate = null;
    G.on('load', () => (this.day = null));
    G.on('newGame', () => (this.day = null));
  }
  get at() {
    return G.world.stadiumInfo ?? null;
  }
  /** Do people round here wear their colours tonight? */
  fans(pos) {
    return !!this.phase && !!this.at && dist2(pos.x, pos.z, this.at.cx, this.at.cz) < FAN_AREA * FAN_AREA;
  }

  /** On the grass while they play: nobody's place. */
  inside(p) {
    return this.phase === 'play' && dist2(p.x, p.z, this.at.cx, this.at.cz) < 66 * 66;
  }

  // ---- the stands ---------------------------------------------------------------------------------------------------
  /** Five thousand of them in one draw call, small in number of corners, each with a mind of its own when to jump. */
  build() {
    const { cx, cz, y0, heading } = this.at;
    const body = new THREE.BoxGeometry(0.46, 0.78, 0.3).translate(0, 0.39, 0);
    const head = new THREE.BoxGeometry(0.2, 0.24, 0.21).translate(0, 0.92, 0);
    const g = new THREE.BufferGeometry();
    const [pos, normal, skin, index] = [[], [], [], []];
    for (const [part, s] of [[body, 0], [head, 1]]) {
      const from = pos.length / 3;
      pos.push(...part.attributes.position.array);
      normal.push(...part.attributes.normal.array);
      for (let i = 0; i < part.attributes.position.count; i++) skin.push(s);
      // Sides, top and front: nobody sees the back of a full stand, and from behind the inside does as well.
      for (const [k, i] of part.index.array.entries()) if (![3, 5].includes(Math.floor(k / 6))) index.push(i + from);
      part.dispose();
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('skin', new THREE.Float32BufferAttribute(skin, 1));
    g.setIndex(index);
    this.uniforms = { uJoy: { value: 0 }, uBeat: { value: 0 }, uFlood: { value: 0 } };
    const material = patch(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), {
      key: 'stands',
      uniforms: this.uniforms,
      vertex: 'attribute float skin; uniform float uJoy; uniform float uBeat; varying float vSkin; varying float vSeat;',
      fragment: 'varying float vSkin; varying float vSeat; uniform float uFlood;',
      vs: { begin_vertex: /* glsl */ `
vSkin = skin;
vSeat = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
// Clapping sways, a goal lifts them off their seats, and not all at once.
float hop = abs(sin(uBeat * (5. + vSeat * 2.) + vSeat * 6.28));
transformed.y += hop * (uJoy * .55 * step(vSeat, .3 + uJoy) + .03);
transformed.x += sin(uBeat * 1.7 + instanceMatrix[3].x * .06) * .05 * position.y;` },
      fs: {
        color_fragment: 'if (vSkin > .5) diffuseColor.rgb = mix(vec3(.55, .34, .22), vec3(.09, .06, .05), step(.55, fract(vSeat * 7.)) * .55);',
        emissivemap_fragment: 'totalEmissiveRadiance += diffuseColor.rgb * uFlood;',
      },
    });
    const low = /low/.test(G.settings.quality);
    const spots = [];
    for (const [t, [ax, az, wide, y, high, steps]] of TIERS.entries()) for (let s = 0; s < steps; s++) for (let i = 0; i < SECTORS; i++) {
      // Stairs, the way in, and the rows nobody likes.
      if (i % 7 === 3 || (!t && s < 4 && (i === 0 || i === SECTORS - 1))) continue;
      const n = low ? 3 : 6;
      for (let k = 0; k < n; k++) {
        const r = hash(t * 7919 + s * 613 + i * 37 + k);
        if (r > (t && s > 9 ? 0.45 : 0.82)) continue;
        const a = ((i + (k + 0.25 + 0.5 * r) / n) / SECTORS) * Math.PI * 2;
        const w = (wide * (s + 0.42)) / steps;
        const [lx, lz] = oval(ax + w, az + w, a);
        spots.push([lx, y + (high * (s + 1)) / steps, lz, Math.atan2(-lx, -lz), r]);
      }
    }
    // Twenty-two on the grass, a referee, and the ball at the end of the list.
    this.first = spots.length;
    for (let i = 0; i < 23; i++) spots.push([0, 0.15, 0, 0, 0.5]);
    const m = (this.mesh = new THREE.InstancedMesh(g, material, spots.length));
    const M = new THREE.Matrix4();
    const color = new THREE.Color();
    spots.forEach(([x, y, z, h, r], i) => {
      m.setMatrixAt(i, M.makeRotationY(h).setPosition(x, y, z));
      const k = i - this.first;
      m.setColorAt(i, color.set(k < 0 ? COATS[Math.floor(r * 997) % COATS.length] : k < 11 ? 0x18a04a : k < 22 ? 0xd23a2e : 0x101010));
    });
    m.position.set(cx, y0, cz);
    m.rotation.y = heading;
    m.name = 'stands';
    m.frustumCulled = false;
    G.scene.add(m);
    this.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    m.add(this.ball);
    this.teams = Array.from({ length: 23 }, (_, i) => ({ x: 0, z: 0, h: 0, role: i % 11, side: i < 11 ? -1 : 1, ref: i === 22 }));
    // Their light in the haze over the roof, seen from half the city.
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const glow = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    glow.addColorStop(0, '#ffffff66');
    glow.addColorStop(0.45, '#d8ffe022');
    glow.addColorStop(1, '#ffffff00');
    x.fillStyle = glow;
    x.fillRect(0, 0, 64, 64);
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    this.halo.position.set(cx, y0 + 42, cz);
    this.halo.scale.set(330, 150, 1);
    G.scene.add(this.halo);
  }
  /** Eleven against eleven, from far enough: everybody keeps his place in the line and the nearest go for the ball. */
  play(dt, on) {
    const t = G.time;
    const b = (this.b ??= { x: 0, z: 0, to: { x: 0, z: 0 }, until: 0 });
    if (t > b.until) {
      b.until = t + rnd(0.9, 2.2);
      const shot = Math.random() < 0.14;
      b.to = { x: rnd(-24, 24) * (shot ? 0.15 : 1), z: shot ? pick([-44, 44]) : clamp(b.to.z + rnd(-24, 24), -44, 44) };
    }
    if (!on) b.to = { x: 0, z: 0 };
    b.x = damp(b.x, b.to.x, 1.5, dt);
    b.z = damp(b.z, b.to.z, 1.5, dt);
    this.ball.position.set(b.x, 0.28 + (on ? Math.abs(Math.sin(t * 1.9)) * 0.9 : 0), b.z);
    const M = (this.M ??= new THREE.Matrix4());
    this.teams.forEach((p, i) => {
      const line = p.role === 0 ? 43 : p.role < 5 ? 26 : p.role < 9 ? 8 : -9;
      const across = p.role === 0 ? 0 : (((p.role - 1) % 4) - 1.5) * 13;
      let [x, z] = [across + b.x * 0.35, p.side * line + b.z * (p.role ? 0.55 : 0.03)];
      if (p.ref) [x, z] = [b.x * 0.7 + 6, b.z * 0.8];
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (p.role && !p.ref && d < 9) [x, z] = [b.x + Math.sin(i * 2.4) * 1.1, b.z + Math.cos(i * 2.4) * 1.1];
      const [dx, dz] = [clamp(x, -31, 31) - p.x, clamp(z, -46, 46) - p.z];
      const far = Math.hypot(dx, dz);
      const step = Math.min(far, dt * (far > 4 ? 6 : 2.4));
      if (far > 0.05) {
        p.x += (dx / far) * step;
        p.z += (dz / far) * step;
        p.h = Math.atan2(dx, dz);
      }
      this.mesh.setMatrixAt(this.first + i, M.makeRotationY(p.h).setPosition(p.x, 0.12 + (far > 0.6 ? Math.abs(Math.sin(t * 9 + i)) * 0.09 : 0), p.z));
    });
    // Only the players move: the thousands in the stands need not travel to the graphics card again.
    const all = this.mesh.instanceMatrix;
    all.clearUpdateRanges();
    all.addUpdateRange(this.first * 16, 23 * 16);
    all.needsUpdate = true;
  }

  // ---- the gate -----------------------------------------------------------------------------------------------------
  /** Shut from the whistle to the end, unless somebody is still inside: he may stay, the stands have an opinion about it. */
  shut(on) {
    if (!this.gate) {
      const { cx, cz, y0, heading } = this.at;
      const [c, s] = [Math.cos(heading), Math.sin(heading)];
      const to = (x, z) => [cx + c * x + s * z, cz - s * x + c * z];
      const [a, b] = [to(99, -4.2), to(99, 4.2)];
      const wall = G.world.solid.addSeg(...a, ...b, -999, -998, 'stadium');
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.7, 8.4, 1, 12), new THREE.MeshStandardMaterial({ color: '#0f5729', roughness: 0.6, metalness: 0.3 }));
      const [x, z] = to(99, 0);
      mesh.position.set(x, y0 + 2.35, z);
      mesh.rotation.y = heading;
      mesh.castShadow = true;
      G.scene.add(mesh);
      this.gate = { wall, mesh, y0 };
    }
    const { wall, mesh, y0 } = this.gate;
    mesh.visible = on;
    [wall.y0, wall.y1] = on ? [y0 - 2, y0 + 5] : [-999, -998];
  }

  // ---- sound --------------------------------------------------------------------------------------------------------
  /** Two recordings of many people, slowed down until they are forty thousand: a hum, and the voice of a goal. */
  sound(d, dt) {
    const a = G.audio;
    if (!a?.play) return;
    const loud = this.phase && this.phase !== 'after' ? heard(d) : 0;
    if (!loud) {
      if (this.hum) for (const v of [this.hum, this.roar]) v.stop?.(2);
      this.hum = this.roar = null;
      return;
    }
    if (!this.hum) {
      const make = (name, rate, offset) => a.play(name, { loop: true, volume: 0, rate, offset, cut: 900, bus: 'ambience', group: 'ambience', priority: 3 });
      this.hum = make('market', 0.72, 0.3);
      this.roar = make('playground', 0.56, 0.1);
      this.wave = 0;
    }
    // Now and then an attack that comes to nothing.
    const play = this.phase === 'play';
    if (G.time > (this.surge ?? 0)) {
      this.surge = G.time + rnd(5, 15);
      if (play) this.wave = Math.max(this.wave, rnd(0.15, 0.45));
    }
    this.wave = damp(this.wave, 0, 0.45, dt);
    const cabin = a.inCabin?.() ? 0.35 : 1;
    const cut = (420 + 2600 * loud) * (cabin < 1 ? 0.6 : 1);
    if (G.frame % 12) return;
    const joy = Math.max(this.joy, this.wave);
    this.hum.set?.({ volume: loud * cabin * (play ? 0.75 : 0.4) * (1 + joy), cut, fade: 0.4 });
    this.roar.set?.({ volume: loud * cabin * joy * 1.5, cut: cut * 1.25, rate: 0.56 + 0.06 * joy, fade: 0.35 });
  }

  // ---- what happens -------------------------------------------------------------------------------------------------
  say(text, d) {
    if (d > 420 || G.ui.speaking || G.missions.active) return;
    G.ui.subtitle('Stadium announcer', text, 4);
  }
  goal(home, d) {
    const [us, them] = this.score;
    this.joy = home ? 1 : 0.12;
    this.say(home ? `GOOOL! ${HOME} ${us}, ${this.night.guest} ${them}!` : `${this.night.guest} have scored. ${us} to ${them}.`, d);
    if (home && d < 700) for (const v of G.vehicles.list) if (v.ambient && v.driver && Math.random() < 0.3 && dist2(v.pos.x, v.pos.z, G.camera.position.x, G.camera.position.z) < 90 * 90) void G.player.wait(rnd(0.3, 2.5)).then(() => !v.gone && v.honk(rnd(0.3, 0.9)));
  }
  /** Flags out of the windows, horns down the avenue. */
  convoy(d) {
    if (G.time < (this.next ?? 0) || d > 900) return;
    this.next = G.time + rnd(4, 8);
    const eye = G.camera.position;
    const some = G.vehicles.list.filter((v) => v.ambient && v.driver && !v.ambient.flags && !v.bike && !v.police && v.length < 5.4 && dist2(v.pos.x, v.pos.z, eye.x, eye.z) > 45 * 45);
    if (some.length) G.traffic.flags(pick(some), true);
  }
  update(dt) {
    if (!this.at || G.mode !== 'play') return;
    const { sky } = G;
    const p = G.player.vehicle?.pos ?? G.player.pos;
    const d = Math.hypot(p.x - this.at.cx, p.z - this.at.cz);
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.5;
      const day = sky.date.toISOString().slice(0, 10);
      if (day !== this.day) {
        this.day = day;
        this.night = evening(sky.date);
        this.score = score(this.night.goals, sky.hour);
      }
      const now = phase(sky.date, sky.hour);
      const near = d < NEAR && !!now;
      if (near && !this.mesh) this.build();
      if (this.mesh) {
        this.mesh.visible = near && now !== 'after' || near && sky.hour < 22.3;
        this.mesh.count = this.first + (now === 'play' && d > 46 ? 23 : 0);
        this.ball.visible = now === 'play' && d > 46;
        this.halo.visible = !!now && sky.night > 0.2;
        // From below or within it would be a veil over the picture.
        this.halo.material.opacity = 0.75 * clamp(sky.night, 0, 1) * clamp((d - 190) / 260, 0, 1);
      }
      if (this.at && (this.gate || near)) this.shut((now === 'play' || now === 'break') && (this.gate?.mesh.visible || d > 104));
      if (now === 'play' && d > 50 && near) for (const q of G.peds.crowd) if (!q.gone && !q.scene && this.inside(q.pos)) q.remove();
      if (now !== this.phase) this.turn(this.phase, now, d);
      this.phase = now;
      if (now === 'play' || now === 'after') {
        const s = score(this.night.goals, sky.hour);
        if (s[0] + s[1] > this.score[0] + this.score[1]) {
          const home = s[0] > this.score[0];
          this.score = s;
          this.goal(home, d);
        }
      }
      if (now === 'after' && this.score[0] > this.score[1] && sky.hour < 23.2) this.convoy(d);
      if (now === 'play' && d < 44 && Math.abs(p.y - this.at.y0) < 6 && G.time > (this.told ?? 0)) {
        this.told = G.time + 90;
        this.say('There is somebody on the pitch. No, he is not one of ours.', 0);
        this.wave = 0.9;
      }
    }
    this.joy = damp(this.joy, 0, this.joy > 0.3 ? 0.16 : 0.5, dt);
    this.sound(d, dt);
    if (!this.mesh?.visible) return;
    this.uniforms.uJoy.value = Math.min(1, this.joy * 1.3);
    this.uniforms.uBeat.value = G.time % 3600;
    this.uniforms.uFlood.value = 0.32 * clamp(sky.night * 1.4, 0, 1);
    if (this.ball.visible) this.play(dt, true);
  }
  turn(from, now, d) {
    const [us, them] = this.score;
    if (now === 'play' && from === 'before') {
      this.wave = 0.8;
      this.say(`Welcome to ${HOME} against ${this.night.guest}. Off we go!`, d);
    } else if (now === 'break') this.say(`Half time. ${us} to ${them}. The queue for the tea is on your left.`, d);
    else if (now === 'after' && from === 'play') {
      this.joy = us > them ? 0.9 : 0;
      this.say(us > them ? `It is over! ${us} to ${them}! Bursa does not sleep tonight!` : us === them ? `It is over. ${us} to ${them}. Drive home carefully.` : `It is over. ${us} to ${them}. We say nothing, and we say it loudly.`, d);
    }
  }
}
export const installMatch = () => (G.match = new MatchNight());
