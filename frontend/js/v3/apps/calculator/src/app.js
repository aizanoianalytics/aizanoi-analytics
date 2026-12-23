/** Private Calculator implementation. Shared services arrive only as capabilities. */
import { createCalculator } from './engine.js';

export async function mountCalculator({ container, capabilities }) {
  const { sound } = capabilities;
  container.innerHTML = `
  <div class="az-app-shell az-utility-shell az-calculator-shell">
    <div class="az-calc" aria-label="Standard calculator">
      <div class="az-calc-meta"><span>Standard</span><strong data-calc-memory-indicator role="status" aria-label="Memory status"></strong></div>
      <div class="az-calc-display" data-calc-display role="status" aria-live="polite" aria-atomic="true">0</div>
      <div class="az-calc-memory" role="group" aria-label="Memory controls">
        ${[['MC','m','Clear memory'],['MR','r','Recall memory'],['MS','s','Store in memory'],['M+','p','Add to memory']].map(([label, action, name]) => `<button class="az-calc-key az-calc-key--memory" type="button" data-calc="${action}" aria-label="${name}">${label}</button>`).join('')}
      </div>
      <div class="az-calc-keys" role="group" aria-label="Calculator keypad">
        <button class="az-calc-key az-calc-key--fn" type="button" data-calc="sqrt" aria-label="Square root">√</button>
        <button class="az-calc-key az-calc-key--fn" type="button" data-calc="back" aria-label="Backspace">Back</button>
        <button class="az-calc-key az-calc-key--fn" type="button" data-calc="ce" aria-label="Clear entry">CE</button>
        <button class="az-calc-key az-calc-key--fn" type="button" data-calc="c" aria-label="Clear">C</button>
        <button class="az-calc-key" type="button" data-calc="7">7</button>
        <button class="az-calc-key" type="button" data-calc="8">8</button>
        <button class="az-calc-key" type="button" data-calc="9">9</button>
        <button class="az-calc-key az-calc-key--operator" type="button" data-calc="÷" aria-label="Divide">÷</button>
        <button class="az-calc-key" type="button" data-calc="4">4</button>
        <button class="az-calc-key" type="button" data-calc="5">5</button>
        <button class="az-calc-key" type="button" data-calc="6">6</button>
        <button class="az-calc-key az-calc-key--operator" type="button" data-calc="×" aria-label="Multiply">×</button>
        <button class="az-calc-key" type="button" data-calc="1">1</button>
        <button class="az-calc-key" type="button" data-calc="2">2</button>
        <button class="az-calc-key" type="button" data-calc="3">3</button>
        <button class="az-calc-key az-calc-key--operator" type="button" data-calc="-" aria-label="Subtract">−</button>
        <button class="az-calc-key" type="button" data-calc="neg" aria-label="Change sign">±</button>
        <button class="az-calc-key" type="button" data-calc="0">0</button>
        <button class="az-calc-key" type="button" data-calc="." aria-label="Decimal point">.</button>
        <button class="az-calc-key az-calc-key--operator" type="button" data-calc="+" aria-label="Add">+</button>
        <button class="az-calc-key az-calc-key--eq" type="button" data-calc="=" aria-label="Equals">=</button>
      </div>
    </div>
  </div>`;

  const display = container.querySelector('[data-calc-display]');
  const memoryIndicator = container.querySelector('[data-calc-memory-indicator]');

  const calculator = createCalculator({ onError:() => sound.play('error') });
  let tabbed = false; // keyboard users press the focused key with Enter; everyone else means "="

  function render() {
    display.textContent = calculator.display;
    memoryIndicator.textContent = calculator.hasMemory ? 'M' : '';
  }

  function press(key) {
    calculator.press(key);
    render();
  }

  function handleClick(event) {
    const key = event.target.closest('[data-calc]')?.dataset.calc;
    if (!key) return;
    if (event.detail) tabbed = false; // a real pointer click, not Enter or Space on a focused key
    sound.play('click');
    press(key);
  }

  function handleKeydown(event) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Tab') { tabbed = true; return; }
    const active = document.activeElement;
    const hostWindow = container.closest('.az-window');
    const inside = container.contains(active) || active === hostWindow;
    // With nothing focused, keys belong to the calculator only while its window is the active one.
    if (!inside && !(active === document.body && (!hostWindow || hostWindow.classList.contains('is-active')))) return;
    if (event.key === 'Enter' && tabbed && active?.dataset?.calc) return;
    const map = { '*':'×', '/':'÷', ',':'.', Enter:'=', Escape:'c', Delete:'ce', Backspace:'back' };
    const key = map[event.key] ?? event.key;
    if (/^(?:[0-9.+\-×÷=]|back|ce|c)$/.test(key)) {
      event.preventDefault();
      tabbed = false;
      sound.play('click');
      press(key);
    }
  }

  container.addEventListener('click', handleClick);
  document.addEventListener('keydown', handleKeydown);
  render();

  return {
    cleanup() {
      container.removeEventListener('click', handleClick);
      document.removeEventListener('keydown', handleKeydown);
    },
  };
}
