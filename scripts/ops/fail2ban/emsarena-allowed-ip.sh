#!/bin/sh
# EMSArena — «İcazəli IP-lər» fail2ban üçün (sahib 2026-12-23) → /usr/local/lib/emsarena/allowed-ip.sh
#
# fail2ban `ignorecommand`: çıxış 0 → ünvan ban olunmur, 1 → adi qayda. Siyahı saytdakı «IP blokları → İcazəli
# IP-lər»dir (monitoring_ipallowrule): RİM oradan əlavə edir, çıxarır və ya müddət bitir — serverdə heç nə etmək lazım
# deyil. İstənilən xətada (baza dayanıb, cədvəl yoxdur, vaxt bitdi) cavab 1-dir: qoruma sönmür.
# Parol çap olunmur — psql konteynerin öz mühiti ilə işləyir (db_backup.sh kimi).
ip="${1:-}"
case "$ip" in
  '' | *[!0-9A-Fa-f:.]*) exit 1 ;;
esac
found="$(
  printf '%s\n' "SELECT 1 FROM monitoring_ipallowrule WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now()) AND :'ip'::inet <<= network::inet LIMIT 1;" |
    timeout 5 docker exec -i "${PG_CONTAINER:-emsarena-postgres}" sh -c \
      'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -X -q -t -A -v ON_ERROR_STOP=1 -v ip="$1" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
      sh "$ip" 2>/dev/null
)" || exit 1
[ "$found" = "1" ]
