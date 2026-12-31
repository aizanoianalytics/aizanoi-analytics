import * as THREE from '../vendor/three.module.min.js';
import { G, clamp } from '../core/g.js';
import { U } from './shading.js';

const CAP = 112;
const HALOS = CAP * 10;
const POOLS = CAP * 3;
const COLS = 3;
const ROWS = 5;
const BEAMS = 48;
const GRID = (COLS + 1) * (ROWS + 1);

const HEAD = [1.0, 0.90, 0.72];
const TAIL = [1.0, 0.025, 0.012];
const AMBER = [1.0, 0.36, 0.015];
const REV = [0.95, 0.96, 1.0];
const RED = [1.0, 0.028, 0.022];
const BLUE = [0.04, 0.24, 1.0];
const BROKEN = { head_l: 1, head_r: 2, tail_l: 4, tail_r: 8 };

function buffer(g, name, count, size, instanced = false) {
  const A = instanced ? THREE.InstancedBufferAttribute : THREE.BufferAttribute;
  const a = new A(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute(name, a);
  return a;
}

function upload(a, n) {
  if (!n) return;
  a.clearUpdateRanges();
  a.addUpdateRange(0, n * a.itemSize);
  a.needsUpdate = true;
}

const fog = /* glsl */ `
uniform vec4 uFogA, uFogB;
float transmission(vec3 p) {
  float dy = (p.y - cameraPosition.y) * uFogB.w;
  float h = abs(dy) > .001 ? (1. - exp(-dy)) / dy : 1.;
  return exp(-length(p - cameraPosition) * uFogA.w * exp(-max(cameraPosition.y, 0.) * uFogB.w) * h);
}`;

function mesh(geo, vert, frag, pool) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uFogA: U.uFogA, uFogB: U.uFogB, uSky: U.uSky },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: pool,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const m = new THREE.Mesh(geo, mat);
  m.name = pool ? 'car light pools' : 'car lamp halos';
  m.renderOrder = pool ? 4 : 12;
  m.frustumCulled = false;
  m.visible = false;
  G.scene.add(m);
  return m;
}

export class CarLights {
  constructor() {
    const plane = new THREE.PlaneGeometry(2, 2);
    const geo = new THREE.InstancedBufferGeometry().copy(plane);
    plane.dispose();
    this.haloAt = buffer(geo, 'haloAt', HALOS, 4, true);
    this.haloColor = buffer(geo, 'tint', HALOS, 4, true);
    this.haloFlare = buffer(geo, 'flare', HALOS, 2, true); // x: anamorphic streak, y: view-z bias
    this.halos = mesh(geo, HALO_V, HALO_F, false);
    geo.instanceCount = 0;

    const ground = new THREE.BufferGeometry();
    this.poolAt = buffer(ground, 'position', POOLS * GRID, 3);
    this.poolUv = buffer(ground, 'poolUv', POOLS * GRID, 3); // u, v, mode (0=twin, 1=single/beacon, 2=tail wash)
    this.poolColor = buffer(ground, 'tint', POOLS * GRID, 4);
    const ix = new Uint16Array(POOLS * COLS * ROWS * 6);
    let k = 0;
    for (let p = 0; p < POOLS; p++) {
      for (let z = 0; z < ROWS; z++) {
        for (let x = 0; x < COLS; x++) {
          const i = p * GRID + z * (COLS + 1) + x;
          const j = i + COLS + 1;
          ix[k++] = i; ix[k++] = j; ix[k++] = i + 1;
          ix[k++] = i + 1; ix[k++] = j; ix[k++] = j + 1;
        }
      }
    }
    ground.setIndex(new THREE.BufferAttribute(ix, 1));
    ground.setDrawRange(0, 0);
    this.pools = mesh(ground, POOL_V, POOL_F, true);

    // The light that hangs in the air before the lamps: a flat strip turned to the eye, broad and faint at its far end.
    const strip = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0);
    const air = new THREE.InstancedBufferGeometry().copy(strip);
    strip.dispose();
    this.beamAt = buffer(air, 'beamAt', BEAMS, 4, true); // the lamp, strength
    this.beamTo = buffer(air, 'beamTo', BEAMS, 4, true); // where it points, length
    this.beams = mesh(air, BEAM_V, BEAM_F, false);
    this.beams.name = 'car light beams';
    air.instanceCount = 0;
    this.nBeam = 0;

