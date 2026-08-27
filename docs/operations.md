# Operations

## Deployment units

The Compose project runs separate marketing and Postiz databases. Postiz also owns its Redis and uploads volume. The marketing agent and Postiz share Temporal infrastructure but do not share tables or credentials.

The Postiz image and FFmpeg toolchain are version-pinned. Upgrade either deliberately, rebuild, then run unit, integration, E2E, media, and dry-run submission tests before enabling live submission.

## Safe production sequence

1. Configure `POSTIZ_ADMIN_PASSWORD` and `MARKETING_ADMIN_INITIAL_PASSWORD` only in untracked `.env`, then run `./scripts/setup.sh` with submission disabled. Setup creates or verifies both administrator accounts without printing their credentials. Run `pnpm config:check` after setup.
2. Review the imported approved brand assets and validate an image export.
3. Connect social accounts in Postiz and run `pnpm postiz:test`.
4. Review dry-run content packages and media derivatives.
5. Sign in to Marketing Intelligence and replace the temporary password. Confirm the intended approval mode, `ADMIN_API_TOKEN` is set for legacy automation only, registration is disabled, and Postiz/API ports are restricted by the deployment network or reverse proxy. Start with `APPROVAL_MODE=MANUAL`; controlled autonomy requires `APPROVAL_MODE=AUTO_SAFE`, `AUTO_PUBLISH_ENABLED=true`, and all automated gates to pass.
6. Set `NODE_ENV=production`, `AUTH_COOKIE_SECURE=true`, `POSTIZ_DISABLE_REGISTRATION=true`, remove the local-only `POSTIZ_NOT_SECURED=true` setting, use HTTPS URLs, and run `pnpm config:check:prod`.
7. Set `POSTIZ_SUBMISSION_ENABLED=true` only after approval, then recreate the API/orchestrator containers.

### Traefik production startup

Point the `A`/`AAAA` records for `marketing.1122.academy` and `postiz.1122.academy` to the production host, and allow inbound TCP ports 80 and 443. In `.env`, set `TRAEFIK_ACME_EMAIL` and the production values described in step 6, including these exact public URLs:

```dotenv
NODE_ENV=production
APPROVAL_MODE=MANUAL
AUTH_COOKIE_SECURE=true
POSTIZ_DISABLE_REGISTRATION=true
POSTIZ_NOT_SECURED=
POSTIZ_MAIN_URL=https://postiz.1122.academy
POSTIZ_URL=https://postiz.1122.academy/api/public/v1
ADMIN_ALLOWED_ORIGINS=https://marketing.1122.academy
TRAEFIK_ACME_EMAIL=operations@1122.academy
```

Then build, migrate, seed idempotently, start the stack, and reconcile Temporal schedules:

```bash
./scripts/prod-up.sh --check
./scripts/prod-up.sh
```

The production override exposes only Traefik on the host. Traefik redirects HTTP to HTTPS and obtains/renews Let's Encrypt certificates using the HTTP-01 challenge. Marketing API paths (`/api`, `/health`, and `/workforce/v1`) and the admin frontend share `marketing.1122.academy`; Postiz is routed separately at `postiz.1122.academy`. PostgreSQL, Temporal, MinIO, and application ports remain internal to the Compose network.

Social provider credentials belong only in untracked `.env` and the Postiz container. Never put secrets in context, skills, brand files, logs, generated packages, or Git.

Postiz exposes two Instagram connection paths. **Instagram (Facebook Business)** uses `FACEBOOK_APP_ID` / `FACEBOOK_APP_SECRET` and the Facebook Login permission family. **Instagram (Standalone)** uses `INSTAGRAM_APP_ID` / `INSTAGRAM_APP_SECRET` from Meta's Instagram API setup and the `instagram_business_*` permission family. Do not mix credentials or permission families between these paths. After changing either pair, recreate the Postiz service before reconnecting the channel.

Setup validates and reuses local branded/runtime images before accessing a registry. Missing images use bounded pull/build retries. The pinned FFmpeg image also has a registry-API fallback that resumes partial downloads and verifies the registry SHA-256 plus the reported FFmpeg/FFprobe version before importing it.

## Health and degradation

- `/health` identifies the API.
- `/health/live` is the process liveness check.
- `/health/ready` checks the marketing database, local media storage, Temporal TCP connectivity, and Postiz connectivity.

