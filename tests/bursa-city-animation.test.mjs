import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const ROUTE = 'frontend/arcade/bursa-city';
const people = path.join(ROUTE, 'data/models/people');
const { B, BONES, Clips, PARENT, Pose, loadClips, solve } = await import(`../${ROUTE}/js/char/clips.js`);
const { Feet } = await import(`../${ROUTE}/js/char/feet.js`);
const { Boarding, places, pose: postured } = await import(`../${ROUTE}/js/char/boarding.js`);
const THREE = await import(`../${ROUTE}/js/vendor/three.module.min.js`);

const { unglb } = await import(`../${ROUTE}/js/gfx/unglb.js`);
const buffer = (file) => {
  const b = readFileSync(file);
  return unglb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const about = (name) => JSON.parse(readFileSync(path.join(people, `${name}.json`), 'utf8'));
const files = ['anims', 'anims_extra'];
const { open } = await import(`../${ROUTE}/js/char/clips.js`);
loadClips(await Promise.all(files.map(async (f) => ({ buf: await buffer(path.join(people, `${f}.glb`)), about: about(f) }))));
const kerem = await buffer(path.join(people, 'kerem.glb'));

/** One of the people, as rig.js reads it. */
const body = (() => {
  const j = open(kerem);
  const at = [];
  for (const i of j.skins[0].joints) at[B[j.nodes[i].name]] = j.world(i).p.toArray();
  const v = (n) => new THREE.Vector3(...at[B[n]]);
  const grip = ['r', 'l'].map((s) => {
    const z = v(`middle_01_${s}`).sub(v(`hand_${s}`)).normalize();
    const y = v(`index_01_${s}`).sub(v(`pinky_01_${s}`));
    y.addScaledVector(z, -y.dot(z)).normalize();
    return new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z);
  });
  return { at, hipY: at[B.pelvis][1], grip };
})();
const joint = (s, n) => [0, 1, 2].map((i) => s.p[B[n] * 3 + i]);
const angle = (a, b, o, p) => 2 * Math.acos(Math.min(1, Math.abs(a[o] * b[p] + a[o + 1] * b[p + 1] + a[o + 2] * b[p + 2] + a[o + 3] * b[p + 3])));

test('both clip files load onto one skeleton, with a description for every clip', () => {
  assert.equal(BONES.length, 53);
  assert.ok(PARENT.every((p, i) => p < i), 'parents come first');
  for (const f of files) for (const name of Object.keys(about(f))) assert.ok(Clips[name], `${name} of ${f}.json is in its file`);
  for (const [name, c] of Object.entries(Clips)) assert.ok(c.rot.every(Number.isFinite) && c.hip.every(Number.isFinite), `${name} has no broken numbers`);
});

