#!/usr/bin/env bash
set -euo pipefail

compose=(docker compose -f docker-compose.yml -f docker-compose.prod.yml)
failed=0
while IFS=$'\t' read -r service state health; do
  [[ -n "$service" ]] || continue
  printf '%-28s %-12s %s\n' "$service" "$state" "${health:-no-healthcheck}"
  [[ "$state" == "running" ]] || failed=1
  [[ -z "$health" || "$health" == "healthy" ]] || failed=1
done < <("${compose[@]}" --profile app ps --format '{{.Service}}\t{{.State}}\t{{.Health}}')

curl -fsS --max-time 10 https://marketing.1122.academy/health/live >/dev/null || failed=1
curl -fsS --max-time 10 https://postiz.1122.academy/ >/dev/null || failed=1
disk_used="$(df --output=pcent / | tail -n 1 | tr -dc '0-9')"
if (( disk_used >= 85 )); then echo "WARNING: root disk is ${disk_used}% full"; failed=1; fi
exit "$failed"
