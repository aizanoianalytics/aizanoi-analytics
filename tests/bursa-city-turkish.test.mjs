import test from 'node:test';
import assert from 'node:assert/strict';
import { TR } from '../frontend/arcade/bursa-city/js/data/tr.js';
import { address } from '../frontend/arcade/bursa-city/js/data/street-lines.js';
import { dictionary, mark } from '../frontend/arcade/bursa-city/js/ui/words.js';
import { HOLE, filed, lines, literals, sources, untold } from '../scripts/bursa-city/turkish.mjs';

const all = await filed();
const book = () => dictionary(TR, Object.values(all));

test('the reader finds the texts in a source: strings, templates in templates, no comments, no patterns', () => {
  const src = `// 'no'
  const re = /['"]/g; /* "no" */
  G.ui.help(\`Hold \${key('jump')} to \${up ? \`climb \${n} m\` : 'fly'}.\`);
  a = { title: 'Tea\\u2019s up', n: 4 / 2 }; b = 'It\\'s';`;
  assert.deepEqual(literals(src).map((l) => l.text), ['jump', `climb ${HOLE} m`, 'fly', `Hold ${HOLE} to ${HOLE}.`, 'Tea’s up', 'It\'s']);
  assert.equal(literals(src).find((l) => l.text.startsWith('Hold')).call, 'help');
  assert.equal(literals(src).find((l) => l.text.startsWith('Tea')).prop, 'title');
  assert.ok(sources().length > 3500);
  assert.ok(sources(['game/missions/']).length > 1300);
});

test('nothing the player reads is left without Turkish', async () => {
  const left = (await untold()).map(({ file, line, group, text }) => `${file ? `${file}:${line}` : group}  ${text.replaceAll(HOLE, '{}')}`);
  assert.equal(left.length, 0, `No Turkish for ${left.length} texts. Interface: js/data/tr*.js; sentences: js/data/tr-story.js, -talk, -air, -press, -play (node scripts/bursa-city/turkish.mjs prints the marks).\n${left.slice(0, 40).join('\n')}`);
});

test('no two sentences share a mark, and every translation has the parts of its sentence', async () => {
  const said = [...sources(), ...await lines()].map((l) => l.text);
  const marks = new Map();
  for (const text of said) {
    const m = mark(text);
    assert.ok(!marks.has(m) || marks.get(m) === text, `${text} / ${marks.get(m)}`);
    marks.set(m, text);
  }
  const parts = (text) => (text.match(/\{[a-z]+\}/g) ?? []).sort().join();
  let known = 0;
  for (const name in all) for (const [m, to] of Object.entries(all[name])) {
    assert.ok(typeof to === 'string' && to.trim(), m);
    assert.ok(!/\\n|undefined|\s$|^\s/.test(to), to);
    if (!marks.has(m)) continue;
    known++;
    assert.equal(parts(to), parts(marks.get(m)), to);
  }
  // Lines come and go with their owners; most of the lists must still belong to something.
  assert.ok(known > 4300, String(known));
});

test('sentences put together from pieces come out in one language', () => {
  const { say, missing } = book();
  for (const text of [
    'Press Interact or Space as the ball drops near your boot.', 'Deste 2/3 · Hold W to press him', 'Hold Space to climb. A and D to steer, W dives, S brakes.',
    'A caller has just seen him on FSM Bulvarı. All cars there.', 'Got him again: white Shaheen, going north on İzmir Yolu.', 'Red taxi, standing on Ata Bulvarı.', 'Lost him near Çalı. Search every side street.',
    'Fine: 1,200 TL. Your firearms were confiscated.', 'Restore 20 health and some stamina.', 'Restore some stamina.', 'WASD walks, the mouse looks around. Hold Shift to run.',
    'Hold Right mouse to aim: the view turns to whoever comes at you. Left mouse fires, R changes the magazine, the wheel changes the weapon.', 'W gets you up. Hold Space and the day goes by faster.',
    'BursaRay is closed · first train at 06:10', 'Get off at Küçük Sanayi in 40 s, the last stop on the map · M1', 'Way out: follow the green ring · 14 m on your right, up the stairs',
    'Pick up Fikret and 2 more', '2 unread messages', '1 mission done', 'I have a wife, I have children, I have BLOOD PRESSURE!', 'Carry the parcel up to Münevver’s flat. Next: third floor.', '3/7 shares signed. Knock at Fadime Teyze’s door, floor 3.',
    'Choose a highlighted target. Esc cancels, Backspace undoes.', 'Pick a checker that can move.', 'Pick a checker that can move, LB undoes.', 'Score: 2 – 1 · first to 3',
    'You beat Rıfat 3–1, with a mars worth double points. Your 1,200 TL stake is still yours.', 'Cengiz wins 3–2. You will hear about this for a week.', 'Street 2: Courier Rush. 14 moves used, score 1,250.',
    '12 floors finished at level 3. Not one balcony fell on a passer-by.', '4.2 km on the clock, 1 checkpoint, 3 near misses tipped. The dispatcher is not impressed.',
    'Selma hit zero points and is out. The next round of çay is on the losers.', 'Leaving now forfeits your 500 TL stake. Rıfat will happily drink your çay.', '7 confirmed, flattened 2 times, $1200 left in the tin. Final score 900.',
  ]) {
    const to = say(text);
    assert.notEqual(to, text);
    assert.ok(!/\b(the|and|of|his|him|your|to|is|for|with|more|walks|going|standing|next|floor|press|hold)\b/i.test(to), `${text} -> ${to}`);
  }
  assert.equal(missing.size, 0);
});

test('Defne hears abla where Kerem hears abi; later sentences are found once they have come', () => {
  const { say } = book();
  const his = 'Oi! Watch where you\'re walking, abi.';
  assert.match(say(his), /abi/);
  assert.match(say(address(his, true)), /abla/);
  const late = dictionary({ Open: 'Açık' });
  assert.equal(late.say('Good evening, street.'), 'Good evening, street.');
  late.more([{ [mark('Good evening, street.')]: 'İyi akşamlar sokak.' }]);
  assert.equal(late.say('Good evening, street.'), 'İyi akşamlar sokak.');
  assert.equal(late.keep('Saat 12:40, open.'), 'Saat 12:40, open.');
  assert.equal(late.say('Saat 12:40, open.'), 'Saat 12:40, open.');
});

test('the Turkish is written the way Turkish is written', () => {
  const texts = [...Object.values(TR), ...Object.values(all).flatMap((l) => Object.values(l))];
  for (const text of texts) {
    // An apostrophe is the curly one, and a suffix after a name never starts with a capital.
    assert.ok(!/[a-zçğıöşü]'[a-zçğıöşü]/i.test(text), text);
    assert.ok(!/\p{Ll}’\p{Lu}/u.test(text), text);
    assert.ok(!/ [,.!?]( |$)| {2}\S.* {2}\S/.test(text), text);
  }
});
