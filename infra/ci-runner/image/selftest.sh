#!/bin/bash
# Quraşdırmadan əvvəl yoxlama: runner konteynerinin içindən, qeydiyyatsız. Nəticə: PASS/FAIL sətirləri.
set -uo pipefail
fail=0
check() { local n="$1"; shift; if out="$("$@" 2>&1)"; then echo "PASS  $n"; else fail=1; echo "FAIL  $n"; tail -n 8 <<<"$out" | sed 's/^/      /'; fi; }
refuse() { local n="$1"; shift; if "$@" >/dev/null 2>&1; then fail=1; echo "FAIL  $n (ƏLÇATANDIR)"; else echo "PASS  $n"; fi; }
run() { setpriv --reuid 1001 --regid 1001 --init-groups -- env HOME=/home/runner USER=runner "$@"; }
tcp() { timeout 4 bash -c "exec 3<>/dev/tcp/$1/$2"; }

echo "kernel $(uname -r); uid_map: $(tr -s ' ' </proc/self/uid_map | tr '\n' ';')"
check "alətlər" bash -c 'for t in git gh jq curl node npm psql pg_dump tesseract shellcheck nginx sshd msgfmt gpg openssl flock zstd lsb_release gcc; do PATH=$PATH:/usr/sbin command -v $t >/dev/null || { echo "yoxdur: $t"; exit 1; }; done; tesseract --list-langs | grep -qx aze'
check "nüvə sayı yalnız runner-inkidir" bash -c '[ "$(nproc)" = "$EMS_CI_CPUS" ] && [ "$(python3 -c "import os; print(os.cpu_count())")" = "$EMS_CI_CPUS" ]'
check "sudo (runner → daxili root)" run sudo -n true
check "/run/lock və /tmp yazılandır (runner)" run bash -c 'touch /run/lock/st /tmp/st && rm /run/lock/st /tmp/st'
check "docker info (runner)" run docker info
check "konteyner" run docker run --rm alpine:3.22 true
check "konteynerdən internet (443)" run docker run --rm alpine:3.22 wget -q -T 15 -O /dev/null https://api.github.com/zen
run docker run -d --name st-redis -p 6379:6379 redis:7-alpine >/dev/null
check "services portu localhost-da" bash -c 'for i in $(seq 30); do exec 3<>/dev/tcp/127.0.0.1/6379 && exit 0; sleep 0.5; done; exit 1' 2>/dev/null
run docker rm -f st-redis >/dev/null
printf 'FROM alpine:3.22\nRUN echo ok > /x\n' | run docker build -q -t st-build - >/dev/null 2>&1
check "docker build" run docker run --rm st-build cat /x
check "buildx docker-container builder" run bash -c 'docker buildx create --name st --driver docker-container >/dev/null && printf "FROM alpine:3.22\nRUN true\n" | docker buildx build --builder st -q - ; rc=$?; docker buildx rm st >/dev/null; exit $rc'
check "daxili privileged konteyner (cAdvisor kimi)" run docker run --rm --privileged -v /:/rootfs:ro -v /sys:/sys:ro -v /var/lib/docker:/var/lib/docker:ro --device /dev/kmsg alpine:3.22 true
check "host şəbəkəli daxili konteyner" run docker run --rm --network host alpine:3.22 true
check "internet (github.com:443)" tcp github.com 443

host_ips="${EMS_CI_HOST_IPS:-}"
n=0
for ip in ${host_ips//,/ }; do
  n=$((n + 1))
  for port in 22 80 443 5432 6379 9090; do refuse "host ünvanı #$n, port $port bağlıdır" tcp "$ip" "$port"; done
done
refuse "konteynerdən host bağlıdır" run docker run --rm alpine:3.22 sh -c "nc -z -w 4 ${host_ips%%,*} 80"
refuse "metadata 169.254.169.254" tcp 169.254.169.254 80
refuse "host sysctl yazıla bilmir" run sudo -n sh -c 'cat /proc/sys/kernel/core_pattern > /proc/sys/kernel/core_pattern'
refuse "sysrq yazıla bilmir" run sudo -n sh -c 'printf "" > /proc/sysrq-trigger'
refuse "host docker.sock yoxdur" run sudo -n sh -c 'grep -q docker.sock /proc/1/mountinfo'
docker ps -aq | xargs -r docker rm -f >/dev/null 2>&1
docker rmi -f st-build >/dev/null 2>&1
[ "$fail" = 0 ] && echo "SELFTEST OK" || echo "SELFTEST FAILED"
exit "$fail"
