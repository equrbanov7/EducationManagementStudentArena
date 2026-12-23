#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# EMSArena — server hardening (idempotent, re-runnable)
#
# Reproduces the hardening applied to the production host so a new server (or a
# rebuild) reaches the same state with one command, and is the single source the
# prod-host-maint workflow runs (via nsenter, as root) for the partial modes:
#
#   sudo scripts/ops/server_hardening.sh               # all — fresh server
#   sudo scripts/ops/server_hardening.sh ssh           # prod-host-maint → harden-ssh
#   sudo scripts/ops/server_hardening.sh fail2ban-web  # prod-host-maint → fail2ban-web
#
# all          = apt fail2ban (sshd jail) + ufw (80/443, docker bridge → 9100/8953, 22 LAN-only)
#                + docker log-rotation default + ssh + fail2ban-web.
# ssh          = sshd drop-in (root off, MaxAuthTries 3, LoginGraceTime 30, X11/empty/kbd-interactive off;
#                PasswordAuthentication no ONLY when a login user has a valid authorized_keys — otherwise
#                it stays on and a WARNING is printed), validated with `sshd -t` (restored on failure),
#                then ufw: 22 only from 10/8, 172.16/12, 192.168/16; generic `allow 22/tcp` removed (v4+v6).
# fail2ban-web = nginx security-log jails (scan / badhost / flood) banning in DOCKER-USER (nginx is a
#                docker-published port — INPUT bans would not apply), logrotate for /var/log/emsarena-nginx,
#                validated with `fail2ban-client -t` (restored on failure).
#
# Runbook (order, verification, rollback, unban): docs/ops/SERVER_HARDENING.md
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo/root." >&2; exit 1; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
F2B_SRC="${F2B_SRC:-$SCRIPT_DIR/fail2ban}"
MODE="${1:-all}"
LAN_CIDR="${LAN_CIDR:-10.0.0.0/19}"
PRIVATE_NETS="10.0.0.0/8 172.16.0.0/12 192.168.0.0/16"
# 00- prefix: sshd keeps the FIRST value it reads and includes sshd_config.d/*.conf in lexical order,
# so 50-cloud-init.conf (PasswordAuthentication yes) would override a 99- file. The old 99- file is migrated.
SSH_DROPIN=/etc/ssh/sshd_config.d/00-emsarena-hardening.conf
SSH_LEGACY_DROPIN=/etc/ssh/sshd_config.d/99-emsarena-hardening.conf
NGINX_LOG_DIR=/var/log/emsarena-nginx
F2B_JAILS="emsarena-scan emsarena-badhost emsarena-flood"
# source file → installed path
F2B_FILES=(
  "emsarena-common.conf:/etc/fail2ban/filter.d/emsarena-common.conf"
  "emsarena-scan.conf:/etc/fail2ban/filter.d/emsarena-scan.conf"
  "emsarena-badhost.conf:/etc/fail2ban/filter.d/emsarena-badhost.conf"
  "emsarena-flood.conf:/etc/fail2ban/filter.d/emsarena-flood.conf"
  "emsarena-web.local:/etc/fail2ban/jail.d/emsarena-web.local"
  "emsarena-allowed-ip.sh:/usr/local/lib/emsarena/allowed-ip.sh"
  "emsarena-nginx.logrotate:/etc/logrotate.d/emsarena-nginx"
  "fail2ban-after-docker.conf:/etc/systemd/system/fail2ban.service.d/emsarena-docker.conf"
)

# ── SSH ─────────────────────────────────────────────────────────────────────

# True if the key file parses (ssh-keygen) — fallback: a key-type + base64 line that is not a comment.
valid_key_file() {
  if command -v ssh-keygen >/dev/null 2>&1; then
    ssh-keygen -l -f "$1" >/dev/null 2>&1
  else
    grep -qE '^[^#]*(ssh-(ed25519|rsa)|ecdsa-sha2-nistp(256|384|521)|sk-(ssh-ed25519|ecdsa-sha2-nistp256)@openssh\.com)[[:space:]]+AAAA[0-9A-Za-z+/]+' "$1"
  fi
}