    this.at = new THREE.Vector3();
    this.headL = new THREE.Vector3();
    this.headR = new THREE.Vector3();
    this.body = new THREE.Matrix4();
    this.nHalo = 0;
    this.nPool = 0;
    this.clock = 0;
    this.cost = 0;
  }

  halo(x, y, z, size, rgb, alpha, streak = 0.25, bias = 0.22) {
    if (alpha < 0.004 || this.nHalo >= HALOS) return;
    const i = this.nHalo++;
    this.haloAt.setXYZW(i, x, y, z, size);
    this.haloColor.setXYZW(i, rgb[0], rgb[1], rgb[2], alpha);
    this.haloFlare.setXY(i, streak, bias);
  }

  beam(p, s, c, pitch, length, alpha) {
    if (alpha < 0.004 || this.nBeam >= BEAMS) return;
    const i = this.nBeam++;
    this.beamAt.setXYZW(i, p.x, p.y, p.z, alpha);
    this.beamTo.setXYZW(i, s, Math.sin(pitch) - 0.045, c, length);
  }

  pool(x, y, z, s, c, length, nearW, farW, rgb, alpha, mode = 0, slopePitch = 0, sampleTerrain = true) {
    if (alpha < 0.003 || this.nPool >= POOLS) return;
    let i = this.nPool++ * GRID;
    const world = G.world;
    const sinP = Math.sin(slopePitch);
    for (let j = 0; j <= ROWS; j++) {
      const v = j / ROWS;
      const d = length * v;
      const cx = x + s * d;
      const cz = z + c * d;
      const expectedY = y + sinP * d;
      const span = nearW + (farW - nearW) * v;
      for (let k = 0; k <= COLS; k++, i++) {
        const u = (k * 2) / COLS - 1;
        const side = span * u;
        const px = cx + c * side;
        const pz = cz - s * side;
        const h = sampleTerrain ? world.height(px, pz, expectedY + 1.2) : expectedY;
        this.poolAt.setXYZ(i, px, h + 0.028, pz);
        this.poolUv.setXYZ(i, u, v, mode);
        const drop = Math.abs(h - expectedY);
        const keep = clamp(1.65 - drop * 0.85, 0, 1);
        this.poolColor.setXYZW(i, rgb[0], rgb[1], rgb[2], alpha * keep);
      }
    }
  }

  lamp(v, key, side, front, s, c, out = this.at) {
    const at = v.look.model.at;
    const p = at[key] ?? (v.bike ? at[front ? 'head' : 'tail'] : null);
    if (p && (p.x || p.y || p.z)) {
      out.set(p.x, p.y, p.z).applyMatrix4(this.body).applyMatrix4(v.look.group.matrix);
      out.x += s * (front ? 0.06 : -0.06);
      out.z += c * (front ? 0.06 : -0.06);
    } else {
      v.point(v.bike ? 0 : side * v.width * 0.36, v.height * 0.4, (front ? 1 : -1) * v.length * 0.48, out);
    }
    return !(v.broken & BROKEN[key]);
  }

  update(dt) {
    const t0 = performance.now();
    this.clock += dt;
    this.nHalo = 0;
    this.nPool = 0;
    this.nBeam = 0;
    const eye = G.camera?.position;
    const list = G.vehicles?.list;
    if (eye && list) {
      const night = G.sky?.night ?? 0;
      const wet = G.sky?.wet ?? 0;
      const fogLift = clamp((U.uFogA.value.w - 0.0005) * 90, 0, 0.45);
      const now = G.sky?.now;
      const mist = clamp((now?.rain ?? 0) * 0.8 + fogLift * 2.2 + (now?.snow ?? 0) * 0.6, 0, 1);
      for (let i = 0; i < list.length; i++) {
        const v = list[i];
        if (v.exploded || v.spec.engine === 'none') continue;
        const pos = v.pos;
        const dx = eye.x - pos.x;
        const dz = eye.z - pos.z;
        const d2 = dx * dx + dz * dz + (eye.y - pos.y) ** 2;
        if (d2 >= 14400) continue;
        const a = v.look.seen;
        const lit = a[8] > 0 || v.lights === true;
        const stop = a[9];
        const left = a[10];
        const right = a[11];
        const rev = a[12];
        if (!lit && !stop && !left && !right && !rev && !v.siren) continue;

        const d = Math.sqrt(d2);
        const fade = clamp((120 - d) / 24, 0, 1);
        const s = Math.sin(v.heading);
        const c = Math.cos(v.heading);
        const view = (dx * s + dz * c) / Math.max(1, d);
        const front = Math.max(0, view);
        const back = Math.max(0, -view);
        const distBoost = clamp(d * 0.0032, 0, 0.28);
        v.bodyMatrix(this.body);

        let goodL = false;
        let goodR = false;
        const own = !v.bike && G.cam?.within && G.player?.vehicle === v; // the bonnet hides them from the seat
        const sides = v.bike ? 1 : 2;
        for (let side = 0; side < sides; side++) {
          const sign = side ? -1 : 1;
          const ind = side ? right : left;
          const headOut = side ? this.headR : this.headL;
          const goodHead = this.lamp(v, side ? 'head_r' : 'head_l', sign, true, s, c, headOut);
          if (side === 0) goodL = goodHead;
          else goodR = goodHead;

          if (goodHead && lit && !own) {
            // Stronger glare when looking into the headlights, with soft atmospheric scatter from the side.
            const direct = 0.07 + 1.15 * front ** 3 + 0.14 * front;
            const alpha = fade * (0.24 + night * 0.72 + wet * 0.14 + fogLift) * direct;
            const haloSize = 0.2 + front * (0.52 + distBoost + wet * 0.18 + fogLift * 0.22);
            this.halo(headOut.x, headOut.y, headOut.z, haloSize, HEAD, alpha, 0.52 + front * 0.55, 0.24);
          }

          if (goodHead && lit && d < 90) this.beam(headOut, s, c, v.groundPitch ?? 0, 9 + 5 * mist, fade * (night * 0.017 + (0.2 + night) * mist * 0.016) * (own ? 0.5 : 1));

          if (v.bike) {
            if (left) this.halo(headOut.x + c * 0.22, headOut.y - 0.06, headOut.z - s * 0.22, 0.24 + distBoost * 0.45, AMBER, fade * (0.22 + front) * (0.55 + night * 0.85), 0.12, 0.18);
            if (right) this.halo(headOut.x - c * 0.22, headOut.y - 0.06, headOut.z + s * 0.22, 0.24 + distBoost * 0.45, AMBER, fade * (0.22 + front) * (0.55 + night * 0.85), 0.12, 0.18);
          } else if (ind && !own) {
            this.halo(headOut.x + sign * c * 0.18, headOut.y, headOut.z - sign * s * 0.18, 0.28 + distBoost * 0.5, AMBER, fade * (0.24 + front * 0.95) * (0.55 + night * 0.85), 0.18, 0.22);
          }

          const goodTail = this.lamp(v, side ? 'tail_r' : 'tail_l', sign, false, s, c, this.at);
          const tp = this.at;
          if (goodTail && (lit || stop)) {
            const tailStr = (lit ? 0.22 + night * 0.56 : 0) + stop * 1.15;
            const tailAlpha = fade * (0.12 + back * 0.95) * tailStr;
            this.halo(tp.x, tp.y, tp.z, 0.24 + distBoost * 0.45 + stop * 0.22, TAIL, tailAlpha, 0.22 + stop * 0.25, 0.22);
          }
          if (goodTail && rev > 0.5) {
            this.halo(tp.x - sign * c * 0.14, tp.y - 0.04, tp.z + sign * s * 0.14, 0.22 + distBoost * 0.35, REV, fade * (0.14 + back * 0.85) * (0.45 + night * 0.7), 0.1, 0.2);
          }
          if (v.bike) {
            if (left) this.halo(tp.x + c * 0.18, tp.y, tp.z - s * 0.18, 0.22 + distBoost * 0.4, AMBER, fade * (0.2 + back) * (0.55 + night * 0.85), 0.12, 0.18);
            if (right) this.halo(tp.x - c * 0.18, tp.y, tp.z + s * 0.18, 0.22 + distBoost * 0.4, AMBER, fade * (0.2 + back) * (0.55 + night * 0.85), 0.12, 0.18);
          } else if (ind) {
            this.halo(tp.x + sign * c * 0.15, tp.y, tp.z - sign * s * 0.15, 0.26 + distBoost * 0.45, AMBER, fade * (0.22 + back * 0.92) * (0.55 + night * 0.85), 0.15, 0.22);
          }
        }

        // Combined twin-beam headlight ground pool (calibrated for 2.1x night post exposure).
        const conform = d < 72;
        if (lit && (goodL || goodR) && (night > 0.06 || wet > 0.45)) {
          const beamAlpha = fade * (night * 0.115 + wet * 0.045 * (0.3 + night)) * (v.bike ? 0.72 : 1);
          if (goodL && goodR && !v.bike) {
            const ox = (this.headL.x + this.headR.x) * 0.5 + s * 0.35;
            const oz = (this.headL.z + this.headR.z) * 0.5 + c * 0.35;
            this.pool(ox, pos.y, oz, s, c, 17, v.width * 0.58, 4.4, HEAD, beamAlpha, 0, v.groundPitch ?? 0, conform);
          } else {
            const src = goodL ? this.headL : this.headR;
            this.pool(src.x + s * 0.3, pos.y, src.z + c * 0.3, s, c, 14, 0.55, 2.8, HEAD, beamAlpha * 0.85, 1, v.groundPitch ?? 0, conform);
          }
        }

        // Soft red tail/brake ground reflection behind nearby braking or wet-road vehicles.
        if ((stop > 0.2 || wet > 0.35) && (lit || stop > 0.2) && d < 46 && (night > 0.15 || wet > 0.35)) {
          const rearAlpha = fade * clamp((night * 0.05 + wet * 0.065) * (lit ? 0.55 : 0) + stop * (0.045 + night * 0.075 + wet * 0.065), 0, 0.145);
          const rx = pos.x - s * (v.length * 0.48 + 0.1);
          const rz = pos.z - c * (v.length * 0.48 + 0.1);
          this.pool(rx, pos.y, rz, -s, -c, 4.4 + stop * 1.4, v.width * 0.48, v.width * 1.0, TAIL, rearAlpha, 2, -(v.groundPitch ?? 0), true);
        }

        if (v.siren) this.beacon(v, fade, night, wet, distBoost);
      }
    }

    this.halos.geometry.instanceCount = this.nHalo;
    this.pools.geometry.setDrawRange(0, this.nPool * COLS * ROWS * 6);
    this.halos.visible = this.nHalo > 0;
    this.pools.visible = this.nPool > 0;
    upload(this.haloAt, this.nHalo);
    upload(this.haloColor, this.nHalo);
    upload(this.haloFlare, this.nHalo);
    this.beams.geometry.instanceCount = this.nBeam;
    this.beams.visible = this.nBeam > 0;
    upload(this.beamAt, this.nBeam);
    upload(this.beamTo, this.nBeam);
    const n = this.nPool * GRID;
    upload(this.poolAt, n);
    upload(this.poolUv, n);
    upload(this.poolColor, n);
    this.cost = performance.now() - t0;
  }

  beacon(v, fade, night, wet, distBoost) {
    const t = v.look.seen[14] || this.clock + v.uid;
    const pulse = (t * 10.4) % 1 >= 0.35 ? 1 : 0.28;
    const redSide = (t * 2.6) % 1 >= 0.5;
    const isAmb = v.id === 'ambulans';
    const primaryRgb = isAmb ? BLUE : redSide ? RED : BLUE;
    const secondaryRgb = isAmb ? BLUE : redSide ? BLUE : RED;
    const p = v.look.model.at.lightbar;
    const bx = p?.x ?? 0;
    const by = (p?.y || v.height) + 0.12;
    const bz = p?.z ?? 0;

    // Active strobe side + faint opposite-side glow
    this.at.set(bx + (redSide ? 0.36 : -0.36), by, bz).applyMatrix4(this.body).applyMatrix4(v.look.group.matrix);
    this.halo(this.at.x, this.at.y, this.at.z, (0.64 + night * 0.32 + distBoost) * (0.75 + 0.25 * pulse), primaryRgb, fade * (0.78 + night * 1.25) * pulse, 0.72, 0.26);

    this.at.set(bx + (redSide ? -0.36 : 0.36), by, bz).applyMatrix4(this.body).applyMatrix4(v.look.group.matrix);
    this.halo(this.at.x, this.at.y, this.at.z, 0.38 + night * 0.16 + distBoost * 0.6, secondaryRgb, fade * (0.18 + night * 0.34), 0.28, 0.24);

    // Sweeping coloured ground pools rotating around the vehicle
    const angle = t * 9.5 + (redSide ? 0 : Math.PI);
    const s = Math.sin(angle);
    const c = Math.cos(angle);
    const power = fade * (0.09 + night * 0.28 + wet * 0.12) * (0.72 + 0.28 * pulse);
    this.pool(v.pos.x + s * 0.7, v.pos.y, v.pos.z + c * 0.7, s, c, 9.5, 1.2, 4.8, primaryRgb, power, 1, 0, true);
    this.pool(v.pos.x - s * 0.7, v.pos.y, v.pos.z - c * 0.7, -s, -c, 6.8, 1.0, 3.6, secondaryRgb, power * 0.55, 1, 0, true);
  }
}

