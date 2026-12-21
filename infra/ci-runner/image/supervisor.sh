#!/bin/bash
# 3-cü mərhələ — daxili Docker + GitHub runner. Konteynerin hər ömrü = BİR job: job bitəndə proses çıxır,
# `restart: unless-stopped` təmiz mühitlə yenidən başladır. Qapılar job götürməzdən ƏVVƏL yoxlanır.
set -euo pipefail
mode="${1:-run}"
RUNNER_DIR=/home/runner/actions-runner
CONTROL=/run/ems-ci/control
MIN_FREE_GB="${EMS_CI_MIN_FREE_GB:-30}"        # host-da bundan az boş yer → yeni job götürülmür
ABORT_FREE_GB="${EMS_CI_ABORT_FREE_GB:-20}"    # bundan az → gedən job da dayandırılır
BUDGET_MB="${EMS_CI_BUDGET_MB:-14336}"         # bir job-un disk tavanı (aşsa kəsilir)
KEEP_MB="${EMS_CI_KEEP_MB:-5120}"              # job-lar arasında qala bilən keş

log() { echo "[ems-ci $(date -u +%H:%M:%S)] $*"; }
# exec — fonda işə salanda $! birbaşa run.sh olsun (siqnal aralıq subshell-də itməsin).
runner_exec() {
  exec env -i HOME=/home/runner USER=runner LOGNAME=runner SHELL=/bin/bash LANG=C.UTF-8 TZ=UTC \
    PATH=/home/runner/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    ImageOS=ubuntu24 AGENT_TOOLSDIRECTORY=/opt/hostedtoolcache RUNNER_TOOL_CACHE=/opt/hostedtoolcache \
    ACTIONS_RUNNER_HOOK_JOB_STARTED=/opt/ems-ci/job-started.sh RUNNER_MANUALLY_TRAP_SIG=1 \
    ${TOKEN:+ACTIONS_RUNNER_INPUT_TOKEN="$TOKEN"} \
    setpriv --reuid 1001 --regid 1001 --init-groups -- "$@"
}
as_runner() { ( runner_exec "$@" ); }
free_gb() { df -BG --output=avail /var/lib/docker | tail -n1 | tr -dc 0-9; }
# /data bütövlükdə (Docker, iş qovluğu, alətlər, /tmp, rootfs-ə yazılanlar) + runner proqramı.
used_data_mb() { du -sm --one-file-system /run/ems-ci/data "$RUNNER_DIR" 2>/dev/null | awk '{s+=$1} END {print s+0}'; }
busy() { pgrep -x Runner.Worker >/dev/null; }

# Image-dəki runner yenidirsə binarlar yenilənir; GitHub-un öz avto-yeniləməsi state həcmində qalır
# (GitHub 30 gündən köhnə runner-ə job vermir — ona görə avto-yeniləmə söndürülmür).
sync_runner() {
  local have want
  want="$(cat /opt/actions-runner/.image-version)"
  have="$([ -x "$RUNNER_DIR/bin/Runner.Listener" ] && as_runner "$RUNNER_DIR/bin/Runner.Listener" --version 2>/dev/null || echo 0)"
  if [ "$(printf '%s\n%s\n' "$have" "$want" | sort -V | tail -n1)" != "$have" ]; then
    log "runner $have → $want"
    rm -rf "$RUNNER_DIR"/bin* "$RUNNER_DIR"/externals*
    cp -a /opt/actions-runner/. "$RUNNER_DIR/"
    chown -R 1001:1001 "$RUNNER_DIR"
  fi
}

start_docker() {
  mkdir -p /run/xdg && chmod 700 /run/xdg
  XDG_RUNTIME_DIR=/run/xdg HOME=/root dockerd --rootless --config-file=/etc/docker/daemon.json \
    >/var/log/dockerd.log 2>&1 &
  local pid=$!
  for _ in $(seq 120); do
    docker info >/dev/null 2>&1 && return 0
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.5
  done
  log "daxili Docker qalxmadı:"; tail -n 40 /var/log/dockerd.log
  return 1
}

