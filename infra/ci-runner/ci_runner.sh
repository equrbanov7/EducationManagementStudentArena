#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# EMS Arena — production serverdə CI runner-lərinin idarəsi (host skripti)
# ═══════════════════════════════════════════════════════════════════════════
# .github/workflows/ci-runner-setup.yml işlədir (istifadəçi `wcu`: docker qrupu, sudo YOXDUR).
#   probe | install | pause | pause-now | resume | status | remove
# Host-da yalnız `az.edu.wcu.ems.ci=1` label-li, adı `ems-ci-` ilə başlayan obyektlərə toxunur.
# Heç vaxt `docker … prune` işlətmir. Registrasiya token-i yalnız EMS_CI_REG_TOKEN env-i ilə gəlir,
# konteynerə stdin ilə ötürülür (argv-də, `docker inspect`-də, diskdə görünmür).
set -euo pipefail
export LC_ALL=C
unset DOCKER_HOST DOCKER_CONTEXT BUILDX_BUILDER

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LABEL=az.edu.wcu.ems.ci
NET=ems-ci-net
SUBNET=192.168.213.0/27
BUILDER=ems-ci-builder
REPO_URL="${EMS_CI_REPO_URL:-https://github.com/equrbanov7/EducationManagementStudentArena}"
SITE_HOST="${EMS_CI_SITE_HOST:-ems.wcu.edu.az}"
RUNNERS="${EMS_CI_RUNNERS:-4}"

# BÜTÜN runner-lərin birlikdə tavanı (sahib şərti 2026-12-20) — runner sayına bölünür, aşıla bilmir.
TOTAL_CPU_PCT=1200
TOTAL_MEM_MB=20480
TOTAL_DISK_MB=40960
JOB_DISK_MB=14336      # prod-smoke: image qurma + tam yığın ölçülüb (README)
TOTAL_READ_MBPS=480
TOTAL_WRITE_MBPS=240
MIN_FREE_GB=30

CPUS_EACH=$((TOTAL_CPU_PCT / 100 / RUNNERS))

die() { echo "ci-runner: $*" >&2; exit 1; }
[[ "$RUNNERS" =~ ^[1-8]$ ]] || die "runner sayı 1–8 olmalıdır"
name() { echo "ems-ci-$1"; }
# Hər runner-ə ayrıca nüvələr (siyahının SONUNDAN). Yalnız `--cpus` kvotası kifayət deyil: alətlər host-un bütün
# nüvələrini görüb o qədər proses açırdı (black → 20 proses → OOM, 2026-12-20).
cpuset() {
  local first=$(($(nproc) - CPUS_EACH * RUNNERS + CPUS_EACH * ($1 - 1)))
  [ "$(nproc)" -ge $((CPUS_EACH * RUNNERS)) ] || die "host-da $((CPUS_EACH * RUNNERS)) nüvə yoxdur"
  echo "$first-$((first + CPUS_EACH - 1))"
}
TAG="$(cd "$HERE" && find image seccomp.json -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -c1-12)"
IMAGE="ems-ci-runner:$TAG"

owned_containers() { docker ps -a --filter "label=$LABEL=1" --format '{{.Names}}' | grep '^ems-ci-' | sort || true; }
docker_root() { docker info --format '{{.DockerRootDir}}'; }
free_gb() { df -BG --output=avail "$(docker_root)" | tail -n1 | tr -dc 0-9; }