# sshd StrictModes: home, ~/.ssh and the key file must be owned by the user (or root) and not group/other-writable.
strict_modes_ok() {
  local user="$1" path mode owner
  shift
  for path in "$@"; do
    mode="$(stat -c %a "$path" 2>/dev/null)" || return 1
    owner="$(stat -c %U "$path" 2>/dev/null)" || return 1
    [ "$owner" = "$user" ] || [ "$owner" = "root" ] || return 1
    (((8#$mode & 8#022) == 0)) || return 1
  done
}

# Login users (uid ≥ 1000, real shell, not root — PermitRootLogin no) with a usable authorized_keys.
ssh_key_users() {
  local name uid home shell f
  while IFS=: read -r name _ uid _ _ home shell; do
    [ "$name" != "root" ] || continue
    [ "${uid:-0}" -ge 1000 ] 2>/dev/null || continue
    case "$shell" in "" | */nologin | */false) continue ;; esac
    for f in "$home/.ssh/authorized_keys" "$home/.ssh/authorized_keys2"; do
      [ -s "$f" ] || continue
      if valid_key_file "$f" && strict_modes_ok "$name" "$home" "$home/.ssh" "$f"; then
        echo "$name"
        break
      fi
      echo "   $name: $f var, amma açar oxunmur və ya icazələr StrictModes-a uyğun deyil — sayılmır" >&2
    done
  done < <(getent passwd)
}

write_ssh_dropin() { # $1 = password auth off? (yes|no), $2 = target
  {
    echo "# EMSArena SSH hardening — scripts/ops/server_hardening.sh ssh (prod-host-maint → harden-ssh)."
    echo "# 00- prefix: sshd keeps the first value read, so later drop-ins cannot weaken these."
    echo "PermitRootLogin no"
    echo "MaxAuthTries 3"
    echo "LoginGraceTime 30"
    echo "X11Forwarding no"
    echo "PermitEmptyPasswords no"
    echo "KbdInteractiveAuthentication no"
    if [ "$1" = "yes" ]; then
      echo "PasswordAuthentication no"
    else
      echo "# PasswordAuthentication left as is: no login user had a valid authorized_keys when this was written."
    fi
  } >"$2"
}

reload_sshd() {
  local unit
  for unit in ssh.service sshd.service; do
    if systemctl is-active --quiet "$unit" 2>/dev/null; then
      systemctl reload "$unit"
      echo "   $unit reload olundu (açıq sessiyalar qırılmır)"
      return 0
    fi
  done
  echo "   ssh.service işləmir (socket activation?) — yeni konfiq növbəti qoşulmada oxunacaq"
}

harden_ssh() {
  echo "==> SSH hardening drop-in ($SSH_DROPIN)"
  local backup users pw_off=no effective
  backup="$(mktemp -d)"
  [ -f "$SSH_DROPIN" ] && cp -p "$SSH_DROPIN" "$backup/current.conf"
  [ -f "$SSH_LEGACY_DROPIN" ] && cp -p "$SSH_LEGACY_DROPIN" "$backup/legacy.conf"

  if [ -s /root/.ssh/authorized_keys ]; then
    echo "   /root/.ssh/authorized_keys var — sayılmır (PermitRootLogin no ilə root SSH-la girə bilməz)"
  fi
  users="$(ssh_key_users | sort -u | tr '\n' ' ')"
  if [ -n "${users// /}" ]; then
    pw_off=yes
    echo "   etibarlı açarı olan login istifadəçiləri: ${users}→ PasswordAuthentication no"
  else
    echo "WARNING: heç bir login istifadəçisinin (/home/*/.ssh/authorized_keys) etibarlı açarı yoxdur —" \
      "PasswordAuthentication AÇIQ saxlanıldı, əks halda SSH-a heç kim girə bilməzdi. Açar əlavə edin," \
      "açarla girişi yoxlayın və harden-ssh-i yenidən işlədin."
  fi

  mkdir -p /etc/ssh/sshd_config.d /run/sshd
  write_ssh_dropin "$pw_off" "$SSH_DROPIN.tmp"
  chmod 0644 "$SSH_DROPIN.tmp"
  mv -f "$SSH_DROPIN.tmp" "$SSH_DROPIN"
  rm -f "$SSH_LEGACY_DROPIN"
  if ! sshd -t; then
    echo "   sshd -t UĞURSUZ — əvvəlki vəziyyət bərpa olunur, sshd reload olunmadı" >&2
    if [ -f "$backup/current.conf" ]; then cp -p "$backup/current.conf" "$SSH_DROPIN"; else rm -f "$SSH_DROPIN"; fi
    [ -f "$backup/legacy.conf" ] && cp -p "$backup/legacy.conf" "$SSH_LEGACY_DROPIN"
    rm -rf "$backup"
    exit 1
  fi
  rm -rf "$backup"
  echo "   sshd -t: OK"
  if ! grep -qiE '^[[:space:]]*Include[[:space:]]+/etc/ssh/sshd_config\.d/\*\.conf' /etc/ssh/sshd_config; then
    echo "WARNING: /etc/ssh/sshd_config sshd_config.d/*.conf-u Include etmir — drop-in tətbiq olunmur."
  fi
  reload_sshd

  echo "   effektiv (sshd -T):"
  effective="$(sshd -T 2>/dev/null | grep -E '^(permitrootlogin|passwordauthentication|maxauthtries|logingracetime|x11forwarding|permitemptypasswords|kbdinteractiveauthentication) ' || true)"
  printf '%s\n' "$effective" | sed 's/^/     /'
  grep -qx 'permitrootlogin no' <<<"$effective" || echo "WARNING: effektiv PermitRootLogin 'no' deyil — başqa konfiq onu ləğv edir."
  if [ "$pw_off" = "yes" ] && ! grep -qx 'passwordauthentication no' <<<"$effective"; then
    echo "WARNING: PasswordAuthentication no yazıldı, amma effektiv dəyər fərqlidir — sshd_config / Match bloklarını yoxlayın."
  fi
}

# ufw: 22 only from private ranges; remove generic "22 from anywhere" rules (v4 + v6). 80/443 untouched.
ufw_ssh_lan_only() {
  echo "==> ufw: 22/tcp yalnız özəl şəbəkələrdən ($PRIVATE_NETS)"
  if ! command -v ufw >/dev/null 2>&1; then
    echo "WARNING: ufw yoxdur — 22 portu məhdudlaşdırılmadı."
    return 0
  fi
  local net spec verb
  for net in $PRIVATE_NETS; do
    ufw allow proto tcp from "$net" to any port 22 comment 'emsarena ssh LAN-only' | sed 's/^/   /'
  done
  # Generic rules are removed only AFTER the LAN rules exist. Missing rules/profiles are not errors.
  for verb in allow limit; do
    for spec in 22/tcp 22 ssh OpenSSH; do
      { ufw --force delete "$verb" "$spec" 2>&1 || true; } | grep -i 'deleted' | sed "s|^|   $verb $spec: |" || true
    done
  done
}

ufw_report() {
  command -v ufw >/dev/null 2>&1 || return 0
  local status
  status="$(ufw status numbered)"
  printf '%s\n' "$status"
  grep -q '^Status: active' <<<"$status" || echo "WARNING: ufw aktiv deyil — qaydalar tətbiq olunmur."
  if grep -qE '^\[ *[0-9]+\] (22(/tcp)?|OpenSSH)( \(v6\))? +(ALLOW|LIMIT) IN +Anywhere' <<<"$status"; then
    echo "WARNING: 22 üçün hələ də «Anywhere» qaydası qalıb — nömrə ilə silin: ufw delete <N>."
  fi
}

# ── fail2ban web jails ──────────────────────────────────────────────────────

ensure_docker_user_chain() {
  if iptables -w -n -L DOCKER-USER >/dev/null 2>&1; then
    echo "   DOCKER-USER zənciri var"
    return 0
  fi
  echo "WARNING: DOCKER-USER zənciri yox idi — yaradılır (docker iptables=false?)."
  iptables -w -N DOCKER-USER
  iptables -w -A DOCKER-USER -j RETURN
  iptables -w -I FORWARD 1 -j DOCKER-USER
}

f2b_status() {
  local jails jail
  echo "   fail2ban: $(systemctl is-active fail2ban 2>/dev/null || true)"
  jails="$(fail2ban-client status 2>/dev/null | sed -n 's/.*Jail list:[[:space:]]*//p' | tr ',' ' ')"
  for jail in $jails; do
    printf '   %s: ' "$jail"
    fail2ban-client status "$jail" 2>/dev/null |
      sed -nE 's/.*(Currently failed|Currently banned|Total banned):[[:space:]]*([0-9]+).*/\1=\2/p' | tr '\n' ' '
    echo
  done
}

install_fail2ban_web() {
  echo "==> fail2ban web jail-ləri ($F2B_JAILS) + logrotate"
  command -v fail2ban-client >/dev/null 2>&1 || {
    echo "fail2ban quraşdırılmayıb — əvvəlcə: server_hardening.sh all" >&2
    exit 1
  }
  local pair dest backup i jail failed=0
  for pair in "${F2B_FILES[@]}"; do
    [ -f "$F2B_SRC/${pair%%:*}" ] || { echo "mənbə fayl yoxdur: $F2B_SRC/${pair%%:*}" >&2; exit 1; }
  done

  # logpath must exist or the jails refuse to start (nginx writes here once the bind mount is deployed).
  install -d -m 0755 "$NGINX_LOG_DIR"
  [ -e "$NGINX_LOG_DIR/access.log" ] || install -m 0640 /dev/null "$NGINX_LOG_DIR/access.log"
  ensure_docker_user_chain

  backup="$(mktemp -d)"
  i=0
  for pair in "${F2B_FILES[@]}"; do
    dest="${pair#*:}"
    if [ -f "$dest" ]; then cp -p "$dest" "$backup/$i"; fi
    install -D -m 0644 "$F2B_SRC/${pair%%:*}" "$dest"
    i=$((i + 1))
  done
  restore_f2b() {
    i=0
    for pair in "${F2B_FILES[@]}"; do
      dest="${pair#*:}"
      if [ -f "$backup/$i" ]; then cp -p "$backup/$i" "$dest"; else rm -f "$dest"; fi
      i=$((i + 1))
    done
    systemctl daemon-reload
  }

  if command -v logrotate >/dev/null 2>&1 && ! logrotate -d /etc/logrotate.d/emsarena-nginx >/dev/null 2>&1; then
    echo "   logrotate -d UĞURSUZ — fayllar bərpa olunur" >&2
    logrotate -d /etc/logrotate.d/emsarena-nginx 2>&1 | tail -n 5 >&2 || true
    restore_f2b
    exit 1
  fi
  if ! fail2ban-client -t >"$backup/test.log" 2>&1; then
    echo "   fail2ban-client -t UĞURSUZ — fayllar bərpa olunur, fail2ban reload olunmadı" >&2
    tail -n 20 "$backup/test.log" >&2
    restore_f2b
    exit 1
  fi
  echo "   fail2ban-client -t: $(tail -n 1 "$backup/test.log")"
  rm -rf "$backup"

  systemctl daemon-reload
  systemctl enable fail2ban >/dev/null 2>&1 || true
  if systemctl is-active --quiet fail2ban; then
    fail2ban-client reload | sed 's/^/   reload: /'
  else
    systemctl start fail2ban
    echo "   fail2ban başladıldı"
  fi
  sleep 2
  for jail in $F2B_JAILS; do
    fail2ban-client status "$jail" >/dev/null 2>&1 || { echo "   jail işləmir: $jail" >&2; failed=1; }
  done
  f2b_status
  echo "   DOCKER-USER-də fail2ban keçidləri: $(iptables -w -S DOCKER-USER 2>/dev/null | grep -c -- '-j f2b-' || true) (ilk bandan sonra yaranır)"
  [ "$failed" -eq 0 ] || exit 1
}

# ── all: fresh server ───────────────────────────────────────────────────────

all() {
  echo "==> fail2ban"
  DEBIAN_FRONTEND=noninteractive apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq fail2ban
  cat >/etc/fail2ban/jail.local <<EOF
[DEFAULT]
ignoreip = 127.0.0.1/8 ::1 ${LAN_CIDR}
bantime = 1h
findtime = 10m
maxretry = 5
backend = systemd

[sshd]
enabled = true
EOF
  systemctl enable --now fail2ban
  systemctl restart fail2ban

  echo "==> ufw (80/443 + LAN-only 22 BEFORE enable)"
  ufw allow 80/tcp
  ufw allow 443/tcp
  # 2026-10-04: docker körpüsündən (172.18.0.0/16) host gateway-indəki servislərə — node_exporter
  # (Prometheus, 9100) və arp-agent (imtahan MAC, 8953). LAN-a açılmır; «deny incoming» bunları da kəsirdi.
  ufw allow in from 172.18.0.0/16 to 172.18.0.1 port 9100 proto tcp comment 'emsarena node_exporter (Prometheus)'
  ufw allow in from 172.18.0.0/16 to 172.18.0.1 port 8953 proto tcp comment 'emsarena arp-agent (imtahan MAC)'
  ufw_ssh_lan_only
  ufw default deny incoming
  ufw default allow outgoing
  yes | ufw enable
  ufw_report

  echo "==> docker log rotation default"
  mkdir -p /etc/docker
  if [ ! -f /etc/docker/daemon.json ]; then
    cat >/etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "5" }
}
EOF
    echo "   wrote /etc/docker/daemon.json (takes effect on next docker restart)"
  else
    echo "   /etc/docker/daemon.json already exists — left untouched"
  fi

  harden_ssh
  install_fail2ban_web
  echo "==> done. Verify from a NEW LAN session that SSH still works before closing this one."
}

case "$MODE" in
  all) all ;;
  ssh)
    harden_ssh
    ufw_ssh_lan_only
    ufw_report
    ;;
  fail2ban-web) install_fail2ban_web ;;
  *)
    echo "usage: $0 [all|ssh|fail2ban-web]" >&2
    exit 2
    ;;
esac
