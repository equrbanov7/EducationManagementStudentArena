#!/usr/bin/env bash
# Demo məlumatını (video.* hesabları, Demo-24 İT jurnalı) QA KLON bazasında ilkin vəziyyətə qaytarır.
# İstifadə: ./reset-demo.sh [muraciet|sillabus|jurnal …]   (arqumentsiz: muraciet + sillabus)
# YALNIZ klon (:55433, emsarena_rehearsal_*) — başqa bazada dayanır.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE/../.."
ROOT="$(pwd)"
DB="${TUTORIAL_DB:-emsarena_rehearsal_a0d170000901}"
case "$DB" in emsarena_rehearsal_*) ;; *) echo "Yalnız klon bazası (emsarena_rehearsal_*) icazəlidir: $DB" >&2; exit 2 ;; esac
PW=$(grep "^STAGING_OWNER_PASSWORD=" "$ROOT/.claude/staging.env" | cut -d= -f2- | tr -d "\"'")
MODE="$(IFS=,; echo "${*:-muraciet,sillabus}")"
export RESET_MODE="$MODE" DATABASE_URL="postgres://emsarena_staging:${PW}@127.0.0.1:55433/${DB}"
export DJANGO_SETTINGS_MODULE=config.settings.local USE_REDIS=False
cd "${TUTORIAL_CODE:-$ROOT}"
"$ROOT/venv/bin/python" manage.py shell < "$HERE/reset_demo.py" 2>&1 | grep -v "objects imported"
