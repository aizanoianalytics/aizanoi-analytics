import test from 'node:test';
import assert from 'node:assert/strict';

// The rules of the BursaRay ride, and the timetable that leaves room for the longer stay.
globalThis.location ??= { search: '' };
const JS = '../frontend/arcade/bursa-city/js/game/transit';
const flow = await import(`${JS}/flow.js`);
const { BLOCK, DWELL, GAP, doorAmount, railLine, runAt } = await import(`${JS}/railway.js`);

const rows = (eta) => [{ name: 'M2 Kestel', next: eta == null ? null : { at: 600 + eta, eta, here: eta === 0 } }];

test('every refusal has its reason in words, and nobody pays for a closed railway', () => {
  const fine = { rows: rows(20), balance: 100, price: 20 };
  assert.equal(flow.why(fine), null);
  assert.match(flow.why({ ...fine, vehicle: {} }), /vehicle/);
  assert.match(flow.why({ ...fine, stars: 2 }), /police/);
  assert.match(flow.why({ ...fine, mission: {} }), /job/);
  assert.match(flow.why({ ...fine, activity: true }), /finish/);
  assert.match(flow.why({ ...fine, balance: 5 }), /Not enough money.*20\.00 TL.*5\.00 TL/);
  assert.equal(flow.why({ ...fine, balance: 5, ticket: true }), null, 'a paid journey needs no money');
  assert.match(flow.why({ ...fine, rows: rows(1140) }), /closed · first train at 05:00/);
  assert.equal(flow.why({ ...fine, rows: rows(80) }), null, 'a long gap by day is no night');
  assert.match(flow.why({ ...fine, rows: rows(null), balance: 0 }), /closed/, 'closed comes before the price');
});

test('the next train is one whose doors can still be reached', () => {
  const starts = [0, 40, 80];
  assert.deepEqual(flow.nextTrain(starts, 100, 26, 90), { at: 100, eta: 10, left: 36, here: false });
  assert.equal(flow.nextTrain(starts, 100, 26, 110).here, true);
  assert.equal(flow.nextTrain(starts, 100, 26, 125).at, 140);
  assert.equal(flow.nextTrain(starts, 100, 26, 500), null);
});

test('the platform says seconds and sides', () => {
  assert.equal(flow.side(0, 5, 0), 'ahead');
  assert.equal(flow.side(-5, 0, 0), 'on your right'); // forward is +z, so the right hand is at -x
  assert.equal(flow.side(5, 0, 0), 'on your left');
  assert.equal(flow.side(0, -5, 0), 'behind you');
  const text = flow.platformText([{ name: 'M2 A', next: { at: 41, eta: 41 }, where: 'on your right' }, { name: 'M2 B', next: { at: 25, eta: 25 }, where: 'on your left' }]);
  assert.equal(text, 'M2 B in 25 s on your left · M2 A in 41 s on your right');
});

test('the ring stands for a train that is here, else for the next to come', () => {
  const here = { name: 'M2 A', next: { at: 0, eta: 0, left: 20, here: true }, metres: 30, where: 'ahead' };
  const soon = { name: 'M2 B', next: { at: 12, eta: 12, left: 38, here: false }, metres: 4, where: 'behind you' };
  const late = { name: 'M2 C', next: { at: 40, eta: 40, left: 66, here: false }, metres: 1, where: 'ahead' };
  assert.equal(flow.ringRow([soon, here, late]), here);
  assert.equal(flow.ringRow([late, soon]), soon);
  assert.equal(flow.ringRow([late]), null);
  const near = { ...here, name: 'M2 D', metres: 3 };
  assert.equal(flow.ringRow([here, near]), near);
  assert.equal(flow.ringRow([here, near], 'M2 A'), here, 'the ring does not jump while somebody walks to it');
  assert.equal(flow.ringRow([{ ...here, next: { ...here.next, left: 3 } }, soon]), soon, 'too far for its last seconds');
  assert.equal(flow.platformText([{ ...here, ring: true }, soon]), 'M2 A is here: green ring, 30 m ahead · M2 B in 12 s behind you');
  assert.equal(flow.platformText([{ ...soon, ring: true, metres: 1 }]), 'M2 B in 12 s: wait here');
});

test('a press up to three seconds early is kept, once', () => {
  const p = new flow.Press();
  p.tick(0.1, true);
  for (let t = 0; t < 2.8; t += 0.1) p.tick(0.1, false);
  assert.equal(p.take(), true);
  assert.equal(p.take(), false);
  p.tick(0.1, true);
  for (let t = 0; t < 3.2; t += 0.1) p.tick(0.1, false);
  assert.equal(p.take(), false);
});

