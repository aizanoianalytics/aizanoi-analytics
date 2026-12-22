// The scheduled football refresh: a standalone script plus systemd units.
// These assertions keep the run honest: no model at run time, single
// instance, a bounded and polite unit, and the two ways it stops itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const root = new URL('../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, root), 'utf8');
const script = new URL('scripts/football/scheduled-update.sh', root);

test('the scheduled updater is one shell script, executable, and needs no model', () => {
  assert.ok(existsSync(script), 'scripts/football/scheduled-update.sh must exist');
  assert.ok((statSync(script).mode & 0o111) !== 0, 'the script must be executable');
  const syntax = spawnSync('bash', ['-n', script.pathname], { encoding: 'utf8' });
  assert.equal(syntax.status, 0, `bash -n failed: ${syntax.stderr}`);
  const src = read('scripts/football/scheduled-update.sh');
  assert.match(src, /^#!\/usr\/bin\/env bash/m);
  assert.match(src, /flock -n/, 'a second copy must leave at once');
  assert.match(src, /update-football\.mjs/);
  assert.match(src, /--fill-gaps/, 'the first run of a month fills the gaps');
  assert.match(src, /gh pr create/);
  assert.match(src, /gh pr merge "\$\{pr_number\}" --squash/, 'only a squash merge');
  assert.match(src, /AIZANOI_DEPLOY_SHA="\$\{merged\}" bash scripts\/deploy-public\.sh/, 'exact-SHA deploy only');
  assert.doesNotMatch(src, /git push .*(^|\s)origin main/, 'the script never pushes to main');
  assert.doesNotMatch(src, /--no-verify|--force\s+origin/, 'no verification bypass');
  // A site refusal stops the day, and nothing retries sooner.
  assert.match(src, /The site refused a request \\\(HTTP \(401\|403\|429\)\\\)/);
  assert.match(src, /site-refused-day/);
  // The football tests run one file at a time: parallel files ran a small
  // host out of memory and v8 aborted the data test (SIGABRT).
  assert.match(src, /--max-old-space-size=2560/);
  assert.match(src, /node --test --test-concurrency=1 tests\/analytics-football-\*\.test\.mjs/);
  // Only the three data folders may change.
  for (const dir of ['analytics/football/data/updates/', 'frontend/analytics/football/data/', 'frontend/analytics/football/lab/data/']) {
    assert.ok(src.includes(dir), `the change guard must name ${dir}`);
  }
  // No credentials are written by the script; the notification never prints one.
  assert.doesNotMatch(src, /ghp_|github_pat_|GITHUB_TOKEN|AIZANOI_DEPLOY_SHA_VALUE|Bearer /);
});

test('the script leaves the PR open when it cannot vouch for a deploy', () => {
  const src = read('scripts/football/scheduled-update.sh');
  for (const reason of [
    /leaving PR #\$\{pr_number\} open/,
    /GitHub kontrolleri kırmızı/,
    /testler kırmızı/,
    /'Please check'/,
    /futbol dışı yayınlanmamış/,
    /rebase çakıştı/,
  ]) assert.match(src, reason);
  assert.match(src, /rollback/, 'a failed smoke must put the previous release back');
  for (const probe of ['"/"', '"/analytics/"', '"/analytics/football/"']) assert.ok(src.includes(probe), `smoke must probe ${probe}`);
});

test('the timer asks for Monday and Thursday 07:00 Istanbul and catches up', () => {
  const timer = read('infra/systemd/aizanoi-football-update.timer.example');
  assert.match(timer, /^OnCalendar=Mon,Thu \*-\*-\* 07:00:00 Europe\/Istanbul$/m);
  assert.match(timer, /^Persistent=true$/m);
  assert.match(timer, /^Unit=aizanoi-football-update\.service$/m);
  assert.match(timer, /^WantedBy=timers\.target$/m);
});

test('the service is polite, bounded and runs the script only', () => {
  const service = read('infra/systemd/aizanoi-football-update.service.example');
  assert.match(service, /^Type=oneshot$/m);
  assert.match(service, /^Nice=10$/m);
  assert.match(service, /^IOSchedulingClass=idle$/m);
  assert.match(service, /^MemoryMax=3G$/m);
  assert.match(service, /^TimeoutStartSec=5400$/m, '1800 seconds short of 90 minutes would cut a busy run');
  assert.match(service, /^Environment=TZ=Europe\/Istanbul$/m);
  assert.match(service, /^ExecStart=\/usr\/bin\/bash \/opt\/aizanoi-analytics-public\/scripts\/football\/scheduled-update\.sh$/m);
  assert.doesNotMatch(service, /hermes|claude|openai|anthropic/i, 'no model is involved at run time');
});

test('the notes record the permission, the schedule and how to stop or run it', () => {
  const updating = read('analytics/football/UPDATING.md');
  const notes = read('analytics/football/DATA_NOTES.md');
  for (const text of [updating, notes]) {
    assert.match(text, /22 December 2026/, 'the permission date must be written down');
    assert.match(text, /scheduled-update\.sh/);
  }
  assert.match(updating, /Monday and Thursday at 07:00 Europe\/Istanbul/);
  assert.match(updating, /systemctl disable --now aizanoi-football-update\.timer/);
  assert.match(updating, /systemctl start aizanoi-football-update\.service/);
  assert.match(updating, /--dry-run/);
  assert.match(updating, /Persistent=true/);
  // The permission note never names a person or an address.
  const permission = updating.slice(updating.indexOf('**Permission:**'), updating.indexOf('## Scheduled refresh'));
  assert.doesNotMatch(permission, /@|\b[A-Z][a-z]+ [A-Z][a-z]+\b/, 'no person or address in the permission note');
});
