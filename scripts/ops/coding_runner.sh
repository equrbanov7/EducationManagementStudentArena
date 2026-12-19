#!/usr/bin/env bash
# Kod icra serveri (Piston) — prod-da yandır / söndür / vəziyyət (sahib 2026-12-19: «söndürüb yandırmaq olsun»).
#
#   coding_runner.sh status   — konteyner, runtime-lar, resurs istifadəsi, açar, aktiv kod imtahanı cəhdləri
#   coding_runner.sh on       — COMPOSE_PROFILES-ə `coding` (deploy-lar konteyneri saxlasın), konteyneri qaldır,
#                               sağlamlığı gözlə, 4 runtime-ı quraşdır, tətbiqin öz yolu ilə smoke, açarı yandır
#   coding_runner.sh off      — açarı söndür (aktiv cəhd varsa FORCE=yes olmadan rədd), konteyneri dayandır və sil,
#                               COMPOSE_PROFILES-dən `coding`-i çıxar (paket volume-u qalır — növbəti `on` sürətlidir)
#   coding_runner.sh smoke    — yalnız smoke (python/javascript/c++/java)
#
# Piston-un limitləri docker-compose.prod.yml-dədir: 2 CPU, 4 GB, cpu_shares 256 (app-dən aşağı prioritet),
# 16 paralel iş; şəbəkəsi yalnız coding-net (DB/Redis görünmür). APP_DIR-də işlədilir.
set -euo pipefail

ACTION="${1:-status}"
COMPOSE=(docker compose -f docker-compose.prod.yml)
CONTAINER=emsarena-piston
# Paket adları Piston indeksindəkidir: javascript → node, c++ → gcc (bench 2026-12-19: «javascript»/«c++» POST 404).
PACKAGES=("python 3.12.0" "node 20.11.1" "gcc 10.2.0" "java 15.0.2")

app_index() {
  docker ps --filter label=com.docker.compose.service=app --filter status=running --format '{{.Names}}' \
    | sed -E 's/.*-([0-9]+)$/\1/' | sort -n | head -n1
}

manage() {
  "${COMPOSE[@]}" exec -T --index "$(app_index)" app python manage.py coding_exams "$@"
}

set_profile() {  # set_profile add|remove
  local mode="$1" current new
  touch .env
  current="$(grep -E '^COMPOSE_PROFILES=' .env | tail -n1 | cut -d= -f2- || true)"
  new="$(printf '%s' "$current" | tr ',' '\n' | grep -v -x -e coding -e '' || true)"
  [ "$mode" = add ] && new="$(printf '%s\ncoding' "$new")"
  new="$(printf '%s' "$new" | grep -v -x '' | paste -sd, - || true)"
  cp .env ".env.bak.$(date +%Y%m%d-%H%M%S)"
  grep -v -E '^COMPOSE_PROFILES=' .env > .env.tmp || true
  [ -n "$new" ] && printf 'COMPOSE_PROFILES=%s\n' "$new" >> .env.tmp
  mv .env.tmp .env
  chmod 600 .env
  echo "COMPOSE_PROFILES=${new:-<boş>}"
}

wait_healthy() {
  local state
  for _ in $(seq 1 60); do
    state="$(docker inspect -f '{{.State.Health.Status}}' "$CONTAINER" 2>/dev/null || echo missing)"
    [ "$state" = healthy ] && { echo "piston: healthy"; return 0; }
    sleep 3
  done
  echo "piston sağlam olmadı (son vəziyyət: ${state})" >&2
  docker logs --tail 60 "$CONTAINER" >&2 || true
  return 1
}

install_runtimes() {
  local pkg lang ver
  for pkg in "${PACKAGES[@]}"; do
    lang="${pkg% *}"; ver="${pkg#* }"
    echo "→ runtime ${lang} ${ver}"
    # Konteynerin öz node-u ilə (curl/wget-ə bel bağlamırıq); artıq quraşdırılıbsa Piston 400 qaytarır — normaldır.
    docker exec -e LANG_NAME="$lang" -e LANG_VER="$ver" "$CONTAINER" node -e '
      const http = require("http");
      const body = JSON.stringify({language: process.env.LANG_NAME, version: process.env.LANG_VER});
      const req = http.request({host: "localhost", port: 2000, path: "/api/v2/packages", method: "POST",
        headers: {"Content-Type": "application/json", "Content-Length": Buffer.byteLength(body)}}, (res) => {
        let out = ""; res.on("data", (c) => out += c);
        res.on("end", () => { console.log("  ", res.statusCode, out.slice(0, 160)); });
      });
      req.setTimeout(600000); req.on("error", (e) => { console.error("  ERR", e.message); process.exit(1); });
      req.end(body);'
  done
}

show_status() {
  echo "── konteyner ──"
  docker ps -a --filter "name=^${CONTAINER}$" --format '{{.Names}}\t{{.Status}}\t{{.Image}}' || true
  if docker inspect "$CONTAINER" >/dev/null 2>&1; then
    docker stats --no-stream --format 'CPU {{.CPUPerc}}  MEM {{.MemUsage}}  PIDS {{.PIDs}}' "$CONTAINER" || true
    echo "── runtime-lar ──"
    docker exec "$CONTAINER" node -e '
      require("http").get("http://localhost:2000/api/v2/runtimes", (r) => { let b = ""; r.on("data", (c) => b += c);
        r.on("end", () => { try { JSON.parse(b).forEach((x) => console.log("  ", x.language, x.version)); }
          catch (e) { console.log(b.slice(0, 300)); } }); }).on("error", (e) => console.log("  ERR", e.message));' || true
  fi
  echo "── .env ──"
  grep -E '^COMPOSE_PROFILES=' .env || echo "COMPOSE_PROFILES=<yoxdur>"
  echo "── açar / aktiv cəhdlər ──"
  manage --status || true
}

case "$ACTION" in
  status)
    show_status
    ;;
  smoke)
    manage --smoke
    ;;
  on)
    set_profile add
    "${COMPOSE[@]}" --profile coding up -d piston
    wait_healthy
    install_runtimes
    manage --smoke
    manage --on
    show_status
    ;;
  off)
    if [ "${FORCE:-no}" = yes ]; then manage --off --force; else manage --off; fi
    "${COMPOSE[@]}" --profile coding stop piston || true
    "${COMPOSE[@]}" --profile coding rm -f piston || true
    set_profile remove
    show_status
    ;;
  *)
    echo "İstifadə: $0 status|on|off|smoke" >&2
    exit 2
    ;;
esac
