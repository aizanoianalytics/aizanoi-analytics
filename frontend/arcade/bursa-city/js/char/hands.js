/** A driver's hands on the steering wheel or the handlebar: two bones an arm, bent until each palm lies on the rim or grip. */
import * as THREE from '../vendor/three.module.min.js';
import { B, PARENT } from './rig.js';

const V = () => new THREE.Vector3();
const n = V(), up = V(), left = V(), rim = V(), tangent = V(), dir = V(), side = V(), S = V(), T = V(), E = V(), pole = V(), a = V(), b = V();
const q = new THREE.Quaternion(), swing = new THREE.Quaternion(), hand = new THREE.Quaternion(), twist = new THREE.Quaternion(), old = new THREE.Quaternion();
const basis = new THREE.Matrix4(), rest = new THREE.Matrix4();
/** Where the hands lie on the wheel, from its top, and how far they go round with it before they slip. */
const REST = 1.25, SLIP = 0.62;
/** Slant of the hand across the rim: the wrist hangs lower than the knuckles. */
const SLANT = 0.62;
const FOUR = ['index', 'middle', 'ring', 'pinky'];
/** On a handlebar the fingers point ahead and this much down. */
const OVER = 0.3;
/** How far the joints of the fingers close round it, from the knuckle on. */
const CLOSE = [0.25, 0.5, 0.45];

/** Closes the four fingers of hand l round a grip. */
function close(P, kind, l, w) {
  a.setFromMatrixColumn(kind.grip[l], 1).normalize();
  for (let i = 0; i < 3; i++) {
    q.setFromAxisAngle(a, (l ? -1 : 1) * CLOSE[i] * w);
    for (const f of FOUR) {
      const k = B[`${f}_0${i + 1}${l ? '_l' : '_r'}`] * 4;
      if (k >= 0) old.fromArray(P.r, k).multiply(q).toArray(P.r, k);
    }
  }
}

/** Rotation of bone k in the model, written back into the pose as one against its parent (whose rotation is `over`). */
function put(P, k, now, over, w) {
  q.copy(over).conjugate().multiply(now);
  old.fromArray(P.r, k * 4).slerp(q, w).normalize().toArray(P.r, k * 4);
}

/** The wrist T and the turn of the hand for a palm at the angle t of the rim. */
function place(kind, wheel, k, l, bh, t) {
  if (wheel.grips) {
    // The thumb goes round the grip on the inner side, so it points along it towards the middle.
    rim.copy(wheel.grips[l].at);
    tangent.copy(wheel.grips[l].out).negate();
    dir.set(0, -Math.sin(OVER), Math.cos(OVER));
    dir.addScaledVector(tangent, -dir.dot(tangent)).normalize();
    return palm(kind, l, bh);
  }
  rim.copy(wheel.at).addScaledVector(up, Math.cos(t) * wheel.R).addScaledVector(left, Math.sin(t) * wheel.R);
  // Thumb along the rim towards the top, fingers over it and away from the driver.
  tangent.copy(up).multiplyScalar(Math.sin(t) * k).addScaledVector(left, -Math.cos(t) * k);
  dir.copy(n).multiplyScalar(-Math.cos(SLANT)).addScaledVector(tangent, Math.sin(SLANT));
  tangent.multiplyScalar(Math.cos(SLANT)).addScaledVector(n, Math.sin(SLANT));
  return palm(kind, l, bh);
}

/** The hand with its thumb along `tangent` and its fingers along `dir`, its palm at `rim`. */
function palm(kind, l, bh) {
  side.crossVectors(tangent, dir);
  hand.setFromRotationMatrix(basis.makeBasis(side, tangent, dir));
  hand.multiply(q.setFromRotationMatrix(rest.extractRotation(kind.grip[l])).conjugate());
  // The palm is 'grip' away from the wrist.
  a.setFromMatrixPosition(kind.grip[l]).sub(b.fromArray(kind.at[bh])).applyQuaternion(hand);
  return T.copy(rim).sub(a);
}

/** Bends arm l until its wrist is at T with the hand turned as `hand`, the elbow towards `pole`; S is the shoulder. */
function bend(P, s, kind, l, w) {
  const tail = l ? '_l' : '_r';
  const [bu, bl, bh] = [B[`upperarm${tail}`], B[`lowerarm${tail}`], B[`hand${tail}`]];
  S.fromArray(s.p, bu * 3);
  const l1 = a.fromArray(kind.at[bl]).sub(b.fromArray(kind.at[bu])).length();
  const l2 = a.fromArray(kind.at[bh]).sub(b.fromArray(kind.at[bl])).length();
  const long = (l1 + l2) * 0.985;
  a.subVectors(T, S);
  const d = Math.min(a.length(), long);
  a.normalize();
  T.copy(S).addScaledVector(a, d);
  pole.addScaledVector(a, -pole.dot(a)).normalize();
  const c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  E.copy(S).addScaledVector(a, l1 * c).addScaledVector(pole, l1 * Math.sqrt(Math.max(0, 1 - c * c)));
  // Upper arm, then forearm: the shortest turn from where they are.
  const now = (bone) => new THREE.Quaternion().fromArray(s.q, bone * 4);
  const qu = now(bu);
  a.fromArray(kind.at[bl]).sub(b.fromArray(kind.at[bu])).applyQuaternion(qu).normalize();
  qu.premultiply(swing.setFromUnitVectors(a, b.subVectors(E, S).normalize()));
  const ql = now(bl);
  a.fromArray(kind.at[bh]).sub(b.fromArray(kind.at[bl])).applyQuaternion(ql).normalize();
  b.subVectors(T, E).normalize();
  ql.premultiply(swing.setFromUnitVectors(a, b));
  // Half of the hand's roll belongs to the forearm.
  twist.copy(hand).multiply(q.copy(ql).conjugate());
  const roll = 2 * Math.atan2(twist.x * b.x + twist.y * b.y + twist.z * b.z, twist.w);
  ql.premultiply(swing.setFromAxisAngle(b, 0.5 * Math.atan2(Math.sin(roll), Math.cos(roll))));
  put(P, bu, qu, now(PARENT[bu]), w);
  put(P, bl, ql, qu, w);
  put(P, bh, hand, ql, w);
}

