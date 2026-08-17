#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_root"

env_value() {
  local key="$1"
  sed -n "s/^${key}=//p" .env | tail -n 1
}

postiz_url="${POSTIZ_MAIN_URL:-$(env_value POSTIZ_MAIN_URL)}"
admin_email="${POSTIZ_ADMIN_EMAIL:-$(env_value POSTIZ_ADMIN_EMAIL)}"
admin_password="${POSTIZ_ADMIN_PASSWORD:-$(env_value POSTIZ_ADMIN_PASSWORD)}"
admin_company="${POSTIZ_ADMIN_COMPANY:-$(env_value POSTIZ_ADMIN_COMPANY)}"
postiz_url="${postiz_url:-http://localhost:4007}"
admin_company="${admin_company:-1122}"

if [[ -z "$admin_email" || -z "$admin_password" ]]; then
  echo "Postiz administrator: MISSING CONFIGURATION"
  echo "Set POSTIZ_ADMIN_EMAIL and POSTIZ_ADMIN_PASSWORD in the untracked .env file."
  exit 1
fi

work_dir="$(mktemp -d /tmp/1122-postiz-admin.XXXXXX)"
trap 'rm -rf "$work_dir"' EXIT

ready=false
for attempt in $(seq 1 60); do
  if curl -fsS "${postiz_url%/}/api/auth/can-register" >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 2
done
if [[ "$ready" != true ]]; then
  echo "Postiz administrator: FAILED (Postiz did not become ready)"
  exit 1
fi

POSTIZ_BOOTSTRAP_EMAIL="$admin_email" \
POSTIZ_BOOTSTRAP_PASSWORD="$admin_password" \
POSTIZ_BOOTSTRAP_COMPANY="$admin_company" \
  node -e 'process.stdout.write(JSON.stringify({email:process.env.POSTIZ_BOOTSTRAP_EMAIL,password:process.env.POSTIZ_BOOTSTRAP_PASSWORD,company:process.env.POSTIZ_BOOTSTRAP_COMPANY,provider:"LOCAL"}))' \
  > "$work_dir/register.json"

register_status="$(curl -sS -o "$work_dir/register-response.txt" -w '%{http_code}' \
  -H 'Content-Type: application/json' \
  --data-binary "@$work_dir/register.json" \
  "${postiz_url%/}/api/auth/register")"

if [[ "$register_status" == 200 ]]; then
  echo "Postiz administrator: CREATED ($admin_email)"
elif [[ "$register_status" == 400 ]] && grep -qi 'Email already exists' "$work_dir/register-response.txt"; then
  echo "Postiz administrator: EXISTS ($admin_email)"
else
  echo "Postiz administrator: FAILED (registration returned HTTP $register_status)"
  exit 1
fi

POSTIZ_BOOTSTRAP_EMAIL="$admin_email" \
POSTIZ_BOOTSTRAP_PASSWORD="$admin_password" \
  node -e 'process.stdout.write(JSON.stringify({email:process.env.POSTIZ_BOOTSTRAP_EMAIL,password:process.env.POSTIZ_BOOTSTRAP_PASSWORD,provider:"LOCAL"}))' \
  > "$work_dir/login.json"

login_status="$(curl -sS -D "$work_dir/login-headers.txt" -o "$work_dir/login-response.txt" \
  -c "$work_dir/cookies.txt" -w '%{http_code}' \
  -H 'Content-Type: application/json' \
  --data-binary "@$work_dir/login.json" \
  "${postiz_url%/}/api/auth/login")"
if [[ "$login_status" != 200 ]]; then
  echo "Postiz administrator: FAILED (credential verification returned HTTP $login_status)"
  exit 1
fi

auth_token="$(sed -n 's/^[Aa]uth:[[:space:]]*//p' "$work_dir/login-headers.txt" | tr -d '\r' | tail -n 1)"
org_id="$(sed -n 's/^[Ss]howorg:[[:space:]]*//p' "$work_dir/login-headers.txt" | tr -d '\r' | tail -n 1)"
self_args=(-sS -o "$work_dir/self.json" -w '%{http_code}' -b "$work_dir/cookies.txt")
if [[ -n "$auth_token" ]]; then self_args+=(-H "auth: $auth_token"); fi
if [[ -n "$org_id" ]]; then self_args+=(-H "showorg: $org_id"); fi
self_status="$(curl "${self_args[@]}" "${postiz_url%/}/api/user/self")"
if [[ "$self_status" != 200 ]]; then
  echo "Postiz administrator: FAILED (account inspection returned HTTP $self_status)"
  exit 1
fi

node -e '
  const fs = require("node:fs");
  const account = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  if (!account || !["ADMIN", "SUPERADMIN"].includes(account.role)) process.exit(1);
' "$work_dir/self.json" || {
  echo "Postiz administrator: FAILED (account does not have an administrator role)"
  exit 1
}

echo "Postiz administrator: VERIFIED ($admin_email)"

