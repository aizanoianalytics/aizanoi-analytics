#!/usr/bin/env bash
# Run a command against the reference production Nginx configuration.
#
# The server block is infra/nginx/aizanoianalytics.com.conf.example itself: only
# the name, the document root and the snippet paths are rewritten, so a header,
# cache or MIME change there is what the browser gates see.
#
#   with-production-nginx.sh <port> <command> [args...]
#   with-production-nginx.sh --print-config <port>      (needs no Nginx)
set -euo pipefail
umask 077

usage() {
  echo "Usage: $0 <port> <command> [args...] | $0 --print-config <port>" >&2
  exit 2
}

print_only=0
if [ "${1:-}" = "--print-config" ]; then
  print_only=1
  shift
fi
[[ "${1:-}" =~ ^[0-9]+$ ]] || usage
port="$1"
shift
[ "${print_only}" = 1 ] || [ "$#" -ge 1 ] || usage

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
example="${root}/infra/nginx/aizanoianalytics.com.conf.example"
config="/tmp/aizanoi-production-${port}.conf"
pid="/tmp/aizanoi-production-${port}.pid"
error_log="/tmp/aizanoi-production-${port}-error.log"
terminal_htpasswd="/tmp/aizanoi-production-${port}-terminal.htpasswd"
terminal_lock_config="/tmp/aizanoi-production-${port}-terminal-lock-config.js"
web_root="${root}/frontend"
stage_web_root=0
case "$root" in
  /root/*) web_root="/srv/aizanoi-production-${port}-webroot-$$"; stage_web_root=1 ;;
esac
base_url="http://127.0.0.1:${port}"
nginx_worker_user=''
if [[ ${EUID} -eq 0 ]]; then
  if ! getent passwd www-data >/dev/null 2>&1 || ! getent group www-data >/dev/null 2>&1; then
    echo "The root-run CI Nginx fixture requires the www-data user and group." >&2
    exit 1
  fi
  nginx_worker_user='www-data'
fi

render_config() {
  # Git Bash: only the file opened by native Python needs a Windows path.
  # Keep paths embedded in the Linux Nginx fixture literal, including /tmp/.
  local source_file="$example"
  if command -v cygpath >/dev/null; then
    source_file="$(cygpath -m "$example")"
  fi
  rendered="$(MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' python3 -c '
import re, sys
from pathlib import Path
source, root, web_root, port, htpasswd, lock_config = sys.argv[1:]
text = Path(source).read_text()
text = text.replace("    server_name example.com;", f"    listen 127.0.0.1:{port};")
text = text.replace("    root /var/www/example.com;", f"    root {web_root};")
text = re.sub(r"include snippets/([a-z0-9-]+)\.conf;", lambda m: f"include {root}/infra/nginx/snippets/{m.group(1)}.conf.example;", text)
text = text.replace("/etc/nginx/.htpasswd-aizanoi-cvip-terminal", htpasswd)
text = text.replace("/etc/nginx/.cvip-terminal-lock-config.js", lock_config)
sys.stdout.write(text)
' "$source_file" "$root" "$web_root" "$port" "$terminal_htpasswd" "$terminal_lock_config")"
  if [[ -n "$nginx_worker_user" ]]; then
    printf 'user %s;\n' "$nginx_worker_user"
  fi
  cat <<EOF
pid ${pid};
error_log ${error_log};
events {}
http {
  include /etc/nginx/mime.types;
  default_type application/octet-stream;
  access_log off;
${rendered}
}
EOF
}

if [ "${print_only}" = 1 ]; then
  render_config
  exit 0
fi

mkdir -p "$web_root"
if [ "$stage_web_root" = 1 ]; then
  cp -al "${root}/frontend/." "$web_root/"
fi
cleanup() {
  nginx -s stop -c "$config" >/dev/null 2>&1 || true
  rm -f "$config" "$pid" "$terminal_htpasswd" "$terminal_lock_config"
  if [ "$stage_web_root" = 1 ]; then rm -rf "$web_root"; fi
}
trap cleanup EXIT

# The real user password is supplied only through the CI secret environment.
# When absent (other route suites), use a disposable, non-production fixture value.
terminal_password="${CVIP_TERMINAL_PAGE_PASSWORD:-aizanoi-ci-terminal-test}"
terminal_hash="$(printf '%s' "$terminal_password" | openssl passwd -apr1 -stdin)"
terminal_lock_digest="$(printf '%s' "$terminal_password" | sha256sum | cut -d' ' -f1)"
printf 'aizanoi:%s\n' "$terminal_hash" > "$terminal_htpasswd"
printf 'window.CVIP_TERMINAL_PASSWORD_SHA256 = "%s";\n' "$terminal_lock_digest" > "$terminal_lock_config"
if [[ ${EUID} -eq 0 ]]; then
  chown root:www-data "$terminal_htpasswd" "$terminal_lock_config"
  chmod 0640 "$terminal_htpasswd" "$terminal_lock_config"
else
  chmod 0600 "$terminal_htpasswd" "$terminal_lock_config"
fi
unset terminal_password terminal_hash terminal_lock_digest

render_config > "$config"

nginx -t -c "$config"
nginx -c "$config"
for _ in {1..30}; do
  if curl -fsSI "$base_url/" >/dev/null; then
    AIZANOI_PRODUCTION_BASE_URL="$base_url" "$@"
    exit $?
  fi
  sleep 0.5
done

cat "$error_log" >&2 || true
exit 1
