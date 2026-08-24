#!/usr/bin/env bash
set -euo pipefail

deployment_root="${DEPLOYMENT_ROOT:-/opt/1122/marketing}"
release_root="$deployment_root/agent/app"
marker="$deployment_root/config/previous-release"
[[ -s "$marker" ]] || { echo "No previous release marker"; exit 1; }
cd "$release_root"
target="$(tr -d '[:space:]' < "$marker")"
git cat-file -e "${target}^{commit}" 2>/dev/null || { echo "Previous release is unavailable"; exit 1; }
[[ -z "$(git status --porcelain)" ]] || { echo "Refusing rollback: deployment checkout has local changes"; exit 1; }
current="$(git rev-parse HEAD)"
git switch --detach "$target"
printf '%s\n' "$current" > "$marker"
./scripts/prod-up.sh --check
./scripts/prod-up.sh
