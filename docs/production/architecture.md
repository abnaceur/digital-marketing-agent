# Production architecture

Traefik is the only public container. It terminates TLS and routes the marketing administration/API and Postiz domains. Application services can reach the internet and the private service network; databases, Redis, Temporal persistence, and MinIO are private-only.

```text
Internet :80/:443 -> Traefik -> marketing-admin -> marketing-api
                         |              |              |
                         +-> Postiz ----+--------+     +-> marketing-postgres
                              |                  |     +-> Temporal
                              +-> postiz-postgres|     +-> MinIO/files
                              +-> postiz-redis   |
                              +-> Temporal ------+
                                                     marketing-orchestrator
```

Networks are `1122-marketing-public` and internal-only `1122-marketing-internal`. Postiz remains the sole social-network adapter. The agent submits approved, idempotent publication packages through `packages/postiz-client`.
