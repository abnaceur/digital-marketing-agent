#!/usr/bin/env bash
set -euo pipefail

[[ $# -eq 1 ]] || { echo "Usage: $0 BACKUP_DIRECTORY"; exit 2; }
backup_directory="$(realpath "$1")"
[[ -f "$backup_directory/marketing-agent.pgdump" ]] || { echo "Marketing dump missing"; exit 1; }
[[ -f "$backup_directory/postiz.pgdump" ]] || { echo "Postiz dump missing"; exit 1; }

compose=(docker compose -f docker-compose.yml -f docker-compose.prod.yml)
"${compose[@]}" exec -T marketing-postgres pg_restore --clean --if-exists --no-owner --no-privileges -U marketing -d marketing_agent < "$backup_directory/marketing-agent.pgdump"
"${compose[@]}" exec -T postiz-postgres pg_restore --clean --if-exists --no-owner --no-privileges -U postiz-user -d postiz-db-local < "$backup_directory/postiz.pgdump"
if [[ -f "$backup_directory/marketing-files.tar.gz" ]]; then
  tar -xzf "$backup_directory/marketing-files.tar.gz" --keep-old-files
fi
if [[ -f "$backup_directory/incoming-media.tar.gz" ]]; then
  media_root="${MEDIA_ROOT:-./materials}"
  tar -C "$media_root" -xzf "$backup_directory/incoming-media.tar.gz" --keep-old-files
fi
echo "Restore completed from $backup_directory"
