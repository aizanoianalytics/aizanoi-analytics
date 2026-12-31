/** Beside whoever runs a course again goes a pale blue shape: his own best run. Rules and format in ghostrules.js. */
import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { Mesher } from '../gfx/mesher.js';
import { Models } from '../veh/models.js';
import { installStyle } from '../ui/hud.js';
import { Recorder, gap, gapText, keep, pack, unpack, where } from './ghostrules.js';

const STORE = 'bursa-city-ghosts';
const load = () => {
  try {
    const all = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
};

/** Light round the edges, next to nothing in the middle: one sees the road through it. It fades where it would cover one's own car. */
const skin = () => new THREE.ShaderMaterial({
  uniforms: { near: { value: 1 } },
  vertexShader: `varying vec3 n; varying vec3 e;
    void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); e = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
  fragmentShader: `uniform float near; varying vec3 n; varying vec3 e;
    void main() { float f = pow(1.0 - abs(dot(normalize(n), normalize(e))), 1.6); gl_FragColor = vec4(vec3(.42, .78, 1.) * (.5 + 1.1 * f), (.16 + .62 * f) * near); }`,
  transparent: true, depthWrite: true, side: THREE.FrontSide,
});

/** A runner of a few simple shapes, legs and arms by themselves; under a wing for the rounds in the air. */
function runner(material, wing) {
  const group = new THREE.Group();
  const part = (fn, at) => {
    const m = new Mesher();
    fn(m);
    const mesh = new THREE.Mesh(m.build(), material);
    mesh.position.set(...at);
    group.add(mesh);
    return mesh;
  };
  part((m) => m.sphere(0, 1.62, 0, 0.115, 10, 8, 1.2).tube(0, 0.92, 0, 0.13, 0.19, 0.5, 10).sphere(0, 1.42, 0, 0.19, 10, 5, 0.55), [0, 0, 0]);
  const limbs = [-1, 1].flatMap((s) => [
    [part((m) => m.tube(0, -0.92, 0, 0.055, 0.09, 0.92, 7), [s * 0.1, 0.94, 0]), s],
    [part((m) => m.tube(0, -0.6, 0, 0.035, 0.05, 0.6, 6), [s * 0.23, 1.42, 0]), -s],
  ]);
  if (wing) part((m) => {
    for (let i = -4; i < 4; i++) {
      const at = (k) => [Math.sin(k * 0.2) * 5.6, 1.4 + Math.cos(k * 0.2) * 5.6];
      const [a, b] = [at(i), at(i + 1)];
      m.quad([a[0], a[1], 1], [b[0], b[1], 1], [b[0], b[1], -1.1], [a[0], a[1], -1.1]);
      m.quad([b[0], b[1], 1], [a[0], a[1], 1], [a[0], a[1], -1.1], [b[0], b[1], -1.1]);
    }
  }, [0, 0, 0]);
  return { group, step: (t, speed) => { for (const [m, s] of limbs) m.rotation.x = Math.sin(t * (4 + speed)) * s * Math.min(0.9, speed * 0.16); } };
}
function car(id, material) {
  const group = new THREE.Group();
  const m = Models.list[id];
  // The coarse model does: nobody looks for the door handles of a ghost.
  group.add(new THREE.Mesh(m.mid ?? m.far, material));
  return { group, step: () => {} };
}

/** One run of a course: `id` its name, `shape` a kind of vehicle, 'run' or 'sky', `gates` how many there are today. */
export class GhostRun {
  constructor(id, shape, gates = 0) {
    this.id = id;
    this.rec = new Recorder();
    this.best = unpack(load()[id]);
    this.at = {};
    // A parked car can move or drop one of them: then the shape runs along, but there is nothing to compare at the gates.
    if (gates && this.best && this.best.gates.length !== gates) this.best.gates = [];
    if (this.best) {
      this.material = skin();
      this.body = Models.list[shape] ? car(shape, this.material) : runner(this.material, shape === 'sky');
      this.body.group.traverse((o) => { o.castShadow = o.receiveShadow = false; o.renderOrder = 3; });
      this.body.group.rotation.order = 'YXZ';
      G.scene.add(this.body.group);
    }
    installStyle('stunt');
    this.said = document.createElement('div');
    this.said.className = 'bc-gap';
    this.said.setAttribute('aria-live', 'polite');
    document.getElementById('ui').append(this.said);
  }
  /** `o`: whoever runs, a vehicle or a person. */
  tick(dt, o) {
    const { rec, best } = this;
    rec.tick(dt, o.pos, o.heading);
    if (this.until && G.time > this.until) {
      this.until = 0;
      this.said.classList.remove('is-on');
    }
    if (!best) return;
    const g = where(best, rec.t, this.at);
    const { group } = this.body;
    group.position.set(g.x, g.y, g.z);
    group.rotation.set(0, g.h, 0);
    this.body.step(rec.t, g.speed);
    const d = Math.hypot(g.x - o.pos.x, g.z - o.pos.z);
    const c = G.camera.position;
    const lens = Math.hypot(g.x - c.x, g.y + 1 - c.y, g.z - c.z);
    const near = Math.min(1, Math.max(0, (d - 1.2) / 4)) * Math.min(1, Math.max(0, (lens - 2.5) / 3)) * (rec.t > best.time ? Math.max(0, 1 - (rec.t - best.time)) : 1);
    this.material.uniforms.near.value = near;
    group.visible = near > 0.02;
  }
  /** Through a gate: how far ahead of the best run, or behind it. */
  gate() {
    const d = gap(this.best, this.rec.gates.length, this.rec.t);
    this.rec.gate();
    if (d === null) return;
    this.said.textContent = gapText(d);
    this.said.className = `bc-gap is-on ${d > 0 ? 'is-late' : 'is-early'}`;
    this.until = G.time + 2.6;
  }
  /** There. True when it was the best so far. */
  finish() {
    const all = load();
    const better = keep(all, this.id, pack(this.rec));
    if (better) try {
      localStorage.setItem(STORE, JSON.stringify(all));
    } catch { /* No room in the browser's store: then without one. */ }
    return better && !!this.best;
  }
  stop() {
    this.body?.group.removeFromParent();
    // The coarse models belong to the cars.
    if (this.body && !Object.values(Models.list).some((m) => m.mid === this.body.group.children[0]?.geometry || m.far === this.body.group.children[0]?.geometry)) this.body.group.traverse((o) => o.geometry?.dispose());
    this.material?.dispose();
    this.said.remove();
  }
}

/** Whoever sets a course asks for it here; the places are part of the name, so that another way is another course. */
export const installGhost = () => (G.ghostRun = (id, shape, gates) => new GhostRun(id, shape, gates));
