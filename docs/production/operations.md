# Production operations

Use `scripts/status.sh` for container/resource state and `scripts/health-check.sh` for service, HTTPS, and disk checks. Docker rotates each container log at 10 MiB with five files. Application logs are structured and must never contain credentials.

The media queue starts with `MEDIA_WORKER_CONCURRENCY=1`. Place originals beneath `/opt/1122/marketing/media/incoming`; never edit them. Alert at 80% disk and fail health at 85%. Review unhealthy containers, failed Temporal workflows, `POSTIZ_PENDING` items, publication failures, and queue depth daily.

If Postiz is unavailable, retain the approved content and retry the same idempotency record. Do not regenerate content because delivery failed.
