#!/usr/bin/env bash
# Aizanoi Football centre — scheduled data refresh.
#
# One run, start to finish, with no model or person in the loop:
#   0. flock, tool check, gh auth and a dry-run push (the data site is not
#      asked for anything before these pass)
#   1. take origin/main in its own clean clone and open data/football-<date>
#   2. ask Football-Data.co.uk for this season's files (every incomplete season
#      on the first run of the month, --fill-gaps)
#   3. no new match → stop silently: no commit, no PR, no deploy, no message
#   4. run the football tests and prove the change stays inside the three data
#      folders
#   5. open a PR, wait for the GitHub checks (validate, browser-smoke and
#      lighthouse must all be listed and green), squash merge on that head
#   6. deploy the merged commit by its exact SHA (docs/HERMES_OPERATIONS.md)
#   7. prove /, /analytics/ and /analytics/football/ answer 200; roll back if not
#
# It leaves the PR open and says why (no merge, no deploy) when a test or a
# check is red, the change leaves the three folders, the updater put club names
# under "Please check", the updater could not fetch a file or could not rebuild
# its pages, it failed without a report, or main carries unpublished
# non-football work. A site refusal (401/403/429) stops the day at once.
#
# A run that fails or is stopped by systemd sends exactly one line: this file's
# EXIT trap while it runs, then ExecStopPost (service-stop-notify.sh); whoever
# spoke first leaves run-notified behind so the other stays quiet.
#
# Run by hand:    bash scripts/football/scheduled-update.sh
# Look first:     bash scripts/football/scheduled-update.sh --dry-run
# Stop the timer: systemctl disable --now aizanoi-football-update.timer
# See analytics/football/UPDATING.md.

set -euo pipefail
umask 022
export LC_ALL=C.UTF-8
export TZ=Europe/Istanbul

# ── paths and knobs ──────────────────────────────────────────────────────────
REPO="${AIZANOI_FOOTBALL_REPO:-/opt/aizanoi-analytics-public}"
STATE_DIR="${AIZANOI_FOOTBALL_STATE:-/var/lib/aizanoi-football}"
WORK_DIR="${AIZANOI_FOOTBALL_WORK:-${STATE_DIR}/checkout}"
LOG_DIR="${STATE_DIR}/logs"
LOCK_FILE="${STATE_DIR}/update.lock"
MONTH_MARK="${STATE_DIR}/fill-gaps-month"
SITE_REFUSED_MARK="${STATE_DIR}/site-refused-day"
RUN_MARK="${STATE_DIR}/run-notified"
REMOTE="${AIZANOI_FOOTBALL_REMOTE:-https://github.com/aizanoianalytics/aizanoi-analytics.git}"
SITE="${AIZANOI_FOOTBALL_SITE:-https://aizanoianalytics.com}"
WEBROOT="${AIZANOI_DEPLOY_WEBROOT:-/var/www/aizanoianalytics.com}"
NOTIFY_CMD="${AIZANOI_FOOTBALL_NOTIFY:-hermes send --to telegram}"

# Only these three folders may change; everything else stops the run.
ALLOWED=(
  "analytics/football/data/updates/"
  "frontend/analytics/football/data/"
  "frontend/analytics/football/lab/data/"
)
STATE_FILE="analytics/football/data/updates/state.json"   # Last-Modified cache, not new data
REQUIRED_CHECKS="validate,browser-smoke,lighthouse"

CHECK_TIMEOUT_SEC="${AIZANOI_FOOTBALL_CHECK_TIMEOUT:-2700}"   # 45 min for GitHub checks
CHECK_INTERVAL_SEC="${AIZANOI_FOOTBALL_CHECK_INTERVAL:-20}"
MAX_REBASES=3

DRY_RUN=0
TODAY="$(date +%F)"
MONTH="$(date +%Y-%m)"
BRANCH="data/football-${TODAY}"
RUN_LOG=""
NOTIFIED=0
PR_NUMBER=""

# ── small helpers ────────────────────────────────────────────────────────────
say() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
die() { say "FATAL: $*"; notify "Futbol verisi durdu: $*"; exit 1; }

