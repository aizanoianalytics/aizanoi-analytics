import * as THREE from '../vendor/three.module.min.js';
import { G } from '../core/g.js';
import { Mesher } from '../gfx/mesher.js';
import { M, propMaterial } from '../gfx/props.js';

const v = (p) => new THREE.Vector3(...p);
const up = [0, 1, 0];
const front = [0, 0, 1];
const dark = 0x24272b;
const steel = 0x9b9da0;
const paper = 0xe7dfcd;
const wood = 0x92512b;
const tau = Math.PI * 2;
const clamp = (n) => Math.max(0, Math.min(1, n));

export const kit = { ink: (...a) => ink(...a), block: (...a) => block(...a), path: (...a) => path(...a), lathe: (...a) => lathe(...a), add: (...a) => add(...a) };

function ink(m, color, material = M.plain, mask = 0) {
  m.data = [mask, ...material.slice(1)];
  return m.tint(color);
}

function add(m, g, at, rot) {
  if (rot) g.applyQuaternion(rot);
  g.translate(...at);
  const { position: p, normal: n, uv } = g.attributes;
  const start = m.count;
  for (let i = 0; i < p.count; i++) {
    m.vert(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), uv.getX(i), uv.getY(i));
  }
  if (g.index) for (const i of g.index.array) m.i.push(start + i);
  else for (let i = 0; i < p.count; i++) m.i.push(start + i);
  g.dispose();
}

function block(m, at, [w, h, d], r = .004, angle = 0) {
  r = Math.min(r, w * .24, h * .24, d * .24);
  const x = w / 2 - r, y = h / 2 - r;
  const s = new THREE.Shape();
  s.moveTo(-x, -y);
  s.lineTo(x, -y);
  s.lineTo(x, y);
  s.lineTo(-x, y);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelSize: r, bevelThickness: r, bevelSegments: 1, steps: 1 });
  g.translate(0, 0, r - d / 2);
  if (angle) g.rotateZ(angle);
  add(m, g, at);
}

function side(m, points, width, bevel) {
  const s = new THREE.Shape(points.map((p) => new THREE.Vector2(...p)));
  const g = new THREE.ExtrudeGeometry(s, {
    depth: width - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1,
  });
  g.translate(0, 0, bevel - width / 2);
  g.rotateY(-Math.PI / 2);
  add(m, g, [0, 0, 0]);
}

function lathe(m, at, profile, n = 20, axis = up) {
  const q = new THREE.Quaternion().setFromUnitVectors(v(up), v(axis).normalize());
  add(m, new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(...p)), n), at, q);
}

function rod(m, a, b, r, tip = r, n = 10) {
  const dir = v(b).sub(v(a));
  const h = dir.length();
  if (!h) return;
  lathe(m, a, [[0, 0], [r, 0], [tip, h], [0, h]], n, dir.toArray());
}

function path(m, points, r, n = 8) {
  const line = new THREE.CurvePath();
  for (let i = 1; i < points.length; i++) line.add(new THREE.LineCurve3(v(points[i - 1]), v(points[i])));
  add(m, new THREE.TubeGeometry(line, points.length - 1, r, n), [0, 0, 0]);
}

function ring(m, at, r, tube, vertical = false, n = 28) {
  const g = new THREE.TorusGeometry(r, tube, 8, n);
  if (!vertical) g.rotateX(Math.PI / 2);
  add(m, g, at);
}

function panel(m, points, back = false) {
  m.tri(points[0], points[1], points[2]);
  if (points.length === 4) m.tri(points[0], points[2], points[3]);
  if (back) panel(m, points.slice().reverse());
}

const letters = {
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  P: [30, 17, 17, 30, 16, 16, 16],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  U: [17, 17, 17, 17, 17, 17, 14],
  Z: [31, 1, 2, 4, 8, 16, 31],
};

function print(m, word, [x, y, z], size) {
  x -= (word.length * 6 - 1) * size / 2;
  for (const c of word) {
    for (let j = 0; j < 7; j++) {
      const row = letters[c][j];
      let i = 0;
      while (i < 5) {
        if (!(row & (16 >> i))) { i++; continue; }
        let end = i + 1;
        while (end < 5 && (row & (16 >> end))) end++;
        const a = x + i * size, b = x + end * size, h = y + (3.5 - j) * size;
        m.quad([a, h - size, z], [b, h - size, z], [b, h, z], [a, h, z]);
        i = end;
      }
    }
    x += 6 * size;
  }
}

