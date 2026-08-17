#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_root"

backup_root="${BACKUP_ROOT:-./backups}"
case "$backup_root" in
  /|"$project_root") echo "BACKUP_ROOT must be a dedicated backup directory"; exit 1 ;;
esac

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
destination="${backup_root%/}/${timestamp}"
mkdir -p "$destination"

docker compose exec -T marketing-postgres pg_dump -U marketing -d marketing_agent -Fc > "$destination/marketing-agent.pgdump"
docker compose exec -T postiz-postgres pg_dump -U postiz-user -d postiz-db-local -Fc > "$destination/postiz.pgdump"
tar -czf "$destination/marketing-files.tar.gz" materials brand context campaigns

if [[ "${BACKUP_GENERATED_MEDIA:-false}" == "true" ]]; then
  tar -czf "$destination/generated-media.tar.gz" generated
fi

echo "Backup created: $destination"
echo "Secrets are intentionally excluded; back up .env through your secret manager."
