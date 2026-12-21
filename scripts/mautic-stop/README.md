# Apply → Mautic automatic stop

Approved in the conversation on 2026-09-07. This integration stops the seven shared re-engagement emails in campaigns 1, 2, and 3. It never publishes campaigns or sends messages.

## How it works

1. A systemd worker reads active membership in all three Mautic campaigns via the existing API authentication helper.
2. It matches the contact's normalized email to exactly one Apply applicant. A stored `apply_applicant_id` must agree; ambiguous identities are skipped rather than guessed.
3. Over authenticated SSH, it reads committed activity inside the running Apply container, in a read-only MySQL transaction. Qualifying activity is a new GameOne/GameTwo session, game command/action, or applicant-driven onboarding transition. Admin/system transitions and activity before the earliest current campaign enrollment are excluded. Logins and email link clicks are not signals. Existing applicants' fresh activity counts; an old application record alone does not.
4. A detected stop request is committed to local SQLite before any Mautic writes. The worker sets `apply_started_at` and `apply_applicant_id`, then removes the contact from all three campaigns using the public API. Native campaign removal cancels scheduled campaign-event logs. Automatic re-entry is prevented by Mautic's manual-removal membership flag. Static audience segments are preserved.
5. Every campaign email has a `lead.field_value` guard requiring `apply_started_at` to be empty. This also prevents email if a stopped contact is manually enrolled elsewhere in the shared sequence. A stopped contact discovered in active membership is removed again.
6. The `ApplyStopBundle` plugin checks these seven email IDs again at Symfony Mailer's MessageEvent, both when queued and when delivered. It reads the latest stop timestamp rather than trusting serialized contact data. A stopped recipient is rejected before transport; mixed batches retain other recipients. Database lookup errors fail delivery for retry rather than allowing a protected email through.

The worker sleeps 10 seconds between cycles. Expected ordinary latency is about 10–20 seconds; large audiences, network/API failures, and retries can extend it. This is polling committed application data, not a newly added application webhook. A message already handed to the external mail provider cannot be recalled. Activity during the detection interval can race with a send. Apply itself was not modified or restarted.

## Files and operations

- Source: this directory.
- Installed worker and existing API helper: `/opt/1122-mautic-stop/`.
- State, backups, and smoke-test evidence: `/var/lib/1122-mautic-stop/` (root-only).
- Service: `/etc/systemd/system/1122-mautic-stop.service`.
- Plugin source mounted read-only into Mautic web, cron, and mail-worker containers: `/opt/1122-mautic/plugins/ApplyStopBundle/`.
- Persistent mount is declared in `/opt/1122-mautic/compose.yml`.
- SSH uses the existing root key and pinned known-host entry for `187.77.100.6`.
- Database credentials stay inside the Apply or Mautic container. OAuth authentication reuses the existing helper; no new OAuth/refresh implementation, public endpoint, or application credential was added.
- Logs contain operational counts and Mautic contact IDs, never email addresses, applicant profiles, tokens, credentials, or response bodies.

```sh
systemctl status 1122-mautic-stop
journalctl -u 1122-mautic-stop -n 30 --no-pager
python3 /opt/1122-mautic-stop/status.py
```

Failed deliveries stay pending with bounded exponential backoff (up to five minutes). Recorded stop requests survive restarts. Apply/API read failures are logged and retried. The worker processes saved stops before attempting a new Apply read. Health reports include pending/failed requests and the last successful cycle; investigate stale health or growing pending counts before launch.

## Validation

- Eight Python tests: new activity, no activity, duplicate signals, partial API failure, retry persistence, Apply downtime, manual re-entry, timezone handling, and absence of send/publication calls (some tests cover multiple cases).
- MySQL temporary fixtures inside the actual Apply container: old activity and admin edits ignored; game resumption and applicant-driven profile progress detected; ambiguous/mismatched identities rejected. Temporary tables are connection-local; real application records are untouched.
- Isolated Mautic smoke test: test contact 5 (`mautic-stop-test@example.invalid`) is DNC, removed from all three campaigns, and retained solely as an audit fixture. The test verified timestamp persistence, all three removals, and removal after explicit re-entry. The activity signal is synthetic for this membership test; the database source is tested separately.
- Delivery-guard test uses actual Mautic/Symfony message classes and temporary database fixtures. It verifies rejection before queueing and after serialization, mixed-recipient preservation, and unaffected unrelated emails. No mail transport is invoked.
- Campaign API readback verifies 7 guards plus 7 email actions per campaign. Delays moved to the guards; cumulative timing remains Days 0, 2, 4, 7, 10, 13, 16. All campaigns and emails remain unpublished.

