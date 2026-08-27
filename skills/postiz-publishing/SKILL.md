---
name: postiz-publishing
description: Upload media and submit approved content variants through the internal Postiz client with idempotency, integration mapping, schedule data, persistence, and failure recovery. Use only after approval when sending drafts or scheduled posts, testing Postiz connectivity, or synchronizing Postiz publication state.
---

# Postiz publishing

1. Require an approved content variant and complete content package. In `MANUAL` mode require recorded human approval. In `AUTO_SAFE`, permit only low-risk content after every automated gate passes and the independent autonomy kill switch is enabled.
2. Refuse high-risk auto-submission and refuse live requests when `POSTIZ_SUBMISSION_ENABLED` is not `true`.
3. Resolve configured Postiz integrations through the public API. Never access Postiz tables or social credentials.
4. Create and persist an idempotency key before uploading. Reuse the same key and media records on retry.
5. Upload media, map provider-specific settings, submit or schedule through `packages/postiz-client`, then persist Postiz post and integration IDs.
6. On retryable outage, set `POSTIZ_PENDING`, retain the request snapshot, and retry without regeneration or duplication.
7. Treat Postiz as source of truth for schedule, publication status, external IDs, errors, and basic metrics.
