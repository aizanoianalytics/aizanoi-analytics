/* Behaviour of the small Arcade cabinets: the real scripts run against a stub DOM and a manual clock. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createWindow } from './fixtures/arcade-mini-dom.mjs';

const root = new URL('../frontend/js/v3/apps/games/assets/', import.meta.url);
const GLOBALS = { snake: 'AizanoiArcadeSnake', mines: 'AizanoiArcadeMines', brick: 'AizanoiArcadeBrick', blockfall: 'AizanoiArcadeBlocks', solitaire: 'AizanoiArcadeSolitaire', zuma: 'AizanoiArcadeZuma', sudoku: 'AizanoiArcadeSudoku' };

function cabinet(game, { random, ...options } = {}) {
  const env = createWindow(options);
  const context = vm.createContext(env.window);
  if (random) vm.runInContext('Math', context).random = random;
  for (const file of ['game-utils.js', `${game}.js`]) vm.runInContext(readFileSync(new URL(file, root), 'utf8'), context);
  const osWindow = env.document.createElement('section');
  osWindow.className = 'az-window is-active';
  const host = env.document.createElement('div');
  osWindow.append(host);
  env.document.body.append(osWindow);
  const dispose = env.window[GLOBALS[game]].mount(host);
  const find = (selector) => host.querySelector(selector);
  return { ...env, host, osWindow, dispose, find, text: (selector) => find(selector).textContent };
}
const sequence = (values) => { let i = 0; return () => values[i++ % values.length]; };

test('stored scores that are valid JSON but not a score map never stop a cabinet', () => {
  for (const stored of ['null', '7', '"x"', '[]', '{broken', '{"snake":null}', '{"snake":{"a":1}}', '{"snake":[null,{"score":null},{"score":40}]}']) {
    const game = cabinet('snake', { storage: { 'aizanoi-games': stored } });
    assert.equal(game.text('[data-game-best]'), stored.includes('40') ? '40' : '—', stored);
    game.dispose();
  }
});

test('a personal best survives more than twenty later plays, for both high and low scores', () => {
  const { window, storage } = cabinet('snake');
  const api = window.AizanoiGames;
  api.save('snake', 990); api.save('mines', 12);
  for (let i = 0; i < 60; i++) { api.save('snake', 10 + (i % 7)); api.save('mines', 100 + i); }
  assert.equal(api.best('snake'), 990);
  assert.equal(api.best('mines', { lowerBetter: true }), 12);
  assert.equal(JSON.parse(storage.get('aizanoi-games')).snake.length, 20);
  assert.equal(api.list('mines').at(-1).score, 159, 'the latest play is kept');
});

test('every cabinet releases its timers, frames and global listeners on close', () => {
  for (const game of Object.keys(GLOBALS)) {
    const env = cabinet(game);
    for (let i = 0; i < 5; i++) env.clock.frame();
    env.dispose();
    assert.equal(env.clock.frames.size, 0, `${game} frame`);
    assert.equal(env.clock.timers.size, 0, `${game} timer`);
    assert.equal(env.window.listenerCount() + env.document.listenerCount(), 0, `${game} listeners`);
  }
});

test('a minimised OS window pauses the action cabinets instead of losing the round unseen', () => {
  for (const [game, button] of [['snake', '[data-game-action="pause"]'], ['brick', '[data-game-action="pause"]'], ['blockfall', '[data-bf-pause]'], ['zuma', '[data-zm-pause]']]) {
    const env = cabinet(game);
    env.clock.frame(); env.clock.advance(130);
    env.osWindow.classList.add('is-minimized');
    for (let i = 0; i < 12; i++) env.clock.frame(130);
    assert.equal(env.text(button), 'Resume', game);
    env.dispose();
  }
});

test('changing numbers are not live regions, so a screen reader is not interrupted every tick', () => {
  for (const game of ['snake', 'mines', 'brick', 'blockfall', 'solitaire', 'zuma']) {
    const env = cabinet(game);
    for (const output of env.host.querySelectorAll('output')) assert.equal(output.getAttribute('aria-live'), 'off', `${game} ${output.id}`);
    env.dispose();
  }
});

test('Signal Snake keeps two quick turns and may follow its own tail', () => {
  const env = cabinet('snake', { random: () => 0 });
  // A U-turn pressed inside one tick: up, then left. Heading right, "left" alone would be refused.
  env.key('ArrowUp'); env.key('ArrowLeft');
  env.clock.advance(118); env.clock.advance(118);
  assert.match(env.text('#snake-status'), /Eat the glowing signal/);
  env.dispose();

  // Food sits in cell 10+n on the row so the snake grows to four, then circles a 2x2 block for ever.
  const free = (x, y, taken) => { let n = 0; for (let j = 0; j < 15; j++) for (let i = 0; i < 20; i++) { if (taken.some(([a, b]) => a === i && b === j)) continue; if (i === x && j === y) return n; n++; } return -1; };
  const first = [[10, 7], [9, 7], [8, 7]], second = [[11, 7], ...first];
  const ring = cabinet('snake', { random: sequence([(free(11, 7, first) + 0.5) / 297, (free(0, 0, second) + 0.5) / 296]) });
  ring.clock.advance(118);
  assert.equal(ring.text('#snake-length'), '4');
  for (const turn of ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) { ring.key(turn); ring.clock.advance(118); }
  assert.doesNotMatch(ring.text('#snake-status'), /ended/, 'the tail has left its cell');
  ring.dispose();
});

test('Signal Snake turns by swipe, and a tap still turns toward the tapped side', () => {
  const env = cabinet('snake', { random: () => 0 });
  const canvas = env.find('#snake-canvas');
  const touch = (type, clientX, clientY) => env.fire(canvas, type, { pointerType: 'touch', pointerId: 5, clientX, clientY });
  touch('pointerdown', 50, 50); touch('pointermove', 55, 52); touch('pointermove', 52, 90); touch('pointerup', 52, 90);
  env.clock.advance(119 * 9);
  // Down from row 7 the snake reaches the floor (row 14) in seven steps; going on to the right it would last nine.
  assert.match(env.text('#snake-status'), /Run ended/);
  env.key(' ');
  const above = canvas.getBoundingClientRect().width * 10.5 / 20;
  touch('pointerdown', above, 1); touch('pointerup', above, 1);
  env.clock.advance(119 * 8);
  assert.match(env.text('#snake-status'), /Run ended/, 'a tap above the snake turns it up');
  env.dispose();
});

test('a held restart key does not start and lose new rounds', () => {
  const env = cabinet('snake');
  for (let i = 0; i < 20; i++) env.clock.advance(118);
  assert.match(env.text('#snake-status'), /Run ended/);
  env.key(' ', { repeat: true });
  assert.match(env.text('#snake-status'), /Run ended/);
  env.key(' ');
  assert.match(env.text('#snake-status'), /Eat the glowing/);
  env.dispose();
});

test('Survey Mines: one long press places one flag, with or without the browser contextmenu', () => {
  for (const order of ['timer-first', 'menu-first', 'no-menu']) {
    const env = cabinet('mines');
    const cell = env.host.querySelectorAll('.ag-cell')[37];
    env.fire(cell, 'pointerdown', { pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 });
    env.fire(cell, 'pointermove', { pointerType: 'touch', clientX: 53, clientY: 48 });
    if (order === 'menu-first') { env.clock.advance(400); env.fire(cell, 'contextmenu'); env.clock.advance(200); }
    else { env.clock.advance(500); if (order === 'timer-first') env.fire(cell, 'contextmenu'); }
    env.fire(cell, 'pointerup', { pointerType: 'touch' });
    env.fire(cell, 'click');
    assert.equal(cell.hasAttribute('data-flag'), true, order);
    assert.equal(cell.hasAttribute('data-open'), false, order);
    // The next ordinary tap on another cell works at once.
    const other = env.host.querySelectorAll('.ag-cell')[0];
    env.fire(other, 'pointerdown', { pointerType: 'touch', isPrimary: true, clientX: 5, clientY: 5 });
    env.fire(other, 'pointerup', { pointerType: 'touch' });
    env.fire(other, 'click');
    assert.equal(other.hasAttribute('data-open'), true, order);
    env.dispose();
  }
});

test('Survey Mines: a drag cancels the long press and a right click still flags and unflags', () => {
  const env = cabinet('mines');
  const cell = env.host.querySelectorAll('.ag-cell')[12];
  env.fire(cell, 'pointerdown', { pointerType: 'touch', isPrimary: true, clientX: 50, clientY: 50 });
  env.fire(cell, 'pointermove', { pointerType: 'touch', clientX: 50, clientY: 80 });
  env.clock.advance(600);
  assert.equal(cell.hasAttribute('data-flag'), false);
  for (const expected of [true, false]) {
    env.fire(cell, 'pointerdown', { pointerType: 'mouse', button: 2 });
    env.fire(cell, 'contextmenu');
    assert.equal(cell.hasAttribute('data-flag'), expected);
  }
  env.dispose();
});

test('Blockfall: quick side taps move, only a double tap in the drop zone hard-drops', () => {
  const env = cabinet('blockfall', { random: () => 0.3 });
  const canvas = env.find('[data-bf-canvas]');
  const { width, height } = canvas.getBoundingClientRect();
  const tap = (x, y) => env.fire(canvas, 'pointerdown', { pointerType: 'touch', clientX: x * width, clientY: y * height });
  tap(.1, .5); env.clock.advance(80); tap(.1, .5); env.clock.advance(80); tap(.9, .9);
  env.clock.frame();
  assert.equal(env.text('[data-bf-score]'), '0', 'no hard drop, no drop points');
  tap(.5, .8); env.clock.advance(100); tap(.5, .8); env.clock.frame();
  assert.ok(Number(env.text('[data-bf-score]')) > 0, 'double tap below the centre drops');
  env.dispose();
});

test('Blockfall: holding Space drops one piece, and does not restart a finished game', () => {
  const env = cabinet('blockfall', { random: () => 0.3 });
  env.key(' '); env.clock.frame();
  const once = env.text('[data-bf-score]');
  for (let i = 0; i < 40; i++) env.key(' ', { repeat: true });
  env.clock.frame();
  assert.equal(env.text('[data-bf-score]'), once);
  for (let i = 0; i < 60 && !/Game over/.test(env.text('[data-bf-status]')); i++) { env.key(' '); env.clock.frame(); }
  assert.match(env.text('[data-bf-status]'), /Game over/);
  env.key(' ', { repeat: true }); env.clock.frame();
  assert.match(env.text('[data-bf-status]'), /Game over/);
  env.key(' '); env.clock.frame();
  assert.match(env.text('[data-bf-status]'), /Stack the blocks/);
  env.dispose();
});

test('Blockfall: the long piece can lie down again beside either wall', () => {
  for (const side of ['ArrowRight', 'ArrowLeft']) {
    const env = cabinet('blockfall', { random: () => 0 });
    env.key('ArrowUp');
    for (let i = 0; i < 12; i++) env.key(side);
    env.key('ArrowUp');
    for (let i = 0; i < 12; i++) env.key(side);
    // Lying flat, a hard drop falls 19 rows; still upright it would fall 16.
    env.key(' '); env.clock.frame();
    assert.equal(env.text('[data-bf-score]'), '19', side);
    env.dispose();
  }
});

test('Strata Breaker: holding an arrow glides at once and stops on release or focus loss', () => {
  const env = cabinet('brick');
  const api = env.find('#brick-canvas').getContext();
  const xs = [];
  // The paddle is a painted-ahead picture of 76 by 11 with an 18-unit glow around it.
  api.drawImage = (image, x, y, w, h) => { if (h === 11 + 36) xs.push(x + 18); };
  env.clock.frame(); env.key('ArrowRight');
  for (let i = 0; i < 6; i++) env.clock.frame(17);
  const moving = xs.at(-1);
  assert.ok(moving > 162 + 22 + 20, `glided to ${moving}`);
  env.key('ArrowRight', { type: 'keyup' });
  env.clock.frame(17); const stopped = xs.at(-1); env.clock.frame(17); env.clock.frame(17);
  assert.equal(xs.at(-1), stopped);
  env.key('ArrowLeft'); env.fire(env.window, 'blur'); env.clock.frame(17); const parked = xs.at(-1); env.clock.frame(17);
  assert.equal(xs.at(-1), parked);
  env.dispose();
});

function solitaire(setup) {
  const env = cabinet('solitaire');
  const api = env.window.AizanoiArcadeSolitaire;
  env.dispose();
  const real = api.createGame;
  // Mount again on a prepared layout, through the same public factory.
  const source = readFileSync(new URL('solitaire.js', root), 'utf8').replace("let game = createGame(Math.random, { drawCount: 1 });", "let game = globalThis.__layout(createGame(Math.random, { drawCount: 1 }));");
  env.window.__layout = (game) => { Object.assign(game, { stock: [], waste: [], foundations: [[], [], [], []], tableau: [[], [], [], [], [], [], []] }); setup(game); return game; };
  vm.runInContext(source, env.window);
  assert.notEqual(env.window.AizanoiArcadeSolitaire.createGame, real);
  const dispose = env.window.AizanoiArcadeSolitaire.mount(env.host);
  return { ...env, dispose };
}
const up = (s, r) => ({ s, r, up: true });
const card = (env, col, index) => env.host.querySelector(`[data-sol-col="${col}"][data-sol-index="${index}"]`);

test('Solitaire: tapping a covered card twice never sends a different card home', () => {
  const env = solitaire((game) => { game.tableau[0] = [up(0, 2), up(1, 1)]; });
  card(env, 0, 0).click(); card(env, 0, 0).click();
  assert.equal(env.text('[data-sol-home]'), '0/52');
  card(env, 0, 1).click(); card(env, 0, 1).click();
  assert.equal(env.text('[data-sol-home]'), '1/52', 'the last card goes home on its second tap');
  env.dispose();
});

test('Solitaire: the waste card goes home on its second tap and a home card can come back', () => {
  const env = solitaire((game) => { game.waste = [up(1, 2)]; game.foundations[0] = [up(1, 1)]; game.tableau[3] = [up(0, 3)]; });
  env.find('[data-sol-waste]').click(); env.find('[data-sol-waste]').click();
  assert.equal(env.text('[data-sol-home]'), '2/52');
  assert.equal(env.text('[data-sol-score]'), '10');
  env.find('[data-sol-foundation="0"]').click();
  assert.equal(env.find('[data-sol-foundation="0"]').getAttribute('aria-pressed'), 'true');
  card(env, 3, 0).click();
  assert.equal(env.text('[data-sol-home]'), '1/52');
  assert.equal(env.text('[data-sol-score]'), '0', 'taking a card back costs points and never goes below zero');
  env.find('[data-sol-undo]').click();
  assert.equal(env.text('[data-sol-home]'), '2/52');
  env.dispose();
});

test('Solitaire keeps keyboard focus on the played place after every render', () => {
  const env = solitaire((game) => { game.stock = [up(0, 9), up(1, 9)].map((c) => ({ ...c, up: false })); game.tableau[2] = [up(0, 7)]; });
  env.find('[data-sol-stock]').focus(); env.document.activeElement.click();
  assert.ok(env.document.activeElement === env.find('[data-sol-stock]'));
  card(env, 2, 0).focus(); env.document.activeElement.click();
  assert.ok(env.document.activeElement === card(env, 2, 0));
  assert.equal(card(env, 2, 0).getAttribute('aria-pressed'), 'true');
  env.dispose();
});

test('Solitaire leaves browser shortcuts and other windows alone, and Escape first drops the selection', () => {
  const env = solitaire((game) => { game.stock = [{ s: 0, r: 9, up: false }]; game.tableau[2] = [up(0, 7)]; });
  assert.equal(env.key('s', { ctrlKey: true }).defaultPrevented, false);
  env.osWindow.classList.remove('is-active');
  assert.equal(env.key('s').defaultPrevented, false);
  env.osWindow.classList.add('is-active');
  assert.equal(env.text('[data-sol-moves]'), '0');
  env.key('s');
  assert.equal(env.text('[data-sol-moves]'), '1');
  card(env, 2, 0).focus(); env.document.activeElement.click();
  assert.equal(env.key('Escape').defaultPrevented, true, 'the launcher must not close the game');
  assert.equal(card(env, 2, 0).getAttribute('aria-pressed'), 'false');
  assert.equal(env.key('Escape').defaultPrevented, false, 'with nothing selected Escape closes as usual');
  env.dispose();
});

test('Solitaire: moving cards between columns earns nothing and part of a run counts as a move', () => {
  const env = solitaire(() => {});
  const api = env.window.AizanoiArcadeSolitaire;
  const layout = (tableau, more = {}) => ({ ...api.createGame(), stock: [], waste: [], foundations: [[], [], [], []], tableau: [...tableau, ...Array.from({ length: 7 - tableau.length }, () => [])], ...more });
  const farm = layout([[up(0, 8), up(1, 7), up(0, 6)], [up(3, 8)]]);
  assert.equal(api.tableauToTableau(farm, 0, 1, 1), true); assert.equal(api.tableauToTableau(farm, 1, 0, 1), true);
  assert.equal(farm.score, 0);
  const filler = [[up(0, 9)], [up(3, 9)], [up(0, 11)], [up(3, 11)], [up(0, 13)]];
  assert.equal(api.hasAnyMove(layout([[up(0, 8), up(1, 7)], [up(3, 8)], ...filler])), true, 'the red 7 can move alone');
  assert.equal(api.hasAnyMove(layout([[up(0, 13)], [up(3, 5)]])), false, 'a king already on an empty column is no move');
  env.dispose();
});

test('Marble Serpent: touch aims while down and fires on release; buttons keep their Space key', () => {
  const env = cabinet('zuma');
  const canvas = env.find('[data-zm-canvas]');
  const touch = (type, x, y) => env.fire(canvas, type, { pointerType: 'touch', pointerId: 4, clientX: x, clientY: y });
  touch('pointerdown', 400, 100); touch('pointermove', 100, 100); env.clock.frame();
  assert.equal(env.text('[data-zm-shots]'), '0');
  touch('pointerup', 100, 100); env.clock.frame();
  assert.equal(env.text('[data-zm-shots]'), '1');
  touch('pointerdown', 400, 100); touch('pointercancel', 400, 100); env.clock.frame();
  assert.equal(env.text('[data-zm-shots]'), '1');
  env.fire(canvas, 'pointerdown', { pointerType: 'mouse', button: 0, clientX: 400, clientY: 100 }); env.clock.frame();
  assert.equal(env.text('[data-zm-shots]'), '2');
  env.find('[data-zm-pause]').focus();
  assert.equal(env.key(' ').defaultPrevented, false);
  assert.equal(env.key('n', { ctrlKey: true }).defaultPrevented, false);
  env.clock.frame();
  assert.equal(env.text('[data-zm-shots]'), '2');
  env.dispose();
});

test('Marble Serpent: after the tail is burst, new orbs still enter at the rim', () => {
  const env = cabinet('zuma');
  const api = env.window.AizanoiArcadeZuma;
  const state = api.createState(1, () => 0.4);
  state.balls = [{ color: 0, s: 900 }]; state.spawned = 5;
  api.spawnTick(state, state.spawnEvery);
  assert.equal(state.balls.at(-1).s, 8);
  env.dispose();
});
