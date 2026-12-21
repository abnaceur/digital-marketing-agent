# 1122 Digital Marketing Agent

A publishing workflow that keeps research, drafts and editorial approval together.

<p align="center">
  <img src="docs/portfolio/marketing.webp" width="552" alt="An orange megaphone with a floating blue heart and three sound rays.">
</p>

Trace a brief from source research to a draft, then follow the editor’s decision into scheduling. The draft keeps its supporting context so a reviewer can see why it was proposed.

The planning service owns research and editorial history. A self-hosted Postiz instance handles publishing through its public API. The [upstream notes](#postiz-upstream-and-license) cover attribution and licensing.

`TypeScript` · `Temporal` · `Postiz` · `PostgreSQL` · `FFmpeg`

[Quick start](#quick-start) · [Editorial workflow](#implemented-workflow)

## Project notes

The repository contains the 1122 marketing intelligence service and its self-hosted Postiz publishing subsystem. The boundary is deliberate:

```text
1122 context + research + strategy + content + media + editorial + memory
                                  ↓
                         Postiz public API
                                  ↓
                social OAuth + scheduling + publishing + metrics
```

The agent never writes to the Postiz database and never holds individual social-network tokens. Postiz remains an independently deployable service. Its local image adds only the 1122 logo, approved dark-theme tokens, and fonts on top of the pinned upstream release.

## Implemented workflow

- Durable Temporal schedules for research, planning, media ingestion/processing, editorial review, Postiz retry, metrics synchronization, and performance learning.
- RSS research normalization, source verification, trend scoring, quality-first daily plans, active campaigns, and authentic media matching.
- Device-authenticated Codex content variants with durable JSONL run logs, claim provenance, human-voice checks, local originality memory, independent fact checking, and editorial review.
- Immutable video/image inboxes with stable-copy detection, SHA-256 deduplication, FFprobe, timestamped transcription, complete-video analysis, clip scoring, FFmpeg derivatives, subtitles, and lineage.
- AI underlying-image generation followed by deterministic official typography/logo composition. Export remains blocked until approved brand values and logo files exist.
- Manual approval by default, controlled `AUTO_SAFE` approval for low-risk content, structured feedback, revisions, risk classification, audit logs, idempotent Postiz submission, offline recovery, and traceable content-package JSON.
- Raw and normalized Postiz metrics plus confidence/sample-aware learning that feeds bounded signals into later strategy.
- Internal admin pages for dashboard, today, research, trends, ideas, review, video inbox/library, campaigns, memory, insights, agent runs, settings, and Postiz deep links.

## Quick start

Requirements: Node 20+, Docker with Compose, FFmpeg/FFprobe, OpenSSL, Codex CLI, and pnpm 9 (the setup script can use the pinned npx fallback).

```bash
cp .env.example .env
# Set POSTIZ_ADMIN_PASSWORD and MARKETING_ADMIN_INITIAL_PASSWORD in the untracked .env file.
codex login --device-auth
./scripts/setup.sh
```

The script can also create `.env` and securely prompt for the missing administrator password when run interactively. It generates other untracked local secrets, reuses verified local images, retries transient registry failures, starts PostgreSQL, Temporal, MinIO, and pinned upstream Postiz, provisions and verifies the configured Postiz administrator, installs dependencies, deploys migrations, seeds settings, checks storage/Postiz, starts the application services, and installs Temporal schedules. It never prints credentials.

All model work runs through `codex exec --json` using the cached ChatGPT device login. That includes content, fact-checking, editorial review, video analysis, and underlying image generation through Codex's built-in image tool. Machine-readable event streams are retained under `generated/ai-runs/` and referenced from content revisions and audit/AgentRun metadata. The project has no direct OpenAI SDK dependency or API-key configuration.

Then:

1. Open Marketing Intelligence at `http://localhost:4101`, sign in with `MARKETING_ADMIN_EMAIL` and the initial password, then replace that password when prompted. Browser sessions use an HttpOnly cookie; the password and session token are never stored in browser storage.
2. Open Postiz at `http://localhost:4007` and sign in with the administrator configured in `.env`. Change any temporary bootstrap password immediately.
3. Set `POSTIZ_DISABLE_REGISTRATION=true`, recreate Postiz, configure provider OAuth apps, and connect the desired social accounts inside Postiz. For Meta's direct Instagram Login flow, set `INSTAGRAM_APP_ID` and `INSTAGRAM_APP_SECRET` from **Instagram > API setup**, then choose **Instagram (Standalone)** in Postiz; the Facebook-linked Instagram option uses the separate `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET` values.
4. Create a Postiz API key under Settings > Developers, put it in untracked `.env`, and run `pnpm postiz:test`.
5. Review the imported 1122 brand values and canonical logo in `brand/`. Override `BRAND_LOGO_PATH` only when the team approves a replacement asset.
6. Keep `POSTIZ_SUBMISSION_ENABLED=false` until dry-run output and review controls are verified. Use `APPROVAL_MODE=MANUAL` by default. Controlled autonomy requires `APPROVAL_MODE=AUTO_SAFE`, `AUTO_PUBLISH_ENABLED=true`, and every automated gate to pass; medium/high-risk content remains manual.

For video processing, place a timestamped transcript beside each source video as `<video-basename>.transcript.json`. The file must contain `language`, `text`, and ordered `segments` with `start`, `end`, `text`, and optional `speaker` fields. Codex CLI accepts image but not audio input, so the pipeline waits for this sidecar instead of using a direct transcription API.

The Content Review page can start a single on-demand post workflow. The requested post is generated
and then passes originality, media, fact, brand, and editorial gates before it enters `REVIEW`.
Reviewers can verify live Postiz/channel readiness, configure or clear a future schedule, approve,
and submit. Approval and submission remain separate audited actions; the combined action fails
closed unless every gate, media file, Postiz connection, and target integration is ready.

Temporal cron expressions are configurable with `MARKETING_SCHEDULE_<NAME>_CRON`. Set the matching
`MARKETING_SCHEDULE_<NAME>_ENABLED=false` to keep a schedule present but paused. For example,
`MARKETING_SCHEDULE_POSTIZ_RETRY_CRON=*/5 * * * *` controls approved-content submission retries.

Admin is at `http://localhost:4101`, the API at `http://localhost:4100`, Temporal UI at `http://localhost:8088` by default, and MinIO at `http://localhost:9001`. The admin UI authenticates with short-lived, revocable server sessions. `ADMIN_API_TOKEN` remains available only for compatible non-browser automation; do not expose it to the frontend.

## Media inboxes

Copy originals into:

```text
materials/videos/inbox/
materials/images/inbox/
```

The scanners require identical size and modification time across two scans and the configured stable interval. Originals are never edited. Video sidecars use the same basename, for example `founder-talk.mp4` plus `founder-talk.md`.

Generated artifacts are written beneath `generated/`; platform submission packages are in `generated/content-packages/<content-id>/`. Authentic source media is preferred when it supports an idea.

## Commands

```bash
pnpm dev
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm test:unit
pnpm test:integration
pnpm test:e2e
pnpm db:migrate
pnpm db:seed
pnpm research:daily
pnpm strategy:daily
pnpm videos:scan
pnpm videos:process
pnpm content:generate
pnpm postiz:build
pnpm postiz:test
pnpm postiz:sync
pnpm storage:test
pnpm codex:status
pnpm config:check
pnpm config:check:prod
pnpm marketing:daily
pnpm learning:daily
pnpm backup
```

See [operations](docs/operations.md) for deployment, recovery, health, security, and upgrade details. Project behavior is authoritative in `AGENTS.md`, `context/`, `brand/`, and `skills/`.

## Postiz upstream and license

Postiz is pinned to upstream `v2.22.1` in this deployment and should be upgraded intentionally after reviewing release notes and running integration tests. No Postiz source is copied into this repository. The branded image is an isolated asset/CSS overlay in `docker/postiz/`; the upstream application remains intact beneath it. Postiz is AGPL-3.0, so preserve its license obligations and obtain appropriate review before distribution or deeper modification.