## Rollback

Stop the worker with `systemctl disable --now 1122-mautic-stop`. Do not delete its state: pending stops must be retained. Leaving stop fields, guards, and the delivery plugin installed preserves already-recorded suppression.

For a full rollback, first keep all campaigns unpublished. Restore campaign event graphs from the `campaign-*-before-guards.json` snapshots using the Mautic API (PUT is needed to delete the added guard nodes). Remove the plugin bind mount from compose, recreate Mautic web/cron/worker, and rebuild plugin/cache registration. Preserve recorded stop fields and audit data unless a separate decision authorizes clearing them.

## Launch remains separate

Audience eligibility/consent validation, recipient import, inbox delivery validation, and campaign publication remain separate from this integration. No production applicants were enrolled and no emails were sent while installing it.

## Extension: Wants You campaign, 13 September 2026

The user authorized a new three-email campaign and immediate launch to 200 unused contacts. Campaign 4 uses email IDs 9, 10, and 11 on Days 0, 3, and 7. The installed worker now checks and removes membership in campaigns 1–4. The delivery listener protects IDs 1–7 and 9–11; QA email 8 is excluded. Each new email has the same application-stop field guard. The existing stop state is preserved.

The worker and listener source were updated, all eight worker tests passed with four campaigns, and actual Symfony delivery tests passed for the three new emails before queueing and after serialization. Installed files match the repository source. The stop service restarted and queue consumers restarted gracefully through `messenger:stop-workers`; healthy cycles were verified after enrollment.

The previous sections describe the original September 7 installation state. Campaigns 1–4 are now live. Launch lineage and review: `campaigns/2026-09-13-mautic-wants-you.json`. Private selection, template previews, deployment backups and live readbacks: `/root/1122-mautic-drafts/three-email-2026-09-13/`.

## Extension: Projects First campaign, 14 September 2026

User authorized the remaining 184 eligible unused contacts to start with Learning through projects immediately. Campaign 5 reuses unchanged email IDs 3–7 on Days 0, 3, 6, 9, 12. The worker now monitors and removes contacts across campaigns 1–5; existing delivery protection already covers these email IDs. All eight worker tests passed and the installed worker was restarted. Launch and validation: `campaigns/2026-09-14-mautic-projects-first.json`.


## Extension: Applicant invitation campaign, 15 September 2026

Campaign 6 and email IDs 12–16 now use the existing Apply stop integration. The running worker monitors campaigns 1–6; the delivery listener protects the five new emails in addition to the earlier sequences. Real committed application activity sets the stop field and removes membership; a click alone is not an application-start signal. Existing polling latency and in-flight delivery limitations still apply.

Nine worker tests pass, including a contact belonging only to campaign 6. Native Symfony delivery tests reject all five new email IDs before queueing and after serialization and preserve unrelated recipients. The existing DNC audit fixture (contact 5) was briefly added only to unpublished campaign 6 and removed through the real worker delivery function; active membership is zero afterward. No messages were sent by these tests.

Repository and installed worker/listener files match. The stop service was restarted, mail consumers were signalled to reload gracefully, and Apache reloaded. Health verified with zero pending or retrying stops. Backups and validation: `/var/lib/1122-mautic-stop/applicant-invitation-20260915/`.

Campaign 6 and emails 12–16 remain unpublished. Reply monitoring still has no configured folder. The CSV is not imported/enrolled; consent/provenance verification and a contact-based end-to-end campaign test remain before activation. Missing legal/footer values were omitted at the user's explicit request; do not restore placeholders.


## Reply monitoring: 15 September 2026

