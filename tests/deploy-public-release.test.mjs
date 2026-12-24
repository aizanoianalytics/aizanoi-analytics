// Runs scripts/deploy-public.sh against a throwaway installation: a Git checkout,
// a release store and stand-ins for nginx and curl. curl answers from the
// promoted webroot, so what the script believes is what a visitor would get.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const deployScript = path.resolve(import.meta.dirname, '../scripts/deploy-public.sh');
const rsyncMissing = Boolean(spawnSync('rsync', ['--version']).error);
if (rsyncMissing && process.env.CI) throw new Error('rsync is required for the release contract tests in CI');
const skip = rsyncMissing ? 'rsync is not installed' : false;

function install(t, files = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'aizanoi-release-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, 'repo');
  const bin = path.join(root, 'bin');
  const webroot = path.join(root, 'www');
  const store = path.join(root, 'releases');
  const put = (rel, text) => {
    mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    writeFileSync(path.join(repo, rel), text);
  };
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, encoding: 'utf8' }).trim();
  const commit = () => { git('add', '-A'); git('commit', '-qm', 'x'); return git('rev-parse', 'HEAD'); };
  const tool = (name, body) => { mkdirSync(bin, { recursive: true }); writeFileSync(path.join(bin, name), `#!/usr/bin/env bash\n${body}\n`); chmodSync(path.join(bin, name), 0o755); };

  mkdirSync(repo, { recursive: true });
  git('init', '-q');
  put('.gitignore', '.env\n*.log\n');
  for (const [rel, text] of Object.entries({ 'frontend/index.html': '<!doctype html>', 'frontend/release.js': 'export {};', 'frontend/service-worker.js': '// sw', ...files })) put(rel, text);
  commit();
  tool('nginx', 'exit 0');
  tool('curl', `if [[ "$*" == *-sfI* ]]; then exit 0; fi
if [[ "$*" == *release.txt* ]]; then cat "\${FAKE_SERVED_ROOT:-${webroot}}/release.txt"; exit; fi
printf '%s 0 http://x/' "\${FAKE_STATUS:-200}"`);

  const env = (extra = {}) => ({ ...process.env, PATH: `${bin}:${process.env.PATH}`, AIZANOI_DEPLOY_REPO: repo, AIZANOI_DEPLOY_WEBROOT: webroot, AIZANOI_DEPLOY_RELEASE_ROOT: store, AIZANOI_DEPLOY_SHA: git('rev-parse', 'HEAD'), ...extra });
  const deploy = (extra, cwd = repo) => { const run = spawnSync('bash', [deployScript], { cwd, env: env(extra), encoding: 'utf8', timeout: 30000 }); return { ...run, output: run.stdout + run.stderr }; };
  return { repo, webroot, store, put, git, commit, tool, deploy, live: () => realpathSync(webroot) };
}

