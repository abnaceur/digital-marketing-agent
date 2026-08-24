# Production deployment

The deployment root is `/opt/1122/marketing`; the runtime Git checkout is `/opt/1122/marketing/agent/app`. The separate `/opt/1122/marketing/codex` workspace has source and tooling but no production environment link. Runtime media and generated data live outside Git. Create `.env.production` with mode `0600`, link it only into the runtime checkout as `.env`, and validate with `./scripts/prod-up.sh --check` before startup.

Required sequence: verify DNS; populate secrets; keep `APPROVAL_MODE=MANUAL` and `POSTIZ_SUBMISSION_ENABLED=false`; run `scripts/deploy.sh`; create the Postiz administrator and API key; configure OAuth in Postiz; run readiness and persistence tests; only then enable approved submission. `scripts/update.sh` records the previous Git revision and accepts only fast-forward updates. `scripts/rollback.sh` returns to that recorded revision; database schema rollback requires a separately reviewed migration plan.

Production image tags are explicit in Compose. Builds must be performed on the server or pushed to an authenticated registry with immutable tags.