# One short line to the owner's usual channel. Never called in --dry-run.
notify() {
  local text="$1"
  NOTIFIED=1
  if [ "${DRY_RUN}" = 1 ] || [ -z "${NOTIFY_CMD}" ]; then
    say "NOT SENT (dry run or no channel): ${text}"
    return 0
  fi
  : > "${RUN_MARK}" 2>/dev/null || true   # tell ExecStopPost this run already spoke
  # shellcheck disable=SC2086
  if ! printf '%s\n' "${text}" | ${NOTIFY_CMD}; then
    say "notification failed; continuing"
  fi
}

# A run that dies anywhere after the lock still says one line, once.
on_exit() {
  local rc=$?
  if [ "${rc}" -ne 0 ] && [ "${NOTIFIED}" = 0 ]; then
    notify "Futbol verisi güncellemesi beklenmedik şekilde durdu (çıkış ${rc}); log: ${RUN_LOG:-yok}"
  fi
  exit "${rc}"
}
trap on_exit EXIT

# Change list of the work clone, one path per line, relative to the clone root.
changed_paths() {
  git -C "${WORK_DIR}" status --porcelain -uall | cut -c4-
}

outside_allowed() {
  local path keep
  while IFS= read -r path; do
    [ -n "${path}" ] || continue
    keep=0
    for prefix in "${ALLOWED[@]}"; do
      case "${path}" in "${prefix}"*) keep=1 ;; esac
    done
    [ "${keep}" = 1 ] || printf '%s\n' "${path}"
  done
}

# The commit the live webroot serves, read from its release directory name.
deployed_sha() {
  local target
  target="$(readlink -f "${WEBROOT}" 2>/dev/null || true)"
  target="$(basename "${target:-}")"
  case "${target}" in
    [0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]*) printf '%s\n' "${target%%-*}" ;;
    *) printf '' ;;
  esac
}

