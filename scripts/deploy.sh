#!/usr/bin/env bash
set -euo pipefail

deployment_root="${DEPLOYMENT_ROOT:-/opt/1122/marketing}"
release_root="$deployment_root/agent/app"
[[ -d "$release_root/.git" ]] || { echo "Deployment checkout missing: $release_root"; exit 1; }
cd "$release_root"
exec ./scripts/prod-up.sh "$@"
