# Current workspace capability map and implementation plan

Assessment date: 2026-09-03, Asia/Dubai. This is an implementation baseline, not a substitute for inspecting live state on each invocation.

## A. Current capability map

The existing Marketing Intelligence application already provides:

- dashboard counts for today's ideas, review queue, approved work, submissions/publications, failures, and new videos
- Today plans with campaign, content slots, review/publication status, and retryable generation failures
- Research, Trends, Ideas, Content Review, Video Library, Video Inbox, Campaigns, Marketing Memory, Performance Insights, Agent Runs, Settings, and Live Posting views
- durable content lineage, claims and sources, revisions, reviews, media hashes, variants, schedules, Postiz publications, raw/normalized social metrics, insights, Agent Runs, and audit logs
- quality-first daily content planning with `SKIPPED_QUALITY_THRESHOLD`
- active-campaign candidate selection and configurable cadence
- manual and controlled `AUTO_SAFE` approval gates
- idempotent Postiz submission and `POSTIZ_PENDING` recovery through `packages/postiz-client`
- Temporal schedules for research, daily plan, content generation, editorial review, metrics sync, performance learning, media processing, and Postiz retry
- a bounded Workforce API exposing recent run/content updates and eight predefined executable workflows

Observed live baseline on the assessment date:

- approval mode was `MANUAL`; daily content target was 3; Instagram was the configured standard and video channel
- the 2026-09-03 daily plan contained three `IDEA` items and no campaign association
- the only database campaign was marked `ACTIVE` but its dates ended on 2026-08-20, so status and date disagreed
- one recent Instagram publication was `PUBLISHED`; several Postiz publication records remained `PENDING` without schedule timestamps
- recent research files were not persisted under `research/daily` or `research/trends`, although database-backed daily planning and Agent Runs were active
- no durable outreach, SEO, Apply-funnel, referral, community, experiment, general execution-task, reminder, or end-of-day review model existed

Always re-query before using these values operationally.

## B. Gap analysis

The execution contract is only partially supported. Material gaps are:

1. no unified execution task with priority, owner, due date, disposition, blocker, outcome, and lineage
2. no durable creator, community, journalist/publication, public-participation, or follow-up history
3. no website-to-Apply funnel events for Apply visits, Game 1, Maze, completed applications, qualification, or source attribution
4. no referral-link/share/conversion records
5. no SEO query, indexing, page-audit, backlink, mention, or profile-presence snapshots
6. no experiment entity connecting hypothesis, variants, metric, result, and decision
7. campaign fields/statuses are narrower than the contract and can become inconsistent with campaign dates
8. content statuses and metadata do not cover all requested editorial and post-publication semantics directly
9. no persisted daily execution brief, end-of-day reconciliation, weekly review, Build Log, or proactive alert record
10. existing performance views primarily measure social attention and clicks, not qualified acquisition or completed applications
11. current daily strategy target is three content ideas, while the execution contract calls for one primary short-form asset plus non-content work; those concepts should not be conflated
12. a skill cannot wake independently; real reminders require persisted due dates and a scheduled notifier or an external workforce scheduler

## C. Reuse plan

Reuse these components:

- Marketing Intelligence as the sole operational UI
- `Campaign`, `DailyPlan`, `DailyPlanSlot`, `Content`, `ContentVariant`, `PostizPublication`, `MetricSnapshot`, `MarketingInsight`, `AgentRun`, and `AuditLog`
- the existing approval service, quality scores, editorial review, media SHA-256 lineage, and Postiz retry behavior
- the existing strategy, research, copywriting, editorial-review, fact-checking, media, performance-learning, and postiz-publishing skills
- Temporal for recurring orchestration and the Workforce API for bounded external execution
- the shared UTM builder, expanded rather than replaced

Do not put execution truth in asset folders, generated model logs, Postiz tables, or a parallel project-management database.

## D. Required changes

For full contract support, add execution planning/reconciliation, outreach/follow-up, acquisition-event ingestion, SEO/presence monitoring, referral measurement, experiments, alerts, and public Build Log preparation to the existing service. Extend the bounded Workforce task catalog only for reviewed deterministic workflows. Add idempotency and audit records to every external mutation.

