# Troubleshooting

Start with `scripts/status.sh`, `scripts/health-check.sh`, `docker compose ... logs --since 15m SERVICE`, disk space, and DNS. For certificate failures, confirm both A records, inbound 80/443, ACME email, and the Traefik ACME log. For readiness failures, check database health, Temporal TCP, media permissions, then Postiz.

For publishing failures, preserve the content ID and idempotency key, inspect the Postiz response and integration selection, and leave the item `POSTIZ_PENDING` or `RETRY_PENDING`. Never create a new publication merely to bypass a failed retry. For media failures, retain the original and metadata, quarantine only derivatives, and retry the same job ID within its configured limit.
