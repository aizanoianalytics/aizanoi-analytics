// Every page builds markup from strings with its own small escape function.
// This finds each of them in the shipped code and runs it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const files = execFileSync('git', ['ls-files', '-z', 'frontend/*.js', 'frontend/*.html'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  .split('\0').filter((file) => file && !/\/vendor\/|\/bots\/|\.generated\.js$|^frontend\/news\/|^frontend\/arcade\/factory\/engine\.js$/.test(file));

// These two leave ' alone and are used for element text only.
const TEXT_ONLY = new Set(['frontend/js/worlds-entry-net.js', 'frontend/worlds/shared/engine/loading-safety.js']);

/** The source of the declaration that starts at `start`, up to its balanced end. */
function declaration(source, start) {
  const isArrow = !source.startsWith('function', start);
  let depth = 0;
  for (let at = start; at < source.length; at += 1) {
    const char = source[at];
    if (char === '/' && /[(,=:[!&|?{};\s]/.test(source[at - 1]) && !/[/*]/.test(source[at + 1])) { // regex literal
      let inClass = false;
      for (at += 1; source[at] !== '/' || inClass; at += 1) { if (source[at] === '\\') at += 1; else if (source[at] === '[') inClass = true; else if (source[at] === ']') inClass = false; }
    } else if (char === '"' || char === "'" || char === '`') {
      for (at += 1; source[at] !== char; at += 1) if (source[at] === '\\') at += 1;
    } else if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) { depth -= 1; if (!isArrow && char === '}' && depth === 0) return source.slice(start, at + 1); }
    else if (isArrow && char === ';' && depth === 0) return source.slice(start, at);
  }
  throw new Error('unbalanced declaration');
}

test('every HTML escape function in the shipped code neutralises markup and attributes', () => {
  const attack = `<img src=x onerror='a("b")'>&amp;`;
  const found = [];
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/(?:^|[;\n]\s*)(?:export )?(?:function (esc|escapeHtml)\s*\(|const (esc|escapeHtml)\s*=)/g)) {
      const name = match[1] ?? match[2];
      const start = match.index + match[0].lastIndexOf(match[1] ? 'function' : 'const');
      const escape = runInNewContext(`${declaration(source, start)};${name}`, { document: undefined });
      const label = `${file} ${name}()`;
      const output = escape(attack);
      assert.doesNotMatch(output, TEXT_ONLY.has(file) ? /[<>"]/ : /[<>"']/, label);
      assert.match(output, /^&lt;img /, label);
      assert.match(output, /&amp;amp;$/, `${label}: an entity in the data must stay visible text`);
      found.push(label);
    }
  }
  assert.ok(found.length >= 20, `only ${found.length} escape functions found: ${found.join(', ')}`);
});