function phone(m) {
  ink(m, 0x5a666d, M.steel, .25);
  block(m, [0, .018, 0], [.074, .154, .010], .0024);
  ink(m, 0x141b22, M.glass);
  block(m, [0, .018, .005], [.069, .149, .003], .0007);
  ink(m, 0x15304d, M.glass);
  m.data[3] = 1.15;
  block(m, [0, .019, .0066], [.062, .136, .0008]);
  ink(m, 0x55bed6, M.glass);
  m.data[3] = 1.5;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    block(m, [-.018 + i * .018, -.008 + j * .022, .0072], [.011, .011, .0005]);
  }
  m.box(0, -.041, .0072, .020, .002, .0005);
  ink(m, dark, M.glass);
  m.box(0, .076, .0072, .014, .004, .0006);
  block(m, [-.017, .065, -.006], [.027, .030, .006], .0014);
  for (const y of [.059, .071]) rod(m, [-.019, y, -.008], [-.019, y, -.010], .0054);
  ink(m, 0xaec5d1, M.glass);
  rod(m, [-.019, .071, -.010], [-.019, .071, -.0105], .0038);
}

function pistol(m) {
  ink(m, 0x505861, M.iron);
  block(m, [0, .056, .047], [.027, .029, .170], .003);
  block(m, [0, .032, .031], [.025, .013, .128], .002);
  ink(m, dark);
  block(m, [0, -.006, -.024], [.028, .079, .044], .004);
  block(m, [0, -.047, -.026], [.029, .008, .046], .0015);
  path(m, [[0, .033, -.009], [0, -.018, -.003], [0, -.018, .040], [0, .023, .049]], .004);
  path(m, [[0, .027, .019], [0, .008, .017], [0, .002, .025]], .0025);
  for (const s of [-1, 1]) {
    ink(m, 0x131619);
    for (let j = 0; j < 6; j++) m.box(s * .014, -.006 + j * .008, -.021, .0015, .002, .029);
    for (let j = 0; j < 5; j++) m.box(s * .0136, .057, -.025 + j * .0033, .001, .016, .001);
  }
  block(m, [0, .074, .117], [.008, .008, .007], .001);
  block(m, [0, .074, -.029], [.019, .006, .008], .001);
  ink(m, dark, M.iron);
  lathe(m, [0, .056, .131], [[.009, -.004], [.009, .004], [.008, .005], [.005, .005], [.005, .001]], 16, front);
  ink(m, 0x08090a);
  rod(m, [0, .056, .132], [0, .056, .133], .0052);
}

function shotgun(m) {
  ink(m, wood, M.plain, .25);
  side(m, [[-.313, -.068], [-.313, .011], [-.294, .022], [-.154, .022], [-.098, .009],
    [-.045, .024], [-.015, .028], [-.012, -.003], [-.049, -.011], [-.082, -.035], [-.141, -.039], [-.306, -.069]], .043, .005);
  side(m, [[.129, .022], [.302, .022], [.306, .012], [.291, -.007], [.154, -.013], [.132, -.005]], .047, .006);
  ink(m, 0x542e1c);
  for (let i = 0; i < 9; i++) m.box(0, -.011, .147 + i * .018, .042, .006, .002);
  ink(m, dark);
  side(m, [[-.324, -.071], [-.325, .014], [-.315, .014], [-.311, -.070]], .046, .002);
  path(m, [[0, .014, -.036], [0, -.032, -.013], [0, -.032, .047], [0, .009, .060]], .007);
  ink(m, 0x48494b, M.iron);
  block(m, [0, .032, .046], [.044, .054, .162], .005);
  for (const x of [-.010, .010]) {
    lathe(m, [x, .048, 0], [[0, .09], [.010, .09], [.009, .722], [.0068, .722], [.0068, .710], [0, .710]], 16, front);
  }
  m.box(0, .058, .395, .007, .004, .644);
  ink(m, 0xcdb487, M.steel);
  rod(m, [0, .059, .705], [0, .064, .705], .0028);
}

