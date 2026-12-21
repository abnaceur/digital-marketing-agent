# Umami analytics

Umami runs at https://umami.1122.academy as the separate `1122-umami`
Compose project. It shares the existing Traefik public network and Let's Encrypt
resolver. HTTP redirects to HTTPS. PostgreSQL is on a private network, with data
in the `1122-umami_umami-db-data` Docker volume. Neither service publishes host ports.

The admin username is `abdeljalil@1122.academy`. Its password is set through the
Umami API and is not stored in this repository. The default account is replaced.

Runtime database and application secrets are in `/opt/1122/umami/.env` (mode 0600).
Keep this file outside Git and preserve the two-factor encryption key on upgrades.

From the repository root, deploy or check status with:

```sh
docker compose --env-file /opt/1122/umami/.env -f docker-compose.umami.yml up -d --wait
docker compose --env-file /opt/1122/umami/.env -f docker-compose.umami.yml ps
curl --fail https://umami.1122.academy/api/heartbeat
```

For a fresh database, initially set `UMAMI_PUBLIC_ENABLED=false` before the
deployment command. Replace the default admin credentials over the private
container network before redeploying with public routing enabled.

Before upgrades, back up PostgreSQL with `pg_dump` and securely back up the runtime
environment file. Do not run `down -v`, which deletes analytics data. The app image
is pinned to 3.3.1; review migrations before changing versions.

Add a website in Umami and install its generated tracking script on that website
to begin collecting traffic. Deploying this service alone does not add tracking
to existing websites.

References: [official Docker configuration](https://github.com/umami-software/umami/blob/v3.3.1/docker-compose.yml)
and [user management API](https://docs.umami.is/docs/api/users).
