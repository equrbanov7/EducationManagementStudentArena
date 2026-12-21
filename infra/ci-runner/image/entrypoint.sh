#!/bin/bash
# 1-ci mərhələ — host UID 0, amma yalnız NET_ADMIN/SETUID/SETGID/SETPCAP ilə və YALNIZ-OXU rootfs-də
# (CI job-u bu faylları dəyişə bilmir, ona görə restart-da etibarlı qalır).
#   1) konteynerin ÖZ şəbəkə namespace-ində çıxış süzgəci: özəl şəbəkələr, host və link-local bağlı;
#   2) host UID 880000-ə enir, NET_ADMIN-i həmişəlik atır və rootlesskit-i işə salır.
# Süzgəc qurulmasa konteyner QALXMIR (fail closed).
set -euo pipefail
mode="${1:-run}"

nft -f - <<'NFT'
table inet ems_ci {
  set blocked4 {
    type ipv4_addr; flags interval; auto-merge
    elements = { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 169.254.0.0/16, 172.16.0.0/12,
                 192.0.0.0/24, 192.168.0.0/16, 198.18.0.0/15, 224.0.0.0/3 }
  }
  chain output {
    type filter hook output priority 0; policy accept;
    oifname "lo" accept
    meta nfproto ipv6 drop
    ip daddr @blocked4 counter reject with icmp type admin-prohibited
  }
  chain input {
    type filter hook input priority 0; policy drop;
    iifname "lo" accept
    ct state established,related accept
  }
  chain forward { type filter hook forward priority 0; policy drop; }
}
NFT
# Serverin öz ictimai ünvanı (varsa) — hairpin NAT ilə sayta qayıtmasın.
if [ -n "${EMS_CI_BLOCK_ALSO:-}" ]; then
  [[ "$EMS_CI_BLOCK_ALSO" =~ ^[0-9./,]+$ ]] || { echo "EMS_CI_BLOCK_ALSO formatı səhvdir" >&2; exit 64; }
  nft add element inet ems_ci blocked4 "{ ${EMS_CI_BLOCK_ALSO} }"
fi

exec setpriv --reuid 880000 --regid 880000 --clear-groups \
  --inh-caps=-all --ambient-caps=-all --bounding-set=-all,+setuid,+setgid -- \
  /usr/bin/tini -- /usr/bin/rootlesskit \
    --state-dir=/run/rootlesskit \
    --net=slirp4netns --cidr=192.168.212.0/24 --mtu=65520 --disable-host-loopback --port-driver=none \
    --slirp4netns-sandbox=auto --slirp4netns-seccomp=auto \
    --pidns --ipcns --utsns --cgroupns --propagation=rprivate \
    /opt/ems-ci/namespace.sh "$mode"