function bat(m) {
  ink(m, 0xc89359, M.plain, .30);
  lathe(m, [0, 0, 0], [[0, -.093], [.022, -.093], [.025, -.086], [.024, -.074], [.015, -.068], [.014, .072], [.018, .208], [.029, .480], [.033, .657], [.030, .698], [.024, .709], [0, .712]], 24);
  ink(m, 0x38342e);
  for (let i = 0; i < 15; i++) lathe(m, [0, -.068 + .009 * i, 0], [[.0144, 0], [.0155, .001], [.0155, .003], [.0144, .004]], 14);
  ink(m, 0x673d27);
  lathe(m, [0, .47, 0], [[.0288, 0], [.0295, .055]], 24);
}

function wrench(m) {
  ink(m, steel, M.steel);
  block(m, [0, .057, 0], [.026, .187, .012], .0024);
  ring(m, [0, -.048, 0], .016, .0055, true, 16);
  const jaw = (s) => [[s * .009, .135, 0], [s * .023, .152, 0], [s * .028, .174, 0], [s * .021, .187, 0]];
  for (const s of [-1, 1]) path(m, jaw(s), .0073);
  ink(m, 0x545b5d, M.iron);
  block(m, [0, .053, .0064], [.012, .115, .001], .0002);
}

function bottle(m) {
  ink(m, 0x63834d, M.glass, .42);
  lathe(m, [0, 0, 0], [[0, -.093], [.028, -.094], [.032, -.089], [.033, -.070], [.0315, .060], [.0295, .076], [.014, .102], [.0105, .116], [.0105, .141], [.012, .143], [.012, .150], [0, .151]], 24);
  ink(m, 0xe4d1ac, M.plain);
  lathe(m, [0, 0, 0], [[.0327, -.041], [.0323, .036]], 24);
  ink(m, 0x9a402b);
  lathe(m, [0, 0, 0], [[.0329, -.033], [.0328, -.021]], 24);
  ink(m, 0x9a7744, M.steel);
  lathe(m, [0, 0, 0], [[.0125, .143], [.013, .152], [.010, .156], [0, .156]], 20);
}

function tea(m) {
  ink(m, 0xece5da, M.gloss);
  lathe(m, [0, -.057, 0], [[0, 0], [.030, 0], [.048, .004], [.057, .011], [.057, .014], [.053, .016], [.041, .010], [0, .008]], 30);
  ink(m, 0xa93b30);
  lathe(m, [0, -.057, 0], [[.044, .0116], [.047, .0132]], 30);
  ink(m, 0xd7c1a1, M.glass);
  lathe(m, [0, -.049, 0], [[0, 0], [.020, 0], [.026, .008], [.027, .018], [.023, .032], [.022, .046]], 28);
  ink(m, 0x8b3816, M.glass);
  lathe(m, [0, -.042, 0], [[0, 0], [.025, .001], [.027, .011], [.024, .024], [.0225, .040], [.026, .058], [.0305, .067], [.029, .069], [0, .069]], 28);
  ink(m, 0xf1dfd0, M.glass);
  ring(m, [0, .037, 0], .031, .0016);
  lathe(m, [0, 0, 0], [[.028, .023], [.032, .037], [.030, .037], [.027, .023]], 28);
  ink(m, steel, M.steel);
  rod(m, [.038, -.042, -.024], [.045, -.039, .036], .0023);
  m.sphere(.037, -.042, -.029, .0065, 10, 6, .32);
}

function coffee(m) {
  ink(m, 0xe6d4b7, M.plain, .30);
  lathe(m, [0, 0, 0], [[0, -.058], [.028, -.058], [.030, -.054], [.041, .054], [.042, .060], [0, .060]], 26);
  ink(m, 0xa16c42, M.plain, .30);
  lathe(m, [0, 0, 0], [[.033, -.028], [.034, -.027], [.040, .032], [.039, .033]], 28);
  ink(m, 0x47362a);
  for (let i = 0; i < 28; i++) {
    const a = i * tau / 28;
    rod(m, [.034 * Math.cos(a), -.025, .034 * Math.sin(a)], [.040 * Math.cos(a), .030, .040 * Math.sin(a)], .00055, .00055, 4);
  }
  ink(m, 0xedecea);
  lathe(m, [0, .053, 0], [[.040, 0], [.044, 0], [.045, .007], [.043, .010], [.040, .010], [.038, .016], [0, .016]], 26);
  ink(m, dark);
  block(m, [0, .069, .029], [.014, .001, .006], .0002);
}

