# Backup and restore

`scripts/backup.sh` creates timestamped PostgreSQL custom dumps, a metadata/source archive, and SHA-256 checksums. Default retention is 14 days; generated derivatives are optional. Secrets are excluded and require a separate encrypted secret-manager backup. Copy backups off-host: an on-disk backup alone does not protect against VPS loss.

Verify with `sha256sum -c SHA256SUMS`. Restore only during a maintenance window using `scripts/restore.sh BACKUP_DIRECTORY`. The restore cleans and replaces both databases; it intentionally preserves existing media files when extracting. A production restore test must use isolated databases or an isolated Compose project and must record row counts and application readiness.
