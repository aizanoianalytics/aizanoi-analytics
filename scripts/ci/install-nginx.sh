#!/usr/bin/env bash
# Install Nginx from the Ubuntu archive on a GitHub runner.
#
# The runner image also lists packages.microsoft.com, which this repository does
# not use; when that server answered 403, `apt-get update` failed as a whole and
# turned main red. Only that list is dropped, the Ubuntu ones are retried.
set -euo pipefail

grep -rl 'packages\.microsoft\.com' /etc/apt/sources.list.d 2>/dev/null | xargs -r sudo rm -f || true

retry() {
  local attempt
  for attempt in 1 2 3; do
    if "$@"; then return 0; fi
    [ "${attempt}" = 3 ] || { echo "failed (attempt ${attempt}): $*; retrying..." >&2; sleep 15; }
  done
  return 1
}

retry sudo apt-get update -qq
retry sudo apt-get install -y --no-install-recommends nginx
