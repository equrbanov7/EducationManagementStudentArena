#!/usr/bin/env bash
# INFRA-01 yoxlaması — OXU-YALNIZ: «sahib baza parolu daimi işləyən tətbiq konteynerlərində qalmayıb».
#
# `.github/workflows/prod-audit.yml` input `scope=dbrole` (~30 s). Hər işləyən app / celery konteyneri üçün:
#   * MIGRATION_DATABASE_URL, POSTGRES_PASSWORD mühitdə var / yox;
#   * mühitdəki hər hansı dəyərdə postgres sahib parolu keçir / keçmir;
#   * tətbiqin real baza rolu, superuser və RLS-i yan keçmə hüququ (gözlənilən: hər ikisi yox).
# SİRR ÇAP OLUNMUR: yalnız açar adı, «var / yox» və rol adı. Tapıntı varsa çıxış kodu 1-dir.
set -uo pipefail
APP_DIR="${APP_DIR:-/home/wcu/EducationManagementStudentArena}"
COMPOSE="docker compose -f docker-compose.prod.yml"
cd "$APP_DIR" || { echo "APP_DIR tapılmadı: $APP_DIR"; exit 1; }
FAIL=0
ok()  { echo "- ✅ $*"; }
bad() { echo "- ❌ $*"; FAIL=$((FAIL+1)); }

echo "# Baza icazələri — $(date -u +%Y-%m-%dT%H:%M:%SZ)"
PG=$($COMPOSE ps -q postgres 2>/dev/null | head -1)
OWNER_PW=""
[ -n "$PG" ] && OWNER_PW=$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$PG" | sed -n 's/^POSTGRES_PASSWORD=//p')
[ -n "$OWNER_PW" ] || bad "postgres konteynerindən sahib parolu oxunmadı — müqayisə mümkün deyil"

for svc in app celery_worker celery_worker_heavy celery_beat; do
  ids=$($COMPOSE ps -q "$svc" 2>/dev/null)
  if [ -z "$ids" ]; then bad "$svc: işləyən konteyner yoxdur"; continue; fi
  for cid in $ids; do
    name=$(docker inspect --format '{{.Name}}' "$cid" | sed 's#^/##')
    vars=$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$cid")
    found=""
    for key in MIGRATION_DATABASE_URL POSTGRES_PASSWORD; do
      grep -q "^${key}=" <<<"$vars" && found="$found $key"
    done
    # Parol əmr sətrinə düşmür (bash-ın öz müqayisəsi).
    if [ -n "$OWNER_PW" ] && [[ "$vars" == *"$OWNER_PW"* ]]; then found="$found (sahib parolu dəyərdə)"; fi
    if [ -n "$found" ]; then bad "$name: sahib girişi VAR —$found"; else ok "$name: sahib girişi yoxdur"; fi
  done
done

ROLE=$($COMPOSE exec -T app python manage.py shell -c "
from django.db import connection
with connection.cursor() as c:
    c.execute('SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user')
    print('ROLE', *c.fetchone())
" 2>/dev/null | tr -d '\r' | sed -n 's/^ROLE //p')
case "$ROLE" in
  *" False False") ok "tətbiqin rolu: ${ROLE%% *} (superuser deyil, RLS-i yan keçmir)" ;;
  "") bad "tətbiqin baza rolu oxunmadı" ;;
  *) bad "tətbiqin rolu artıq hüquqludur: $ROLE" ;;
esac

LEFT=$(docker ps -a --filter "label=com.docker.compose.service=release" --format '{{.Names}} {{.Status}}')
if [ -n "$LEFT" ]; then bad "release konteyneri silinməyib: $LEFT"; else ok "birdəfəlik release konteyneri qalmayıb"; fi
echo; echo "Tapıntı: $FAIL"
[ "$FAIL" -eq 0 ]
