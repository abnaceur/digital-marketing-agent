# Marketing agent

The durable states are `IDEA`, `RESEARCHED`, `DRAFT`, `MEDIA_GENERATED`, `READY_FOR_REVIEW`, `APPROVED`, `SCHEDULED`, and `PUBLISHED`, with `REJECTED`, `FAILED`, `RETRY_PENDING`, `POSTIZ_PENDING`, and `ARCHIVED` recovery outcomes. Transitions, source lineage, quality decisions, content/campaign IDs, schedule, result, and Postiz ID are persisted.

Production V0.1 is manual approval only. Human voice must be at least 85, originality at least 75, editorial at least 85, claims supported, and brand validation complete. Daily target and windows are configuration, not quotas; use `SKIPPED_QUALITY_THRESHOLD` when insufficient ideas pass.

Workspace folders beneath `/opt/1122/marketing/agent/workspace` are `research`, `ideas`, `drafts`, `approved`, `rejected`, `campaigns`, `reports`, `analytics`, `prompts`, and `brand-context`.
