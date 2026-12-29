#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ ${EUID} -ne 0 ]]; then
  echo "Run as root; do not pass the password as a command-line argument." >&2
  exit 2
fi
if [[ -z ${CVIP_TERMINAL_PAGE_PASSWORD:-} ]]; then
  echo "CVIP_TERMINAL_PAGE_PASSWORD must be supplied through a protected environment." >&2
  exit 2
fi

auth_dir="${CVIP_TERMINAL_AUTH_DIR:-/etc/nginx}"
mkdir -p "$auth_dir"
htpasswd_target="${auth_dir}/.htpasswd-aizanoi-cvip-terminal"
lock_target="${auth_dir}/.cvip-terminal-lock-config.js"
htpasswd_tmp=$(mktemp "${auth_dir}/.cvip-terminal-auth.XXXXXX")
lock_tmp=$(mktemp "${auth_dir}/.cvip-terminal-lock.XXXXXX")
cleanup() { rm -f "$htpasswd_tmp" "$lock_tmp"; }
trap cleanup EXIT

password_hash=$(printf '%s' "$CVIP_TERMINAL_PAGE_PASSWORD" | openssl passwd -apr1 -stdin)
lock_digest=$(printf '%s' "$CVIP_TERMINAL_PAGE_PASSWORD" | sha256sum | cut -d' ' -f1)
printf 'aizanoi:%s\n' "$password_hash" > "$htpasswd_tmp"
printf 'window.CVIP_TERMINAL_PASSWORD_SHA256 = "%s";\n' "$lock_digest" > "$lock_tmp"
unset CVIP_TERMINAL_PAGE_PASSWORD password_hash lock_digest

chown root:www-data "$htpasswd_tmp" "$lock_tmp"
chmod 0640 "$htpasswd_tmp" "$lock_tmp"
mv -f "$htpasswd_tmp" "$htpasswd_target"
mv -f "$lock_tmp" "$lock_target"
trap - EXIT
printf 'C-VIP Terminal Basic Auth and page-lock verifier installed (values not displayed).\n'
