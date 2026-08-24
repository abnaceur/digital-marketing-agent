# Postiz

Postiz uses the pinned upstream `ghcr.io/gitroomhq/postiz-app:v2.22.1` through the local `1122/postiz:v2.22.1-1122` branding overlay. Its PostgreSQL, Redis AOF, config, and uploads are persistent volumes. Postiz is reachable only through `https://postiz.1122.academy`; registration is disabled after bootstrap.

OAuth credentials stay in the untracked production environment and are consumed only by Postiz. The marketing agent uses the Postiz public API; it never writes to Postiz tables or implements provider OAuth. Upgrades require backup, release/security review, rebuilding, integration tests, and a dry-run publication.