test('only tracked visitor files are published; notes, tools and local files stay behind', { skip }, (t) => {
  const site = install(t, {
    'frontend/arcade/chess/BOT_API.md': 'linked from the page', 'frontend/arcade/chess/index.md': 'router', 'frontend/worlds/AGENTS.md': 'agents',
    'frontend/worlds/tools/blender/kit.txt': 'tool', 'frontend/a.local.trex': 'localhost', 'frontend/a.trex': 'public', 'frontend/.well-known/security.txt': 'Contact:',
  });
  site.put('frontend/.env', 'TOKEN=1');
  site.put('frontend/debug.log', 'ignored by git, so git status is clean');
  const run = site.deploy({}, path.dirname(site.repo));
  assert.equal(run.status, 0, run.output);
  const published = readdirSync(site.live(), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map((entry) => path.relative(site.live(), path.join(entry.parentPath, entry.name))).sort();
  assert.deepEqual(published, ['.well-known/security.txt', 'a.trex', 'arcade/chess/BOT_API.md', 'index.html', 'release.js', 'release.txt', 'service-worker.js']);
  assert.equal(readFileSync(path.join(site.live(), 'release.txt'), 'utf8').trim(), site.git('rev-parse', 'HEAD'));
});

test('a tracked secret or dotfile stops the release', { skip }, (t) => {
  for (const file of ['frontend/.secret', 'frontend/js/tls.key']) {
    const site = install(t, { [file]: 'x' });
    const run = site.deploy();
    assert.equal(run.status, 3, run.output);
    assert.match(run.output, /denylisted artifacts remain/);
    assert.equal(existsSync(site.webroot), false);
  }
});

test('a second release shares unchanged files on disk and leaves the first one intact', { skip }, (t) => {
  const site = install(t, { 'frontend/big.json': '1'.repeat(1000), 'frontend/news.json': 'old' });
  assert.equal(site.deploy().status, 0);
  const first = site.live();
  site.put('frontend/news.json', 'newer');
  site.commit();
  assert.equal(site.deploy({}).status, 0);
  const second = site.live();
  assert.notEqual(first, second);
  assert.equal(statSync(path.join(first, 'big.json')).ino, statSync(path.join(second, 'big.json')).ino, 'unchanged file is stored once');
  assert.equal(readFileSync(path.join(first, 'news.json'), 'utf8'), 'old');
  assert.equal(readFileSync(path.join(second, 'news.json'), 'utf8'), 'newer');
  assert.notEqual(readFileSync(path.join(first, 'release.txt'), 'utf8'), readFileSync(path.join(second, 'release.txt'), 'utf8'));
});

test('a checkout that moves while it is copied is never promoted', { skip }, (t) => {
  const site = install(t);
  assert.equal(site.deploy().status, 0);
  const before = site.live();
  const real = execFileSync('bash', ['-c', 'command -v rsync'], { encoding: 'utf8' }).trim();
  site.tool('rsync', `"${real}" "$@" && git -C "${site.repo}" -c user.name=t -c user.email=t@example.invalid commit -q --allow-empty -m moved`);
  site.put('frontend/index.html', '<!doctype html>2');
  site.commit();
  const run = site.deploy();
  assert.equal(run.status, 3, run.output);
  assert.match(run.output, /checkout changed while it was being staged/);
  assert.equal(site.live(), before);
});

test('200 answers from another release roll the promotion back, and the failed release is not kept', { skip }, (t) => {
  const site = install(t);
  assert.equal(site.deploy().status, 0);
  const good = site.live();
  site.put('frontend/index.html', '<!doctype html>2');
  site.commit();
  const run = site.deploy({ FAKE_SERVED_ROOT: good });
  assert.equal(run.status, 8, run.output);
  assert.match(run.output, /still serves/);
  assert.match(run.output, /rolled back; active release/);
  assert.equal(site.live(), good);
  assert.deepEqual(readdirSync(site.store).filter((name) => !name.startsWith('.')), [path.basename(good)], 'only the good release counts as a release');
  assert.equal(site.deploy({ FAKE_STATUS: '500' }).status, 8);
  assert.equal(site.live(), good);
  assert.equal(site.deploy().status, 0);
  assert.equal(readdirSync(site.store).filter((name) => name.startsWith('.')).length, 0, 'the next deployment clears failed and half-staged leftovers');
});

test('leftovers of a killed deployment are removed, and a running one is not disturbed', { skip }, async (t) => {
  const site = install(t);
  const stale = path.join(site.store, '.staging-dead');
  mkdirSync(stale, { recursive: true });
  const holder = spawn('flock', [path.join(site.repo, '.git/aizanoi-deploy.lock'), 'sh', '-c', 'echo held; sleep 30'], { stdio: ['ignore', 'pipe', 'ignore'], detached: true });
  try {
    await new Promise((resolve) => { holder.stdout.once('data', resolve); });
    const run = site.deploy();
    assert.equal(run.status, 1, run.output);
    assert.match(run.output, /refusing concurrent release/);
    assert.ok(existsSync(stale), 'the running deployment may own it');
  } finally {
    process.kill(-holder.pid);
  }
  await new Promise((resolve) => { holder.once('close', resolve); });
  assert.equal(site.deploy().status, 0);
  assert.equal(existsSync(stale), false);
});

test('a symbolic link in the tree is refused', { skip }, (t) => {
  const site = install(t);
  symlinkSync('/etc/hostname', path.join(site.repo, 'frontend/link.txt'));
  site.commit();
  const run = site.deploy();
  assert.equal(run.status, 3, run.output);
  assert.match(run.output, /symbolic links/);
});
