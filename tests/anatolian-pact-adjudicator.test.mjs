/* Checks the Anatolian Pact battle resolver against an independent one (Kruijswijk's guess-and-verify
   algorithm, written from the rules and sharing no code with the engine) on random crowded fronts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import '../frontend/arcade/anatolian-pact/map-data.js';
import '../frontend/arcade/anatolian-pact/engine.js';

const { MAP, adjudicate, rng } = globalThis.PactEngine;

function reference(orders) {
  const by = Object.fromEntries(orders.map((order) => [order.unit, order]));
  const result = {}, state = {}, guesses = [];
  const moving = (order) => order?.type === 'move';
  const headOn = (order) => moving(by[order.dest]) && by[order.dest].dest === order.unit;
  const undo = (from) => { for (const id of guesses.splice(from)) state[id] = undefined; };
  function resolve(id) {
    if (state[id] === 'known') return result[id];
    if (state[id] === 'guess') { if (!guesses.includes(id)) guesses.push(id); return result[id]; }
    const mark = guesses.length;
    result[id] = false; state[id] = 'guess';
    const first = judge(id);
    if (guesses.length === mark) { result[id] = first; state[id] = 'known'; return first; }
    if (guesses[mark] !== id) { guesses.push(id); result[id] = first; return first; }
    undo(mark);
    result[id] = true; state[id] = 'guess';
    const second = judge(id);
    undo(mark);
    // Two consistent answers mean a ring of units moving round together, which succeeds.
    assert.ok(first === second || moving(by[id]), 'without convoys no paradox is possible');
    result[id] = first === second ? first : true; state[id] = 'known';
    return result[id];
  }
  const supports = (order, exceptPower) => orders.filter((s) => s.type === 'support' && s.target === order.unit
    && s.targetDest === (moving(order) ? order.dest : 'hold') && s.power !== exceptPower && resolve(s.unit)).length;
  function judge(id) {
    const order = by[id];
    if (order.type === 'support') {
      return orders.every((m) => !moving(m) || m.dest !== id || m.power === order.power
        || (m.unit === order.targetDest && !resolve(m.unit)));
    }
    if (!moving(order)) return true;
    const holder = by[order.dest];
    let attack;
    if (!holder || (moving(holder) && !headOn(order) && resolve(holder.unit))) attack = 1 + supports(order);
    else attack = holder.power === order.power ? 0 : 1 + supports(order, holder.power);
    const defence = !holder ? 0 : headOn(order) || !moving(holder) ? 1 + supports(holder) : resolve(holder.unit) ? 0 : 1;
    return attack > defence && orders.every((m) => m === order || !moving(m) || m.dest !== order.dest
      || attack > (headOn(m) && resolve(m.dest) ? 0 : 1 + supports(m)));
  }
  for (const order of orders) resolve(order.unit);
  return result;
}

test('battles resolve exactly as the independent resolver says on 20,000 crowded random fronts', () => {
  const random = rng(20261222), ids = Object.keys(MAP.provinces);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const seen = { moves: 0, dislodged: 0, cut: 0, bounce: 0 };
  for (let round = 0; round < 20000; round++) {
    const front = [pick(ids)], size = 8 + Math.floor(random() * 10);
    for (let tries = 0; front.length < size && tries < 60; tries++) {
      const next = pick(MAP.adjacency[pick(front)]);
      if (!front.includes(next)) front.push(next);
    }
    const sides = MAP.powers.slice(0, 2 + Math.floor(random() * 3)).map((power) => power.id);
    const units = front.filter(() => random() < 0.85)
      .map((at) => ({ at, power: pick(sides), type: MAP.provinces[at].type === 'sea' ? 'fleet' : 'army' }));
    const moves = units.map((unit) => (random() < 0.55 ? { unit: unit.at, type: 'move', dest: pick(MAP.adjacency[unit.at]) } : null));
    const orders = units.map((unit, i) => {
      if (moves[i]) return moves[i];
      const near = MAP.adjacency[unit.at];
      const options = units.map((other, j) => [other, moves[j]]).filter(([other, move]) => other !== unit && near.includes(move ? move.dest : other.at));
      if (!options.length) return { unit: unit.at, type: 'hold' };
      const [other, move] = pick(options);
      return { unit: unit.at, type: 'support', target: other.at, targetDest: move ? move.dest : 'hold' };
    });
    const { resolution, dislodged, units: standing } = adjudicate(units, orders);
    const expected = reference(resolution);
    for (const order of resolution) {
      const actual = order.type === 'move' ? order.outcome === 'success' : order.type === 'support' ? order.effective : true;
      if (actual !== expected[order.unit]) assert.fail(`round ${round}, ${order.unit}: ${JSON.stringify(resolution)}`);
      if (order.type === 'move' && order.outcome === 'success') seen.moves++;
      if (order.outcome === 'cut') seen.cut++;
      if (order.outcome === 'bounce') seen.bounce++;
    }
    seen.dislodged += dislodged.length;
    assert.equal(standing.length + dislodged.length, units.length);
    assert.equal(new Set(standing.map((unit) => unit.at)).size, standing.length, 'one unit per province');
  }
  for (const [name, count] of Object.entries(seen)) assert.ok(count > 1000, `${name} was exercised (${count})`);
});
