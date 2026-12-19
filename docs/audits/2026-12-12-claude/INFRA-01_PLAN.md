# INFRA-01 — owner (superuser) DB URL-ni app/celery konteynerlərindən çıxarmaq: plan

> **İcra: 2026-12-16 (kod; serverdə yoxlama deploy-dan sonra)** (sahibin tapşırığı). Aşağıdakı plan tarixçə üçün saxlanılır.
>
> **Yoxlanıldı 2026-12-19 (təhlükəsizlik sərtləşdirməsi):** BİTİB. `x-app-env`-də `MIGRATION_DATABASE_URL` yoxdur; `release` servisi (`profiles: ["release"]`) yeganə sahibidir; `remote_deploy.sh` / `seed_database.sh` / CI `run --rm -T release` işlədir; app və `prod-entrypoint.sh` defoltu `RUN_RELEASE_ON_START=false`; `release.sh` owner URL-siz + `EMS_DB_ROLE_ENFORCE=error`-da dayanır. Testlər: `tests/test_infra_owner_db_url_isolation_2026_12_16.py`.

Təhlükəsizlik auditi 2026-12-12. Sahib təsdiq edib, amma bu dəyişiklik prod `.env` / deploy yoluna toxunduğu
üçün ayrıca PR kimi gedir: bu gün 1, 2 və 4 (EXAMS-02, EXAMSCORE-02, PLAT-05) göndərildi.

## İndiki vəziyyət (yoxlanılıb)

- App sorğuları artıq məhdud rol `emsarena_app` ilə işləyir (NOSUPERUSER, NOBYPASSRLS): `DATABASE_URL` bu rola baxır.
- Deploy preflight `.env`-də `EMS_DB_ROLE_ENFORCE=error` tələb edir (`tests/test_deploy_preflight.py`).
- **Qalan risk:** `docker-compose.prod.yml`-in `x-app-env` anchor-unda
  `MIGRATION_DATABASE_URL: postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@pgbouncer:5432/...` var. Bu anchor
  `app` (8 replika), `celery_worker`, `celery_worker_heavy`, `celery_beat` servislərinin hamısına birləşir.
  App prosesində RCE olarsa, təcavüzkar `env` ilə owner parolunu oxuyur və RLS-i keçir.
- Miqrasiya hara işləyir: `docker/release.sh` `MIGRATION_DATABASE_URL` varsa onu `DATABASE_URL` edir və
  `EMS_DB_ROLE_ENFORCE=off` qoyur. Bu skripti 4 yol çağırır:
  1. `scripts/deploy/remote_deploy.sh` — `docker compose run --rm -e RUN_RELEASE_ON_START=false app /app/docker/release.sh`.
  2. `scripts/deploy/seed_database.sh` — eyni `run app` ilə.
  3. `docker/prod-entrypoint.sh` — `RUN_RELEASE_ON_START` defolt `true`: hər app konteyneri açılışda release edir,
     əgər compose-da `false` verilməyibsə.
  4. Self-heal (`scripts/ops/selfheal/emsarena-converge.sh`) — artıq `RUN_RELEASE_ON_START=false`.

## Dəyişiklik (ayrıca PR)

1. `x-app-env`-dən `MIGRATION_DATABASE_URL`-i sil.
2. Yeni bir dəfəlik servis `release` (`profiles: ["release"]`, image = `APP_IMAGE`, `<<: *app-env` +
   yalnız burada `MIGRATION_DATABASE_URL`, `command: /app/docker/release.sh`, `restart: "no"`).
   `profiles` sayəsində adi `docker compose up` onu qaldırmır.
3. `remote_deploy.sh` və `seed_database.sh`: `run --rm ... app /app/docker/release.sh` → `run --rm -T release`.
4. `app` servisində `RUN_RELEASE_ON_START: ${RUN_RELEASE_ON_START:-false}` (defolt `false`). `prod-entrypoint.sh`
   da `false` defoltuna keçir. Release yalnız deploy addımında işləyir. Self-heal onsuz da belədir.
5. `release.sh`: `MIGRATION_DATABASE_URL` boşdursa və `EMS_DB_ROLE_ENFORCE=error`-dursa, aydın xəta ilə dayan
   (məhdud rolla `migrate` DDL-də yarımçıq qalmasın).
6. Testlər (pytest, compose YAML oxunur):
   - `app`/`celery_*` env-ində `MIGRATION_DATABASE_URL` yoxdur;
   - `release` servisində var və `profiles`-dədir;
   - deploy skriptləri `run --rm -T release` çağırır;
   - entrypoint defoltu `false`-dur.
   Mövcud `tests/test_deploy_rolling_app_2026_12_12.py`, `test_w2_deploy_rollback.py`,
   `test_infra_power_outage_selfheal.py` yaşıl qalmalıdır.

## Prod `.env` addımları

Prod `.env`-ə yeni dəyişən **lazım deyil**: `POSTGRES_USER` / `POSTGRES_PASSWORD` yerində qalır, çünki postgres
və backup sidecar onları işlədir. Yalnız compose interpolasiyası dəyişir.

## Dry-run (deploy-dan əvvəl, serverdə, yalnız oxu)

```bash
docker compose -f docker-compose.prod.yml config | grep -n "MIGRATION_DATABASE_URL"   # yalnız release servisində
docker compose -f docker-compose.prod.yml --profile release config --services | grep release
docker compose -f docker-compose.prod.yml run --rm -T release python manage.py migrate --plan | tail -5
```

Deploy-dan sonra:

```bash
docker compose -f docker-compose.prod.yml exec -T app env | grep -c MIGRATION_DATABASE_URL   # 0 olmalıdır
docker compose -f docker-compose.prod.yml exec -T app python manage.py shell -c \
  "from django.db import connection as c; cur=c.cursor(); cur.execute('select current_user, rolsuper, rolbypassrls from pg_roles where rolname=current_user'); print(cur.fetchone())"
# ('emsarena_app', False, False)
```

## Geri qaytarma

- Kod: əvvəlki image ilə `remote_deploy.sh` rollback yolu (`APP_IMAGE=<əvvəlki> RUN_RELEASE_ON_START=false docker compose up -d --no-build app celery_*`).
  Köhnə compose faylı `git revert` ilə geri gəlir. Miqrasiya sxemi dəyişmədiyi üçün DB-ni bərpa etmək lazım deyil.
- Release servisi işləməsə: owner rolu ilə əl ilə
  `docker compose run --rm -T -e MIGRATION_DATABASE_URL=... app /app/docker/release.sh`.

## Qaydalar

- Canlı imtahan zamanı deploy yoxdur (`exam_activity_probe`, «Canlı zal 0»).
- #710-un rolling deploy-u ilə birgə yoxlanılır: release bir dəfə, app replikaları növbə ilə.