# Bu əmrlər YALNIZ daxili daemon-a gedir — host-un docker.sock-u bu konteynerdə yoxdur.
clean_docker() {
  docker ps -aq | xargs -r docker rm -f -v >/dev/null
  docker volume prune -af >/dev/null
  docker network prune -f >/dev/null
  docker image prune -f >/dev/null
  docker images -q emsarena-prod | sort -u | xargs -r docker rmi -f >/dev/null || true
}

case "$mode" in
  register)
    IFS= read -r TOKEN
    [ -n "$TOKEN" ] || { echo "registrasiya token-i stdin-də yoxdur" >&2; exit 64; }
    sync_runner
    cd "$RUNNER_DIR"
    as_runner ./config.sh --unattended --replace --url "$EMS_CI_REPO_URL" --name "$EMS_CI_NAME" \
      --labels ems-ci --no-default-labels --work /home/runner/work
    exit 0 ;;
  selftest)
    start_docker
    clean_docker
    exec /opt/ems-ci/selftest.sh ;;
  run) ;;
  *) echo "naməlum rejim: $mode" >&2; exit 64 ;;
esac

[ -f "$RUNNER_DIR/.runner" ] || { log "runner qeydiyyatdan keçməyib (ci-runner-setup → install)"; sleep 300; exit 1; }
sync_runner

closed() {
  [ ! -e "$CONTROL/paused" ] || { echo "pauza"; return 0; }
  local free; free="$(free_gb)"
  [ "${free:-0}" -ge "$MIN_FREE_GB" ] || { echo "host diskində ${free} GB < ${MIN_FREE_GB} GB"; return 0; }
  return 1
}
last=""
while why="$(closed)"; do
  [ "$why" = "$last" ] || log "job götürülmür: $why"
  last="$why"; sleep 10
done

used="$(used_data_mb)"
if [ "$used" -gt "$KEEP_MB" ]; then
  log "keş ${used} MB > ${KEEP_MB} MB — daxili Docker məlumatı silinir"
  find /var/lib/docker /home/runner/work -mindepth 1 -maxdepth 1 -exec rm -rf {} +
fi
start_docker
clean_docker

cd "$RUNNER_DIR"
started=$SECONDS
set -m   # iş nəzarətisiz bash fon prosesinə SIGINT-i «ignore» edir və runner səliqəli dayana bilmir
runner_exec ./run.sh --once &
listener=$!
set +m
trap 'kill -TERM "$listener" 2>/dev/null || true' TERM INT

# Nəzarətçi: pauza/disk qapısı boş listener-i dayandırır; büdcə və ya kritik disk gedən job-u kəsir.
(
  tick=0
  while sleep 5; do
    tick=$((tick + 1)); reason=""; free="$(free_gb)"
    if [ "${free:-99}" -lt "$ABORT_FREE_GB" ]; then reason="host diskində ${free} GB < ${ABORT_FREE_GB} GB"
    elif [ $((tick % 6)) -eq 0 ] && used="$(used_data_mb)" && [ "$used" -gt "$BUDGET_MB" ]; then
      reason="disk büdcəsi aşıldı: ${used} MB > ${BUDGET_MB} MB"
    elif ! busy && why="$(closed)"; then reason="$why"
    fi
    [ -n "$reason" ] || continue
    log "runner dayandırılır: $reason"
    kill -TERM "$listener" 2>/dev/null || true
    sleep 45
    pkill -KILL -u 1001 2>/dev/null || true
    exit 0
  done
) &

rc=0
wait "$listener" || rc=$?
wait "$listener" 2>/dev/null || true
log "runner çıxdı (rc=$rc) — konteyner təmiz mühitlə yenidən başlayacaq"
[ $((SECONDS - started)) -ge 30 ] || sleep 30
exit 0
