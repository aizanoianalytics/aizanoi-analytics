import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '..');
const unitDir = path.join(repo, 'infra/systemd');
const kasabaDir = path.join(repo, 'services/kasaba/ops/kasaba/systemd');
const unitFiles = [
  ...readdirSync(unitDir).filter((name) => name.endsWith('.example')).map((name) => [path.join(unitDir, name), name.replace(/\.example$/, '')]),
  ...readdirSync(kasabaDir).map((name) => [path.join(kasabaDir, name), name]),
];

function scratch(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'aizanoi-units-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function notify(dir, unit, command) {
  return spawnSync('bash', [path.join(repo, 'scripts/ops/unit-failure-notify.sh'), unit], {
    encoding: 'utf8',
    env: { ...process.env, AIZANOI_ALERT_STATE: path.join(dir, 'state'), AIZANOI_ALERT_NOTIFY: command },
  });
}

test('a failing unit is reported once a day, per unit, and again after a failed delivery', (t) => {
  const dir = scratch(t);
  const sent = path.join(dir, 'sent');
  const lines = () => (existsSync(sent) ? readFileSync(sent, 'utf8').trim().split('\n') : []);

  assert.notEqual(notify(dir, 'aizanoi-markets-us.service', 'false').status, 0, 'a lost message must not look delivered');
  assert.equal(notify(dir, 'aizanoi-markets-us.service', `tee -a ${sent}`).status, 0);
  assert.equal(notify(dir, 'aizanoi-markets-us.service', `tee -a ${sent}`).status, 0);
  assert.equal(lines().length, 1, 'the second failure of the day stays quiet');
  assert.match(lines()[0], /aizanoi-markets-us\.service/);
  notify(dir, 'aizanoi-markets-crypto.service', `tee -a ${sent}`);
  assert.equal(lines().length, 2, 'another unit has its own line');
});

test('the failure notifier refuses a name that could leave its state directory', (t) => {
  const dir = scratch(t);
  const sent = path.join(dir, 'sent');
  for (const name of ['', '../escape', 'a/b', 'a b']) {
    assert.equal(notify(dir, name, `tee -a ${sent}`).status, 2, JSON.stringify(name));
  }
  assert.equal(existsSync(sent), false);
});

test('every data job reports its failure and runs a script that exists', () => {
  for (const [file, name] of unitFiles.filter(([, unit]) => unit.endsWith('.service'))) {
    const unit = readFileSync(file, 'utf8');
    for (const [, script] of unit.matchAll(/\/opt\/aizanoi-analytics-public\/(\S+\.(?:py|sh))/g)) {
      assert.ok(existsSync(path.join(repo, script)), `${name} runs ${script}, which is not in the repository`);
    }
    if (/^aizanoi-(?:markets|trade-arena)/.test(name)) {
      assert.match(unit, /^OnFailure=aizanoi-unit-failed@%n\.service$/m, `${name} must not fail silently`);
      assert.match(unit, /^NoNewPrivileges=true$/m, name);
      assert.match(unit, /^ProtectSystem=strict$/m, name);
    }
  }
  assert.ok(existsSync(path.join(unitDir, 'aizanoi-unit-failed@.service.example')));
});

test('systemd accepts every unit file', { skip: spawnSync('systemd-analyze', ['--version']).status !== 0 && 'systemd-analyze is not installed' }, (t) => {
  const dir = scratch(t);
  const names = unitFiles.map(([file, name]) => {
    copyFileSync(file, path.join(dir, name));
    return `./${name}`;
  });
  const run = spawnSync('systemd-analyze', ['verify', ...names], { cwd: dir, encoding: 'utf8' });
  // The binaries themselves live on the production host, not here.
  const problems = `${run.stdout}${run.stderr}`.split('\n')
    .filter((line) => names.some((name) => line.includes(name.slice(2).replace('@.', '@'))))
    .filter((line) => line && !/is not executable|No such file or directory/.test(line));
  assert.deepEqual(problems, []);
});