apparmor_on() { [ "$(cat /sys/module/apparmor/parameters/enabled 2>/dev/null)" = Y ]; }
userns_restricted() { [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null || echo 0)" != 0 ]; }

probe() {
  echo "kernel: $(uname -r); docker: $(docker version --format '{{.Server.Version}}'); $(docker info --format 'driver={{.Driver}} cgroup={{.CgroupDriver}}/v{{.CgroupVersion}} security={{.SecurityOptions}}')"
  echo "cpu: $(nproc); load: $(cut -d' ' -f1-3 /proc/loadavg)"
  free -m
  df -h "$(docker_root)"
  if [ -e /dev/kvm ]; then ls -l /dev/kvm; else echo "/dev/kvm: yoxdur"; fi
  if [ -e /dev/net/tun ]; then echo "/dev/net/tun: var"; else echo "/dev/net/tun: YOXDUR (slirp4netns üçün lazımdır)"; fi
  for k in kernel/apparmor_restrict_unprivileged_userns kernel/apparmor_restrict_unprivileged_unconfined \
           kernel/unprivileged_userns_clone user/max_user_namespaces; do
    echo "sysctl $k = $(cat "/proc/sys/$k" 2>/dev/null || echo yoxdur)"
  done
  echo "apparmor: $(cat /sys/module/apparmor/parameters/enabled 2>/dev/null || echo yoxdur)"
  for p in rootlesskit podman crun; do [ -e "/etc/apparmor.d/$p" ] && echo "apparmor profil faylı: $p"; done
  if compgen -G '/sys/fs/cgroup/*/io.weight' >/dev/null; then echo "io.weight: var"; else echo "io.weight: yoxdur (yalnız io.max tavanı)"; fi
  echo "disk cihazı (io.max üçün): $(io_device || echo tapılmadı)"
  if ip -4 route show | grep -q '192\.168\.213\.'; then echo "$SUBNET: artıq istifadə olunur"; else echo "$SUBNET: boşdur"; fi
}

# Docker-in diskinin BÜTÖV blok cihazı (io.max bölmə/partition üçün işləmir).
io_device() {
  local src parent
  src="$(df --output=source "$(docker_root)" | tail -n1)"
  [ -b "$src" ] || return 1
  if [ "$(lsblk -dno TYPE "$src")" = part ]; then
    parent="$(lsblk -dno PKNAME "$src")"; [ -n "$parent" ] || return 1
    src="/dev/$parent"
  fi
  echo "$src"
}

# Dar təhlükəsizlik parametrləri: --privileged YOXDUR, docker.sock/host şəbəkəsi/host pid/host qovluğu YOXDUR.
BASE_ARGS=()
build_args() {
  local cpu mem profile dev
  cpu="$(printf '%d.%02d' $((TOTAL_CPU_PCT / RUNNERS / 100)) $((TOTAL_CPU_PCT / RUNNERS % 100)))"
  mem="$((TOTAL_MEM_MB / RUNNERS))m"
  # shellcheck disable=SC2054  # vergüllər tmpfs/log parametrlərinin içindədir
  BASE_ARGS=(
    --label "$LABEL=1" --read-only --network "$NET"
    --cap-drop ALL --cap-add NET_ADMIN --cap-add SETUID --cap-add SETGID --cap-add SETPCAP
    --security-opt "seccomp=$HERE/seccomp.json" --security-opt systempaths=unconfined
    --device /dev/net/tun --device /dev/null:/dev/kmsg
    --tmpfs /run:uid=880000,gid=880000,mode=755,size=16m --tmpfs /tmp:uid=880000,gid=880000,mode=1777,size=16m --tmpfs /dev/disk
    --sysctl net.ipv6.conf.all.disable_ipv6=1
    --cpus "$cpu" --cpu-shares 2 --memory "$mem" --memory-swap "$mem" --pids-limit 4096 --oom-score-adj 1000
    --log-driver json-file --log-opt max-size=5m --log-opt max-file=2
    -e "EMS_CI_MIN_FREE_GB=$MIN_FREE_GB" -e "EMS_CI_BUDGET_MB=$JOB_DISK_MB" -e "EMS_CI_KEEP_MB=$((TOTAL_DISK_MB / 2 / RUNNERS))"
    -e "EMS_CI_BLOCK_ALSO=$(site_ips)" -e "EMS_CI_CPUS=$CPUS_EACH"
  )
  if dev="$(io_device)"; then
    BASE_ARGS+=(--device-read-bps "$dev:$((TOTAL_READ_MBPS / RUNNERS))mb" --device-write-bps "$dev:$((TOTAL_WRITE_MBPS / RUNNERS))mb")
  else
    echo "XƏBƏRDARLIQ: disk cihazı tapılmadı — disk sürət tavanı qoyulmur" >&2
  fi
  if docker run --rm --label "$LABEL=1" --blkio-weight 10 --entrypoint /bin/true "$IMAGE" >/dev/null 2>&1; then
    BASE_ARGS+=(--blkio-weight 10)
  else
    echo "Qeyd: kernel io.weight dəstəkləmir — yalnız io.max sürət tavanı işləyir" >&2
  fi
  if apparmor_on; then
    profile="$(apparmor_profile)" || die "bu host-da user namespace açan AppArmor profili yoxdur (rootlesskit/podman/crun).
Tam imtiyazlı rejim QƏSDƏN istifadə olunmur; seçimlər üçün infra/ci-runner/README.md → «AppArmor»."
    BASE_ARGS+=(--security-opt "apparmor=$profile")
    echo "apparmor profili: $profile" >&2
  fi
}

# Ubuntu-nun özündə yüklü, yalnız «unconfined + userns» icazəsi verən adlı profillər. docker-default `mount`-u
# bağlayır; sadə `unconfined` isə apparmor_restrict_unprivileged_userns=1 olanda namespace-i hüquqsuz edir.
apparmor_profile() {
  local p
  for p in rootlesskit podman crun; do
    if docker run --rm --label "$LABEL=1" --security-opt "apparmor=$p" --entrypoint /bin/true "$IMAGE" >/dev/null 2>&1; then
      echo "$p"; return 0
    fi
  done
  userns_restricted || { echo unconfined; return 0; }
  return 1
}

site_ips() { getent ahostsv4 "$SITE_HOST" 2>/dev/null | awk '{print $1}' | sort -u | paste -sd, - || true; }
# Host-un əsas ünvanı + CI körpüsünün host tərəfi (ünvanlar jurnala yazılmır — repo ictimai ola bilər).
host_ips() { { ip -4 route get 1.1.1.1 | sed -n 's/.* src \([0-9.]*\).*/\1/p'; echo 192.168.213.1; } | paste -sd, -; }

build_image() {
  docker image inspect "$IMAGE" >/dev/null 2>&1 && { echo "image hazırdır: $IMAGE"; return; }
  # Ayrıca, limitli builder: host daemon-unun build keşi böyümür, sonda builder öz keşi ilə birlikdə silinir.
  docker buildx rm "$BUILDER" >/dev/null 2>&1 || true
  docker buildx create --name "$BUILDER" --driver docker-container \
    --driver-opt memory=4g,memory-swap=4g,cpu-period=100000,cpu-quota=200000,cpu-shares=2 >/dev/null
  trap 'docker buildx rm "$BUILDER" >/dev/null 2>&1 || true' EXIT
  docker buildx build --builder "$BUILDER" --load --provenance=false -t "$IMAGE" "$HERE/image" 2>&1 | tail -n 5
  docker buildx rm "$BUILDER" >/dev/null 2>&1 || true
  trap - EXIT
}

ensure_network() {
  docker network inspect "$NET" >/dev/null 2>&1 && return
  ! ip -4 route show | grep -q '192\.168\.213\.' || die "$SUBNET bu host-da artıq istifadə olunur"
  docker network create --label "$LABEL=1" --subnet "$SUBNET" -o com.docker.network.bridge.enable_icc=false "$NET" >/dev/null
}

volume() { docker volume inspect "$1" >/dev/null 2>&1 || docker volume create --label "$LABEL=1" "$1" >/dev/null; }

remove_container() {
  local n="$1"
  [[ "$n" =~ ^ems-ci-(selftest|[1-8])$ ]] || die "yad konteyner adı: $n"
  docker container inspect "$n" >/dev/null 2>&1 || return 0
  [ "$(docker container inspect --format "{{index .Config.Labels \"$LABEL\"}}" "$n")" = 1 ] || die "$n CI-yə məxsus deyil"
  docker stop -t 60 "$n" >/dev/null 2>&1 || true
  docker rm -f "$n" >/dev/null
}

selftest() {
  local rc=0
  remove_container ems-ci-selftest
  docker volume rm -f ems-ci-selftest-data ems-ci-selftest-state >/dev/null 2>&1 || true
  volume ems-ci-selftest-data; volume ems-ci-selftest-state
  timeout 600 docker run --rm --name ems-ci-selftest "${BASE_ARGS[@]}" --cpuset-cpus "$(cpuset 1)" -e "EMS_CI_HOST_IPS=$(host_ips)" \
    -v ems-ci-selftest-data:/data -v ems-ci-selftest-state:/state "$IMAGE" selftest || rc=$?
  remove_container ems-ci-selftest
  docker volume rm -f ems-ci-selftest-data ems-ci-selftest-state >/dev/null 2>&1 || true
  return "$rc"
}

registered() { docker run --rm --label "$LABEL=1" --network none -v "$1-state:/state:ro" --entrypoint /usr/bin/test "$IMAGE" -f /state/runner/.runner; }

install() {
  local token="${EMS_CI_REG_TOKEN:-}" i n free need hash
  unset EMS_CI_REG_TOKEN
  free="$(free_gb)"; need=$((MIN_FREE_GB + TOTAL_DISK_MB / 1024))
  if [ -z "$(owned_containers)" ] && [ "$free" -lt "$need" ]; then die "boş yer ${free} GB; ilk quraşdırma üçün ${need} GB lazımdır"; fi
  build_image
  ensure_network
  build_args
  echo "── özünüyoxlama (qeydiyyatdan əvvəl)"
  selftest || die "özünüyoxlama keçmədi — heç bir runner qeydiyyatdan keçirilmədi"
  hash="$(printf '%s\n' "${BASE_ARGS[@]}" "$IMAGE" | sha256sum | cut -c1-12)"
  for i in $(seq "$RUNNERS"); do
    n="$(name "$i")"
    volume "$n-data"; volume "$n-state"
    if ! registered "$n"; then
      [ -n "$token" ] || die "$n qeydiyyatda deyil və token verilməyib (secret CI_RUNNER_REG_TOKEN)"
      remove_container "$n"
      printf '%s\n' "$token" | docker run -i --rm "${BASE_ARGS[@]}" -e "EMS_CI_REPO_URL=$REPO_URL" -e "EMS_CI_NAME=$n" \
        -v "$n-data:/data" -v "$n-state:/state" "$IMAGE" register
    fi
    if [ "$(docker container inspect --format "{{index .Config.Labels \"$LABEL.hash\"}}" "$n" 2>/dev/null || true)" = "$hash" ]; then
      docker start "$n" >/dev/null; echo "$n: dəyişiklik yoxdur"; continue
    fi
    remove_container "$n"
    docker run -d --name "$n" --hostname "$n" --restart unless-stopped --label "$LABEL.hash=$hash" "${BASE_ARGS[@]}" --cpuset-cpus "$(cpuset "$i")" \
      -v "$n-data:/data" -v "$n-state:/state" "$IMAGE" run >/dev/null
    echo "$n: işə düşdü"
  done
  for i in $(seq $((RUNNERS + 1)) 8); do
    n="$(name "$i")"
    docker container inspect "$n" >/dev/null 2>&1 || continue
    remove_container "$n"; docker volume rm "$n-data" "$n-state" >/dev/null
    echo "$n: silindi (GitHub siyahısından da silin — README)"
  done
  # Öz köhnə image-lərimiz (başqa repository-yə toxunmur).
  docker images --format '{{.Repository}}:{{.Tag}}' ems-ci-runner | grep -vFx "$IMAGE" | xargs -r docker rmi >/dev/null || true
}

each() { local n; for n in $(owned_containers); do "$@" "$n"; done; }
# Pauza bayrağı state həcminə yazılır (docker exec yox): konteyner iki job arasında restart olanda da işləyir.
control() {
  docker run --rm --label "$LABEL=1" --network none --cap-drop ALL -u 880000 -v "$1-state:/state" --entrypoint /bin/sh \
    "$(docker container inspect --format '{{.Config.Image}}' "$1")" -c "mkdir -p /state/control && $2"
}
pause_one() { control "$1" "touch /state/control/paused"; echo "$1: pauza (gedən job bitir, yenisi götürülmür)"; }
stop_one() { docker stop -t 60 "$1" >/dev/null && echo "$1: dayandırıldı (gedən job kəsildi)"; }
resume_one() { control "$1" "rm -f /state/control/paused"; docker start "$1" >/dev/null; echo "$1: davam edir"; }

status() {
  local n
  docker ps -a --filter "label=$LABEL=1" --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'
  for n in $(owned_containers); do
    echo "── $n: $(control "$n" 'if [ -e /state/control/paused ]; then echo PAUZA; else echo aktiv; fi'); restart sayı $(docker inspect --format '{{.RestartCount}}' "$n")"
    docker logs --tail 4 "$n" 2>&1 | sed 's/^/   /'
  done
  each docker stats --no-stream --format '{{.Name}} cpu={{.CPUPerc}} mem={{.MemUsage}} pids={{.PIDs}}'
  docker system df -v --format '{{range .Volumes}}{{println .Name .Size}}{{end}}' | grep '^ems-ci-' || true
  echo "host boş yer: $(free_gb) GB (qapı: ${MIN_FREE_GB} GB)"
}

remove() {
  local n v
  for n in $(owned_containers); do remove_container "$n"; echo "$n: silindi"; done
  for v in $(docker volume ls --filter "label=$LABEL=1" --format '{{.Name}}' | grep -E '^ems-ci-(selftest|[1-8])-(data|state)$' || true); do
    docker volume rm "$v" >/dev/null
  done
  ! docker network inspect "$NET" >/dev/null 2>&1 || docker network rm "$NET" >/dev/null
  docker images --format '{{.Repository}}:{{.Tag}}' ems-ci-runner | xargs -r docker rmi >/dev/null
  docker buildx rm "$BUILDER" >/dev/null 2>&1 || true
  echo "Host təmizdir. GitHub-dakı qeydləri də silin (README → «Silmək»)."
}

case "${1:-}" in
  probe) probe ;;
  install) install ;;
  pause) each pause_one ;;
  pause-now) each stop_one ;;
  resume) each resume_one ;;
  status) status ;;
  remove) remove ;;
  *) die "istifadə: $0 probe|install|pause|pause-now|resume|status|remove" ;;
esac