# main work that is not football data and is not live yet: do not ride it out.
unpublished_nonfootball() {
  local live
  live="$(deployed_sha)"
  [ -n "${live}" ] || return 0          # cannot prove the live commit: stay quiet here
  git -C "${WORK_DIR}" cat-file -e "${live}^{commit}" 2>/dev/null || return 0
  git -C "${WORK_DIR}" diff --name-only "${live}" origin/main | while IFS= read -r path; do
    [ -n "${path}" ] || continue
    case "${path}" in
      analytics/football/data/updates/*|frontend/analytics/football/data/*|frontend/analytics/football/lab/data/*) ;;
      *) printf '%s\n' "${path}" ;;
    esac
  done
}

# One field out of JSON on stdin; no jq needed.
json_field() {
  node -e '
    let s = "";
    process.stdin.on("data", d => s += d).on("end", () => {
      let v;
      try { v = JSON.parse(s); } catch { process.exit(2); }
      for (const k of process.argv[1].split(".")) v = v == null ? v : v[k];
      console.log(v == null ? "" : String(v));
    });
  ' "$1"
}

# One line out of a `gh pr view --json statusCheckRollup` answer:
#   pending=<n> total=<n> missing=<n> bad=<name,name>
# "missing" counts the required checks that are not present AND SUCCESS.
checks_summary() {
  node -e '
    let s = "";
    process.stdin.on("data", d => s += d).on("end", () => {
      let rolls;
      try { rolls = JSON.parse(s).statusCheckRollup; } catch { process.exit(2); }
      if (!Array.isArray(rolls)) process.exit(2);
      const name = c => c.name ?? c.context ?? "";
      // A check run has a status; a commit status has only a state, which ends in one of three words.
      const done = c => c.status ? c.status === "COMPLETED" : ["SUCCESS", "FAILURE", "ERROR"].includes(c.state);
      const concl = c => c.conclusion ?? c.state ?? "";
      const good = new Set(["SUCCESS", "SKIPPED", "NEUTRAL", "COMPLETED"]);
      const required = process.argv[1].split(",");
      const pending = rolls.filter(c => !done(c)).length;
      // A required check that was skipped will never turn into SUCCESS, so waiting for it is pointless.
      const bad = rolls.filter(c => done(c) && (required.includes(name(c)) ? concl(c) !== "SUCCESS" : !good.has(concl(c)))).map(name);
      const missing = required.filter(n => !rolls.some(c => name(c) === n && done(c) && concl(c) === "SUCCESS"));
      console.log(`pending=${pending} total=${rolls.length} missing=${missing.length} bad=${bad.join(",")}`);
    });
  ' "${REQUIRED_CHECKS}"
}

usage() {
  sed -n '2,34p' "$0" | sed 's/^# \{0,1\}//'
}

# ── arguments ────────────────────────────────────────────────────────────────
for arg in "$@"; do
  case "${arg}" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown argument: ${arg}" >&2; exit 2 ;;
  esac
done

# ── the run ──────────────────────────────────────────────────────────────────
mkdir -p "${STATE_DIR}" "${LOG_DIR}"
RUN_LOG="${LOG_DIR}/run-${TODAY}.log"
exec > >(tee -a "${RUN_LOG}") 2>&1

say "football scheduled update: ${TODAY} (branch ${BRANCH}$([ "${DRY_RUN}" = 1 ] && printf ', dry run'))"

# Single instance: a second copy leaves at once, without a word.
exec 9>"${LOCK_FILE}"
if ! flock -n 9; then
  say "another run holds ${LOCK_FILE}; leaving"
  exit 0
fi

rm -f "${RUN_MARK}" || true

# A refusal today is not retried today.
if [ -f "${SITE_REFUSED_MARK}" ] && [ "$(cat "${SITE_REFUSED_MARK}")" = "${TODAY}" ]; then
  say "the site already refused a request today; not asking again"
  exit 0
fi

# 0 — tools and credentials, before anything is asked of anybody ────────────
for tool in git node gh curl flock; do
  command -v "${tool}" >/dev/null || die "${tool} is missing from PATH (${PATH})"
done
if [ "${NOTIFY_CMD%% *}" = "hermes" ]; then
  command -v hermes >/dev/null || die "hermes is missing from PATH (${PATH})"
fi
node_major="$(node -p 'process.versions.node.split(".")[0]')"
[ "${node_major}" -ge 22 ] || die "node ${node_major} is older than 22"

# 1 — our own clean clone, then a fresh branch off origin/main ───────────────
if [ ! -d "${WORK_DIR}/.git" ]; then
  mkdir -p "$(dirname "${WORK_DIR}")"
  say "cloning ${REMOTE} into ${WORK_DIR}"
  git clone --quiet "${REMOTE}" "${WORK_DIR}"
fi
cd "${WORK_DIR}"
git fetch --quiet --prune origin
git checkout --quiet -B "${BRANCH}" origin/main
git reset --quiet --hard origin/main
git clean --quiet -fd
BASE="$(git rev-parse origin/main)"
say "base origin/main ${BASE}"
[ -z "$(changed_paths)" ] || die "work clone is not clean after reset"

# Credentials, still without touching the data site.
if ! gh auth status >/dev/null 2>&1; then
  die "gh auth status failed; the data site was not asked for anything"
fi
if ! git push --dry-run --quiet origin "HEAD:refs/heads/data/football-preflight" >/dev/null 2>&1; then
  die "git push --dry-run failed; the data site was not asked for anything"
fi
say "preflight ok (gh auth, push rights)"

# Published-non-football guard, before any fetching.
if [ -n "$(unpublished_nonfootball)" ]; then
  say "main carries unpublished work outside football:"
  unpublished_nonfootball | sed 's/^/    /'
  notify "Futbol verisi güncellenmedi: main'de futbol dışı yayınlanmamış değişiklik var."
  exit 0
fi

# 2 — ask the site ───────────────────────────────────────────────────────────
update_args=()
if [ "$(cat "${MONTH_MARK}" 2>/dev/null || true)" != "${MONTH}" ]; then
  update_args=(--fill-gaps)
  say "first run of ${MONTH}: asking for every incomplete season too"
fi
update_log="${LOG_DIR}/update-${TODAY}.log"
set +e
node scripts/football/update-football.mjs ${update_args[@]+"${update_args[@]}"} > "${update_log}" 2>&1
update_rc=$?
set -e
sed 's/^/    /' "${update_log}"
say "updater exit ${update_rc}"

# A site refusal stops the day: no retry, tell the owner.
if grep -qE 'The site refused a request \(HTTP (401|403|429)\)' "${update_log}"; then
  printf '%s\n' "${TODAY}" > "${SITE_REFUSED_MARK}"
  refused_code="$(grep -oE 'HTTP (401|403|429)' "${update_log}" | head -1)"
  say "site refused (${refused_code}); stopping for today"
  notify "Futbol verisi güncellenmedi: site ${refused_code} dedi, bugün yeniden sorulmayacak."
  exit 0
fi

# Observations from the report we carry into the PR body and the message.
stored_block="$(awk '/^Stored:/{f=1;next} /^$/{f=0} f' "${update_log}")"
refused_block="$(awk '/^Refused:/{f=1;next} /^$/{f=0} f' "${update_log}")"
notfetched_block="$(awk '/^Not fetched:/{f=1;next} /^$/{f=0} f' "${update_log}")"
check_block="$(awk '/^Please check:/{f=1;next} /^$/{f=0} f' "${update_log}")"
rebuild_failed=0
grep -q 'The rebuild failed' "${update_log}" && rebuild_failed=1
# New matches this run: the sum of the "+N" on the Stored lines ("MEX 2024-25: 340 matches, +239").
added="$(printf '%s\n' "${stored_block}" | awk '{ for (i = 1; i <= NF; i++) if ($i ~ /^\+[0-9]+$/) { v = $i; gsub(/\+/, "", v); s += v } } END { print s + 0 }')"
added="${added:-0}"

# 2b — an updater error is never mistaken for "nothing new" ──────────────────
if [ -n "${notfetched_block}" ] || [ "${rebuild_failed}" = 1 ]; then
  detail="${notfetched_block:-The rebuild failed}"
  reason="updater ${update_rc} ile bitti: $(printf '%s' "${detail}" | tr '\n' ' ' | sed 's/  */ /g' | cut -c1-160)"
  say "STOP: ${reason}"
  notify "Futbol verisi güncellenmedi: ${reason}"
  exit 1
fi
if [ "${update_rc}" != 0 ] && [ -z "${refused_block}" ] && [ -z "${stored_block}" ]; then
  reason="updater ${update_rc} ile bitti ama rapor okunamadı"
  say "STOP: ${reason}"
  notify "Futbol verisi güncellenmedi: ${reason}"
  exit 1
fi
refused_note=""
if [ -n "${refused_block}" ]; then
  refused_note=" Reddedilen: $(printf '%s' "${refused_block}" | tr '\n' ' ' | sed 's/  */ /g' | cut -c1-160)"
  say "updater refused some files, continuing with the rest:${refused_note}"
fi

# 3 — nothing new: leave silently ────────────────────────────────────────────
cd "${WORK_DIR}"
all_changes="$(changed_paths)"
new_changes="$(printf '%s\n' "${all_changes}" | { grep -vx "${STATE_FILE}" || true; } | { grep -v '^$' || true; })"
if [ -z "${new_changes}" ]; then
  say "no new match this run"
  if [ -n "${refused_note}" ]; then
    notify "Futbol verisi: yeni maç yok.${refused_note}"
  fi
  exit 0
fi
say "new data in $(printf '%s\n' "${new_changes}" | wc -l) file(s)"

# 4a — the change must stay inside the three folders ─────────────────────────
stray="$(printf '%s\n' "${all_changes}" | outside_allowed || true)"
if [ -n "${stray}" ]; then
  say "change outside the three data folders; stopping before any commit:"
  printf '%s\n' "${stray}" | sed 's/^/    /'
  notify "Futbol verisi yayınlanmadı: değişiklik üç veri klasörünün dışına çıktı ($(printf '%s' "${stray}" | head -1))."
  exit 0
fi

# 4b — football tests ────────────────────────────────────────────────────────
run_tests() {  # $1 = log path ; returns the test exit code
  local log="$1" rc
  say "running the football tests"
  set +e
  # One file at a time and a heap ceiling: on a small host the data test alone
  # reaches v8's default heap limit and aborts (SIGABRT). Same tests, serial,
  # with room to finish inside the unit's MemoryMax.
  NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=2560" \
    node --test --test-concurrency=1 tests/analytics-football-*.test.mjs > "${log}" 2>&1
  rc=$?
  set -e
  tail -n 8 "${log}" | sed 's/^/    /'
  say "tests exit ${rc}"
  return "${rc}"
}
tests_rc=0
run_tests "${LOG_DIR}/tests-${TODAY}.log" || tests_rc=$?

# Commit and open the PR even when a test is red: the PR is where the failure
# is looked at, and the run stops before merging.
git add -A
git -c user.name="Aizanoi Football Update" -c user.email="aizanoi-football-update@users.noreply.github.com" \
  commit --quiet -m "chore(football): refresh season data for ${TODAY}" \
  -m "Stored by scripts/football/scheduled-update.sh: +${added} matches.
Only analytics/football/data/updates/, frontend/analytics/football/data/ and frontend/analytics/football/lab/data/ change."

body_file="${LOG_DIR}/pr-body-${TODAY}.md"
{
  printf 'Automated football data refresh for %s.\n\n' "${TODAY}"
  printf -- '- Updater exit code: %s\n- New matches added: %s\n' "${update_rc}" "${added}"
  if [ -n "${stored_block}" ]; then printf -- '\nStored seasons:\n\n```\n%s\n```\n' "${stored_block}"; fi
  if [ -n "${refused_block}" ]; then printf -- '\nRefused by the updater:\n\n```\n%s\n```\n' "${refused_block}"; fi
  if [ -n "${check_block}" ]; then printf -- '\nNew club names the updater asked us to check:\n\n```\n%s\n```\n' "${check_block}"; fi
  printf -- '\nLocal tests: exit %s (`node --test --test-concurrency=1 tests/analytics-football-*.test.mjs`).\n' "${tests_rc}"
} > "${body_file}"

if [ "${DRY_RUN}" = 1 ]; then
  say "DRY RUN: would commit, push ${BRANCH}, open a PR, wait for checks, merge and deploy"
  say "DRY RUN: tests exit ${tests_rc}; new matches ${added}; refused lines $(printf '%s' "${refused_block}" | { grep -c . || true; }); please-check lines $(printf '%s' "${check_block}" | { grep -c . || true; })"
  [ "${tests_rc}" = 0 ] || die "dry run: tests are red"
  [ -z "${check_block}" ] || say "DRY RUN: 'Please check' is not empty; a real run would open the PR and stop before merging"
  exit 0
fi

git push --quiet --force-with-lease -u origin "${BRANCH}" || die "could not push ${BRANCH}"
pr_url="$(gh pr list --head "${BRANCH}" --state open --json url 2>/dev/null | json_field 0.url || true)"
if [ -z "${pr_url}" ]; then
  if ! pr_url="$(gh pr create --base main --head "${BRANCH}" \
    --title "chore(football): refresh season data for ${TODAY}" \
    --body-file "${body_file}")"; then
    notify "Futbol verisi: PR açılamadı; commit yerelde duruyor."
    die "gh pr create failed"
  fi
fi
PR_NUMBER="$(printf '%s' "${pr_url}" | grep -oE '[0-9]+$')"
say "PR #${PR_NUMBER}: ${pr_url}"

leave_open() {
  say "leaving PR #${PR_NUMBER} open: $1"
  notify "Futbol verisi yayınlanmadı: $1 — PR #${PR_NUMBER} açık."
  exit 0
}

# 4c — gates that never need GitHub ──────────────────────────────────────────
[ "${tests_rc}" = 0 ] || leave_open "testler kırmızı"
if [ -n "${check_block}" ]; then
  leave_open "güncelleyici yeni kulüp adlarını 'Please check' altında yazdı"
fi

# 5 — every GitHub check: validate, browser-smoke and lighthouse must all be
#     listed and SUCCESS (browser-smoke only appears once the others finish).
wait_for_checks() {
  local deadline=$(( $(date +%s) + CHECK_TIMEOUT_SEC )) raw summary pending missing bad
  while :; do
    raw="$(gh pr view "${PR_NUMBER}" --json statusCheckRollup 2>/dev/null || true)"
    summary=""
    if [ -n "${raw}" ]; then
      summary="$(printf '%s' "${raw}" | checks_summary 2>/dev/null || true)"
    fi
    if [ -z "${summary}" ]; then
      say "gh check query failed or returned nothing; asking again (never read as green)"
    else
      say "checks: ${summary}"
      pending="${summary#pending=}"; pending="${pending%% *}"
      missing="${summary#*missing=}"; missing="${missing%% *}"
      bad="${summary#*bad=}"
      if [ "${pending}" = "0" ]; then
        [ -z "${bad}" ] || leave_open "GitHub kontrolleri kırmızı: ${bad}"
        if [ "${missing}" = "0" ]; then
          return 0
        fi
      fi
    fi
    [ "$(date +%s)" -lt "${deadline}" ] || leave_open "GitHub kontrolleri ${CHECK_TIMEOUT_SEC} saniyede tamamlanmadı"
    sleep "${CHECK_INTERVAL_SEC}"
  done
}

# 5b — the checks, and main kept up with while we wait ───────────────────────
rebases=0
while :; do
  say "waiting for the checks of PR #${PR_NUMBER}"
  wait_for_checks

  git fetch --quiet origin
  new_base="$(git rev-parse origin/main)"
  if [ "${new_base}" = "${BASE}" ]; then break; fi

  rebases=$(( rebases + 1 ))
  [ "${rebases}" -le "${MAX_REBASES}" ] || leave_open "main beklerken ${MAX_REBASES} kez değişti"
  say "main moved to ${new_base}; rebasing onto it and waiting again"
  if ! git rebase --quiet origin/main; then
    git rebase --abort || true
    leave_open "main değişince rebase çakıştı"
  fi
  tests_rc=0
  run_tests "${LOG_DIR}/tests-${TODAY}-r${rebases}.log" || tests_rc=$?
  [ "${tests_rc}" = 0 ] || leave_open "rebase sonrası testler kırmızı"
  git push --quiet --force-with-lease origin "${BRANCH}"
  BASE="${new_base}"
done

# The unpublished-work guard again, now that main may have moved.
if [ -n "$(unpublished_nonfootball)" ]; then
  leave_open "main'de futbol dışı yayınlanmamış değişiklik var"
fi

# 6 — squash merge on the head we checked, then deploy its exact SHA ─────────
head_local="$(git rev-parse HEAD)"
head_remote="$(gh pr view "${PR_NUMBER}" --json headRefOid 2>/dev/null | json_field headRefOid || true)"
[ "${head_remote}" = "${head_local}" ] || leave_open "PR başlığı beklenen commit'te değil (${head_remote:-okunamadı} ≠ ${head_local})"

if ! gh pr merge "${PR_NUMBER}" --squash --match-head-commit "${head_local}" >/dev/null; then
  leave_open "squash merge kabul edilmedi"
fi
merged="$(gh pr view "${PR_NUMBER}" --json mergeCommit 2>/dev/null | json_field mergeCommit.oid || true)"
[ -n "${merged}" ] && [ "${merged}" != "null" ] || die "merge did not give a commit"
say "merged as ${merged}"

cd "${REPO}"
[ -z "$(git status --porcelain)" ] || die "canonical checkout is dirty; not deploying"
prev_release="$(readlink -f "${WEBROOT}" 2>/dev/null || true)"
say "live release before this deploy: ${prev_release}"
git fetch --quiet origin
if git rev-parse --verify --quiet refs/heads/main >/dev/null && git merge-base --is-ancestor main "${merged}"; then
  git checkout --quiet main
  git merge --quiet --ff-only "${merged}"
else
  git checkout --quiet --detach "${merged}"
fi
[ "$(git rev-parse HEAD)" = "${merged}" ] || die "checkout is not at ${merged}"
node scripts/modules/build-module-registry.mjs --check >/dev/null || die "module registry check failed"
say "deploying ${merged}"
set +e
AIZANOI_DEPLOY_SHA="${merged}" bash scripts/deploy-public.sh >> "${RUN_LOG}" 2>&1
deploy_rc=$?
set -e
say "deploy script exit ${deploy_rc}"
if [ "${deploy_rc}" != 0 ]; then
  notify "Futbol verisi deploy edilemedi (script exit ${deploy_rc}); yayın önceki sürümde."
  exit 1
fi

# 7 — the three pages must answer 200; otherwise put the previous release back
smoke_fail=""
for path in "/" "/analytics/" "/analytics/football/"; do
  code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 30 "${SITE}${path}" || echo 000)"
  say "smoke ${path} -> ${code}"
  [ "${code}" = "200" ] || smoke_fail="${smoke_fail} ${path}=${code}"
done
if [ -n "${smoke_fail}" ]; then
  say "smoke failed:${smoke_fail}"
  if [ -n "${prev_release}" ] && [ -d "${prev_release}" ]; then
    ln -sfn "${prev_release}" "${WEBROOT}.rollback.$$"
    mv -Tf "${WEBROOT}.rollback.$$" "${WEBROOT}"
    say "rolled the webroot back to ${prev_release}"
  else
    say "no previous release directory to roll back to"
  fi
  notify "Futbol verisi deploy sonrası smoke düştü:${smoke_fail}. Önceki sürüme dönüldü."
  exit 1
fi

printf '%s\n' "${MONTH}" > "${MONTH_MARK}"
say "done: ${merged} is live (${added} new matches)"
notify "Futbol verisi güncellendi: +${added} maç, commit ${merged:0:8} yayında.${refused_note}"
