#!/usr/bin/env bash
set -euo pipefail

deployment_root="${DEPLOYMENT_ROOT:-/opt/1122/marketing}"
release_root="$deployment_root/agent/app"
cd "$release_root"
[[ -z "$(git status --porcelain)" ]] || { echo "Refusing update: deployment checkout has local changes"; exit 1; }
previous="$(git rev-parse HEAD)"
git fetch --prune origin
git merge --ff-only '@{u}'
printf '%s\n' "$previous" > "$deployment_root/config/previous-release"
./scripts/prod-up.sh --check
./scripts/prod-up.sh