function shopping(m) {
  ink(m, 0xd0b78f, M.plain, .75);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const row = (w, d, y) => corners.map(([x, z]) => [x * w, y, z * d]);
  const foot = row(.093, .041, -.287), top = row(.106, .050, -.058);
  const folds = row(.102, .032, -.233);
  panel(m, foot);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    panel(m, [foot[j], foot[i], folds[i], folds[j]], true);
    panel(m, [folds[j], folds[i], top[i], top[j]], true);
  }
  ink(m, 0xad9068, M.plain, .6);
  panel(m, row(.099, .039, -.228), true);
  for (const z of [-.043, .043]) {
    path(m, [[-.043, -.079, z], [-.035, -.021, z], [-.025, -.002, z * .30], [.023, -.002, z * .30], [.035, -.021, z], [.043, -.079, z]], .003);
  }
  ink(m, 0x7c4632);
  print(m, 'PAZAR', [0, -.117, .0465], .0035);
  m.box(0, -.147, .043, .072, .003, .0009);
}

function briefcase(m) {
  ink(m, 0x4d3c35, M.plain, .65);
  block(m, [0, -.172, 0], [.344, .227, .087], .014);
  ink(m, 0x282727, M.plain, .45);
  block(m, [0, -.172, 0], [.350, .233, .016], .003);
  path(m, [[-.064, -.068, 0], [-.053, -.014, 0], [-.041, -.002, 0], [.041, -.002, 0], [.053, -.014, 0], [.064, -.068, 0]], .008);
  ink(m, 0xa79a81, M.steel);
  for (const x of [-.09, .09]) block(m, [x, -.089, .047], [.029, .026, .008], .0017);
  for (const x of [-.124, .124]) block(m, [x, -.289, 0], [.025, .007, .053], .0017);
}

function umbrella(m, open) {
  ink(m, 0x565e65, M.steel);
  rod(m, [0, -.015, 0], [0, .664, 0], .0055);
  ink(m, dark);
  path(m, [[0, .040, 0], [0, -.068, 0], [.012, -.093, 0], [.040, -.095, 0], [.055, -.071, 0], [.055, -.059, 0]], .0095);
  rod(m, [0, .646, 0], [0, .684, 0], .008, .0045);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = i * tau / n, b = (i + 1) * tau / n;
    const rows = open ? [[.006, .650], [.22, .624], [.405, .549], [.525, .446]] : [[.006, .640], [.024, .489], [.043, .215], [.027, .111]];
    const cv = ([r, y], a, t) => [(r - t) * Math.cos(a), y + t * .45, (r - t) * Math.sin(a)];
    const ribs = rows.map((p) => cv(p, a, 0));
    ink(m, 0x7c8489, M.steel);
    path(m, ribs, .0026);
    if (open) rod(m, [0, .355, 0], ribs[2], .0025);
    for (let j = 0; j < rows.length - 1; j++) {
      for (let k = 0; k < 4; k++) {
        const p = (row, s) => cv(rows[row], a + (b - a) * s / 4, Math.sin(s / 4 * Math.PI) * rows[row][0] * .069);
        ink(m, i % 2 ? 0x36465f : 0x3e506f, M.plain, .8);
        panel(m, [p(j, k), p(j, k + 1), p(j + 1, k + 1), p(j + 1, k)], true);
      }
    }
  }
  if (!open) {
    ink(m, dark);
    lathe(m, [0, 0, 0], [[.041, .237], [.043, .239], [.042, .263], [.040, .265]], 16);
  }
}

function simit(m) {
  const p = (a, b, lift = 0) => {
    const r = .058 + (.015 + lift) * Math.cos(b) + .0018 * Math.cos(7 * a);
    return [r * Math.cos(a), .052 + r * Math.sin(a), (.013 + lift) * Math.sin(b)];
  };
  for (let i = 0; i < 36; i++) for (let j = 0; j < 10; j++) {
    const a = i * tau / 36, b = j * tau / 10, c = a + tau / 36, d = b + tau / 10;
    ink(m, [0xad5927, 0xbc692d, 0xc67b39, 0x9d4b22][(i * 17 + j * 13 + (i % 3)) % 4]);
    panel(m, [p(a, b), p(c, b), p(c, d), p(a, d)]);
  }
  for (let i = 0; i < 121; i++) {
    const a = i * 2.39996, b = i * 3.88322;
    const at = p(a, b, .00045);
    const end = p(a + .040, b + (i % 2 ? .10 : -.10), .00045);
    ink(m, i % 3 ? 0xf1cc8b : 0xdba85e);
    rod(m, at, end, .00085, .0005, 5);
  }
}

