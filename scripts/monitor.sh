#!/usr/bin/env bash
set -euo pipefail

threshold="${DISK_WARNING_PERCENT:-80}"
used="$(df --output=pcent / | tail -n 1 | tr -dc '0-9')"
if (( used >= threshold )); then
  logger -p daemon.warning -t 1122-marketing "root disk usage is ${used}% (threshold ${threshold}%)"
  echo "WARNING disk=${used}%"
fi
docker ps --filter health=unhealthy --format '{{.Names}} unhealthy' | while read -r line; do
  [[ -z "$line" ]] || logger -p daemon.warning -t 1122-marketing "$line"
done
