# Initial server audit

Captured before deployment on 2026-08-20 at 10:51 UTC. Logical target: `1122-marketing-01`; provider hostname: `srv722955`; public IPv4: `147.93.87.14`.

| Item              | Initial state                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------- |
| OS                | Ubuntu 24.04.4 LTS, kernel 6.8.0-90-generic, x86_64 KVM                                     |
| CPU               | 2 vCPU, AMD EPYC 9354P                                                                      |
| RAM               | 7.8 GiB total, 7.0 GiB available                                                            |
| Disk              | 96 GiB ext4 root, 75 GiB available (23% used)                                               |
| Swap              | None                                                                                        |
| Network           | `eth0`: `147.93.87.14/24`, IPv6 `2a02:4780:f:c3c8::1/48`                                    |
| Docker            | Engine 29.3.0; overlayfs; systemd cgroups v2; json-file logs                                |
| Compose           | v5.1.0                                                                                      |
| Containers        | None running                                                                                |
| Listening ports   | SSH only, TCP 22 on IPv4 and IPv6; local resolver on 53                                     |
| Firewall          | UFW inactive; Docker-managed nftables only                                                  |
| Interactive users | `root` and `ubuntu`; both have key files; `ubuntu` has passwordless sudo                    |
| SSH               | Port 22; public key enabled; password enabled; root login enabled; empty passwords disabled |
| Proxy             | No active Nginx, Traefik, or Caddy service                                                  |
| Certificates      | No Let's Encrypt certificate or Traefik ACME store found                                    |
| Fail2ban          | Inactive                                                                                    |
| DNS               | `marketing.1122.academy` and `postiz.1122.academy` both resolve to `147.93.87.14`           |

No pre-existing workload was identified or removed. Historical stopped Docker bridge networks existed, but there were no containers using them.
