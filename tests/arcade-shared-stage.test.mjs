import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = name => readFileSync(new URL(`../frontend/arcade/shared/${name}`, import.meta.url), 'utf8');

class Node extends EventTarget {
  constructor(rect = {}) {
    super();
    this.rect = { top: 0, bottom: 0, height: 0, ...rect };
    this.children = [];
    this.disabled = false;
    this.textContent = '';
    this.classes = new Set();
    this.classList = {
      add: name => this.classes.add(name),
      remove: name => this.classes.delete(name),
      toggle: (name, on) => on ? this.classes.add(name) : this.classes.delete(name),
    };
  }
  getBoundingClientRect() { return this.rect; }
  append(node) { this.children.push(node); }
  click() { const event = new Event('click'); event.detail = 0; this.dispatchEvent(event); }
  scrollIntoView() { this.scrolled = true; }
}

function stagePage({ sticky = true, reduced = false } = {}) {
  const scrolls = [];
  const head = new Node({ height: 60 });
  const window = {
    innerHeight: 800, scrollY: 100, matchMedia: () => ({ matches: reduced }),
    getComputedStyle: () => ({ position: sticky ? 'sticky' : 'static' }),
    document: { querySelector: () => head, createElement: () => new Node() },
    scrollTo: options => scrolls.push(options), Math,
  };
  window.window = window;
  vm.runInNewContext(source('arena-stage.js'), window);
  return { ArenaStage: window.ArenaStage, scrolls };
}

test('starting a match scrolls the scoreboard under the sticky header, once and only when needed', () => {
  const { ArenaStage, scrolls } = stagePage();
  ArenaStage.show(new Node({ top: 620 }), new Node({ bottom: 1300 }));
  assert.equal(JSON.stringify(scrolls), JSON.stringify([{ top: 652, behavior: 'smooth' }]));
  ArenaStage.show(new Node({ top: 70 }), new Node({ bottom: 780 }));
  assert.equal(scrolls.length, 1, 'nothing moves when the whole stage is on screen');
  const calm = stagePage({ sticky: false, reduced: true });
  calm.ArenaStage.show(new Node({ top: 620 }), new Node({ bottom: 1300 }));
  assert.equal(JSON.stringify(calm.scrolls), JSON.stringify([{ top: 712, behavior: 'auto' }]));
});

test('the result is shown unless the visitor scrolled away from the stage', () => {
  const { ArenaStage } = stagePage();
  const result = new Node({ top: 900, bottom: 960 });
  ArenaStage.reveal(result, new Node({ top: 80, bottom: 1000 }));
  assert.equal(result.scrolled, true);
  const far = new Node({ top: -400, bottom: -340 });
  ArenaStage.reveal(far, new Node({ top: -900, bottom: -100 }));
  assert.equal(far.scrolled, undefined);
});

test('one button starts, stops and replays; starting goes through the form button', () => {
  const { ArenaStage } = stagePage();
  const bar = new Node();
  const start = Object.assign(new Node(), { textContent: 'Kick off', disabled: true });
  let started = 0;
  let stopped = 0;
  start.addEventListener('click', () => started++);
  const sync = ArenaStage.control(bar, start, () => stopped++);
  const [button] = bar.children;
  assert.deepEqual([button.textContent, button.disabled], ['Kick off', true]);
  start.disabled = false;
  sync(false);
  button.click();
  start.disabled = true;
  sync(true);
  assert.deepEqual([button.textContent, button.disabled], ['Stop', false]);
  button.click();
  start.disabled = false;
  sync(false);
  assert.equal(button.textContent, 'Play again');
  assert.deepEqual([started, stopped], [1, 1]);
});

function input() {
  class Element extends Node {
    closest(selector) { return selector.includes('data-dir') && this.dataset?.dir ? this : null; }
    contains(node) { return this.children.includes(node); }
  }
  const window = Object.assign(new EventTarget(), { Element, Set, Map, Math, Object, TypeError });
  window.window = window;
  vm.runInNewContext(source('arena-input.js'), window);
  const controller = window.ArenaInput.create('wasd');
  controller.enable(true);
  const fire = (target, type, fields = {}, origin = target) => {
    const event = new Event(type);
    Object.defineProperty(event, 'target', { value: origin });
    Object.assign(event, { pointerId: 1, pointerType: 'touch' }, fields);
    for (const listener of target.heard?.[type] || []) listener(event);
  };
  const listen = node => {
    node.heard = {};
    node.addEventListener = (type, fn) => (node.heard[type] ||= []).push(fn);
    node.removeEventListener = (type, fn) => { node.heard[type] = node.heard[type].filter(entry => entry !== fn); };
    return node;
  };
  return { controller, Element, fire, listen };
}

test('the pad turns when the finger goes down, and once per press', () => {
  const { controller, Element, fire, listen } = input();
  const pad = listen(new Element());
  const left = Object.assign(new Element(), { dataset: { dir: 'left' } });
  pad.append(left);
  controller.attachPad(pad);
  let turns = 0;
  controller.onKey(() => turns++);
  fire(pad, 'pointerdown', {}, left);
  assert.equal(controller.dir, 'left');
  fire(pad, 'click', { detail: 1 }, left);
  assert.equal(turns, 1, 'the click that follows a touch is the same press');
  fire(pad, 'click', { detail: 0 }, left);
  assert.equal(turns, 2, 'keyboard and screen reader presses still count');
});

test('one swipe can turn twice, small movements and other fingers are ignored', () => {
  const { controller, Element, fire, listen } = input();
  const board = listen(new Element());
  controller.attachSwipe(board);
  const seen = [];
  controller.onKey(action => seen.push(action));
  fire(board, 'pointerdown', { clientX: 100, clientY: 100 });
  fire(board, 'pointermove', { clientX: 110, clientY: 104 });
  fire(board, 'pointermove', { clientX: 140, clientY: 104 });
  fire(board, 'pointermove', { clientX: 10, clientY: 10, pointerId: 2 });
  fire(board, 'pointermove', { clientX: 142, clientY: 150 });
  fire(board, 'pointerup');
  fire(board, 'pointermove', { clientX: 0, clientY: 150 });
  assert.deepEqual(seen, ['right', 'down']);
  controller.destroy();
  assert.equal(board.heard.pointerdown.length, 0);
});
