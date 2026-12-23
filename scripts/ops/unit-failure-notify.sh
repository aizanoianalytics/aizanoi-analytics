#!/usr/bin/env bash
# One line to the owner when a scheduled Aizanoi unit fails.
#
# systemd starts this through OnFailure=aizanoi-unit-failed@%n.service, so a data
# job that dies at night is reported instead of being noticed from stale pages.
# At most one line per unit per day (Europe/Istanbul): an hourly job that keeps
# failing must not send 24 messages. A line that could not be delivered is not
# counted, so the next failure tries again.
#
# usage: unit-failure-notify.sh <unit name>

set -uo pipefail

unit="${1:-}"
if [[ ! "${unit}" =~ ^[A-Za-z0-9@:._-]+$ ]]; then
  echo "usage: $0 <unit name>" >&2
  exit 2
fi

state="${AIZANOI_ALERT_STATE:-/var/lib/aizanoi-alerts}"
cmd="${AIZANOI_ALERT_NOTIFY:-hermes send --to telegram}"
today="$(TZ=Europe/Istanbul date +%F)"
mark="${state}/${unit}"

if [ -f "${mark}" ] && [ "$(cat "${mark}")" = "${today}" ]; then
  echo "${unit}: already reported today"
  exit 0
fi

# shellcheck disable=SC2086
if ! printf 'Sunucu görevi başarısız: %s. Bugün bu görev için başka mesaj gelmeyecek. Log: journalctl -u %s\n' \
  "${unit}" "${unit}" | ${cmd}; then
  echo "${unit}: could not send the notification" >&2
  exit 1
fi
mkdir -p "${state}"
printf '%s\n' "${today}" > "${mark}"
