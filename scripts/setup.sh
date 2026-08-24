#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_root"

command -v node >/dev/null || { echo "Node: MISSING"; exit 1; }
node_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
if (( node_major < 20 )); then
  echo "Node: UNSUPPORTED (20+ required)"
  exit 1
fi
command -v docker >/dev/null || { echo "Docker: MISSING"; exit 1; }
command -v curl >/dev/null || { echo "curl: MISSING"; exit 1; }
command -v timeout >/dev/null || { echo "timeout: MISSING"; exit 1; }
command -v ffmpeg >/dev/null || { echo "FFmpeg: MISSING"; exit 1; }
command -v ffprobe >/dev/null || { echo "FFprobe: MISSING"; exit 1; }

if command -v pnpm >/dev/null; then
  pnpm_command=(pnpm)
else
  command -v npx >/dev/null || { echo "pnpm and npx: MISSING"; exit 1; }
  pnpm_command=(npx -y pnpm@9.15.4)
  echo "pnpm: using pinned npx fallback"
fi

mkdir -p materials/videos/{inbox,processing,archive,rejected,transcripts,metadata,derivatives}
mkdir -p materials/images/{inbox,archive} materials/audio
mkdir -p generated/{images,videos,thumbnails,subtitles,content-packages}
mkdir -p research/{daily,trends,archive} campaigns memory

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "Environment template: CREATED (.env)"
else
  echo "Environment template: EXISTS"
fi

set_secret_if_empty() {
  local key="$1"
  local bytes="$2"
  local value
  if grep -q "^${key}=$" .env; then
    value="$(openssl rand -hex "$bytes")"
    sed -i "s|^${key}=$|${key}=${value}|" .env
  elif ! grep -q "^${key}=" .env; then
    value="$(openssl rand -hex "$bytes")"
    printf '%s=%s\n' "$key" "$value" >> .env
  fi
}

command -v openssl >/dev/null || { echo "OpenSSL: MISSING"; exit 1; }
set_secret_if_empty POSTIZ_JWT_SECRET 32
set_secret_if_empty POSTIZ_DB_PASSWORD 24
set_secret_if_empty MARKETING_DB_PASSWORD 24
set_secret_if_empty TEMPORAL_DB_PASSWORD 24
set_secret_if_empty MINIO_ACCESS_KEY 12
set_secret_if_empty MINIO_SECRET_KEY 24
set_secret_if_empty ADMIN_API_TOKEN 32

set_value_if_missing() {
  local key="$1"
  local value="$2"
  if ! grep -q "^${key}=" .env; then
    printf '%s=%s\n' "$key" "$value" >> .env
  fi
}

set_value_if_missing POSTIZ_ADMIN_EMAIL abdeljalil@1122.academy
set_value_if_missing POSTIZ_ADMIN_PASSWORD ''
set_value_if_missing POSTIZ_ADMIN_COMPANY 1122
set_value_if_missing MARKETING_ADMIN_EMAIL abdeljalil@1122.academy
set_value_if_missing MARKETING_ADMIN_INITIAL_PASSWORD ''
set_value_if_missing ADMIN_SESSION_HOURS 12
set_value_if_missing AUTH_COOKIE_SECURE false
set_value_if_missing POSTIZ_NOT_SECURED true
set_value_if_missing TEMPORAL_UI_PORT 8088

marketing_admin_password="$(sed -n 's/^MARKETING_ADMIN_INITIAL_PASSWORD=//p' .env | tail -n 1)"
if [[ -z "$marketing_admin_password" && -n "${MARKETING_ADMIN_INITIAL_PASSWORD:-}" ]]; then
  marketing_admin_password="$MARKETING_ADMIN_INITIAL_PASSWORD"
  printf 'MARKETING_ADMIN_INITIAL_PASSWORD=%s\n' "$marketing_admin_password" >> .env
