#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "Usage: $0 <port> <command> [args...]" >&2
  exit 2
fi

port="$1"
shift
root="${GITHUB_WORKSPACE:-$(pwd)}"
config="/tmp/aizanoi-production-${port}.conf"
pid="/tmp/aizanoi-production-${port}.pid"
error_log="/tmp/aizanoi-production-${port}-error.log"
base_url="http://127.0.0.1:${port}"

cat > "$config" <<EOF
pid ${pid};
error_log ${error_log};
events {}
http {
  include /etc/nginx/mime.types;
  access_log off;
  server {
    listen 127.0.0.1:${port};
    root ${root}/frontend;
    index index.html;
    include ${root}/infra/nginx/snippets/aizanoi-static-security-headers.conf.example;

    location = / { try_files /index.html =404; }
    location ^~ /js/ { try_files \$uri =404; }
    location ^~ /styles/ { try_files \$uri =404; }
    location ^~ /assets/ { try_files \$uri =404; }

    location = /web-editor-preview { return 301 /web-editor-preview/; }
    location = /web-editor-preview/ {
      include ${root}/infra/nginx/snippets/aizanoi-web-editor-preview-headers.conf.example;
      try_files /web-editor-preview/index.html =404;
    }
    location ^~ /web-editor-preview/ {
      include ${root}/infra/nginx/snippets/aizanoi-web-editor-preview-headers.conf.example;
      try_files \$uri =404;
    }

    location ^~ /analytics/dashboards/new-hr-collection/ {
      include ${root}/infra/nginx/snippets/aizanoi-self-contained-dashboard-security-headers.conf.example;
      try_files \$uri \$uri/ =404;
    }

    location = /arcade/kasaba-arena { return 301 /arcade/kasaba-arena/; }
    location ^~ /arcade/kasaba-arena/ {
      include ${root}/infra/nginx/snippets/aizanoi-kasaba-arena-security-headers.conf.example;
      try_files \$uri \$uri/ =404;
    }
    location ^~ /arcade/kasaba-arena/api/ {
      proxy_pass http://127.0.0.1:8642;
      proxy_set_header Host \$host;
      client_max_body_size 16k;
    }

    location = /arcade/magaza-studyosu { return 301 /arcade/magaza-studyosu/; }
    location ^~ /arcade/magaza-studyosu/ {
      include ${root}/infra/nginx/snippets/aizanoi-magaza-studyosu-security-headers.conf.example;
      try_files \$uri \$uri/ =404;
    }

    location ^~ /analytics/markets/ {
      include ${root}/infra/nginx/snippets/aizanoi-dungeon-markets-security-headers.conf.example;
      try_files \$uri \$uri/ =404;
    }

    location = /worlds/ { try_files /worlds/index.html =404; }
    location ^~ /worlds/shared/ {
      include ${root}/infra/nginx/snippets/aizanoi-world-security-headers.conf.example;
      try_files \$uri =404;
    }
    location ^~ /worlds/aizanoi-225/ {
      include ${root}/infra/nginx/snippets/aizanoi-world-security-headers.conf.example;
      try_files \$uri \$uri/ =404;
    }
    location = /historic-world { return 301 /worlds/aizanoi-225/; }
    location ^~ /historic-world/ { return 301 /worlds/aizanoi-225/; }
    location = /ancient-cities { return 301 /worlds/; }
    location = /ancient-cities/ { return 301 /worlds/; }

    location / { try_files \$uri \$uri/ =404; }
  }
}
EOF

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