/** Along the barrel and up go the thumb of the hand that steadies a gun, round the grip its fingers; in the gun's frame. */
const THUMB = [-0.05, 0.72, 0.69], WRAP = [-0.82, -0.3, 0.45];
/** The other hand on a gun: `gun` is its frame in the space of the model, `at` where the palm goes in it. The caller solves again. */
export function steady(P, s, kind, gun, at, l, w = 1) {
  rim.copy(at).applyMatrix4(gun);
  tangent.set(...THUMB).transformDirection(gun);
  dir.set(...WRAP).transformDirection(gun);
  dir.addScaledVector(tangent, -dir.dot(tangent)).normalize();
  palm(kind, l, B[l ? 'hand_l' : 'hand_r']);
  pole.set(l ? 0.45 : -0.45, -1, -0.1);
  bend(P, s, kind, l, w);
  close(P, kind, l, w);
}

/**
 * `wheel` = {at, axis (towards the driver), R, turn}, or {grips: [right, left] of {at, out (along the grip, outwards)}}, in the space of the model, `s` the solved pose P. Changes P; the caller
 * solves again. `w` fades it.
 */
export function steerWith(P, s, kind, wheel, w = 1) {
  let turn = 0;
  if (!wheel.grips) {
    n.copy(wheel.axis);
    up.set(0, 1, 0).addScaledVector(n, -n.y).normalize();
    left.crossVectors(up, n);
    if (left.x < 0) left.negate();
    turn = SLIP * Math.tanh(wheel.turn / SLIP);
  }
  for (let l = 0; l < 2; l++) {
    const k = l ? 1 : -1;
    const tail = l ? '_l' : '_r';
    const [bu, bl, bh] = [B[`upperarm${tail}`], B[`lowerarm${tail}`], B[`hand${tail}`]];
    S.fromArray(s.p, bu * 3);
    const l1 = a.fromArray(kind.at[bl]).sub(b.fromArray(kind.at[bu])).length();
    const l2 = a.fromArray(kind.at[bh]).sub(b.fromArray(kind.at[bl])).length();
    const long = (l1 + l2) * 0.985;
    let t = k * REST + turn;
    // Over the top of a big wheel the arm is too short: the hand stays back.
    for (let i = 0; i < 6; i++, t -= turn / 6) if (place(kind, wheel, k, l, bh, t).distanceTo(S) < long) break;
    place(kind, wheel, k, l, bh, t);
    if (wheel.grips) pole.set(k * 0.8, -0.8, -0.3);
    else pole.set(k * 0.35, -1, -0.1);
    bend(P, s, kind, l, w);
    if (wheel.grips) close(P, kind, l, w);
  }
}

/**
 * Feet on the floor of a car, where one sits lower than on a chair: the ankles go to the height y, z ahead of the hips (space of
 * the model), knees up, toes raised by `toes`. The caller solves again.
 */
export function restFeet(P, s, kind, y, z, toes, w = 1) {
  const hips = s.p[B.pelvis * 3 + 2];
  for (const tail of ['_l', '_r']) {
    const [bu, bl, bh] = [B[`thigh${tail}`], B[`calf${tail}`], B[`foot${tail}`]];
    S.fromArray(s.p, bu * 3);
    const l1 = a.fromArray(kind.at[bl]).sub(b.fromArray(kind.at[bu])).length();
    const l2 = a.fromArray(kind.at[bh]).sub(b.fromArray(kind.at[bl])).length();
    T.set(s.p[bh * 3], y, hips + z);
    a.subVectors(T, S);
    const d = Math.min(a.length(), (l1 + l2) * 0.985);
    a.normalize();
    pole.set(0, 1, 0).addScaledVector(a, -a.y).normalize();
    const c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    T.copy(S).addScaledVector(a, d);
    E.copy(S).addScaledVector(a, l1 * c).addScaledVector(pole, l1 * Math.sqrt(Math.max(0, 1 - c * c)));
    const now = (bone) => new THREE.Quaternion().fromArray(s.q, bone * 4);
    const qu = now(bu), ql = now(bl);
    a.fromArray(kind.at[bl]).sub(b.fromArray(kind.at[bu])).applyQuaternion(qu).normalize();
    qu.premultiply(swing.setFromUnitVectors(a, b.subVectors(E, S).normalize()));
    a.fromArray(kind.at[bh]).sub(b.fromArray(kind.at[bl])).applyQuaternion(ql).normalize();
    ql.premultiply(swing.setFromUnitVectors(a, b.subVectors(T, E).normalize()));
    hand.copy(now(bh)).premultiply(swing.setFromAxisAngle(a.set(1, 0, 0), -toes));
    put(P, bu, qu, now(PARENT[bu]), w);
    put(P, bl, ql, qu, w);
    put(P, bh, hand, ql, w);
  }
}