Mautic now monitors the general hello@1122.academy INBOX for replies using the existing five-minute `mautic:email:fetch` cron. Read-only IMAP authentication was verified before configuration. Native `EmailBundle_replies` cursor starts at UID 10, excluding existing messages. The existing listener adds a late pre-fetch handler that preserves native UID criteria and keeps inbox messages unread; bounce processing still uses INBOX.Mautic-Bounces with its original seen handling. `test-reply-monitoring.php` verifies these behaviours; the existing delivery test still passes.

Native reply detection requires the tracking marker in the quoted HTML and a matching sender. Replies without that marker can require manual suppression. Configuration and fetch verification do not replace a real-contact reply/stop test. Campaign 6 and its emails remain unpublished. No outbound email was sent for this configuration change.

Credential-bearing configuration backup remains inside the private existing Mautic config volume, outside the web root. Nonsecret configuration/verification scripts are in `/var/lib/1122-mautic-stop/reply-monitoring-20260915/`. Source and installed listener match; web, cron and mail-worker caches were refreshed and consumers reloaded gracefully.


## French invitation and daily intake: 15 September 2026

Campaign 7 (French) uses email IDs 17–21; campaign 6 retains English IDs 12–16. The Apply worker now covers campaigns 1–7, and the queue listener protects all ten invitation emails. Ten worker tests and native delivery/unread-preservation tests pass. The French campaign uses the same guarded sequence and reply-removal paths as English.

The persistent `/opt/1122-mautic/cron/mautic` excludes campaigns 6 and 7 from the frequent global membership rebuild. At 08:05 UTC daily, separate native Mautic rebuild commands use both `--batch-limit=100` and `--max-contacts=100` for each campaign. The regular campaign trigger still runs every 15 minutes. These jobs skip unpublished campaigns. Do not manually rebuild either campaign without the cap or remove its exclusions: doing so would bypass the intended daily intake. The cap controls new entrants/first emails; follow-up emails are additional and occur on each contact's Days 3, 7, 12 and 18. No separate publication scheduler was introduced.

The French/English audiences are distinct static CSV groups (France + Belgium / all other countries); active source segments do not publish their campaigns. Both campaigns and all ten email templates remain unpublished pending review.

The base Mautic 7.2 image was missing Symfony DomCrawler and CssSelector, causing the email-link validator to fail when saving new emails. The plugin's `runtime/composer.json` and lockfile install the missing official components and their dependencies in the persistent plugin mount. Restore with `composer install --working-dir=runtime --no-dev --no-scripts --no-plugins` when reinstalling this plugin. The plugin loads that autoloader only if DomCrawler is absent. No existing core dependencies were upgraded. The dependency versions are locked; Composer reported no security advisories at installation. See https://symfony.com/doc/current/components/dom_crawler.html and https://symfony.com/doc/6.4/components/css_selector.html for the dependency usage.


The 5,450-contact import exposed unstable default contact ordering during paginated worker reads. The worker now requests `orderBy=id&orderByDir=ASC`; this avoids skipped/duplicated pages during contact updates and finds old active members without traversing all new prospects. An eleventh regression test verifies the sort parameters. Installed worker health recovered; zero pending/retrying stops. Both source segments have the verified final counts (FR 2,509 / EN 2,941) while both campaigns remain unpublished with zero active members. Final lineage and verification: `campaigns/2026-09-15-applicant-invitation-bilingual.json`.


## Bilingual launch: 15 September 2026

The user explicitly confirmed launch after reviewing the inactive setup. Campaigns 6/7 and email IDs 12–21 are now published. Exactly 100 contacts per campaign were admitted and their first email actions triggered at approximately 16:24 UTC. No follow-up emails were triggered at launch. The frequent global rebuild exclusions remain in place; the next 100-per-campaign intake is 08:05 UTC on 16 September. Native no-reply paths become eligible after their specified delays; no scheduled log rows are expected before those inactivity windows become eligible. Queue drainage and zero recorded first-email failures were observed; inbox placement is not asserted. The Apply stop service is healthy. Current launch evidence: `/root/1122-mautic-drafts/applicant-invitation-bilingual-2026-09-15/launch/`.

## Campaign 8 launch: 17 September 2026

