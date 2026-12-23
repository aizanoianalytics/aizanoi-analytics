#!/usr/bin/env bash
# ExecStopPost for aizanoi-football-update.service.
#
# systemd calls this after the run, with SERVICE_RESULT / EXIT_CODE / EXIT_STATUS
# in the environment. If the run was stopped by the unit itself (timeout, memory,
# signal) and scheduled-update.sh did not already send its own line, send one
# here — and never a second one for the same run: the script leaves
# run-notified behind when it speaks, and this script writes the same mark.

set -uo pipefail

result="${SERVICE_RESULT:-success}"
[ "${result}" = "success" ] && exit 0

state="${AIZANOI_FOOTBALL_STATE:-/var/lib/aizanoi-football}"
mark="${state}/run-notified"
[ -f "${mark}" ] && exit 0

detail="${result}"
if [ -n "${EXIT_CODE:-}" ]; then
  detail="${detail} (${EXIT_CODE}${EXIT_STATUS:+ ${EXIT_STATUS}})"
fi

cmd="${AIZANOI_FOOTBALL_NOTIFY:-hermes send --to telegram}"
msg="Futbol verisi güncellemesi systemd tarafından durduruldu: ${detail}. Log: journalctl -u aizanoi-football-update"

mkdir -p "${state}" 2>/dev/null || true
printf '%s\n' "${msg}" > "${mark}" 2>/dev/null || true
if [ -n "${cmd}" ]; then
  # shellcheck disable=SC2086
  printf '%s\n' "${msg}" | ${cmd} || true
fi
exit 0
