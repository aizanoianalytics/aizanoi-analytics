/**
 * Four-function calculator state, independent of the page.
 *
 * The display is rounded for reading; the calculation keeps the full value behind it, so 1 ÷ 3 × 3 is 1.
 * Like a desk calculator there is no operator precedence: 2 + 3 × 4 is 20.
 */
const MAX_DIGITS = 15; // every 15-digit decimal is exact in a double
const OPERATORS = new Set(['+', '-', '×', '÷']);

/** Readable and never misleading: whole numbers in full, fractions to 14 significant digits. */
export function formatNumber(value) {
  if (Object.is(value, -0)) return '0';
  if (Number.isInteger(value) && Math.abs(value) < 10 ** MAX_DIGITS) return String(value);
  return String(Number(value.toPrecision(14)));
}

function calculate(a, b, operator) {
  if (operator === '×') return a * b;
  if (operator === '÷') return b === 0 ? NaN : a / b;
  const result = operator === '+' ? a + b : a - b;
  // 0.1 + 0.2 − 0.3 leaves 5.6e-17 of binary rounding; for fractions that is zero.
  const noise = 4 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b));
  return Math.abs(result) < noise && !(Number.isInteger(a) && Number.isInteger(b)) ? 0 : result;
}

export function createCalculator({ onError = () => {} } = {}) {
  let entry = '0';        // digits being typed, or null while `value` holds a result
  let value = 0;
  let left = null;        // left side of the pending operation
  let operator = null;
  let ready = true;       // a right side exists (typed, recalled or computed) since the operator
  let repeat = null;      // last { operator, right }, so pressing = again repeats it
  let memory = 0;
  let error = false;

  const reset = () => { entry = '0'; value = 0; left = null; operator = null; ready = true; repeat = null; error = false; };
  const setResult = (next) => {
    if (!Number.isFinite(next)) { reset(); error = true; onError(); return false; }
    entry = null; value = next; ready = true;
    return true;
  };
  const type = (next) => { entry = next; value = Number(next); ready = true; };

  function press(key) {
    if (error && key !== 'c' && key !== 'ce') return;
    if (/^[0-9]$/.test(key)) {
      if (entry === null || entry === '0' || entry === '-0') type(entry === '-0' ? `-${key}` : key);
      else if (entry.replace(/\D/g, '').length < MAX_DIGITS) type(entry + key);
    } else if (key === '.') {
      if (entry === null) type('0.');
      else if (!entry.includes('.')) type(`${entry}.`);
    } else if (key === 'c') reset();
    else if (key === 'ce') { if (error) reset(); else type('0'); }
    else if (key === 'back') {
      if (entry === null) return;
      const next = entry.slice(0, -1);
      type(next === '' || next === '-' || next === '-0' ? '0' : next);
    } else if (key === 'neg') {
      if (entry === null) setResult(-value);
      else if (Number(entry) !== 0 || entry.includes('.')) type(entry.startsWith('-') ? entry.slice(1) : `-${entry}`);
    } else if (key === 'sqrt') setResult(Math.sqrt(value));
    else if (OPERATORS.has(key)) {
      if (operator && ready && !setResult(calculate(left, value, operator))) return;
      left = value; operator = key; repeat = null;
      entry = null; ready = false;
    } else if (key === '=') {
      if (operator) {
        repeat = { operator, right:value };
        if (setResult(calculate(left, value, operator))) { left = null; operator = null; }
      } else if (repeat) setResult(calculate(value, repeat.right, repeat.operator));
    } else if (key === 'm') memory = 0;
    else if (key === 'r') setResult(memory);
    else if (key === 's' || key === 'p') {
      const next = key === 's' ? value : calculate(memory, value, '+');
      if (!Number.isFinite(next)) { setResult(next); return; }
      memory = next;
      entry = null; // the next digit starts a new number
    }
  }

  return {
    press,
    get display() { return error ? 'Error' : entry ?? formatNumber(value); },
    get hasMemory() { return memory !== 0; },
  };
}