const HALO_V = /* glsl */ `
attribute vec4 haloAt, tint;
attribute vec2 flare;
varying vec2 q;
varying vec4 col;
varying float vStreak;
${fog}
void main() {
  vec4 p = viewMatrix * vec4(haloAt.xyz, 1.);
  // Nudge billboard slightly towards camera so bumper/lens depth never clips the glow.
  p.z += min(flare.y, max(-p.z - .35, 0.));
  p.xy += position.xy * haloAt.w;
  q = position.xy;
  vStreak = flare.x;
  col = vec4(tint.rgb, tint.a * transmission(haloAt.xyz));
  gl_Position = projectionMatrix * p;
}`;

const HALO_F = /* glsl */ `
varying vec2 q;
varying vec4 col;
varying float vStreak;
void main() {
  vec2 p = abs(q);
  float r = dot(q, q);
  float rim = 1. - smoothstep(.35, 1., r);
  float core = exp(-r * 42.) * .82 + exp(-r * 7.2) * .56;
  float streak = exp(-p.x * 4.2 - p.y * 28.) * .38 * vStreak;
  float crossG = exp(-p.y * 7.5 - p.x * 24.) * .12 * vStreak;
  float glow = (core + streak + crossG) * rim;
  if (glow * col.a < .003) discard;
  gl_FragColor = vec4(col.rgb, glow * col.a);
}`;

