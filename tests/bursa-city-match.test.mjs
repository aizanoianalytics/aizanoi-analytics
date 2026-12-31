import test from 'node:test';
import assert from 'node:assert/strict';
import { DAYS, END, GUESTS, KICKOFF, evening, heard, isMatch, phase, score } from '../frontend/arcade/bursa-city/js/game/matchrules.js';

const day = (n) => new Date(Date.UTC(2024, 4, 5 + n));

test('four evenings a week have a match, and it has a beginning and an end', () => {
  const week = [0, 1, 2, 3, 4, 5, 6].map((n) => isMatch(day(n)));
  assert.equal(week.filter(Boolean).length, DAYS.size);
  assert.deepEqual([12, 18, 20.2, 20.9, 21.5, 22.5, 23.8].map((h) => phase(day(0), h)), [null, 'before', 'play', 'break', 'play', 'after', null]);
  assert.equal(phase(day(1), 20.2), null);
});

test('the same evening always ends the same way, and goals fall while the ball is rolling', () => {
  let [won, lost, all] = [0, 0, 0];
  for (let n = 0; n < 700; n++) {
    const e = evening(day(n));
    assert.deepEqual(e, evening(day(n)));
    assert.ok(GUESTS.includes(e.guest));
    assert.ok(e.goals.every((g) => g.hour > KICKOFF && g.hour < END && phase(day(0), g.hour) === 'play'));
    assert.deepEqual(score(e.goals, 12), [0, 0]);
    const [us, them] = score(e.goals, 24);
    all += us + them;
    if (us > them) won++;
    if (us < them) lost++;
  }
  assert.ok(won > lost && lost > 80, `${won} ${lost}`);
  assert.ok(all / 700 > 1.5 && all / 700 < 4, `${all / 700}`);
});

test('the roar carries over half a neighbourhood, not over the city', () => {
  assert.equal(heard(60), 1);
  assert.ok(heard(400) > 0.1 && heard(400) < 0.6);
  assert.equal(heard(900), 0);
});
