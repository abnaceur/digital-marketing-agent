#!/usr/bin/env bash
set -euo pipefail

[[ "$(id -u)" -eq 0 ]] || { echo "Run as root"; exit 1; }
[[ -s /root/.ssh/authorized_keys ]] || { echo "Root key access is not verified"; exit 1; }
[[ -s /home/ubuntu/.ssh/authorized_keys ]] || { echo "Ubuntu key access is not verified"; exit 1; }
id -nG ubuntu | tr ' ' '\n' | grep -qx sudo || { echo "Ubuntu is not an administrator"; exit 1; }

install -d -m 0755 /opt/1122/marketing/{agent/workspace,codex,media,assets,data,backups,logs,scripts,config,secrets}
install -d -m 0750 /opt/1122/marketing/media/{incoming,processing,generated,published,archive}
install -d -m 0750 /opt/1122/marketing/assets/{logos,brand,templates,fonts}
install -d -m 0750 /opt/1122/marketing/agent/workspace/{research,ideas,drafts,approved,rejected,campaigns,reports,analytics,prompts,brand-context}
chmod 0700 /opt/1122/marketing/secrets

if ! swapon --show --noheadings | grep -q .; then
  swap_file=/swapfile-1122
  if [[ ! -e "$swap_file" ]]; then
    fallocate -l 4G "$swap_file"
    chmod 0600 "$swap_file"
    mkswap "$swap_file" >/dev/null
  fi
  swapon "$swap_file"
  grep -qF "$swap_file none swap sw 0 0" /etc/fstab || printf '%s\n' "$swap_file none swap sw 0 0" >> /etc/fstab
fi
cat >/etc/sysctl.d/60-1122-marketing.conf <<'EOF'
vm.swappiness=10
vm.vfs_cache_pressure=50
EOF
sysctl --system >/dev/null

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y ufw fail2ban curl jq rsync ffmpeg
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp comment SSH
ufw allow 80/tcp comment HTTP
ufw allow 443/tcp comment HTTPS
ufw --force enable

cat >/etc/ssh/sshd_config.d/00-1122-hardening.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
PubkeyAuthentication yes
PermitEmptyPasswords no
X11Forwarding no
MaxAuthTries 4
EOF
sshd -t
systemctl reload ssh
systemctl enable --now fail2ban

cat >/etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": {"max-size": "10m", "max-file": "5"},
  "live-restore": true
}
EOF
systemctl reload docker
echo "Host bootstrap complete"