function box(m) {
  ink(m, 0xb69064, M.plain, .38);
  block(m, [.100, .034, .099], [.266, .211, .248], .004);
  ink(m, 0x735b42);
  m.box(.100, .140, .099, .002, .0015, .237);
  ink(m, 0xd0ac75, M.gloss);
  m.box(.100, .141, .127, .045, .0012, .197);
  m.box(.100, .117, .224, .045, .049, .0012);
  ink(m, paper);
  m.box(.169, .073, .224, .063, .040, .0013);
  ink(m, 0x635848);
  for (let i = 0; i < 10; i++) m.box(.146 + i * .0048, .070, .225, i % 3 ? .0013 : .0025, .015, .001);
}

/** Nineteen litres of water, held low by the foot with both arms round it. */
function carboy(m) {
  const at = [.100, -.066, .112];
  ink(m, 0x6aa9d6, M.glass, .3);
  lathe(m, at, [[0, .004], [.112, 0], [.128, .012], [.131, .040], [.126, .052], [.131, .064], [.131, .140], [.125, .152], [.131, .164], [.131, .240], [.125, .252], [.131, .264], [.130, .330], [.112, .372], [.060, .402], [.030, .416], [.028, .446]], 28);
  ink(m, 0xf2f1ea);
  lathe(m, at, [[.1318, .172], [.1318, .234]], 28);
  ink(m, 0x1f5fa8);
  lathe(m, at, [[.1322, .184], [.1322, .200]], 28);
  ink(m, 0x2a66b8, M.gloss);
  lathe(m, at, [[.031, .436], [.033, .440], [.033, .468], [.030, .474], [0, .474]], 20);
}

function keys(m) {
  ink(m, steel, M.steel);
  ring(m, [0, -.022, 0], .017, .0019, true, 24);
  for (const [x, z, a] of [[-.014, .004, -.32], [.006, .007, .22], [.016, -.006, .4]]) {
    const y = -.052 + z;
    ring(m, [x, y + .008, z], .008, .003, true, 12);
    block(m, [x + a * .012, y - .012, z], [.010, .030, .003], .0006, a);
    for (let j = 0; j < 3; j++) m.box(x + a * .013 + .005, y - .014 - j * .005, z, .005, .0025, .003);
  }
  ink(m, dark, M.plain, .65);
  block(m, [-.021, -.052, -.010], [.019, .026, .009], .0021, -.30);
}

function folder(m) {
  ink(m, 0xb58b53, M.plain, .75);
  block(m, [0, -.125, 0], [.320, .228, .012], .002);
  block(m, [.093, -.001, -.004], [.104, .020, .004], .0009);
  ink(m, paper);
  block(m, [-.008, -.117, .002], [.292, .220, .006], .0012);
  ink(m, 0xb89263, M.plain, .75);
  block(m, [0, -.130, .006], [.320, .216, .003], .0007);
  ink(m, 0x735743);
  m.box(0, -.022, .008, .307, .0018, .0008);
}

function camera(m) {
  ink(m, dark, M.iron, .35);
  block(m, [-.063, .019, .007], [.144, .087, .047], .006);
  block(m, [-.002, .010, .027], [.040, .078, .040], .008);
  block(m, [-.064, .063, .002], [.046, .025, .043], .003);
  lathe(m, [-.073, .020, 0], [[0, .025], [.039, .025], [.040, .041], [.037, .043], [.037, .078], [.035, .085], [.027, .085], [.026, .067]], 26, front);
  ink(m, 0x575e66, M.iron);
  lathe(m, [-.073, .020, 0], [[.037, .043], [.039, .044], [.039, .065], [.037, .066]], 26, front);
  ink(m, 0x325370, M.glass);
  lathe(m, [-.073, .020, 0], [[.025, .075], [.022, .078], [0, .079]], 24, front);
  ink(m, 0x161d23, M.glass);
  block(m, [-.069, .014, -.020], [.066, .044, .004], .0008);
  ink(m, steel, M.steel);
  rod(m, [-.010, .060, .003], [-.010, .066, .003], .010);
}

