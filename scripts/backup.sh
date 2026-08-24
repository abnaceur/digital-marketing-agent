#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_root"

backup_root="${BACKUP_ROOT:-./backups}"
retention_days="${BACKUP_RETENTION_DAYS:-14}"
case "$backup_root" in
  /|"$project_root") echo "BACKUP_ROOT must be a dedicated backup directory"; exit 1 ;;
esac

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
destination="${backup_root%/}/${timestamp}"
mkdir -p "$destination"
media_root="${MEDIA_ROOT:-./materials}"

docker compose exec -T marketing-postgres pg_dump -U marketing -d marketing_agent -Fc > "$destination/marketing-agent.pgdump"
docker compose exec -T postiz-postgres pg_dump -U postiz-user -d postiz-db-local -Fc > "$destination/postiz.pgdump"
tar -czf "$destination/marketing-files.tar.gz" brand context campaigns
if [[ -d "$media_root/incoming" ]]; then
  tar -C "$media_root" -czf "$destination/incoming-media.tar.gz" incoming
fi

if [[ "${BACKUP_GENERATED_MEDIA:-false}" == "true" ]]; then
  generated_root="${GENERATED_ROOT:-./generated}"
  tar -C "$(dirname "$generated_root")" -czf "$destination/generated-media.tar.gz" "$(basename "$generated_root")"
fi

(cd "$destination" && sha256sum ./* > SHA256SUMS)
find "$backup_root" -mindepth 1 -maxdepth 1 -type d -mtime "+$retention_days" -print -exec rm -rf -- {} +

echo "Backup created: $destination"
echo "Secrets are intentionally excluded; back up .env through your secret manager."