test('walking at the door boards; standing there, passing by or just having got off does not', () => {
  const go = (w, door, vel, n = 12, past) => { let yes = false; for (let i = 0; i < n; i++) yes ||= w.tick(1 / 60, door, vel, past); return yes; };
  const at = { x: 1, z: 0 };
  assert.equal(go(new flow.WalkIn(), at, { x: 2, z: 0 }), true);
  assert.equal(go(new flow.WalkIn(), at, { x: 0, z: 0 }), false);
  assert.equal(go(new flow.WalkIn(), at, { x: 0, z: 2 }), false);
  assert.equal(go(new flow.WalkIn(), { x: 3, z: 0 }, { x: 2, z: 0 }), false, 'too far');
  assert.equal(go(new flow.WalkIn(), { x: 3, z: 0 }, { x: 0, z: 2 }, 12, true), true, 'walking off the edge into the train');
  const w = new flow.WalkIn();
  w.pause();
  assert.equal(go(w, at, { x: 2, z: 0 }, 80), false);
  assert.equal(go(w, at, { x: 2, z: 0 }, 40), true);
});

test('only a fresh walking key gets off', () => {
  const w = new flow.WalkOut();
  assert.equal(w.tick(1, false), false); // held since boarding
  assert.equal(w.tick(1, true), false);
  assert.equal(w.tick(0, true), false);
  assert.equal(w.tick(1, true), true);
  assert.equal(w.tick(1, true), false);
});

test('the line aboard: next stop, wish, open doors, end of the map', () => {
  const stops = [{ arrival: 50 }, { arrival: 150 }];
  assert.deepEqual(flow.ahead(stops, 26, 60), { stop: stops[0], here: true, eta: 0, left: 16, last: false });
  assert.deepEqual(flow.ahead(stops, 26, 80), { stop: stops[1], here: false, eta: 70, left: 96, last: true });
  assert.equal(flow.ahead(stops, 26, 177).stop, null);
  const r = { line: 'M2 Kestel', name: 'Beşevler', eta: 30, left: 56 };
  assert.deepEqual(flow.rideText(r), { key: true, text: 'Get off at Beşevler in 30 s · M2 Kestel' });
  assert.deepEqual(flow.rideText({ ...r, want: true }), { key: false, text: 'M2 Kestel · you get off at Beşevler in 30 s' });
  assert.match(flow.rideText({ ...r, here: true, open: true, left: 12, last: true }).text, /walk out · Beşevler, the last stop on the map · leaves in 12 s/);
  assert.match(flow.rideText({ line: 'M2 Kestel' }, 'Nilüfer').text, /brings you back to Nilüfer/);
});

test('an unclaimed refund of an old game is paid once', () => {
  const ledger = { refund: { station: 'station_ata', amount: 6.5 } };
  assert.equal(flow.owed(ledger), 6.5);
  assert.equal(flow.owed(ledger), 0);
  assert.equal(flow.owed(undefined), 0);
});

test('the way leads over corners, up from the street and never across the gap', () => {
  // street foot, stairs, hall, stairs, platform below the hall
  const net = flow.walkNet([[[0, 0, 0], [10, 6, 0], [20, 6, 0]], [[20, 6, 0], [30, 0, 0], [22, 0, 4]]]);
  assert.equal(net.nodes.length, 5);
  const goal = net.nodes.findIndex((n) => n.z === 4);
  const f = flow.field(net, [goal]);
  const at = (x, y, z) => { const n = flow.step(net, f, { x, y, z }, 5, [{ x: 0, z: 0 }]); return n && [n.x, n.z]; };
  assert.deepEqual(at(-30, 0, 0), [0, 0], 'the foot of the stairs first');
  assert.deepEqual(at(0.5, 0, 0), [10, 0]);
  assert.deepEqual(at(12, 6, 1), [20, 0]);
  assert.deepEqual(at(20.5, 6, 0), [30, 0]);
  assert.deepEqual(at(28, 1, 0.5), [30, 0]);
  assert.deepEqual(at(29.5, 0, 0.5), [22, 4]);
});

test('with the longer stay two trains never touch, at the densest timetable', () => {
  assert.equal(DWELL, 26);
  assert.equal(doorAmount(DWELL), 0);
  assert.equal(doorAmount(DWELL - 2), 1);
  // Where the stops lie on the four tracks of the map (metres).
  const tracks = [[7103, [668.8, 1438.8, 2826.7, 3639.5, 4718]], [7091, [2383.6, 3460.8, 4272.9, 5662.4, 6432.1]], [3906, [455.9, 1380.3, 2301]], [3867, [1565.6, 2486.4, 3411.8]]];
  for (const [i, [length, stops]] of tracks.entries()) {
    const line = railLine({ length, pts: [] }, stops.map((s, k) => ({ id: `s${k}`, stops: [{ track: i, s }] })), i);
    let least = Infinity;
    for (let t = BLOCK; t < line.duration; t += 0.25) {
      const a = runAt(line, t), b = runAt(line, t - BLOCK);
      if (a && b) least = Math.min(least, a.s - b.s);
    }
    assert.ok(least > 2 * GAP + 20, `line ${i}: ${least.toFixed(1)} m from nose to nose leaves no room for a train of ${2 * GAP} m`);
  }
});
