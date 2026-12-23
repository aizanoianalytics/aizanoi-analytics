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
base_url="http://127.0.0.1:${port}"

render_config() {
  cat <<EOF
pid ${pid};
error_log ${error_log};
events {}
http {
  include /etc/nginx/mime.types;
  default_type application/octet-stream;
  access_log off;
$(sed -E \
    -e "s#^    server_name example\.com;#    listen 127.0.0.1:${port};#" \
    -e "s#^    root /var/www/example\.com;#    root ${root}/frontend;#" \
    -e "s#include snippets/([a-z0-9-]+)\.conf;#include ${root}/infra/nginx/snippets/\1.conf.example;#" \
    "${example}")
}
EOF
}

if [ "${print_only}" = 1 ]; then
  render_config
  exit 0
fi

render_config > "$config"

cleanup() {
  nginx -s stop -c "$config" >/dev/null 2>&1 || true
  rm -f "$config" "$pid"
}
trap cleanup EXIT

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