A database or storage failure makes readiness fail. Temporal or Postiz failure reports a degraded service; research and local media work can continue. Retryable Postiz failures remain `POSTIZ_PENDING` and the five-minute Temporal schedule retries the same idempotency record.

Before enabling live submission, use the per-content publication-readiness check. It verifies the
latest editorial decision and quality thresholds, runtime media access, the Postiz public API, and a
unique enabled integration for every target platform. The submission endpoint refuses dry-run mode,
missing or ambiguous integrations, stale schedules, or inaccessible media. On-demand requests use a
content-specific Temporal workflow so they cannot consume another pending draft accidentally.

Schedule defaults can be overridden with `MARKETING_SCHEDULE_<NAME>_CRON`; a matching
`MARKETING_SCHEDULE_<NAME>_ENABLED=false` declaratively pauses the schedule when schedules are
reconciled. Keep `APPROVAL_MODE=MANUAL` unless controlled autonomy has been explicitly enabled. For live `AUTO_SAFE`, keep `AUTO_PUBLISH_ENABLED=true` only while the production Postiz connection, intended target integrations, media storage, and automated gates are healthy. Setting it to `false` stops new automatic approvals/submissions without deleting prepared content or pausing research and planning.

Temporal UI and structured AgentRun/audit records provide initial observability. Prometheus, Grafana, Loki, and Sentry are optional later integrations.

Codex engine runs write JSONL event logs to `generated/ai-runs/<date>/`. The corresponding relative path is stored with content lineage and review/video metadata. Keep that directory on the persistent generated-data volume, restrict it like other internal marketing artifacts, and never copy Codex's cached authentication file into logs or tracked files. Check local authentication with `codex login status`; renew it with `codex login --device-auth`.

## AI Workforce integration

Set `WORKFORCE_INTEGRATION_TOKEN` to a random secret of at least 32 characters and share it only
with the AI Workforce API. The bearer-authenticated integration surface is intentionally separate
from the administrator API:

- `GET /workforce/v1/updates` returns bounded recent AgentRun and content status updates;
- `GET /workforce/v1/tasks` returns the predefined marketing task catalog;
- `POST /workforce/v1/tasks` accepts a catalog task ID, an optional allowed reference, and a bounded
  idempotency key, then starts the mapped Temporal workflow.

The endpoint never accepts arbitrary workflow names, shell commands, prompts, or URLs. Keep it on
the private service network or behind HTTPS. Use the same token as
`DIGITAL_MARKETING_AGENT_TOKEN` in `1122-ai-workforce-engine`; configure that engine's
`DIGITAL_MARKETING_AGENT_URL` with this API's origin.

## Backups

Run:

```bash
pnpm backup
```

This creates separate custom-format dumps for the marketing and Postiz databases plus an archive of original media, brand, context, and campaigns. Set `BACKUP_ROOT` to a dedicated mounted backup directory. Set `BACKUP_GENERATED_MEDIA=true` only when generated derivatives also require retention. The script intentionally excludes `.env`; back up secrets using the deployment secret manager.

Test restores regularly into isolated databases. Restore source media before resuming video workflows so stored checksums and paths remain valid.

## Brand readiness

The repository uses the palette and type system from `../1122-profile/1122-site` and the canonical logo already shared by the 1122 Discord, application, and virtual-campus projects. `brand/logos/primary.png` is retained unchanged and its checksum is documented in `brand/BRAND.md`.

Postiz branding is isolated in `docker/postiz/`. The derivative image replaces public logo/favicon assets and appends an exact-variable dark theme to the upstream compiled styles. Both of Postiz's mode classes resolve to the 1122 dark treatment. Social-network preview colors remain untouched so previews continue to represent their target platforms.

## Postiz upgrades

Keep all visual changes in the local overlay. To upgrade:

1. Read upstream release notes and security advisories.
2. Change `POSTIZ_UPSTREAM_IMAGE` to an explicit release tag and update the branded image tag.
3. Back up Postiz first.
4. Run `pnpm postiz:build`; the build fails if upstream's compiled CSS location changes.
5. Recreate Postiz and verify `/logo.svg`, `/favicon.png`, and a loaded CSS chunk before running `pnpm postiz:test`.
6. Run Postiz client integration tests and a dry-run scheduled post before live use.

Any deeper Postiz modification requires a documented patch set, an upstream tracking branch, upgrade tests, and AGPL review.
