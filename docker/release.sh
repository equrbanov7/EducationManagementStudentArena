#!/bin/sh
set -eu

# Keep database schema and collected static assets in sync with the latest
# image/code before the web container starts serving traffic.
#
# EXAM-P0-01: miqrasiyalar DDL (ALTER TABLE və s.) tələb etdiyi üçün owner
# rolu ilə işləyir — MIGRATION_DATABASE_URL varsa runtime DATABASE_URL-i
# əvəz edir. Rol-yoxlama check-i bu addım üçün söndürülür, çünki owner-in
# superuser olması burada qanunidir.
if [ -n "${MIGRATION_DATABASE_URL:-}" ]; then
  export DATABASE_URL="$MIGRATION_DATABASE_URL"
  export EMS_DB_ROLE_ENFORCE="off"
elif [ "${EMS_DB_ROLE_ENFORCE:-}" = "error" ]; then
  # INFRA-01 (2026-12-16): owner URL-i yalnız compose-un `release` servisindədir. app/celery
  # konteynerində məhdud rolla `migrate` DDL-də yarımçıq qalardı — başlamadan dayan.
  echo "release.sh: MIGRATION_DATABASE_URL yoxdur. Miqrasiyanı 'docker compose -f docker-compose.prod.yml run --rm -T release' ilə işlədin." >&2
  exit 78
fi
python manage.py migrate --noinput
python manage.py collectstatic --noinput
