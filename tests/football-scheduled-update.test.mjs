// The scheduled football refresh: script, units and notes.
//
// The first half reads the files. The second half actually runs
// scripts/football/scheduled-update.sh against a throwaway world: a local bare
// repository as origin, fake gh / curl / hermes on PATH and a fake updater, so
// every stop-here rule is exercised by running the script, not by matching its
// text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, symlinkSync, chmodSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(repoRoot, 'scripts/football/scheduled-update.sh');
const STOP_SCRIPT = path.join(repoRoot, 'scripts/football/service-stop-notify.sh');
const read = (rel) => readFileSync(path.join(repoRoot, rel), 'utf8');

// ── the files as written ─────────────────────────────────────────────────────
test('the scheduled updater is one shell script, executable, and needs no model', () => {
  assert.ok(existsSync(SCRIPT), 'scripts/football/scheduled-update.sh must exist');
  const syntax = spawnSync('bash', ['-n', SCRIPT], { encoding: 'utf8' });
  assert.equal(syntax.status, 0, `bash -n failed: ${syntax.stderr}`);
  const syntax2 = spawnSync('bash', ['-n', STOP_SCRIPT], { encoding: 'utf8' });
  assert.equal(syntax2.status, 0, `bash -n failed for the stop notifier: ${syntax2.stderr}`);
  const src = read('scripts/football/scheduled-update.sh');
  assert.match(src, /^#!\/usr\/bin\/env bash/m);
  assert.match(src, /flock -n/, 'a second copy must leave at once');
  assert.match(src, /gh auth status/, 'preflight checks gh before fetching');
  assert.match(src, /git push --dry-run/, 'preflight checks push rights before fetching');
  assert.match(src, /--match-head-commit/, 'the merge must be pinned to the head that was checked');
  assert.match(src, /AIZANOI_DEPLOY_SHA="\$\{merged\}" bash scripts\/deploy-public\.sh/, 'exact-SHA deploy only');
  assert.doesNotMatch(src, /--jq/, 'gh answers are parsed by node, never by a jq expression');
  assert.doesNotMatch(src, /ghp_|github_pat_|GITHUB_TOKEN|Bearer /, 'no credentials in the script');
  assert.match(src, /trap on_exit EXIT/);
  assert.match(src, /run-notified/, 'the script and the stop notifier share one mark');
});

test('the timer asks for Monday and Thursday 07:00 Istanbul and catches up', () => {
  const timer = read('infra/systemd/aizanoi-football-update.timer.example');
  assert.match(timer, /^OnCalendar=Mon,Thu \*-\*-\* 07:00:00 Europe\/Istanbul$/m);
  assert.match(timer, /^Persistent=true$/m);
  assert.match(timer, /^Unit=aizanoi-football-update\.service$/m);
  assert.match(timer, /^WantedBy=timers\.target$/m);
});

test('the service is polite, bounded, has a usable environment and speaks once', () => {
  const service = read('infra/systemd/aizanoi-football-update.service.example');
  assert.match(service, /^Type=oneshot$/m);
  assert.match(service, /^Nice=10$/m);
  assert.match(service, /^IOSchedulingClass=idle$/m);
  assert.match(service, /^MemoryMax=3G$/m);
  assert.match(service, /^TimeoutStartSec=5400$/m);
  assert.match(service, /^Environment=HOME=\/root$/m);
  assert.match(service, /^Environment=PATH=.*\/root\/\.hermes\/node\/bin.*hermes-agent.*$/m, 'node and hermes must be found under systemd');
  assert.match(service, /^ExecStart=\/usr\/bin\/bash \/opt\/aizanoi-analytics-public\/scripts\/football\/scheduled-update\.sh$/m);
  assert.match(service, /^ExecStopPost=\/usr\/bin\/bash \/opt\/aizanoi-analytics-public\/scripts\/football\/service-stop-notify\.sh$/m);
  assert.doesNotMatch(service, /hermes send|openai|anthropic|claude/i, 'no model is involved at run time');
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
  const permission = updating.slice(updating.indexOf('**Permission:**'), updating.indexOf('## Scheduled refresh'));
  assert.doesNotMatch(permission, /@|\b[A-Z][a-z]+ [A-Z][a-z]+\b/, 'no person or address in the permission note');
});

// ── a throwaway world the script can actually run in ─────────────────────────
const GIT_ENV = { GIT_AUTHOR_NAME: 'Sandbox', GIT_AUTHOR_EMAIL: 'sandbox@example.com', GIT_COMMITTER_NAME: 'Sandbox', GIT_COMMITTER_EMAIL: 'sandbox@example.com' };

function git(args, cwd) {
  const r = spawnSync('git', args, { encoding: 'utf8', cwd, env: { ...process.env, ...GIT_ENV } });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function istanbulToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const FAKE_UPDATER = `
import { appendFileSync, mkdirSync } from 'node:fs';
const mode = process.env.FAKE_UPDATE_MODE || 'stored';
const counter = process.env.FAKE_UPDATE_COUNTER;
if (counter) appendFileSync(counter, mode + '\\n');
function touch(p) {
  const dir = p.split('/').slice(0, -1).join('/');
  if (dir) mkdirSync(dir, { recursive: true });
  appendFileSync(p, 'x\\n');
}
function stored() {
  touch('analytics/football/data/updates/MEX/2024-25.csv');
  touch('frontend/analytics/football/data/index.json');
  touch('frontend/analytics/football/lab/data/model.json');
  console.log('Asking for 40 files, one every 3 seconds.');
  console.log('\\nStored:\\n  MEX 2024-25: 340 matches, +239');
}
if (mode === 'stored' || mode === 'pleasecheck') {
  stored();
  if (mode === 'pleasecheck') console.log('\\nPlease check:\\n  MEX 2025-26: new club names "Foo Bar". Check that none is another spelling of a club we have.');
  console.log('\\nUnchanged: 53');
  console.log('Wrote 57 files, 1238 KB.');
} else if (mode === 'refused') {
  stored();
  console.log('\\nRefused:\\n  G1 2024-25: "X" looks like our "Y" (2024-07-01); add it to ALIASES.G1 in config.mjs');
  console.log('\\nUnchanged: 53');
  process.exit(1);
} else if (mode === 'notfetched') {
  stored();
  console.log('\\nNot fetched:\\n  NOR 2026: HTTP 503');
  process.exit(1);
} else if (mode === 'rebuildfail') {
  stored();
  console.log('The rebuild failed. Undo with: git checkout -- analytics/football/data/updates frontend/analytics/football/data frontend/analytics/football/lab/data');
  process.exit(1);
} else if (mode === 'noreport') {
  console.log('odd failure with nothing that looks like a report');
  process.exit(3);
} else if (mode === 'nochange') {
  touch('analytics/football/data/updates/state.json');
  console.log('Asking for 40 files, one every 3 seconds.\\n\\nUnchanged: 40');
} else if (mode === 'outside') {
  stored();
  touch('README.md');
} else if (mode === 'site429') {
  stored();
  console.log('\\nPlease check:\\n  The site refused a request (HTTP 429), so the other 12 files were not asked for.');
} else {
  console.log('unknown mode ' + mode);
  process.exit(9);
}
`;

const FAKE_TEST = `
import test from 'node:test';
import assert from 'node:assert/strict';
test('fake football test', () => {
  if (process.env.FAKE_TESTS_FAIL === '1') assert.fail('forced test failure');
  assert.ok(true);
});
`;

const DEPLOY_FAKE = `#!/usr/bin/env bash
set -euo pipefail
sha="\${AIZANOI_DEPLOY_SHA:-}"
[ -n "\${sha}" ] || { echo "no sha"; exit 2; }
head="$(git rev-parse HEAD)"
[ "\${sha}" = "\${head}" ] || { echo "sha mismatch"; exit 2; }
[ "\${FAKE_DEPLOY_FAIL:-0}" = 1 ] && { echo "deploy boom"; exit 3; }
root="\${AIZANOI_DEPLOY_WEBROOT:?}"
rel="\${root}.releases/\${sha}-sandbox"
mkdir -p "\${rel}"
echo "\${sha}" > "\${rel}/sha.txt"
ln -sfn "\${rel}" "\${root}.new"
mv -Tf "\${root}.new" "\${root}"
echo "[deploy] deployed \${sha}"
`;

const GH_FAKE = `#!/usr/bin/env bash
set -uo pipefail
printf '%s\\n' "$*" >> "\${FAKE_GH_LOG}"
if [ "\${1:-} \${2:-}" = "auth status" ]; then
  [ "\${FAKE_GH_AUTH_FAIL:-0}" = 1 ] && exit 1
  exit 0
fi
case "\${1:-} \${2:-}" in
  "pr list") echo "[]"; exit 0 ;;
  "pr create") echo "https://github.com/example/repo/pull/42"; exit 0 ;;
  "pr view")
    case "$*" in
      *statusCheckRollup*)
        cntfile="\${FAKE_GH_LOG}.count"
        cnt=$(( $(cat "\${cntfile}" 2>/dev/null || echo 0) + 1 ))
        echo "\${cnt}" > "\${cntfile}"
        if [ "\${FAKE_GH_CHECKS_FAIL_FIRST:-0}" != 0 ] && [ "\${cnt}" -le "\${FAKE_GH_CHECKS_FAIL_FIRST}" ]; then
          exit 1
        fi
        line=$(sed -n "\${cnt}p" "\${FAKE_GH_CHECKS_SEQ}")
        [ -n "\${line}" ] || line=$(tail -1 "\${FAKE_GH_CHECKS_SEQ}")
        printf '%s\\n' "\${line}"
        exit 0 ;;
      *headRefOid*)
        printf '{"headRefOid":"%s"}\\n' "$(git -C "\${FAKE_WORK}" rev-parse HEAD)"
        exit 0 ;;
      *mergeCommit*)
        printf '{"mergeCommit":{"oid":"%s"}}\\n' "$(cat "\${FAKE_GH_LOG}.merged")"
        exit 0 ;;
    esac
    echo '{}'
    exit 0 ;;
  "pr merge")
    head="$(git -C "\${FAKE_ORIGIN}" rev-parse "refs/heads/\${FAKE_BRANCH}")"
    tree="$(git -C "\${FAKE_ORIGIN}" rev-parse "\${head}^{tree}")"
    parent="$(git -C "\${FAKE_ORIGIN}" rev-parse refs/heads/main)"
    new="$(GIT_AUTHOR_NAME=squash GIT_AUTHOR_EMAIL=squash@example.com GIT_COMMITTER_NAME=squash GIT_COMMITTER_EMAIL=squash@example.com git -C "\${FAKE_ORIGIN}" commit-tree "\${tree}" -p "\${parent}" -m "squash")"
    git -C "\${FAKE_ORIGIN}" update-ref refs/heads/main "\${new}"
    printf '%s' "\${new}" > "\${FAKE_GH_LOG}.merged"
    exit 0 ;;
esac
exit 0
`;

const CURL_FAKE = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "\${FAKE_CURL_LOG}"
printf '%s' "\${FAKE_CURL_CODE:-200}"
`;

const HERMES_FAKE = `#!/usr/bin/env bash
{ printf 'ARGV %s\\n' "$*"; cat; } >> "\${FAKE_NOTIFY_LOG}"
[ "\${FAKE_NOTIFY_FAIL:-0}" = 1 ] && exit 1
exit 0
`;

function passedChecks(names = ['validate', 'browser-smoke', 'lighthouse']) {
  return JSON.stringify({ statusCheckRollup: names.map((name) => ({ name, status: 'COMPLETED', conclusion: 'SUCCESS' })) });
}

function makeSandbox(opts = {}) {
  const base = mkdtempSync(path.join(tmpdir(), 'fb-sched-'));
  const origin = path.join(base, 'origin.git');
  const seed = path.join(base, 'seed');
  const repo = path.join(base, 'repo');
  const work = path.join(base, 'checkout');
  const state = path.join(base, 'state');
  const bin = path.join(base, 'bin');
  const www = path.join(base, 'www');
  mkdirSync(origin); mkdirSync(seed); mkdirSync(bin); mkdirSync(www); mkdirSync(state);

  const branch = `data/football-${istanbulToday()}`;
  git(['init', '--quiet', '--bare', '--initial-branch=main', origin], base);

  const put = (rel, content, mode = 0o644) => {
    const full = path.join(seed, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
    chmodSync(full, mode);
  };
  put('scripts/football/scheduled-update.sh', readFileSync(SCRIPT, 'utf8'), 0o755);
  put('scripts/football/service-stop-notify.sh', readFileSync(STOP_SCRIPT, 'utf8'), 0o755);
  put('scripts/football/update-football.mjs', FAKE_UPDATER, 0o644);
  put('scripts/modules/build-module-registry.mjs', "console.log('valid');\n", 0o644);
  put('scripts/deploy-public.sh', DEPLOY_FAKE, 0o755);
  put('tests/analytics-football-fake.test.mjs', FAKE_TEST, 0o644);
  put('analytics/football/data/updates/.gitkeep', '');
  put('frontend/analytics/football/data/.gitkeep', '');
  put('frontend/analytics/football/lab/data/.gitkeep', '');
  git(['init', '--quiet', '--initial-branch=main', seed], base);
  git(['add', '-A'], seed);
  git(['commit', '--quiet', '-m', 'seed'], seed);
  git(['remote', 'add', 'origin', origin], seed);
  git(['push', '--quiet', 'origin', 'main'], seed);
  const seedSha = git(['rev-parse', 'HEAD'], seed);

  git(['clone', '--quiet', origin, repo], base);

  const webroot = path.join(www, 'aizanoianalytics.com');
  const release = path.join(www, 'releases', `${seedSha}-20260101T000000Z`);
  mkdirSync(release, { recursive: true });
  writeFileSync(path.join(release, 'sha.txt'), seedSha);
  symlinkSync(release, webroot);

  const fake = (name, body) => {
    const p = path.join(bin, name);
    writeFileSync(p, body);
    chmodSync(p, 0o755);
  };
  fake('gh', GH_FAKE);
  fake('curl', CURL_FAKE);
  fake('hermes', HERMES_FAKE);

  const ghLog = path.join(base, 'gh.log');
  const notifyLog = path.join(base, 'notify.log');
  const curlLog = path.join(base, 'curl.log');
  const updateCounter = path.join(base, 'update.count');
  const seqFile = path.join(base, 'checks.jsonl');
  writeFileSync(seqFile, (opts.checks || [passedChecks()]).join('\n') + '\n');
  writeFileSync(ghLog, '');
  writeFileSync(notifyLog, '');
  writeFileSync(curlLog, '');

  const outer = { ...process.env };
  delete outer.NODE_TEST_CONTEXT;   // else the inner `node --test` skips its files as nested
  const env = {
    ...outer,
    PATH: `${bin}:${process.env.PATH}`,
    HOME: process.env.HOME,
    GIT_AUTHOR_NAME: 'Sandbox', GIT_AUTHOR_EMAIL: 'sandbox@example.com',
    GIT_COMMITTER_NAME: 'Sandbox', GIT_COMMITTER_EMAIL: 'sandbox@example.com',
    AIZANOI_FOOTBALL_REPO: repo,
    AIZANOI_FOOTBALL_STATE: state,
    AIZANOI_FOOTBALL_WORK: work,
    AIZANOI_FOOTBALL_REMOTE: origin,
    AIZANOI_FOOTBALL_SITE: 'http://site.invalid',
    AIZANOI_DEPLOY_WEBROOT: webroot,
    AIZANOI_FOOTBALL_NOTIFY: 'hermes send --to telegram',
    AIZANOI_FOOTBALL_CHECK_INTERVAL: opts.checkInterval ?? '0',
    AIZANOI_FOOTBALL_CHECK_TIMEOUT: String(opts.checkTimeout ?? 30),
    FAKE_GH_LOG: ghLog, FAKE_GH_CHECKS_SEQ: seqFile,
    FAKE_GH_AUTH_FAIL: opts.ghAuthFail ? '1' : '0',
    FAKE_GH_CHECKS_FAIL_FIRST: String(opts.checksFailFirst ?? 0),
    FAKE_WORK: work, FAKE_ORIGIN: origin, FAKE_BRANCH: branch,
    FAKE_UPDATE_MODE: opts.update || 'stored',
    FAKE_UPDATE_COUNTER: updateCounter,
    FAKE_TESTS_FAIL: opts.testsFail ? '1' : '0',
    FAKE_DEPLOY_FAIL: opts.deployFail ? '1' : '0',
    FAKE_NOTIFY_LOG: notifyLog,
    FAKE_NOTIFY_FAIL: opts.notifyFail ? '1' : '0',
    FAKE_CURL_LOG: curlLog, FAKE_CURL_CODE: opts.curlCode || '200',
  };
  if (opts.extraEnv) Object.assign(env, opts.extraEnv);

  const runScript = (args = []) => spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env, timeout: 120000 });
  const messages = () => {
    const text = readFileSync(notifyLog, 'utf8');
    const parts = text.split(/^(?=ARGV )/m).filter((s) => s.startsWith('ARGV '));
    return parts.map((p) => p.split('\n').slice(1).join(' ').trim()).filter(Boolean);
  };
  const ghCalls = () => readFileSync(ghLog, 'utf8').split('\n').filter(Boolean);
  const updates = () => (existsSync(updateCounter) ? readFileSync(updateCounter, 'utf8').split('\n').filter(Boolean).length : 0);
  return { base, origin, repo, work, state, webroot, branch, seedSha, env, runScript, messages, ghCalls, updates };
}

// ── the runs ─────────────────────────────────────────────────────────────────
const flockMissing = Boolean(spawnSync('flock', ['--version']).error);
if (flockMissing && process.env.CI) throw new Error('flock is required for the scheduled update tests in CI');
const skipRuns = flockMissing ? 'flock (util-linux) is not installed' : false;
test('a run with new data walks to a green merge, deploys and sends one line', { skip: skipRuns }, () => {
  const s = makeSandbox({
    checks: [
      JSON.stringify({ statusCheckRollup: [{ name: 'validate', status: 'IN_PROGRESS' }] }),
      passedChecks(['validate', 'lighthouse']),           // browser-smoke not there yet: keep waiting
      passedChecks(['validate', 'browser-smoke', 'lighthouse']),
    ],
  });
  const r = s.runScript();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const msgs = s.messages();
  assert.equal(msgs.length, 1, `exactly one line, got: ${JSON.stringify(msgs)}`);
  assert.match(msgs[0], /\+239 maç/);
  const merged = readFileSync(`${s.base}/gh.log.merged`, 'utf8').trim();
  assert.match(msgs[0], new RegExp(`commit ${merged.slice(0, 8)}`));
  const head = git(['rev-parse', `${s.branch}`], s.work);
  assert.ok(s.ghCalls().some((c) => c === `pr merge 42 --squash --match-head-commit ${head}`), 'merge must be pinned to the checked head');
  const live = path.basename(realpathSync(s.webroot));
  assert.ok(live.startsWith(merged), `live release ${live} must be ${merged}`);
  assert.equal(git(['rev-parse', 'HEAD'], s.repo), merged);
  assert.equal(s.updates(), 1);
  assert.ok(s.ghCalls().some((c) => c.startsWith('pr list ')), 'existing PR lookup happens first');
});

test('nothing new: no commit, no PR, no deploy, no message', { skip: skipRuns }, () => {
  const s = makeSandbox({ update: 'nochange' });
  const r = s.runScript();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(s.messages(), []);
  assert.equal(git(['rev-parse', 'refs/heads/main'], s.origin), s.seedSha, 'main must not move');
  assert.ok(!s.ghCalls().some((c) => c.startsWith('pr create')), 'no PR for nothing');
  assert.ok(!s.ghCalls().some((c) => c.startsWith('pr merge')));
});

test('only refused files: the others still go through and the message names the refused one', { skip: skipRuns }, () => {
  const s = makeSandbox({ update: 'refused' });
  const r = s.runScript();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const msgs = s.messages();
  assert.equal(msgs.length, 1, JSON.stringify(msgs));
  assert.match(msgs[0], /\+239 maç/);
  assert.match(msgs[0], /Reddedilen:.*G1 2024-25/);
});

test('a file that was not fetched stops the run before any commit or PR', { skip: skipRuns }, () => {
  const s = makeSandbox({ update: 'notfetched' });
  const r = s.runScript();
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const msgs = s.messages();
  assert.equal(msgs.length, 1, JSON.stringify(msgs));
  assert.match(msgs[0], /Not fetched|NOR 2026: HTTP 503/);
  assert.ok(!s.ghCalls().some((c) => c.startsWith('pr create')));
  assert.equal(git(['rev-parse', 'refs/heads/main'], s.origin), s.seedSha);
  assert.ok(existsSync(path.join(s.work, 'analytics/football/data/updates/MEX/2024-25.csv')), 'the fetched file stays uncommitted in the clone');
});

test('a failed rebuild stops the run and says so', { skip: skipRuns }, () => {
  const s = makeSandbox({ update: 'rebuildfail' });
  const r = s.runScript();
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const msgs = s.messages();
  assert.equal(msgs.length, 1, JSON.stringify(msgs));
  assert.match(msgs[0], /rebuild failed/i);
  assert.ok(!s.ghCalls().some((c) => c.startsWith('pr create')));
});

test('a non-zero exit without a report is reported, never read as "nothing new"', { skip: skipRuns }, () => {
  const s = makeSandbox({ update: 'noreport' });
  const r = s.runScript();
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const msgs = s.messages();
  assert.equal(msgs.length, 1, JSON.stringify(msgs));
  assert.match(msgs[0], /rapor okunamadı/);
});

test('no credentials: a failed gh login stops before the data site is asked anything', { skip: skipRuns }, () => {
  const s = makeSandbox({ ghAuthFail: true });
  const r = s.runScript();
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.equal(s.updates(), 0, 'the updater must not run when gh is not logged in');
  const msgs = s.messages();
  assert.equal(msgs.length, 1, JSON.stringify(msgs));
  assert.match(msgs[0], /gh auth status failed/);
});

test('a failed check query is asked again and never counted as green', { skip: skipRuns }, () => {
  const s = makeSandbox({ checksFailFirst: 2, checks: [passedChecks()] });
  const r = s.runScript();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(s.messages().length, 1);
  assert.ok(s.ghCalls().some((c) => c.startsWith('pr merge')), 'the run must survive two unreadable check answers');
});

test('checks that never include browser-smoke are a timeout, not a green light', { skip: skipRuns }, () => {
  const s = makeSandbox({ checks: [passedChecks(['validate', 'lighthouse'])], checkInterval: '1', checkTimeout: 3 });
  const r = s.runScript();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const msgs = s.messages();
  assert.equal(msgs.length, 1, JSON.stringify(msgs));
  assert.match(msgs[0], /tamamlanmadı/);
  assert.ok(!s.ghCalls().some((c) => c.startsWith('pr merge')), 'no merge without the three checks');
});

test('a red check leaves the PR open and names it', { skip: skipRuns }, () => {
  const s = makeSandbox({
    checks: [JSON.stringify({ statusCheckRollup: [
      { name: 'validate', status: 'COMPLETED', conclusion: 'SUCCESS' },
      { name: 'lighthouse', status: 'COMPLETED', conclusion: 'FAILURE' },
      { name: 'browser-smoke', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ] })],
  });
  const r = s.runScript();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const msgs = s.messages();
  assert.equal(msgs.length, 1);
  assert.match(msgs[0], /GitHub kontrolleri kırmızı: lighthouse/);
  assert.ok(!s.ghCalls().some((c) => c.startsWith('pr merge')));
});

test('red tests leave the PR open', { skip: skipRuns }, () => {
  const s = makeSandbox({ testsFail: true });
  const r = s.runScript();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const msgs = s.messages();
  assert.equal(msgs.length, 1);
  assert.match(msgs[0], /testler kırmızı/);
  assert.ok(s.ghCalls().some((c) => c.startsWith('pr create')));
  assert.ok(!s.ghCalls().some((c) => c.startsWith('pr merge')));
});

test('a change outside the three folders stops before any commit', { skip: skipRuns }, () => {
  const s = makeSandbox({ update: 'outside' });
  const r = s.runScript();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const msgs = s.messages();
  assert.equal(msgs.length, 1);
  assert.match(msgs[0], /üç veri klasörünün dışına çıktı \(README\.md\)/);
  assert.ok(!s.ghCalls().some((c) => c.startsWith('pr create')));
});

test('new club names under "Please check" leave the PR open', { skip: skipRuns }, () => {
  const s = makeSandbox({ update: 'pleasecheck' });
  const r = s.runScript();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const msgs = s.messages();
  assert.equal(msgs.length, 1);
  assert.match(msgs[0], /Please check/);
  assert.ok(s.ghCalls().some((c) => c.startsWith('pr create')));
  assert.ok(!s.ghCalls().some((c) => c.startsWith('pr merge')));
});

test('a site refusal stops the day and is not asked again', { skip: skipRuns }, () => {
  const s = makeSandbox({ update: 'site429' });
  const r = s.runScript();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(s.updates(), 1);
  const msgs = s.messages();
  assert.equal(msgs.length, 1);
  assert.match(msgs[0], /HTTP 429.*yeniden sorulmayacak/);
  const again = s.runScript();
  assert.equal(again.status, 0);
  assert.equal(s.updates(), 1, 'the second run of the day must not ask the site again');
});

test('a failed deploy is reported once — the exit trap does not repeat it', { skip: skipRuns }, () => {
  const s = makeSandbox({ deployFail: true });
  const r = s.runScript();
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const msgs = s.messages();
  assert.equal(msgs.length, 1, `one message for one failure, got ${JSON.stringify(msgs)}`);
  assert.match(msgs[0], /deploy edilemedi/);
});

test('--dry-run writes nothing to GitHub and sends nothing', { skip: skipRuns }, () => {
  const s = makeSandbox();
  const r = s.runScript(['--dry-run']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(s.messages(), []);
  assert.ok(!s.ghCalls().some((c) => c.startsWith('pr create')));
  assert.ok(!s.ghCalls().some((c) => c.startsWith('pr merge')));
  assert.match(r.stdout, /DRY RUN: would commit, push/);
  assert.equal(git(['rev-parse', 'refs/heads/main'], s.origin), s.seedSha);
});

test('the ExecStopPost notifier speaks once, and stays quiet after a run that spoke', () => {
  const base = mkdtempSync(path.join(tmpdir(), 'fb-stop-'));
  const bin = path.join(base, 'bin'); mkdirSync(bin);
  const log = path.join(base, 'notify.log'); writeFileSync(log, '');
  writeFileSync(path.join(bin, 'hermes'), HERMES_FAKE); chmodSync(path.join(bin, 'hermes'), 0o755);
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_NOTIFY_LOG: log, AIZANOI_FOOTBALL_STATE: path.join(base, 'state'), SERVICE_RESULT: 'timeout', EXIT_CODE: 'killed', EXIT_STATUS: '143' };
  const r1 = spawnSync('bash', [STOP_SCRIPT], { encoding: 'utf8', env });
  assert.equal(r1.status, 0, r1.stderr);
  const one = readFileSync(log, 'utf8');
  assert.match(one, /durduruldu: timeout/, one);
  const r2 = spawnSync('bash', [STOP_SCRIPT], { encoding: 'utf8', env });
  assert.equal(r2.status, 0);
  assert.equal(readFileSync(log, 'utf8'), one, 'no second message for the same run');
  const log2 = path.join(base, 'notify2.log'); writeFileSync(log2, '');
  const r3 = spawnSync('bash', [STOP_SCRIPT], { encoding: 'utf8', env: { ...env, FAKE_NOTIFY_LOG: log2, SERVICE_RESULT: 'success' } });
  assert.equal(r3.status, 0);
  assert.equal(readFileSync(log2, 'utf8'), '');
});