const BEAM_V = /* glsl */ `
attribute vec4 beamAt, beamTo;
varying vec2 q;
varying float a;
${fog}
void main() {
  vec3 dir = normalize(beamTo.xyz), mid = beamAt.xyz + dir * position.y * beamTo.w;
  vec3 eye = normalize(cameraPosition - mid), side = normalize(cross(dir, eye) + 1e-4);
  // Right into the lamp the strip would be seen from its end: there the halo does the work.
  a = beamAt.w * transmission(mid) * smoothstep(.02, .35, length(cross(dir, eye)))
    * smoothstep(3., 16., distance(mid, cameraPosition)); // from within it is no beam but the road that is bright
  q = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(mid + side * position.x * (.16 + position.y * 2.1), 1.);
}`;

const BEAM_F = /* glsl */ `
varying vec2 q;
varying float a;
void main() {
  float x = 1. - abs(q.x);
  float g = x * x * (3. - 2. * x) * exp(-q.y * 3.2) * (1. - q.y) * smoothstep(0., .1, q.y) * a;
  if (g < .0015) discard;
  gl_FragColor = vec4(1., .92, .76, g);
}`;

const POOL_V = /* glsl */ `
attribute vec3 poolUv;
attribute vec4 tint;
varying vec3 q;
varying vec4 col;
${fog}
void main() {
  q = poolUv;
  col = vec4(tint.rgb, tint.a * transmission(position));
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}`;

