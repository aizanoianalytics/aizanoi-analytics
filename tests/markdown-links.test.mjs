import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const tracked = new Set(execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean));
const directories = new Set();
for (const file of tracked) for (let dir = path.posix.dirname(file); dir !== '.' && !directories.has(dir); dir = path.posix.dirname(dir)) directories.add(dir);
const documents = [...tracked].filter((file) => file.endsWith('.md'));

const slug = (heading) => heading.trim().toLowerCase().replace(/[`*_]/g, '').replace(/[^\p{L}\p{N}\- ]/gu, '').replaceAll(' ', '-');

test('every relative link in every Markdown file points at a file, folder or heading that exists', () => {
  const broken = [];
  for (const file of documents) {
    const text = readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
    for (const [, target] of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      if (/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(target)) continue;
      const [rel, anchor] = target.split('#');
      const resolved = rel ? path.posix.normalize(path.posix.join(path.posix.dirname(file), decodeURIComponent(rel))).replace(/\/$/, '') : file;
      if (!tracked.has(resolved) && !directories.has(resolved)) broken.push(`${file} -> ${target}`);
      else if (anchor && resolved.endsWith('.md')) {
        const headings = [...readFileSync(resolved, 'utf8').matchAll(/^#+\s+(.*)$/gm)].map((match) => slug(match[1]));
        if (!headings.includes(anchor)) broken.push(`${file} -> ${target} (no such heading)`);
      }
    }
  }
  assert.ok(documents.length > 100, `only ${documents.length} documents were read`);
  assert.deepEqual(broken, []);
});
