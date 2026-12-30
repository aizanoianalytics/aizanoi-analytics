import * as THREE from '../../vendor/three.module.min.js';
import { Models } from '../../veh/models.js';

const configs = {
  citybus: { z: [3.804, 0.276, -3.188], widths: [0.81, 0.98, 1.02], x: 0.975, bottom: 0.323, top: 1.947, color: 0x273537 },
  minibus: { z: [0.28], w: 1.05, x: 1.017, bottom: 0.42, top: 2.31, color: 0x2d5485 },
};

const kit = new Map();
const box = new THREE.BoxGeometry(1, 1, 1);
const edge = new THREE.MeshStandardMaterial({ color: 0x22282b, roughness: 0.78 });
const trim = new THREE.MeshStandardMaterial({ color: 0x8c979d, metalness: 0.6, roughness: 0.5 });
const glass = new THREE.MeshStandardMaterial({ color: 0x526c72, metalness: 0.25, roughness: 0.18, opacity: 0.55, transparent: true, depthWrite: false });
const step = new THREE.MeshStandardMaterial({ color: 0xb4a251, roughness: 0.8 });
let minibusFar;
const blue = 'if (vExtra.x > 0.25 && vCar.y > 0.34 && vCar.y < 1.18) diffuseColor.rgb = vec3(.026,.094,.23);';

function skinMaterial(m, key, fragment, color) {
  const result = new THREE.MeshStandardMaterial({ roughness: m.roughness, metalness: m.metalness, transparent: m.transparent, depthWrite: m.depthWrite, envMapIntensity: m.envMapIntensity });
  result.onBeforeCompile = (shader, renderer) => {
    m.onBeforeCompile(shader, renderer);
    if (fragment) shader.fragmentShader = shader.fragmentShader.replace('void main() {', `void main() {\n${fragment}`);
    if (color) shader.fragmentShader = shader.fragmentShader.replace('diffuseColor.rgb = vTone.rgb;', `diffuseColor.rgb = vTone.rgb;\n${color}`);
  };
  result.customProgramCacheKey = () => key;
  return result;
}

function piece(group, mat, x, y, z, w, h, l) {
  const o = new THREE.Mesh(box, mat);
  o.scale.set(w, h, l);
  o.position.set(x, y, z);
  o.receiveShadow = true;
  group.add(o);
  return o;
}

function doorKit(id) {
  if (kit.has(id)) return kit.get(id);
  const cfg = configs[id];
  const glsl = (n) => n.toFixed(4);
  const widths = cfg.widths ?? cfg.z.map(() => cfg.w);
  const zones = cfg.z.map((z, i) => `abs(vCar.z - ${glsl(z)}) < ${glsl(widths[i] / 2 - 0.018)}`).join(' || ');
  const side = id === 'minibus' ? 'vCar.x < -0.77' : 'vCar.x < -0.7';
  const cut = `if (${side} && vCar.y > ${glsl(cfg.bottom)} && vCar.y < ${glsl(cfg.top)} && (${zones})) discard;`;
  const mats = Models.live.map((m, i) => skinMaterial(m, `transit-${id}-${i}`, cut, id === 'minibus' ? blue : null));
  const coated = new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.58, metalness: 0.17 });
  const value = { cfg, mats, widths, coated };
  kit.set(id, value);
  return value;
}

/** The kerbside leaves of a bus: `set` is the stop's wish, `hand` that of whoever gets in or out by himself. */
export function fitDoors(look, id) {
  if (!look || !configs[id]) return null;
  if (look.leaves) return look.leaves;
  const { cfg, mats, widths, coated } = doorKit(id);
  look.near.material = mats;
  if (id === 'minibus') look.far.material = minibusFar ??= skinMaterial(Models.liveFar, 'transit-minibus-far', null, blue);
  const group = new THREE.Group();
  look.group.add(group);
  const h = cfg.top - cfg.bottom;
  const leaves = [];
  const side = -1; // the kerb is on the right
  cfg.z.forEach((z, i) => {
    const w = widths[i], x = side * cfg.x, y = cfg.bottom + h / 2;
    piece(group, step, x - side * 0.075, cfg.bottom + 0.003, z, 0.22, 0.035, w);
    for (const end of [-1, 1]) {
      piece(group, trim, x, y, z + end * w / 2, 0.06, h + 0.025, 0.047);
      const leaf = new THREE.Group();
      const at = z + end * w / 4;
      leaf.position.set(x, y, at);
      group.add(leaf);
      piece(leaf, coated, 0, -h * 0.32, 0, 0.038, h * 0.36, w * 0.485);
      piece(leaf, edge, 0, h * 0.18, end * w * 0.232, 0.046, h * 0.64, 0.035);
      piece(leaf, edge, 0, h * 0.18, -end * w * 0.232, 0.046, h * 0.64, 0.035);
      piece(leaf, edge, 0, h * 0.478, 0, 0.046, 0.075, w * 0.49);
      piece(leaf, glass, 0, h * 0.18, 0, 0.032, h * 0.59, w * 0.45);
      leaves.push({ leaf, at, side, end, w });
    }
  });
  let wish = 0, own = 0;
  return (look.leaves = {
    hand(amount) {
      own = amount;
      this.set(wish);
    },
    set(amount, side = -1) {
      wish = amount;
      amount = Math.max(wish, own);
      group.visible = look.near.visible;
      for (const d of leaves) {
        const a = side === d.side ? amount : 0;
        d.leaf.position.x = d.side * (cfg.x + a * 0.041);
        d.leaf.position.z = d.at + d.end * d.w * 0.495 * a;
      }
    },
  });
}

const boards = new Map();

export function busBoard(look, text) {
  if (!look || typeof document === 'undefined') return;
  if (!boards.has(text)) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 68;
    const g = canvas.getContext('2d');
    g.fillStyle = '#13130e';
    g.fillRect(0, 0, 512, 68);
    g.fillStyle = '#ffc76c';
    g.font = 'bold 45px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 37, 493);
    g.fillStyle = 'rgba(16,13,5,.36)';
    for (let i = 0; i < 68; i += 4) g.fillRect(0, i, 512, 1);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    boards.set(text, new THREE.MeshBasicMaterial({ map }));
  }
  const face = new THREE.Mesh(boardPlane, boards.get(text));
  face.position.set(0, 2.329, 5.134);
  look.group.add(face);
}

const boardPlane = new THREE.PlaneGeometry(1.4, 0.212);
