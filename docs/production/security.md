# Production security

Only TCP 22, 80, and 443 are public. PostgreSQL, Redis, Temporal, MinIO, agent APIs, and Docker are not host-published in production. SSH uses keys; password login is disabled only after both root and the sudo administrator key paths are verified. Root key access remains available as emergency access until separately retired.

`.env.production` is mode 0600 and excluded from Git. Codex authentication is a dedicated runtime volume; the Codex workspace does not receive the production environment file. Rotate any secret suspected of appearing in output. TLS uses Traefik ACME HTTP-01 after DNS verification.