function clipboard(m) {
  ink(m, 0x6f5136, M.plain, .45);
  block(m, [.101, .098, 0], [.223, .306, .008], .0018);
  ink(m, paper);
  block(m, [.101, .093, .006], [.201, .275, .004], .0008);
  ink(m, steel, M.steel);
  block(m, [.101, .230, .010], [.084, .036, .011], .0024);
  ink(m, 0x636c76);
  for (let j = 0; j < 9; j++) {
    m.box(.027, .190 - j * .023, .0084, .011, .009, .0006);
    m.box(.098, .190 - j * .023, .0084, .102 - j % 3 * .012, .002, .0006);
  }
}

function newspaper(m) {
  ink(m, 0xded9c9);
  for (let j = 0; j < 4; j++) block(m, [.093, .068, j * .0015], [.232 - j * .0014, .285, .001], .00022);
  ink(m, 0x513c37);
  print(m, 'BURSA', [.093, .190, .006], .0047);
  m.box(.093, .165, .006, .205, .0024, .0007);
  ink(m, 0x54686f);
  m.box(.043, .107, .006, .098, .069, .0007);
  ink(m, 0x767575);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 14; j++) {
    if (i < 2 && j < 7) continue;
    m.box(.023 + i * .069, .151 - j * .014, .006, .052 - (j % 5) * .004, .002, .0007);
  }
}

function courier(m) {
  ink(m, 0x3a5960, M.plain, .85);
  block(m, [0, -.205, 0], [.359, .288, .150], .027);
  ink(m, 0x25383e, M.plain, .68);
  block(m, [0, -.133, .074], [.355, .145, .037], .008);
  path(m, [[-.163, -.126, 0], [-.135, .008, 0], [-.043, .008, 0], [.043, .008, 0], [.135, .008, 0], [.163, -.126, 0]], .006);
  block(m, [0, .008, 0], [.102, .013, .026], .003);
  ink(m, 0x8d9696);
  m.box(0, -.153, .094, .319, .010, .001);
  ink(m, dark);
  for (const x of [-.122, .122]) block(m, [x, -.213, .086], [.026, .059, .017], .003);
}

function football(m) {
  const t = (1 + Math.sqrt(5)) / 2;
  const verts = [[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].map(v);
  const faces = [[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  const cut = (a, b) => verts[a].clone().lerp(verts[b], 1 / 3).normalize();
  const center = v([.100, .042, .067]);
  const tile = (pts, color) => {
    const n = new THREE.Vector3();
    for (const p of pts) n.add(p);
    n.normalize();
    ink(m, color);
    const point = (p, r) => p.clone().multiplyScalar(r).add(center).toArray();
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i].clone().lerp(n, .026).normalize();
      const b = pts[(i + 1) % pts.length].clone().lerp(n, .026).normalize();
      const mid = a.clone().lerp(b, .5).normalize();
      panel(m, [point(n, .109), point(a, .107), point(mid, .108)]);
      panel(m, [point(n, .109), point(mid, .108), point(b, .107)]);
    }
  };
  ink(m, 0x353538);
  add(m, new THREE.IcosahedronGeometry(.104, 4), center.toArray());
  verts.forEach((p, i) => {
    const around = new Set(faces.filter((f) => f.includes(i)).flat().filter((k) => k !== i));
    const a = p.clone().normalize();
    const u = a.clone().cross(v(Math.abs(a.y) > .8 ? front : up)).normalize();
    const w = a.clone().cross(u);
    tile([...around].map((j) => cut(i, j)).sort((p, q) => Math.atan2(p.dot(w), p.dot(u)) - Math.atan2(q.dot(w), q.dot(u))), dark);
  });
  for (const [a, b, c] of faces) tile([cut(a,b), cut(b,a), cut(b,c), cut(c,b), cut(c,a), cut(a,c)], 0xe8e4da);
}

function broom(m) {
  ink(m, 0xa9774c, M.plain, .40);
  rod(m, [0, -.596, 0], [0, .720, 0], .011, .009);
  ink(m, 0x495149, M.plain, .5);
  rod(m, [0, .681, 0], [0, .724, 0], .011);
  block(m, [0, -.605, 0], [.303, .042, .076], .009);
  ink(m, 0x8f754e);
  block(m, [0, -.666, 0], [.265, .081, .056], .007);
  for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) {
    const x = -.137 + i * .0088, z = -.024 + j * .016;
    ink(m, [0xab996c, 0xc1af80, 0x8b7958][(i * 7 + j) % 3]);
    rod(m, [x, -.624, z], [x * 1.10, -.708 - i % 4 * .002, z * 1.28], .0048, .0030, 5);
  }
}