Campaign 8 and email IDs 22–24 are protected by the Apply worker and the pre-delivery listener. Twelve worker tests and the native queued/non-queued delivery test pass. The installed worker covers campaigns 1–8; the listener protects IDs 22–24 in addition to earlier sequences.

The source contained 15,766 unique rows with `email_stop=false`. Mautic persisted 11,317 addresses; 4,449 were rejected by its email validator. Existing email DNC/bounce/unsubscribe records and prior Mautic sends were excluded, leaving 10,885 eligible static-segment contacts. Campaign 8 and its emails were published after explicit user authorization. Exactly 200 contacts entered the first cohort at 10:26 UTC and only email 22 triggered; emails 23 and 24 remained at zero sends.

Campaign 8 is excluded from the frequent global membership rebuild. Its dedicated native intake admits at most 200 new contacts every six hours at 04:24, 10:24, 16:24, and 22:24 UTC. Each contact's Day 0, Day 3, and Day 7 sequence remains relative to that contact's own admission time. Launch evidence: `/root/1122-mautic-drafts/new-prospect-sequence-2026-09-17/`.

## Applicant game follow-up: 22 September 2026

Campaign 9 and email IDs 25–27 follow applicants who have spent two days on an unpassed Game One or Game Two. The separate `1122-applicant-followup` service reads Apply over the existing authenticated SSH path, creates or updates the corresponding Mautic contact, and adds it to campaign 9 once per applicant and normalized email. Passing the game that caused enrollment sets `apply_followup_passed_at` and removes the contact. Campaign guards and the delivery listener protect all three messages. The cadence is application-relative Days 2, 4, and 7. Campaign restart is disabled.

The initial run found 19 candidates. Mautic accepted and enrolled 18, whose Day 2 email was triggered once; one address was rejected by native Mautic validation and recorded terminally without retry spam. Source, tests, review, and lineage: `campaigns/2026-09-22-applicant-game-followup.json` and `scripts/applicant-followup/`.

## Second-batch draft: 29 September 2026

Campaign 10 and email IDs 29–31 have been added to application-stop protection. Thirteen worker tests and the native pre-queue/post-serialization delivery test pass. The existing campaigns retain their publication states. Campaign 10 and all three emails are unpublished; the campaign has zero members. Its populated source segment 14 is published because Mautic membership APIs require publication and prevent unpublishing a campaign source. Segment publication does not launch the campaign.

Campaign 10 is excluded from both global membership rebuilding and global triggering. No dedicated intake or trigger job is installed. Explicit user launch confirmation and clarification of whether 111 per five hours means new contacts or total emails are still required. Final setup and audit: `campaigns/2026-09-29-second-batch-draft.json` and `research/2026-09-29-second-batch-campaign-analysis.json`.

Application polling can take several minutes at the current audience size. Final review previews were sent synchronously through the configured Mautic transport; verify the existing email queue consumer backlog before enabling this campaign. Original content and source CSV are retained; private evidence is `/var/lib/1122-mautic-email-templates/second-batch-20260929/`.

## Second-batch launch: 29 September 2026

The user explicitly approved Campaign 10 and confirmed 111 **new contacts** every five hours, with follow-ups additional. Campaign 10 and email IDs 29–31 are now published. The first 111 contacts entered at 06:45 UTC; 111 Day 0 send records and zero duplicate recipients were verified. Day 3/7 sends remain zero at launch.

The campaign stays excluded from global membership rebuilding. A native Mautic intake runs at minute 45 when the UTC epoch hour modulo 5 is 1, keeping true five-hour intervals across midnight. Next intakes: September 29 at 11:45, 16:45 and 21:45 UTC; September 30 at 02:45 and 07:45 UTC. Regular native campaign triggering now includes Campaign 10, preserving contact-relative follow-ups. No custom scheduler or direct campaign-email sends were added.

The refreshed audience audit retained all 3,990 segment contacts. Application-stop health was current at launch, with no pending or retrying stops. Native mail queue drainage was observed; recorded sends include queued mail and do not assert inbox placement. Launch evidence: `/var/lib/1122-mautic-email-templates/second-batch-20260929/launch/`. The earlier draft section is historical.
