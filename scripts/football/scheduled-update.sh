#!/usr/bin/env bash
# Aizanoi Football centre — scheduled data refresh.
#
# One run, start to finish, with no model or person in the loop:
#   1. take origin/main in its own clean clone and open data/football-<date>
#   2. ask Football-Data.co.uk for this season's files (every incomplete season
#      on the first run of the month, --fill-gaps)
#   3. if that brought no new match, stop silently: no commit, no PR, no deploy
#   4. run the football tests and prove the change stays inside the three data
#      folders
#   5. open a PR, wait for every GitHub check, squash merge when green
#   6. deploy the merged commit by its exact SHA (docs/HERMES_OPERATIONS.md)
#   7. prove /, /analytics/ and /analytics/football/ answer 200; roll back if not
#
# It leaves the PR open and says why (no merge, no deploy) when a test or a
# check is red, the change leaves the three folders, the updater put club names
# under "Please check", or main carries unpublished non-football work. A site
# refusal (401/403/429) stops the day at once: nothing is retried.
#
# Run by hand:   bash scripts/football/scheduled-update.sh
# Look first:    bash scripts/football/scheduled-update.sh --dry-run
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

CHECK_TIMEOUT_SEC="${AIZANOI_FOOTBALL_CHECK_TIMEOUT:-2700}"   # 45 min for GitHub checks
MAX_REBASES=3

DRY_RUN=0
TODAY="$(date +%F)"
MONTH="$(date +%Y-%m)"
BRANCH="data/football-${TODAY}"
RUN_LOG=""

# ── small helpers ────────────────────────────────────────────────────────────
say() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
die() { say "FATAL: $*"; exit 1; }

# One short line to the owner's usual channel. Never called in --dry-run.
notify() {
  local text="$1"
  if [ "${DRY_RUN}" = 1 ] || [ -z "${NOTIFY_CMD}" ]; then
    say "DID NOT NOTIFY (dry run or no channel): ${text}"
    return 0
  fi
  # shellcheck disable=SC2086
  if ! printf '%s\n' "$text" | ${NOTIFY_CMD}; then
    say "notification failed; continuing"
  fi
}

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

usage() {
  sed -n '2,30p' "$0" | sed 's/^# \{0,1\}//'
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

# Single instance: a second copy leaves at once.
exec 9>"${LOCK_FILE}"
if ! flock -n 9; then
  say "another run holds ${LOCK_FILE}; leaving"
  exit 0
fi

for tool in git node gh curl flock; do
  command -v "${tool}" >/dev/null || die "${tool} is missing"
done
node_major="$(node -p 'process.versions.node.split(".")[0]')"
[ "${node_major}" -ge 22 ] || die "node ${node_major} is older than 22"

# A refusal today is not retried today.
if [ -f "${SITE_REFUSED_MARK}" ] && [ "$(cat "${SITE_REFUSED_MARK}")" = "${TODAY}" ]; then
  say "the site already refused a request today; not asking again"
  exit 0
fi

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
set +e
node scripts/football/update-football.mjs ${update_args[@]+"${update_args[@]}"} > "${LOG_DIR}/update-${TODAY}.log" 2>&1
update_rc=$?
set -e
sed 's/^/    /' "${LOG_DIR}/update-${TODAY}.log"
say "updater exit ${update_rc}"

# A site refusal stops the day: no retry, tell the owner.
if grep -qE 'The site refused a request \(HTTP (401|403|429)\)' "${LOG_DIR}/update-${TODAY}.log"; then
  printf '%s\n' "${TODAY}" > "${SITE_REFUSED_MARK}"
  refused="$(grep -oE 'HTTP (401|403|429)' "${LOG_DIR}/update-${TODAY}.log" | head -1)"
  say "site refused (${refused}); stopping for today"
  notify "Futbol verisi güncellenmedi: site ${refused} dedi, bugün yeniden sorulmayacak."
  exit 0
fi

# Observations from the report we carry into the PR body and the message.
refused_block="$(awk '/^Refused:/{f=1;next} /^$/{f=0} f' "${LOG_DIR}/update-${TODAY}.log")"
check_block="$(awk '/^Please check:/{f=1;next} /^$/{f=0} f' "${LOG_DIR}/update-${TODAY}.log")"
stored_lines="$(awk '/^Stored:/{f=1;next} /^$/{f=0} f' "${LOG_DIR}/update-${TODAY}.log")"
# New matches this run: the sum of the "+N" on the Stored lines ("MEX 2024-25: 340 matches, +239").
added="$(printf '%s\n' "${stored_lines}" | awk '{ for (i = 1; i <= NF; i++) if ($i ~ /^\+[0-9]+$/) { v = $i; gsub(/\+/, "", v); s += v } } END { print s + 0 }')"
added="${added:-0}"

# 3 — nothing new: leave silently ────────────────────────────────────────────
cd "${WORK_DIR}"
all_changes="$(changed_paths)"
new_changes="$(printf '%s\n' "${all_changes}" | { grep -vx "${STATE_FILE}" || true; } | { grep -v '^$' || true; })"
if [ -z "${new_changes}" ]; then
  say "no new match this run"
  [ -n "${refused_block}" ] && notify "Futbol verisi: yeni maç yok; reddedilen dosya var: $(printf '%s' "${refused_block}" | tr '\n' ' ')"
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
say "running the football tests"
set +e
# One file at a time and a heap ceiling: on a small host the data test alone
# reaches v8's default heap limit and aborts (SIGABRT). Same tests, serial,
# with room to finish inside the unit's MemoryMax.
NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=2560" \
  node --test --test-concurrency=1 tests/analytics-football-*.test.mjs > "${LOG_DIR}/tests-${TODAY}.log" 2>&1
tests_rc=$?
set -e
tail -n 8 "${LOG_DIR}/tests-${TODAY}.log" | sed 's/^/    /'
say "tests exit ${tests_rc}"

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
  if [ -n "${stored_lines}" ]; then printf -- '\nStored seasons:\n\n```\n%s\n```\n' "${stored_lines}"; fi
  if [ -n "${refused_block}" ]; then printf -- '\nRefused by the updater:\n\n```\n%s\n```\n' "${refused_block}"; fi
  if [ -n "${check_block}" ]; then printf -- '\nNew club names the updater asked us to check:\n\n```\n%s\n```\n' "${check_block}"; fi
  printf -- '\nLocal tests: exit %s (`node --test --test-concurrency=1 tests/analytics-football-*.test.mjs`).\n' "${tests_rc}"
} > "${body_file}"