const POOL_F = /* glsl */ `
varying vec3 q;
varying vec4 col;
uniform vec4 uSky;
void main() {
  float u = q.x;
  float v = q.y;
  float mode = q.z;
  float a;
  if (mode < .5) {
    // Twin dipped-beam cones merging downrange + glossy wet-road streaks
    float nearMask = 1. - smoothstep(.0, .45, v);
    float twin = exp(-pow(abs(u) - .34 * (1. - v * .45), 2.) * mix(16., 3.5, v));
    float broad = 1. - smoothstep(.06, .92, abs(u));
    float bowl = mix(broad * broad, twin, nearMask * .7) * (1. - smoothstep(.78, .98, abs(u)));
    float along = smoothstep(0., .08, v) * exp(-v * 1.9) * (1. - smoothstep(.62, .98, v));
    float wetStreak = (exp(-abs(u - .26) * 11.) + exp(-abs(u + .26) * 11.)) * smoothstep(.06, .28, v) * exp(-v * 1.4) * (1. - v) * uSky.y * .65;
    a = (bowl * along + wetStreak) * col.a;
  } else if (mode < 1.5) {
    // Single headlight / sweeping police beacon cone with feathering edges
    float bowl = 1. - smoothstep(.05, .90, abs(u));
    float along = smoothstep(0., .12, v) * exp(-v * 1.6) * (1. - smoothstep(.55, .96, v));
    float wetStreak = exp(-abs(u) * 7.) * along * uSky.y * .45;
    a = (bowl * bowl * along + wetStreak) * col.a;
  } else {
    // Soft rear tail/brake light glow on road
    float bowl = 1. - smoothstep(.05, .90, abs(u));
    float along = smoothstep(0., .08, v) * exp(-v * 2.1) * (1. - smoothstep(.55, .96, v));
    float wetStreak = (exp(-abs(u - .32) * 8.5) + exp(-abs(u + .32) * 8.5)) * along * uSky.y * .52;
    a = (bowl * along * .62 + wetStreak) * col.a;
  }
  if (a < .003) discard;
  gl_FragColor = vec4(col.rgb, a);
}`;