const models = {
  phone, pistol, shotgun, bat, wrench, bottle, tea, coffee, shopping_bag: shopping, briefcase,
  umbrella: (m) => umbrella(m, true), umbrella_closed: (m) => umbrella(m, false), simit, box, carboy, keys,
  folder, camera, clipboard, newspaper, courier_bag: courier, football, broom,
};

// Reference frames from the sampled clips; rotations below put each model into its gripping palm.
const idle = [[-.22, .85, .06], [.91, .14, .38], [-.40, .41, .82], [-.04, -.90, .43]];
const phoneHand = [[-.16, 1.50, .22], [.85, -.10, -.52], [-.46, .35, -.82], [.27, .93, .25]];
const aim = [[-.13, 1.37, .57], [.86, .48, -.18], [-.49, .87, -.04], [.13, .12, .98]];
const carry = [[-.14, 1.10, .35], [.18, .98, -.07], [-.82, .19, .54], [.54, -.04, .84]];
const leftCarry = [[.06, 1.10, .36], [.31, -.95, .07], [.67, .27, .69], [-.68, -.17, .72]];
const batHand = [[-.37, .78, -.17], [-.01, -.32, .95], [-.87, .47, .16], [-.50, -.82, -.28]];
const fix = [[-.09, .16, .54], [.85, .19, -.49], [.41, .34, .84], [.33, -.92, .21]];
const teaHand = [[.07, 1.02, .38], [.74, -.64, .21], [.07, -.24, -.97], [.67, .73, -.14]];
const talk = [[-.16, 1.14, .39], [.72, .58, -.37], [-.57, .81, .16], [.40, .10, .91]];
/** The right hand on the stock with the gun at the shoulder, from the clip 'rifle_aim'. */
const shoulder = [[-.08, 1.35, .30], [.99, .08, .11], [-.10, .98, .17], [-.09, -.18, .98]];
const leftInteract = [[.08, 1.23, .66], [.63, .77, .08], [-.75, .63, -.21], [-.21, .07, .97]];

function basis(y, z) {
  z = v(z).normalize();
  const x = v(y).cross(z).normalize();
  return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z);
}

function grip(clip, frame, at, y = up, z = front, other = null, hand = 'right') {
  const base = basis(frame[2], frame[3]).setPosition(...frame[0]).invert();
  const model = basis(y, z).setPosition(...at);
  const matrix = base.multiply(model);
  return {
    clip, hand, matrix, offset: new THREE.Vector3().setFromMatrixPosition(matrix),
    rotation: new THREE.Quaternion().setFromRotationMatrix(matrix),
    second: other ? { hand: hand === 'right' ? 'left' : 'right', at: v(other).applyMatrix4(model.invert()) } : null,
  };
}

export const Grips = {
  phone: grip('phone', phoneHand, [-.160, 1.525, .183], [.21, .97, .11], [.82, -.13, -.56]),
  pistol: grip('pistol_aim', aim, [-.150, 1.385, .560], up, front, [-.182, 1.347, .535]),
  shotgun: grip('rifle_aim', shoulder, [-.072, 1.365, .355], up, [.03, -.01, 1], [-.066, 1.325, .575]),
  bat: grip('bat_idle', batHand, [-.373, .790, -.161], [-.84, .49, .21], [.17, .19, .97]),
  wrench: grip('fix', fix, [-.088, .169, .548], [.70, .12, .70], [.20, .96, -.35]),
  bottle: grip('talk', talk, [-.162, 1.153, .405], [.09, .98, .16]),
  tea: grip('tea', teaHand, [.080, 1.038, .399], [0, .91, -.41], [0, .41, .91]),
  coffee: grip('talk', talk, [-.149, 1.152, .407]),
  shopping_bag: grip('idle', idle, [-.235, .850, .072], up, [1, 0, .16]),
  briefcase: grip('idle', idle, [-.240, .852, .072], up, [1, 0, .12]),
  umbrella: grip('talk', talk, [-.163, 1.146, .402], [-.16, .98, .03]),
  umbrella_closed: grip('idle', idle, [-.235, .849, .072], [-.10, -.96, .26], [.9, 0, .25]),
  simit: grip('interact', leftInteract, [.080, 1.232, .681], [-.18, .91, .25], [.60, -.10, .79], null, 'left'),
  box: grip('walk_carry', carry, [-.144, 1.111, .370], up, front, [.071, 1.112, .382]),
  carboy: grip('walk_carry', carry, [-.144, 1.111, .370], up, front, [.071, 1.112, .382]),
  keys: grip('idle', idle, [-.224, .845, .080]),
  folder: grip('idle', idle, [-.238, .851, .072], up, [1, 0, .18]),
  camera: grip('walk_carry', leftCarry, [.055, 1.125, .381], up, front, [-.106, 1.110, .395], 'left'),
  clipboard: grip('walk_carry', carry, [-.140, 1.115, .374], [0, .45, -.89], [0, .89, .45], [.064, 1.112, .390]),
  newspaper: grip('walk_carry', carry, [-.146, 1.110, .383], [0, .60, -.80], [0, .80, .60], [.063, 1.109, .390]),
  courier_bag: grip('idle', idle, [-.239, .851, .076], up, [1, 0, .22]),
  football: grip('walk_carry', carry, [-.144, 1.107, .366], up, front, [.071, 1.110, .385]),
  broom: grip('idle', idle, [-.243, .853, .083], [-.08, .97, -.20], [0, .20, .98]),
};

