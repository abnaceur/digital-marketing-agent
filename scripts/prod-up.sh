#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_root"

mode="${1:-start}"
if [[ "$mode" != "start" && "$mode" != "--check" ]]; then
  echo "Usage: $0 [--check]"
  exit 2
fi

command -v docker >/dev/null || { echo "Docker: MISSING"; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Docker Compose: MISSING"; exit 1; }
[[ -f .env ]] || { echo "Environment: MISSING (.env)"; exit 1; }

env_value() {
  sed -n "s/^${1}=//p" .env | tail -n 1
}

require_value() {
  local key="$1"
  if [[ -z "$(env_value "$key")" ]]; then
    echo "Production configuration: FAIL ($key is required in .env)"
    exit 1
  fi
}

require_exact() {
  local key="$1"
  local expected="$2"
  if [[ "$(env_value "$key")" != "$expected" ]]; then
    echo "Production configuration: FAIL ($key must be $expected)"
    exit 1
  fi
}

for key in \
  TRAEFIK_ACME_EMAIL \
  MARKETING_DB_PASSWORD \
  POSTIZ_DB_PASSWORD \
  POSTIZ_JWT_SECRET \
  ADMIN_API_TOKEN; do
  require_value "$key"
done

require_exact NODE_ENV production
if [[ ! "$(env_value APPROVAL_MODE)" =~ ^(MANUAL|AUTO_SAFE)$ ]]; then
  echo "Production configuration: FAIL (APPROVAL_MODE must be MANUAL or AUTO_SAFE)"
  exit 1
fi
if [[ "$(env_value APPROVAL_MODE)" == "AUTO_SAFE" ]]; then
  require_exact AUTO_PUBLISH_ENABLED true
fi
require_exact AUTH_COOKIE_SECURE true
require_exact POSTIZ_DISABLE_REGISTRATION true
require_exact POSTIZ_MAIN_URL https://postiz.1122.academy
require_exact POSTIZ_URL https://postiz.1122.academy/api/public/v1

if [[ ! "$(env_value TRAEFIK_ACME_EMAIL)" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]]; then
  echo "Production configuration: FAIL (TRAEFIK_ACME_EMAIL must be a valid email address)"
  exit 1
fi

if [[ ! "$(env_value POSTIZ_SUBMISSION_ENABLED)" =~ ^(true|false)$ ]]; then
  echo "Production configuration: FAIL (POSTIZ_SUBMISSION_ENABLED must be true or false)"
  exit 1
fi

if [[ "$(env_value POSTIZ_NOT_SECURED)" == "true" ]]; then
  echo "Production configuration: FAIL (POSTIZ_NOT_SECURED must be empty or false)"
  exit 1
fi

compose=(docker compose -f docker-compose.yml -f docker-compose.prod.yml)

echo "Production configuration: VALIDATING"
"${compose[@]}" --profile app config --quiet
if [[ "$mode" == "--check" ]]; then
  echo "Production configuration: PASS"
  exit 0
fi

echo "Production images: BUILDING"
"${compose[@]}" --profile app build postiz marketing-api marketing-orchestrator marketing-admin

echo "Production infrastructure: STARTING"
"${compose[@]}" up -d --wait --wait-timeout 300 \
  traefik \
  marketing-postgres \
  temporal-postgres \
  temporal-elasticsearch \
  temporal \
  postiz-postgres \
  postiz-redis \
  postiz \
  marketing-minio

echo "Marketing database: MIGRATING"
"${compose[@]}" --profile app run --rm --no-deps marketing-api pnpm db:migrate:deploy
"${compose[@]}" --profile app run --rm --no-deps marketing-api pnpm db:seed

echo "Marketing application: STARTING"
"${compose[@]}" --profile app up -d --no-build --wait --wait-timeout 180 \
  marketing-api \
  marketing-orchestrator \
  marketing-admin

echo "Temporal schedules: RECONCILING"
"${compose[@]}" --profile app run --rm --no-deps marketing-orchestrator \
  pnpm --filter @1122/orchestrator schedules:ensure

echo "Production: READY"
echo "Marketing: https://marketing.1122.academy"
echo "Postiz:    https://postiz.1122.academy"