elif [[ -z "$marketing_admin_password" && -t 0 ]]; then
  read -r -s -p "Marketing Intelligence initial administrator password: " marketing_admin_password
  echo
  if [[ -n "$marketing_admin_password" ]]; then
    sed -i "s|^MARKETING_ADMIN_INITIAL_PASSWORD=$|MARKETING_ADMIN_INITIAL_PASSWORD=${marketing_admin_password}|" .env
  fi
fi
if [[ -z "$marketing_admin_password" ]]; then
  echo "Marketing Intelligence initial administrator password: MISSING"
  echo "Set MARKETING_ADMIN_INITIAL_PASSWORD in .env or pass it to scripts/setup.sh."
  exit 1
fi

postiz_admin_password="$(sed -n 's/^POSTIZ_ADMIN_PASSWORD=//p' .env | tail -n 1)"
if [[ -z "$postiz_admin_password" && -n "${POSTIZ_ADMIN_PASSWORD:-}" ]]; then
  postiz_admin_password="$POSTIZ_ADMIN_PASSWORD"
  printf 'POSTIZ_ADMIN_PASSWORD=%s\n' "$postiz_admin_password" >> .env
elif [[ -z "$postiz_admin_password" && -t 0 ]]; then
  read -r -s -p "Postiz administrator password: " postiz_admin_password
  echo
  if [[ -n "$postiz_admin_password" ]]; then
    printf 'POSTIZ_ADMIN_PASSWORD=%s\n' "$postiz_admin_password" >> .env
  fi
fi
if [[ -z "$postiz_admin_password" ]]; then
  echo "Postiz administrator password: MISSING"
  echo "Set POSTIZ_ADMIN_PASSWORD in .env or pass it to scripts/setup.sh as an environment variable."
  exit 1
fi

marketing_db_password="$(sed -n 's/^MARKETING_DB_PASSWORD=//p' .env | tail -n 1)"
if [[ -z "$marketing_db_password" ]]; then
  echo "Marketing database password: MISSING"
  exit 1
fi
sed -i "s|^MARKETING_DATABASE_URL=.*$|MARKETING_DATABASE_URL=postgresql://marketing:${marketing_db_password}@localhost:5433/marketing_agent|" .env
echo "Local secrets: CONFIGURED"

./scripts/build-postiz.sh
docker compose up -d marketing-postgres postiz-postgres postiz-redis temporal-postgres temporal-elasticsearch temporal temporal-ui marketing-minio postiz
./scripts/ensure-postiz-admin.sh
"${pnpm_command[@]}" install
"${pnpm_command[@]}" db:generate
"${pnpm_command[@]}" db:migrate:deploy
"${pnpm_command[@]}" db:seed
"${pnpm_command[@]}" postiz:test
"${pnpm_command[@]}" storage:test
./scripts/build-app-images.sh
if ! docker compose --profile app run --rm --no-deps marketing-orchestrator codex login status 2>&1 | grep -qi 'logged in using chatgpt'; then
  if [[ -t 0 ]]; then
    echo "Codex container authentication: device sign-in required"
    docker compose --profile app run --rm --no-deps marketing-orchestrator codex login --device-auth
  else
    echo "Codex container authentication: MISSING"
    echo "Run: docker compose --profile app run --rm --no-deps marketing-orchestrator codex login --device-auth"
    exit 1
  fi
fi
docker compose --profile app up -d --no-build --force-recreate marketing-api marketing-orchestrator marketing-admin
"${pnpm_command[@]}" --filter @1122/orchestrator schedules:ensure

echo "Marketing API: http://localhost:4100"
echo "Marketing admin: http://localhost:4101"
temporal_ui_port="$(sed -n 's/^TEMPORAL_UI_PORT=//p' .env | tail -n 1)"
echo "Temporal UI: http://localhost:${temporal_ui_port:-8088}"
echo "MinIO console: http://localhost:9001"
echo "Postiz: http://localhost:4007"