const barrels = { pistol: [0, .056, .136], shotgun: [-.010, .048, .722] };
const material = propMaterial({
  key: 'held',
  solid: true,
  vertex: 'attribute float heldLit; varying float vHeldLit;',
  fragment: 'varying float vHeldLit;',
  vs: { begin_vertex: 'vHeldLit = heldLit;' },
  fs: { emissivemap_fragment: 'totalEmissiveRadiance += diffuseColor.rgb * vExtra.w * vHeldLit;' },
});
/** Things worn rather than held (worn.js): drawn the same way, already in the place of the body. */
export function wearable(kind, build) {
  models[kind] = build;
  Grips[kind] = { matrix: new THREE.Matrix4(), second: null };
}
const toneColor = new THREE.Color();
const posed = new THREE.Matrix4();

export class Held {
  constructor(scene = G.scene) {
    this.scene = scene;
    this.meshes = new Map();
  }
  begin() {
    for (const mesh of this.meshes.values()) mesh.count = 0;
  }
  grip(kind) {
    return Object.hasOwn(Grips, kind) ? Grips[kind] : null;
  }
  // matrix is the primary palm's world frame; muzzle() and second.at are in model space.
  put(kind, matrix, { tone = 0xffffff, lit = false } = {}) {
    const grip = this.grip(kind);
    if (!grip) return;
    let mesh = this.meshes.get(kind);
    if (!mesh || mesh.count === mesh.instanceMatrix.count) mesh = this.grow(kind, mesh);
    const i = mesh.count++;
    mesh.setMatrixAt(i, posed.multiplyMatrices(matrix, grip.matrix));
    mesh.setColorAt(i, Array.isArray(tone) ? toneColor.setRGB(...tone) : toneColor.set(tone));
    mesh.geometry.attributes.heldLit.setX(i, clamp(Number(lit) || 0));
  }
  grow(kind, old) {
    const slots = old ? old.instanceMatrix.count * 2 : 8;
    let geometry = old?.geometry;
    if (!geometry) {
      const m = new Mesher({ extra: true });
      models[kind](m);
      geometry = m.build();
    } else {
      geometry = geometry.clone();
    }
    const lit = new THREE.InstancedBufferAttribute(new Float32Array(slots), 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('heldLit', lit);
    const mesh = new THREE.InstancedMesh(geometry, material, slots);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(slots * 3), 3).setUsage(THREE.DynamicDrawUsage);
    mesh.name = `held:${kind}`;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.count = old?.count ?? 0;
    mesh.visible = false;
    if (old) {
      mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      mesh.instanceColor.array.set(old.instanceColor.array);
      lit.array.set(old.geometry.attributes.heldLit.array);
      old.removeFromParent();
      old.geometry.dispose();
      old.dispose();
    }
    this.meshes.set(kind, mesh);
    (this.scene ??= G.scene).add(mesh);
    return mesh;
  }
  end() {
    for (const mesh of this.meshes.values()) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      for (const a of [mesh.instanceMatrix, mesh.instanceColor, mesh.geometry.attributes.heldLit]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, mesh.count * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }
  muzzle(kind) {
    return Object.hasOwn(barrels, kind) ? v(barrels[kind]) : null;
  }
}