Before these changes exist, the skill must report missing visibility and provide proposed tasks without claiming durable recording or reminders.

## E. Data model changes

Recommended additions, subject to schema review:

- `ExecutionTask`: category, title, priority, status, owner, dueAt, followUpAt, campaign/content/outreach references, blocker, outcome, disposition reason, timestamps
- `DailyExecutionReview`: date, objective, phase, summary, success condition, metrics snapshot, tomorrow priorities
- `OutreachContact` and `OutreachInteraction`: kind, identity, country, language, niche/audience/range, contact method, status, sent/replied/follow-up dates, result, attribution IDs
- `AcquisitionEvent` or aggregated `FunnelSnapshot`: event/stage, occurredAt, anonymous attribution, country/language, campaign/content/creator/community/referral references, qualification where legally and operationally appropriate
- `Referral`: code/link, source, clicks, Apply starts, completed applications; do not encode admission advantage
- `SeoSnapshot` and `PresenceAudit`: query/page/profile, engine/platform, position/status, URL, observedAt, evidence
- `Experiment`: hypothesis, variable, variants, metric, dates, status, result, decision
- `ExecutionAlert`: type, severity, evidence, recommendation, status, first/last observed

Prefer relations to existing campaigns/content/publications. Preserve histories; do not overwrite prior interactions or metric snapshots.

## F. UI changes

Extend existing views rather than adding a second application:

- Today: due/overdue tasks, content/outreach/follow-ups, blockers, approvals, acquisition metrics, end-of-day reconciliation
- Dashboard: full acquisition funnel, outreach, growth, referrals, best/worst acquisition channel, drop-off, active experiments and alerts
- Campaigns: contract metadata, full status model, KPI/result/next-action/blockers, distribution and attribution
- Marketing Memory: execution decisions and disposition history alongside content memory
- Performance Insights: business conversions and attribution alongside social metrics
- Agent Runs: execution/reminder/alert runs and their audited outcomes
- Settings: reviewed schedules, follow-up windows, alert thresholds, analytics/search integrations, and kill switches without exposing secrets

## G. Agent workflow

Daily: inspect -> reconcile yesterday -> determine phase/theme -> detect blockers/alerts -> rank P0–P3 -> assist/execute authorized tasks -> verify -> update real status -> create dated follow-ups -> monitor acquisition outcomes -> end-of-day review.

Weekly: aggregate funnel and attribution -> answer the ten acquisition questions -> assess campaign/channel/content/outreach/community/SEO -> evaluate experiments -> prepare honest Build Log -> recommend increase/maintain/change/stop -> seed next week's executable tasks.

## H. Automation opportunities

Safe candidates: daily brief generation, overdue queues, bounded reminders, UTM generation, analytics aggregation, duplicate-contact detection, due follow-up detection, publication/indexing checks, alert detection, repurposing suggestions, and weekly summaries.

Keep human judgment for creator/journalist relationships, sensitive community replies, major messages, applicant stories, partnerships, localization nuance, and any high-risk public statement.

## I. Approval boundaries

Research, analysis, drafts, internal plans, qualified prospect lists, status recommendations, and internal follow-up proposals may be prepared autonomously. Use existing approval policy for publishing. Require explicit approval for sensitive announcements, money, paid creators, partnerships, legal commitments, admission/accreditation/outcome claims, private applicant details, brand changes, and admission criteria.

## J. Implementation sequence

Ordered by business value:

1. ingest Apply-funnel events and extend UTM/source attribution
2. add `ExecutionTask` plus Today reconciliation, priorities, blockers, and dated follow-ups
3. add outreach contacts/interactions and duplicate-safe follow-up queues
4. reconcile campaign statuses/dates and extend campaign KPI/next-action fields
5. add referral measurement and Apply-feature delivery tracking
6. add weekly acquisition review, Build Log, and evidence-based alerts
7. add SEO/presence snapshots and indexing verification
8. add controlled experiments and decision history
9. expand Workforce/Temporal automation and notification delivery after task persistence is reliable
10. make cosmetic dashboard refinements last

Until steps 1–3 exist, the system can produce a truthful execution brief but cannot reliably answer which actions caused qualified applications or deliver durable follow-up reminders.