if [ "${DRY_RUN}" = 1 ]; then
  say "DRY RUN: would commit, push ${BRANCH}, open a PR, wait for checks, merge and deploy"
  say "DRY RUN: tests exit ${tests_rc}; new matches ${added}; please-check lines $(printf '%s' "${check_block}" | { grep -c . || true; })"
  [ "${tests_rc}" = 0 ] || die "dry run: tests are red"
  [ -z "${check_block}" ] || say "DRY RUN: 'Please check' is not empty; a real run would open the PR and stop before merging"
  exit 0
fi

git push --quiet --force-with-lease -u origin "${BRANCH}" || die "could not push ${BRANCH}"
pr_url="$(gh pr list --head "${BRANCH}" --state open --json url --jq '.[0].url // empty' 2>/dev/null || true)"
if [ -z "${pr_url}" ]; then
  if ! pr_url="$(gh pr create --base main --head "${BRANCH}" \
    --title "chore(football): refresh season data for ${TODAY}" \
    --body-file "${body_file}")"; then
    notify "Futbol verisi: PR açılamadı; commit yerelde duruyor."
    die "gh pr create failed"
  fi
fi
pr_number="$(printf '%s' "${pr_url}" | grep -oE '[0-9]+$')"
say "PR #${pr_number}: ${pr_url}"

leave_open() {
  say "leaving PR #${pr_number} open: $1"
  notify "Futbol verisi yayınlanmadı: $1 — PR #${pr_number} açık."
  exit 0
}

# 4c — gates that never need GitHub ──────────────────────────────────────────
[ "${tests_rc}" = 0 ] || leave_open "testler kırmızı"
if [ -n "${check_block}" ]; then
  leave_open "güncelleyici yeni kulüp adlarını 'Please check' altında yazdı"
fi

# 5 — wait for every GitHub check, keeping up with main if it moves ──────────
rebases=0
while :; do
  say "waiting for the checks of PR #${pr_number}"
  deadline=$(( $(date +%s) + CHECK_TIMEOUT_SEC ))
  while :; do
    pending="$(gh pr view "${pr_number}" --json statusCheckRollup --jq '[.statusCheckRollup[] | select((.status // .state) != "COMPLETED")] | length' 2>/dev/null || echo unknown)"
    total="$(gh pr view "${pr_number}" --json statusCheckRollup --jq '.statusCheckRollup | length' 2>/dev/null || echo 0)"
    bad="$(gh pr view "${pr_number}" --json statusCheckRollup --jq '[.statusCheckRollup[] | select((.status // .state) == "COMPLETED" and ((.conclusion // .state) as $c | ($c != "SUCCESS" and $c != "SKIPPED" and $c != "NEUTRAL" and $c != "COMPLETED"))) | (.name // .context)] | join(", ")' 2>/dev/null || true)"
    if [ "${pending}" = "0" ] && [ "${total}" != "0" ]; then break; fi
    if [ "$(date +%s)" -ge "${deadline}" ]; then
      leave_open "GitHub kontrolleri ${CHECK_TIMEOUT_SEC} saniyede bitmedi (${pending} bekliyor)"
    fi
    sleep 20
  done
  [ -z "${bad}" ] || leave_open "GitHub kontrolleri kırmızı: ${bad}"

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
  set +e
  NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=2560" \
    node --test --test-concurrency=1 tests/analytics-football-*.test.mjs > "${LOG_DIR}/tests-${TODAY}-r${rebases}.log" 2>&1
  tests_rc=$?
  set -e
  [ "${tests_rc}" = 0 ] || leave_open "rebase sonrası testler kırmızı"
  git push --quiet --force-with-lease origin "${BRANCH}"
  BASE="${new_base}"
done

# The unpublished-work guard again, now that main may have moved.
if [ -n "$(unpublished_nonfootball)" ]; then
  leave_open "main'de futbol dışı yayınlanmamış değişiklik var"
fi

# 6 — squash merge, then deploy the merged commit by its exact SHA ───────────
gh pr merge "${pr_number}" --squash >/dev/null
merged="$(gh pr view "${pr_number}" --json mergeCommit --jq '.mergeCommit.oid')"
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
notify "Futbol verisi güncellendi: +${added} maç, commit ${merged:0:8} yayında."