test('every clip the code asks for exists', () => {
  const names = new Set();
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const mapped = readFileSync(path.join(ROUTE, 'js/char/body.js'), 'utf8').match(/const HIS = \{(.*?)\};[^]*?const HERS = \{ \.\.\.HIS,(.*?)\};/);
  const table = Object.fromEntries([...`${mapped[1]},${mapped[2]}`.matchAll(/(\w+): '(\w+)'/g)].map((m) => [m[1], m[2]]));
  for (const m of `${mapped[1]},${mapped[2]}`.matchAll(/\w+: '(\w+)'/g)) assert.ok(Clips[m[1]], `${m[1]} stands in the table of names`);
  for (const f of walk(path.join(ROUTE, 'js/char'))) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/(?:ped|this|body|p|d)\.(?:play|overlay)\('(\w+)'/g)) names.add(m[1]);
    for (const m of s.matchAll(/Clips\.(\w+)/g)) names.add(m[1]);
  }
  for (const m of readFileSync(path.join(ROUTE, 'js/game/combat.js'), 'utf8').matchAll(/clip: '(\w+)'|\['(\w+)', \d+\]|(?:p|ped|by)\.play\?\.\((?:[^'()]*\? )?'(\w+)'/g)) names.add(m[1] ?? m[2] ?? m[3]);
  for (const n of ['bat_ready', 'rifle_idle', 'rifle_aim', 'pistol_idle', 'pistol_aim', 'guard', 'idle_hurt']) names.add(n);
  names.delete('door_open');
  assert.ok(names.size > 25);
  // Made out of a standing one when it is first asked for.
  const made = new Set([...readFileSync(path.join(ROUTE, 'js/char/moves.js'), 'utf8').matchAll(/^ {2}(\w+): \{ s: [\d.]+/gm)].map((m) => m[1]));
  for (const n of names) assert.ok(Clips[n] ?? Clips[table[n]] ?? (made.has(n) || null), `the code plays '${n}'`);
});

test('loops close: the last picture is the first one', () => {
  for (const [name, c] of Object.entries(Clips)) {
    if (!c.loop || !(name in about('anims_extra'))) continue;
    const end = (c.frames - 1) * BONES.length * 4;
    let worst = 0;
    for (let b = 0; b < BONES.length * 4; b += 4) worst = Math.max(worst, angle(c.rot, c.rot, b, end + b));
    assert.ok(worst < 0.09, `${name} is ${worst.toFixed(3)} rad off at the seam`);
  }
});

test('nobody stands with the pelvis tipped back any more', () => {
  const pose = new Pose();
  for (const n of ['walk', 'jog', 'pistol_aim', 'crouch', 'idle_m', 'walk_f']) {
    pose.sample(Clips[n], 0);
    const i = B.spine_01 * 4;
    assert.ok(Math.abs(2 * Math.atan2(pose.r[i], Math.abs(pose.r[i + 3]))) < 0.45, n);
  }
});

test('blows arrive when the rules of the fight count them', () => {
  const pose = new Pose();
  for (const [name, hand] of [['jab', 'hand_l'], ['cross', 'hand_r'], ['hook', 'hand_l'], ['bat_a', 'hand_r'], ['bat_heavy', 'hand_r']]) {
    let best = -9;
    let when = 0;
    for (let t = 0; t <= Clips[name].length; t += 1 / 60) {
      const z = joint(solve(pose.sample(Clips[name], t), body, false), hand)[2];
      if (z > best + 0.005) [best, when] = [z, t];
    }
    assert.ok(best > 0.42, `${name} reaches ${best.toFixed(2)} m`);
    assert.ok(when > 0.08 && when < 0.45, `${name} arrives after ${when.toFixed(2)} s`);
  }
});

/** Walks a body over the ground and measures how the feet behave. */
function stride({ clip, speed, ground = () => 0, seconds = 4, turn = 0, feet = true }) {
  const pose = new Pose();
  const f = new Feet();
  const c = Clips[clip];
  const root = { x: 0, y: 0, z: 0, yaw: 0, scale: 1 };
  const dt = 1 / 60;
  const slips = [];
  let last = null;
  let deepest = 9;
  for (let t = 0; t < seconds; t += dt) {
    root.z += speed * dt;
    root.yaw += turn * dt;
    root.y = ground(root.x, root.z);
    pose.sample(c, t * (c.speed ? speed / c.speed : 1));
    let s = solve(pose, body, false);
    if (feet && f.frame(pose, s, body, root, dt, { speed, ground })) s = solve(pose, body, false);
    const now = ['ball_l', 'ball_r'].map((n) => {
      const [x, y, z] = joint(s, n);
      return [root.x + x * Math.cos(root.yaw) + z * Math.sin(root.yaw), root.y + y, root.z + z * Math.cos(root.yaw) - x * Math.sin(root.yaw)];
    });
    for (const [x, y, z] of now) deepest = Math.min(deepest, y - ground(x, z));
    if (last && t > 0.5) slips.push(Math.min(...now.map((p, i) => Math.hypot(p[0] - last[i][0], p[2] - last[i][2]) / dt)));
    last = now;
  }
  slips.sort((a, b) => a - b);
  return { slip: slips[slips.length >> 1], deepest };
}

test('the foot that carries the body stays where it is', () => {
  for (const clip of ['walk_m', 'walk_f', 'stroll_m', 'stroll_f']) {
    const { slip } = stride({ clip, speed: 1.2 });
    assert.ok(slip < 0.12, `${clip} slides at ${slip.toFixed(2)} m/s`);
  }
  assert.ok(stride({ clip: 'idle_m', speed: 0, turn: 0.8 }).slip < 0.05, 'turning on the spot is done in steps');
});

test('feet stand on the treads of a stair, not in them', () => {
  const stair = (x, z) => (z < 1 ? 0 : z > 4 ? 1.7 : Math.floor((z - 1) / 0.3) * 0.17 + 0.17);
  const with_ = stride({ clip: 'walk_m', speed: 1.2, ground: stair, seconds: 3.5 });
  const without = stride({ clip: 'walk_m', speed: 1.2, ground: stair, seconds: 3.5, feet: false });
  assert.ok(with_.deepest > -0.1 && with_.deepest > without.deepest + 0.05, `${with_.deepest.toFixed(2)} m against ${without.deepest.toFixed(2)}`);
});

test('getting in ends in the seat and starts on the ground beside the door', () => {
  const info = {
    seat: [0.35, 0.54, 0], floor: 0.22, width: 1.7, wheel: { at: [0.35, 0.85, 0.45], axis: [0, 0.35, -0.94], r: 0.17 },
    door: { hinge: [0.8, 0.6, 0.9], rear: -0.2, front: 0.9, bottom: 0.25, top: 1.35, handle: [0.85, 0.85, -0.07], pull: [0.73, 0.75, 0.2], open: 1.1 },
  };
  for (const mirror of [false, true]) {
    const way = new Boarding(info, { mirror });
    const side = mirror ? -1 : 1;
    const pose = new Pose();
    const start = way.at(0);
    assert.ok(start.hip.x * side > info.width / 2 && Math.abs(start.hip.y - 0.88) < 0.02, 'outside, upright');
    let prev = null;
    for (let t = 0; t <= way.time; t += 1 / 30) {
      const o = way.at(t);
      if (prev) assert.ok(o.hip.distanceTo(prev) < 0.12, `the hips do not jump at ${t.toFixed(2)} s`);
      prev = o.hip.clone();
      postured(o, pose, body);
      assert.ok(pose.r.every(Number.isFinite));
      const s = solve(pose, body, false);
      for (let k = 0; k < 2; k++) {
        const foot = joint(s, k ? 'foot_r' : 'foot_l');
        assert.ok(Math.hypot(...foot.map((v, i) => v - o.foot[k].p.getComponent(i))) < 0.14, `foot ${k} goes along at ${t.toFixed(2)} s`);
      }
    }
    assert.ok(Math.hypot(prev.x - 0.35 * side, prev.y - 0.54, prev.z) < 0.02, 'in the seat');
    assert.equal(way.door(0), 0);
    assert.ok(way.door(1.4) > 0.95 && way.door(way.time) < 0.02, 'the door opens and shuts');
  }
  assert.ok(places(info)[0][0] > info.width / 2);
});
