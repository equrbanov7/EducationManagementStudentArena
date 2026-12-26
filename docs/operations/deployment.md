# EMS Arena — Production Deployment Guide

> **Audience:** Engineers performing a first-time or update deployment of EMS Arena.
> After reading this document you should be able to deploy the application from
> scratch using only Docker Compose and the environment variables listed here.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Prerequisites](#2-prerequisites)
3. [Environment Variables Reference](#3-environment-variables-reference)
   - [Build-time vs. Runtime Variables](#build-time-vs-runtime-variables)
4. [First-Time Deployment](#4-first-time-deployment)
5. [Update / Re-deploy](#5-update--re-deploy)
   - [5.2 2026-09-14 dəyişikliklər — ilk deploy yoxlama siyahısı](#52-2026-09-14-dəyişikliklər--sahibin-ilk-deploy-u-üçün-yoxlama-siyahısı)
   - [5.4 2026-09-28 audit (F2) — image patching, dependency lock, DB timeouts, admission control](#54-2026-09-28-audit-f2--image-patching-dependency-lock-db-timeouts-admission-control)
6. [Static & Private Media Handling](#6-static--private-media-handling)
7. [Health Check & Smoke Test Verification](#7-health-check--smoke-test-verification)
8. [Rollback Plan](#8-rollback-plan)
9. [Secrets Management Checklist](#9-secrets-management-checklist)

---

## 1. Architecture Overview

```
Internet
│  HTTPS (443)
▼
┌──────────────────────────────────────────────────┐
│  Docker host (emsarena-network bridge)           │
│                                                  │
│  ┌─────────┐   HTTP   ┌─────────────────────┐   │
│  │  Nginx  │ ──────▶  │  Daphne (port 8000) │   │
│  │ :80/443 │          │  Django ASGI app     │   │
│  └────┬────┘          └─────────┬───────────┘   │
│       │                         │                │
│  Static / Media            ┌────┴────┐  ┌──────┐ │
│  (Docker volumes)          │Postgres │  │Redis │ │
└──────────────────────────────────────────────────┘
```

**SSL termination strategy — direct edge:**
- Public DNS points directly to this host; there is no CDN/load balancer.
- Nginx listens on ports **80/443** and terminates TLS with a public-CA
  certificate stored outside Git.
- Nginx discards inbound `X-Forwarded-For` / `X-Forwarded-Proto` and derives
  both from the direct TCP connection, so clients cannot spoof exam-center IP
  allowlists or rate-limit identity.

---

## 2. Prerequisites

| Tool | Minimum version | Notes |
|------|----------------|-------|
| Docker Engine | 24.x | `docker --version` |
| Docker Compose plugin | 2.20 | `docker compose version` |
| Git | 2.x | For pulling the repository |
| Public DNS + public IPv4/IPv6 | — | A/AAAA must point directly to the Docker host/NAT |
| Public-CA TLS certificate | — | Full chain + matching private key for `HEALTHCHECK_HOST` |

No Python, PostgreSQL, or Redis installation is needed on the host — all
services run inside Docker containers.

### Host sizing (infra audit 2026-09-14, P3-10)

Compose `deploy.resources.limits.memory` defaults add up to **≈ 36 GB for one
replica of everything**; with the deploy script defaults `APP_REPLICAS=8`
(4 GB each) and `CELERY_REPLICAS=2` (1 GB each) the ceiling is **≈ 65 GB**.
Limits are ceilings, not reservations, but the host must be able to honour the
steady-state sum of the big ones or the kernel OOM-kills the wrong container.

| Service (env knob) | Default limit | Note |
|---|---|---|
| `postgres` (`POSTGRES_MEM_LIMIT`) | 16 GB | `shared_buffers` 2 GB + `effective_cache_size` 6 GB defaults assume ≥ 8 GB really available |
| `app` × `APP_REPLICAS` (`APP_MEM_LIMIT`) | 4 GB × 8 | 2 GB for the process + up to 2 GB for the upload tmpfs (`APP_UPLOAD_TMPFS_SIZE`, RAM used only while an upload is in flight; one upload takes 3 × its size, measured 2026-12-27; when full, that request gets 500 and the container keeps running). `APP_UPLOAD_TMPDIR=/tmp` returns to disk buffering. Daphne; one OS thread **per in-flight request** (`ASGI_THREADS` does NOT cap sync views), ~1 core of Python per replica (GIL). Concurrency per replica is capped by `MAX_INFLIGHT_REQUESTS` (default 32 → 503 + `Retry-After`); keep `MAX_INFLIGHT_REQUESTS × APP_REPLICAS ≲ PGBOUNCER_DEFAULT_POOL_SIZE + RESERVE` — see §5.4 and `docs/performance/OPTIMIZATION_5000_USERS.md` §4.1 |
| `piston` (`PISTON_MEM_LIMIT`) | 4 GB | code-runner sandbox; drop to 1 GB if lab tasks are off |
| `redis` (`REDIS_MEM_LIMIT`) | 4 GB | must stay above `REDIS_MAXMEMORY` (default 3 GB) |
| `celery_worker_heavy` / `celery_worker` × `CELERY_REPLICAS` | 2 GB / 1 GB × 2 | exports, imports, AI |
| observability (prometheus, loki, grafana, cadvisor, exporters, alertmanager, promtail) | ≈ 2 GB | |
| nginx, pgbouncer, backup, beat, arp-agent | ≈ 2.1 GB | nginx includes a 512 MB tmpfs for `/sened-dovriyyesi/` request bodies |

Rule of thumb for a **32 GB** host: `POSTGRES_MEM_LIMIT=10G`,
`POSTGRES_SHARED_BUFFERS=2GB`, `POSTGRES_EFFECTIVE_CACHE_SIZE=5GB`,
`APP_REPLICAS=4`, `APP_UPLOAD_TMPDIR=/tmp`, `APP_MEM_LIMIT=2048M`,
`PISTON_MEM_LIMIT=1G`, `REDIS_MAXMEMORY=2gb`, `REDIS_MEM_LIMIT=2560M` → ≈ 26 GB
ceiling. A **64 GB** host is at the edge with the defaults: use `APP_REPLICAS=6`. Check the running picture with `docker stats --no-stream` after the first
exam session and tighten from there.

---

## 3. Environment Variables Reference

Create a `.env` file in the repository root (next to `docker-compose.prod.yml`)
before running any `docker compose` command.  Never commit this file.

### Required variables

| Variable | Example | Description |
|----------|---------|-------------|
| `SECRET_KEY` | `<50+ random chars>` | Django secret key. Generate with `python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"` |
| `POSTGRES_DB` | `emsarena` | PostgreSQL database name |
| `POSTGRES_USER` | `emsarena` | PostgreSQL username |
| `POSTGRES_PASSWORD` | `<strong password>` | PostgreSQL password |
| `DATABASE_URL` | `postgres://emsarena:<pw>@postgres:5432/emsarena` | Full database URL passed to Django |
| `REDIS_PASSWORD` | `<strong password>` | Redis `--requirepass` value |
| `REDIS_URL` | `redis://:${REDIS_PASSWORD}@redis:6379/0` | Full Redis URL (channel layer) |
| `ALLOWED_HOSTS` | `10.0.2.42,localhost,127.0.0.1` | Comma-separated list of valid `Host` headers (LAN IP-based; public domain retired) |
| `CSRF_TRUSTED_ORIGINS` | `https://10.0.2.42` | Comma-separated origins for CSRF validation |
| `SITE_URL` | `https://10.0.2.42` | Canonical site URL (used in emails, WebSocket CSP) |
| `EDGE_PROXY_MODE` | `lan` | `lan` (intranet, no public DNS — current production) or `direct` (public domain straight to this server); proxy/CDN values block deploy |
| `DIRECT_ORIGIN_IPS` | `<server-public-ip>` | `direct` mode only: exact comma/space-separated public DNS A/AAAA set; deploy fails on mismatch |
| `HEALTHCHECK_HOST` | `10.0.2.42` | Host header for deploy health probes; must be covered by the TLS cert SAN |
| `TLS_ALLOW_SELF_SIGNED_LOCAL` | `true` (lan) / `false` (direct) | lan mode accepts a self-signed cert whose SAN covers the LAN IP |
| `TLS_CERT_MIN_VALIDITY_SECONDS` | `604800` | Reject a certificate expiring inside this window |
| `ADMIN_URL_PREFIX` | `manage/` | Non-default Django admin path. Must not be `admin/` in production. |
| `ADMIN_ALLOWED_IPS` | `203.0.113.10,198.51.100.20` or blank | Comma-separated allowlist of source IPs permitted to access the admin panel. Leave blank to disable the IP restriction entirely. |

### Optional / feature variables

| Variable | Default | Description |
|----------|---------|-------------|
| `APP_IMAGE` | `emsarena-prod:latest` | Docker image tag used by `app`/`celery_*`. `remote_deploy.sh` exports `emsarena-prod:<git sha>` for the rollout and re-tags `latest` only after the health gate passes (§8); CI uses `emsarena-prod:ci` |
| `EMAIL_BACKEND` | `django.core.mail.backends.smtp.EmailBackend` | Email backend class. Override with `anymail` backend for SendGrid/SES |
| `EMAIL_HOST` | `smtp-relay.brevo.com` | SMTP server hostname |
| `EMAIL_PORT` | `587` | SMTP server port |
| `EMAIL_USE_SSL` | `False` | Keep `False` for Brevo STARTTLS |
| `EMAIL_USE_TLS` | `True` | Use explicit STARTTLS (port 587) |
| `EMAIL_TIMEOUT` | `10` | SMTP connection timeout in seconds |
| `BREVO_SMTP_LOGIN` | _(empty)_ | Brevo SMTP login like `xxxx@smtp-brevo.com` |
| `BREVO_SMTP_KEY` | _(empty)_ | Brevo SMTP key used as the password |
| `BREVO_EMAIL` | `no-reply@emsarena.com` | Visible sender mailbox |
| `BREVO_FROM_EMAIL` | `no-reply@emsarena.com` | Optional explicit sender override |
| `DEFAULT_FROM_EMAIL` | `no-reply@emsarena.com` | From address for system emails |
| `SENTRY_DSN` | _(empty)_ | Sentry error-tracking DSN. Leave blank to disable |
| `LIVE_EXAM_PUBLIC_HOST` | `emsarena.com` | Publicly reachable hostname for live-exam WebSocket connections |
| `LAN_HOST` | `emsarena.com` | Internal hostname used in certain generated links |
| `MEDIA_ACCEL_REDIRECT_URL` | `/internal_media` | Nginx X-Accel-Redirect prefix for private media |
| `DJANGO_LOG_LEVEL` | `INFO` | Log level for the Django logger (`DEBUG`, `INFO`, `WARNING`, `ERROR`) |
| `SECURE_SSL_REDIRECT` | `True` | Set to `False` only in CI or behind a TLS-terminating proxy that already enforces HTTPS |
| `SESSION_COOKIE_SECURE` | `True` | Keep `True` in production |
| `CSRF_COOKIE_SECURE` | `True` | Keep `True` in production |
| `SECURE_HSTS_SECONDS` | `31536000` | HSTS max-age in seconds. Set to `0` only during initial TLS testing |
| `SECURE_HSTS_INCLUDE_SUBDOMAINS` | `True` | Include `includeSubDomains` in HSTS header |
| `SECURE_HSTS_PRELOAD` | `True` | Include `preload` in HSTS header |
| `ADMIN_LOGIN_RATE_LIMIT` | `3/15m` | Rate limit for admin password login attempts |
| `ADMIN_2FA_REQUIRED` | `True` | Keep admin OTP-based 2FA enabled in production |
| `ADMIN_OTP_VERIFY_RATE_LIMIT` | `5/10m` | Rate limit for admin OTP verification attempts |
| `ADMIN_OTP_RESEND_RATE_LIMIT` | `3/10m` | Rate limit for resending admin OTP codes |
| `APP_STOP_GRACE_PERIOD` | `130s` | Infra audit 2026-09-13 P2-3: SIGTERM→SIGKILL window for `app`. Must stay ≥ `DAPHNE_APPLICATION_CLOSE_TIMEOUT` + 10 s (Daphne drains in-flight exam submits/WebSockets). Workers use fixed 300 s / 900 s (task hard limits), Postgres 60 s |
| `EMSARENA_NETWORK_SUBNET` / `EMSARENA_NETWORK_GATEWAY` | `172.18.0.0/16` / `172.18.0.1` | Infra audit P2-4: bridge network IPAM pin. The gateway **must equal** `ARP_AGENT_BIND` (arp-agent binds there with `network_mode: host`) and `EXAM_ARP_AGENT_URL` — otherwise the exam-centre gate fails closed. See §5 note before changing |
| `ARP_AGENT_CPU_LIMIT` / `ARP_AGENT_MEM_LIMIT` | `0.1` / `64M` | Infra audit P2-4: arp-agent sidecar limits (stdlib http.server ≈ 15 MB RSS) |
| `WATCHDOG_REPEAT_INTERVAL` | `24h` | Infra audit P1-3: how often the always-firing `Watchdog` alert re-sends its "monitoring chain alive" heartbeat e-mail (`heartbeat` receiver). If the mail stops arriving, Prometheus→Alertmanager→SMTP is broken |
| `DEPLOY_CHECK_FAIL_LEVEL` | `WARNING` | Infra audit 2026-09-14 P3-16: level at which the in-image `manage.py check --deploy` preflight aborts the deploy. `WARNING` matches CI (`_security.yml`); set `ERROR` in `.env` only as a documented, temporary relaxation (warnings are still printed loudly) |
| `SKIP_PREDEPLOY_BACKUP` | `0` | Infra audit 2026-09-14 P2-5: `1` skips the pre-migration `postgres-backup /backup.sh` dump. A failing dump otherwise aborts the deploy before `release.sh` (fail-closed) |
| `DEPLOY_ROLLBACK_ON_FAILURE` | `true` | Infra audit P2-5: on a failed health/HTTP gate, recreate `app`/`celery_*` from the previously running image tag (captured before the rollout). `false` leaves the failed release running for inspection |
| `DEPLOY_KEEP_RELEASE_IMAGES` | `3` | Infra audit P2-5: how many older `emsarena-prod:<sha>` tags to keep besides the current and the rollback target; older ones are removed after a successful deploy |
| `HEALTHCHECK_HOST` | `127.0.0.1` (deploy) / `10.0.2.42` (blackbox) | Host header the deploy health-gate and the blackbox probes send to nginx (must be in `ALLOWED_HOSTS`). Infra audit 2026-09-14 P3-9: the blackbox config is rendered from this variable at container start instead of a hard-coded IP |
| `POSTGRES_JIT` | `off` | Perf measurement EX-12 (2026-09-14): passed to `postgres` as `-c jit=…`. RLS policies inflate plan cost past `jit_above_cost` (100 000) and JIT compilation turned a 2.7 ms OLTP query into 158 ms. Keep `off` for this OLTP profile; only set `on` for an explicit analytics experiment |

### Build-time vs. Runtime variables

Two categories of environment variables exist:

**Build-time ARGs** (only used during `docker build`, not present in the
running container):

| ARG | Purpose |
|-----|---------|
| `BUILD_SECRET_KEY` | Dummy SECRET_KEY so `collectstatic` can import production settings without real secrets |
| `BUILD_DATABASE_URL` | Dummy DB URL (`sqlite:////tmp/build.db`) so settings load cleanly |
| `BUILD_ALLOWED_HOSTS` | Dummy hosts (`localhost,127.0.0.1`) for the settings import |

These are passed via `build-args` in `docker compose build` or the CI
workflow.  They contain placeholder values and are **never written to the
final image's environment**.

**Runtime ENV variables** (injected at container start via `.env` or
orchestrator secrets):

All variables in the Required/Optional tables above are runtime variables.
They are read by `config/settings/production.py` when Django starts.
Never bake real secrets into the image; always inject them at runtime.

---

## 4. First-Time Deployment

### Step 1 — Clone and configure

```bash
git clone https://github.com/equrbanov7/EducationManagementStudentArena.git
cd EducationManagementStudentArena

# Create the runtime secrets file (never commit this)
cp /dev/null .env
```

Populate `.env` with all **required** variables from the table above, for example:

```dotenv
SECRET_KEY=<generate with the django command above>
POSTGRES_DB=emsarena
POSTGRES_USER=emsarena
POSTGRES_PASSWORD=<strong-password>
DATABASE_URL=postgres://emsarena:<strong-password>@postgres:5432/emsarena
REDIS_PASSWORD=<strong-redis-password>
REDIS_URL=redis://:<strong-redis-password>@redis:6379/0
ALLOWED_HOSTS=emsarena.com,www.emsarena.com
CSRF_TRUSTED_ORIGINS=https://emsarena.com,https://www.emsarena.com
SITE_URL=https://emsarena.com
LAN_HOST=emsarena.com
LIVE_EXAM_PUBLIC_HOST=emsarena.com
ADMIN_URL_PREFIX=manage/
ADMIN_ALLOWED_IPS=
ADMIN_LOGIN_RATE_LIMIT=3/15m
ADMIN_2FA_REQUIRED=True
ADMIN_OTP_VERIFY_RATE_LIMIT=5/10m
ADMIN_OTP_RESEND_RATE_LIMIT=3/10m
```

Leaving `ADMIN_ALLOWED_IPS` empty disables the admin IP allowlist, so
superadmins can sign in from any source address while still keeping the
custom admin URL, OTP challenge, and rate limits enabled.

### Step 2 — Build the production image

```bash
docker compose -f docker-compose.prod.yml build
```

Static files are collected inside the image during the build step using
dummy build-time ARGs (no real secrets needed for the build).

### Step 3 — Start the stack

```bash
docker compose -f docker-compose.prod.yml up -d
```

Docker Compose starts the services in dependency order:
`postgres` → `redis` → `app` (runs migrations and refreshes collected statics
via `prod-entrypoint.sh`) → `nginx`.

### Step 4 — Create the superuser

```bash
docker compose -f docker-compose.prod.yml exec app \
    python manage.py createsuperuser
```

### Step 5 — Verify the deployment

See [Section 7 — Health Check & Smoke Test Verification](#7-health-check--smoke-test-verification).

### Step 6 — Point the Load Balancer

Configure your external LB to:
- Accept HTTPS traffic on port 443 using your TLS certificate.
- Forward plain HTTP to the Docker host on **port 80**.
- Set the `X-Forwarded-Proto: https` header on forwarded requests.
- Set `X-Forwarded-For` to the real client IP.

---

## 5. Update / Re-deploy

### Pull new code and rebuild

```bash
# Fetch latest code
git pull origin main

# Rebuild the image (only changed layers are rebuilt thanks to layer caching)
docker compose -f docker-compose.prod.yml build

# Replace containers one by one without full downtime
docker compose -f docker-compose.prod.yml up -d --no-deps app nginx
```

The `prod-entrypoint.sh` script automatically runs `python manage.py migrate`
and `python manage.py collectstatic --noinput` before starting Daphne, so
database migrations and Docker-managed static assets stay current on every
restart.

## 5.1 Automatic CI deploy (self-hosted runner, 2026-07-07)

On every push to `main`, after `ci-success` passes, the `deploy-production` job
in `.github/workflows/ci.yml` auto-deploys to the production server. It runs on
the **self-hosted GitHub Actions runner** installed on the server itself
(`runs-on: [self-hosted, ems-prod]`), so the deploy executes locally on the box — no SSH,
no public IP, and the server's private LAN address does not matter.

The job:
1. `actions/checkout` into the runner workspace;
2. `rsync -a --delete --exclude-from scripts/deploy/rsync-excludes.txt ./ "$APP_DIR/"`
   — mirrors the code into `APP_DIR` (`/home/wcu/EducationManagementStudentArena`)
   while preserving runtime data (`.env`, `media/`, `docker/nginx/certs/`);
3. `bash scripts/deploy/remote_deploy.sh` — docker-compose build (tagged
   `emsarena-prod:<sha>`) + `check --deploy` preflight + pre-deploy DB dump +
   release (migrate/collectstatic) + `up -d` + health gate; on a failed gate
   it rolls the app/worker containers back to the previous tag, on success it
   promotes the tag to `latest` (§8).

Prerequisites on the server: the self-hosted runner service must be active, its
run-as user must be in the `docker` group and own `APP_DIR`, and `APP_DIR/.env`
must exist (never overwritten by the deploy). When the server changes, update
`APP_DIR`/`runs-on` in the `deploy-production` job (no vendor lock-in).

A manual deploy on the server is still possible:

```bash
cd /opt/emsarena/app        # server-side checkout / rsync destination
bash scripts/deploy/remote_deploy.sh   # host-agnostic: build + release + up + health-gate
```

`scripts/deploy/remote_deploy.sh` is host-agnostic (any Docker host works).
Remember: the server `.env` must contain `ALLOWED_HOSTS` including
`localhost,127.0.0.1` (app healthcheck and the nginx `/metrics/` scrape rely
on it) plus `GRAFANA_ADMIN_PASSWORD` and `ALERT_EMAIL_TO` (Faza 1 alerting).

### First-time server setup

Automatic deploys expect these items to exist once on the server:

- `/opt/emsarena/app` — the Docker Compose application directory
- `/opt/emsarena/app/.env` — persistent runtime environment variables
- Docker Engine with the Docker Compose plugin
- Nginx is managed by `docker-compose.prod.yml` and publishes ports `80` and `443`

The workflow never overwrites the application `.env`, so you only need to
set it up once. The live app environment file should remain at:

```bash
/opt/emsarena/app/.env
```

The SSH sync step excludes runtime data such as `.env`, `media/`, and
`docker/nginx/certs/`, so user uploads, public-CA TLS material, and server-side
secrets are preserved across deployments without requiring Git access from
the production host.

### Zero-downtime update checklist

1. Sync the latest application code into `/opt/emsarena/app`
2. Preserve `.env`, `media/`, Docker volumes, and `docker/nginx/certs/`
3. `docker compose -f docker-compose.prod.yml up -d --build`
4. Wait for `emsarena-app` to become healthy
5. Verify `/ping/` and `/health/` before considering the rollout complete.

### Network IPAM pin (infra audit 2026-09-13, P2-4) — one-time check

`docker-compose.prod.yml` now pins `emsarena-network` to `172.18.0.0/16`
(gateway `172.18.0.1`), because `arp-agent` binds to that gateway address and
`app` calls it at `EXAM_ARP_AGENT_URL`. Before the first deploy that carries
this change, confirm the existing network already uses that subnet:

```bash
docker network inspect emsarena_emsarena-network \
  --format '{{range .IPAM.Config}}{{.Subnet}} gw={{.Gateway}}{{end}}'
# expected: 172.18.0.0/16 gw=172.18.0.1
```

- Same subnet → nothing changes on `up -d` (Compose keeps the network).
- Different subnet → Compose never modifies an existing network in place
  (the pinned range only applies when the network is created). Outside exam
  hours run `docker compose -f docker-compose.prod.yml down` (volumes are
  kept) and `up -d` so the network is recreated with the pinned range, **or**
  set `EMSARENA_NETWORK_SUBNET` / `EMSARENA_NETWORK_GATEWAY` / `ARP_AGENT_BIND`
  / `EXAM_ARP_AGENT_URL` in `.env` to the range the host already uses. All
  four must agree (`tests/test_infra_compose_config.py` checks the defaults).

### Graceful stop windows (infra audit 2026-09-13, P2-3)

`stop_grace_period` is now set per service (`app` 130 s, `celery_worker`
300 s, `celery_worker_heavy` 900 s, `postgres` 60 s). A redeploy therefore
waits for in-flight exam submits / WebSockets and running OCR/export tasks
instead of SIGKILL-ing them after Docker's default 10 s. Expect
`docker compose up -d` / `stop` to take up to 15 min when a heavy task is
mid-flight — that is intended; do not shorten it on exam days.

### Postgres JIT off (perf measurement EX-12, 2026-09-14)

`docker-compose.prod.yml` starts `postgres` with `-c jit=${POSTGRES_JIT:-off}`.
With row-level security every policy subplan is added to the planner's cost
estimate; once that estimate crosses `jit_above_cost` (100 000) PostgreSQL
JIT-compiles the query, and on the 20 000-row `exams_examanswer` sandbox a
2.7 ms prefetch became **158 ms** (103 ms of it JIT emission). The ORM's real
queries sit below the threshold today, but a larger `IN (...)` list or more
options per question can cross it, so JIT is disabled for the OLTP profile.
The setting is applied on the next `postgres` container recreate (it is a
server start parameter, not a reload) — see the 2026-09-14 checklist in §5.2.

### Daphne proxy headers (infra audit 2026-09-14, P3-12)

> Opt-in alternative server (`ASGI_SERVER=uvicorn`, `ASGI_WORKERS=N`) keeps the same client-IP
> semantics (`--proxy-headers --forwarded-allow-ips '*'`): see `docs/operations/ASGI_SERVER.md`.

`docker/prod-entrypoint.sh` starts Daphne with `--proxy-headers`, so the ASGI
`scope["client"]` (used by WebSocket consumers, e.g. the live-exam connect
rate limit in `apps/live_exam/consumers.py:_get_scope_ip`) and
`scope["scheme"]` are taken from `X-Forwarded-For` / `X-Forwarded-Proto`
instead of nginx's container IP. This is safe only because:

- nginx **overwrites** `X-Forwarded-For` with `$remote_addr` (never
  `$proxy_add_x_forwarded_for`; guarded by
  `tests/test_proxy_trust_configuration.py`) — Daphne takes the *first*
  element of a comma-separated list, so an appended client value would win;
- port 8000 is reachable only from the compose network (nginx, Prometheus
  scrapes, healthcheck). Anything that talks to `app:8000` directly can set
  those headers — keep it that way and never publish 8000 on the host.

HTTP requests already used `SECURE_PROXY_SSL_HEADER` / `USE_X_FORWARDED_HOST`
in Django; the flag only aligns the raw ASGI scope with that trust model.

### Secrets off the process command line (infra audit 2026-09-14, P3-3 / P3-8 / P3-9)

- **Redis** no longer receives `--requirepass` on argv (visible in `ps` /
  `docker inspect`). `docker/redis/entrypoint.sh` renders
  `docker/redis/redis.conf.tmpl` to `/tmp/redis.conf` (0400, owned by `redis`)
  and hands off to the image's own `docker-entrypoint.sh redis-server
  /tmp/redis.conf`, so the `gosu redis` privilege drop is unchanged. The
  healthcheck still authenticates through `REDISCLI_AUTH`.
- **Alertmanager** and **blackbox** templates are rendered by
  `docker/render-template.sh` (POSIX sh; the prom/* busybox images have no
  `envsubst`). Substitution is literal and `"`/`\` are escaped for
  double-quoted YAML scalars — SMTP keys or webhook tokens may contain `|`,
  `&`, `/`, `\` (the old `sed` render broke on them). A template change still
  needs a container recreate (`remote_deploy.sh` does it for alertmanager).

---

## 5.2 2026-09-14 dəyişikliklər — sahibin ilk deploy-u üçün yoxlama siyahısı

2026-09-13 auditinin düzəlişləri və 2026-09-14 gecə dalğaları (2–5) ilk dəfə
istehsala çıxanda aşağıdakılar **bir dəfə** edilməlidir. Mənbə: audit hesabatı
`docs/audits/2026-09-13-claude/FINAL_REPORT_AZ.md` §27 «MÜTLƏQ» siyahısı və
w2 infra agentinin xəbərdarlıqları. Sıra vacibdir — əvvəlcə `.env`, sonra deploy.

**A. Deploy-dan ƏVVƏL (prod `.env`)**

1. **DB tətbiq rolu** (Codex P0-01): `scripts/provision-app-db-role.sh` →
   `APP_DATABASE_USER=emsarena_app` + `EMS_DB_ROLE_ENFORCE=error` — addımlar
   [PROD_DB_ROLE_CHECKLIST.md](./PROD_DB_ROLE_CHECKLIST.md). Əvvəlcə staging
   klonunda final-mərkəz WS + `-m postgres` test dəsti ilə yoxlayın —
   2026-09-14 məşqi (28 rol × bütün bölmələr, 0 xəta):
   [rls_role_rehearsal_2026-09-14.md](./rls_role_rehearsal_2026-09-14.md).
   PgBouncer pool-ları rol × baza cütü üçündür — app rolu ayrılanda owner cütü
   ilə birlikdə iki pool olur; `PGBOUNCER_MAX_DB_CONNECTIONS` (audit P3-18)
   ümumi backend tavanıdır və **`POSTGRES_MAX_CONNECTIONS − 20`** saxlanmalıdır
   (compose defoltu 230/250, `.env.production.example` 180/200).
2. **TLS bayraqları**: `INSECURE_TRANSPORT_OK` prod `.env`-də **olmamalıdır**
   (varsa `check --deploy` dayandırır); `SECURE_SSL_REDIRECT` / HSTS dəyərləri
   §3 cədvəlindəki kimi.
3. **`ALLOWED_HOSTS`** mütləq `localhost` və `127.0.0.1`-i ehtiva etməlidir
   (app healthcheck, nginx `/metrics/` scrape, Alertmanager webhook və
   `HEALTHCHECK_HOST` hamısı ona söykənir): `ALLOWED_HOSTS=10.0.2.42,localhost,127.0.0.1`.
4. **`DEPLOY_CHECK_FAIL_LEVEL`** defoltu artıq `WARNING`-dir (CI ilə eyni). Prod
   `.env`-də `manage.py check --deploy` xəbərdarlığı varsa **ilk deploy dayanacaq** —
   ya xəbərdarlığı düzəldin, ya müvəqqəti və sənədləşdirilmiş şəkildə
   `DEPLOY_CHECK_FAIL_LEVEL=ERROR` yazın (sonra geri qaytarın).
5. **Redis**: `REDIS_PASSWORD` artıq argv-dən deyil, `docker/redis/redis.conf.tmpl`
   şablonundan oxunur; `REDIS_MAXMEMORY` (defolt `3gb`, `noeviction`) `.env`-də
   istənilən dəyərlə üst-üstə düşməlidir (drift yoxlayın: `redis-cli CONFIG GET maxmemory`).
6. **`ALERTMANAGER_WEBHOOK_TOKEN`** (app və Alertmanager eyni dəyər) və
   `GRAFANA_ADMIN_PASSWORD`, `ALERT_EMAIL_TO` mövcud olmalıdır.
7. **Parol rotasiyası**: klon/staging DB parolları və `b09cb19d` commit-indəki
   tarixi `.env` sızmasındakı dəyərlər hər hansı real mühitdə işlədilirsə dəyişdirin
   (`ALTER ROLE …`).

**A2. Məlumat hazırlığı — 2026-09-14 lokal real bazada (`emsarena_db`) ARTIQ EDİLİB**

Sahibin qərarı: «my.edu» izi qalmasın, istifadəçi adları ad.soyad olsun. İki
idempotent komanda (dry-run defolt) real bazada tətbiq olundu, ehtiyat nüsxələr
`backups/pre_username_rename/` (gitignored) — serverə məhz bu bazanın dump-ı gedir:

| Komanda | Nə etdi | Say |
|---|---|---|
| `rename_legacy_usernames --apply` | `myedu.student/worker.<id>` → `ad.soyad` (universitetin `…@wcu.edu.az` `ad.soyad` hesabı varsa o; təkrarda `2`,`3`…) | 8 431 |
| `finalize_university_identity --apply` | Təşkilat «MyEdu Universiteti (rehearsal)»/`myedu-univ` → «Qərbi Kaspi Universiteti»/`qku`; tələbə nömrəsi `myedu-student-N` → `N`; fənn kodu `MYEDU-LN` → `QKU-N` | 1 / 7 716 / 2 501 |

Plan CSV (köhnə → yeni istifadəçi adı) eyni qovluqdadır. Serverdə TƏKRAR
işlətmək lazım deyil (idempotentdir — işlədilsə «dəyişəcək: 0» verir). Qalan
daxili `myedu` açarları (`OrgUnit.slug myedu-dep-N`, `Program.code MYEDU-N`,
legacy ledger `source_system`) UI-da görünmür, idxal açarıdır — toxunulmur.

**A3. Real məlumatın serverə yüklənməsi — 2026-09-14 21:03 UTC EDİLDİ**

Nəticə: `🌱 Seed production database` workflow-u (`34896144922`) serverdə
`scripts/deploy/seed_database.sh` ilə keçdi — ehtiyat dump → `pg_restore` (2 dəq)
→ `emsarena_app` NOBYPASSRLS rolu → `release.sh` (`exams 0069`, `organizations 0053`,
`registrar 0078`) → `auth_user=8443 · Qərbi Kaspi Universiteti / qku · myedu qalıq=0`.
Şifrəli release asset-i və `SEED_DUMP_KEY` sirri bərpadan sonra silindi. Gələcək
bərpa üçün eyni workflow işlədilir (yeni dump → şifrələ → release → sirr → dispatch
`confirm=SEED`). Aşağıdakı əl proseduru tarixi istinad kimi qalır.

2026-09-14 20:34 UTC: `main` (`89275d84`) push-u `wcuserver` self-hosted runner-i ilə
serverə deploy olundu — `.env` preflight, `check --deploy` (xəbərdarlıqsız),
miqrasiyalar sıfırdan (`contenttypes.0001` → baş), `build.sha` təsdiqi keçdi. Serverin
Postgres-i BOŞDUR. Lokal hazırlanmış real bazanın dump-ı (A2-dən sonra):
`backups/server_seed/emsarena_db_<tarix>.dump` (pg_dump `-Fc --no-owner --no-privileges`,
≈ 680 MB, 172 cədvəl). Serverdə (`/home/wcu/EducationManagementStudentArena`):

```bash
# 0. dump-ı serverə köçür (scp), sonra:
docker compose -f docker-compose.prod.yml stop app celery_worker celery_worker_heavy celery_beat
docker cp emsarena_db_<tarix>.dump emsarena-postgres:/tmp/seed.dump
# 1. boş sxemi at, təmiz bazaya bərpa et (owner rolu ilə; dump-da owner/privilege yoxdur)
docker exec emsarena-postgres psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE \"$POSTGRES_DB\";" -c "CREATE DATABASE \"$POSTGRES_DB\" OWNER \"$POSTGRES_USER\";"
docker exec emsarena-postgres pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges -j 4 /tmp/seed.dump
docker exec emsarena-postgres rm /tmp/seed.dump
# 2. tətbiq rolunu yenidən provision et (yeni bazada GRANT-lar yoxdur) və başa miqrasiya et
APP_DATABASE_USER=… APP_DATABASE_PASSWORD='…' ./scripts/provision-app-db-role.sh
docker compose -f docker-compose.prod.yml run --rm -T release
# 3. tətbiqi qaldır və yoxla
docker compose -f docker-compose.prod.yml up -d app celery_worker celery_worker_heavy celery_beat
curl -k https://127.0.0.1/health/ ; docker exec emsarena-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select count(*) from auth_user;"   # 8443 gözlənilir
```

Dump lokal bazanın miqrasiya vəziyyətindədir (`exams 0067` və s.); `release.sh`
onu başa (`exams 0069`, `organizations 0053`, `registrar 0078`) gətirir — RİM `*`
icazəsi (0053) məhz bu addımda mövcud rola yazılır.

**A4. Admin OTP (2026-09-15, sahibin qərarı)** — e-poçt çatdırılması (Brevo) hələ
qurulmadığı üçün `/manage/` OTP kodu gəlmir. Söndürmək üçün prod `.env`:
`ADMIN_2FA_REQUIRED=False` + `ADMIN_2FA_DISABLE_ACK=I_UNDERSTAND` (ACK olmadan
`production.py` qalxmır). Brevo qurulanda `ADMIN_2FA_REQUIRED=True`-ya qaytarın.
Superadmin hesabı: bazada `staging_admin` (məşqdən qalıb, parolu bilinmir — silin) və
serverdə yaradılan `superadmin` (`createsuperuser`, 2026-09-15).

**B. Deploy-dan ƏVVƏL (server)**

8. `docker network inspect emsarena_emsarena-network` → subnet **172.18.0.0/16**,
   gateway **172.18.0.1** (`ARP_AGENT_BIND` ilə eyni) — bax §5 «Network IPAM pin».
9. Backup: son dump-ın mövcudluğu (`./backups/postgres/last/`) və off-site nüsxə;
   deploy skripti onsuz da release-dən əvvəl dump alır (uğursuz dump = deploy dayanır).
10. **İmtahan saatından kənar** vaxt seçin: bu deploy **redis, nginx, alertmanager,
    blackbox və postgres konteynerlərini yenidən yaradır** (command / volume /
    healthcheck / `jit=off` dəyişib) — Redis restart (AOF var, data itmir, amma
    WS/sessiya/broker qısa kəsilir), nginx bir neçə saniyəlik edge kəsilməsi,
    Postgres 60 s-ə qədər graceful stop.

**C. Deploy**

11. `bash scripts/deploy/remote_deploy.sh` (və ya `main`-ə push). Gözlənilən
    axın: **`.env` preflight** (A-1 `APP_DATABASE_USER` boş deyil, `EMS_DB_ROLE_ENFORCE`
    xəbərdarlığı; P3-18 `PGBOUNCER_MAX_DB_CONNECTIONS ≤ POSTGRES_MAX_CONNECTIONS−20` və
    pool+reserve ≤ cap; A-3 `ALLOWED_HOSTS`-da `localhost`; A-5 `REDIS_MAXMEMORY <
    REDIS_MEM_LIMIT` — hər hansı biri pozulubsa deploy heç bir konteynerə toxunmadan
    dayanır) → `emsarena-prod:<sha>` build → `check --deploy` → dump → migrate/collectstatic →
    `up -d` → health gate → `latest` teqi. **İlk** deploy-da rollback hədəfi
    `emsarena-prod:latest`-dir (köhnə konteynerlər ondan yaradılıb) — keçərlidir.
12. Miqrasiyalar bu dalğada: `organizations 0051–0052`, `registrar 0076–0078`,
    `exams 0067–0069`, `accounts 0023`, `appeals 0004`, `courses 0002` (dublikat
    indekslər `CONCURRENTLY` silinir, `registrar_lesson (org, date)` indeksi əlavə olunur).
    Geri alınmır — rollback yalnız konteynerləri əvvəlki image-ə qaytarır (§8).

**D. Deploy-dan SONRA**

13. `/ping/` 200, `/health/` 200/207, `build.sha` = deploy olunan SHA.
14. `docker exec emsarena-postgres psql -U … -c 'SHOW jit'` → `off`.
15. Redis: `docker exec emsarena-redis sh -c 'cat /proc/1/cmdline | tr "\0" " "'` —
    parol görünməməlidir; `redis-cli ping` → PONG.
16. **Brevo «Authorised IPs»**: serverin çıxış IP-sini Brevo panelində ağ siyahıya
    əlavə edin, sonra Watchdog heartbeat e-poçtunun (`WATCHDOG_REPEAT_INTERVAL`, 24 h)
    və bir test alertinin **xarici tərəfdə** çatdığını sübut edin — bax
    [SISTEM_MONITORINQI.md](./SISTEM_MONITORINQI.md) «Brevo».
17. Real ölçülü **restore məşqi** (§12 «Restore procedure») + off-site nüsxənin
    yoxlanması; RPO qərarı.
18. İmtahan Mərkəzi / TŞ qərarı: 349 `exam_score > 50` sətri (SQL `registrar 0075`
    docstring-də) → təmizləndikdən sonra `VALIDATE CONSTRAINT`; 1 ehtimal ikiqat tələbə.
19. Yeni funksiyaların ilk istifadəsi: RİM rəhbərinə «İmtahan balının daxil edilməsi»
    bölməsinin göründüyünü (`final_score.entry`, miqrasiya `organizations 0052`), sehrbazda
    reyestr qrupu seçicisinin işlədiyini, sual idxalında KaTeX aktivlərinin (CSP) 200
    qaytardığını bir dəfə brauzerdə yoxlayın — sənədlər `docs/features/`.

## 5.3 2026-09-15/16 istehsal tapıntıları — OTP gecikməsi, alert, backup, ilkin parollar

- **OTP məktubları 25–70 dəq gec gəlirdi — səbəb Brevo tərəfində idi.** Gmail `Received:`
  başlığı və Brevo mesaj tarixçəsi (Sent 16:08 → Delivered 17:17, *Deferred* yoxdur)
  göstərdi ki, məktubu Brevo özü növbədə saxlayıb. Hesab statistikası pis idi
  (7 gün: 34 məktub, 52.9 % Blocked, 5.9 % Hard bounce) — Alertmanager
  `ContainerMemoryNearLimit`-i hər 4 saatdan bir mövcud olmayan `ops@wcu.edu.az`-a
  göndərirdi, Brevo ünvanı bloklamışdı («blocked: due to blacklist user») və hesabı
  avtomatik yavaşlatmışdı. Tətbiq OTP-ni sinxron SMTP ilə anında verir (`EMAIL_TIMEOUT`).
  Diaqnostika qaydası: əvvəlcə Brevo *Statistics* və mesajın *History*-si, sonra
  Gmail «Show original» `Received:` zənciri.
- Düzəlişlər: qayda `container_memory_working_set_bytes` ilə (əvvəlki `usage_bytes`
  backup-ın page cache-ini sayırdı — saxta alert); `BACKUP_MEM_LIMIT` defolt 512M;
  serverdə `ALERT_EMAIL_TO=equrbanov724@gmail.com` (yeganə real qutu). Sonrakı test
  məktubu Brevo→Gmail 1 s-də çatdı.
- **Backup:** `POSTGRES_BACKUP_SCHEDULE="0 1 * * *"` + `POSTGRES_BACKUP_TZ=Asia/Baku`
  (go-cron, 5 sahə, TZ ilə) — hər gecə 01:00 Bakı tam dump (`backups/postgres/daily`,
  ~700 MB), saxlama 7 gün / 4 həftə / 3 ay. Konteynerin cron-u dəyişəndə deploy
  `up -d postgres-backup` ilə yenidən yaradır.
- **İlkin parollar (müəllim/tələbə):** `provision_student_credentials` istehsalda
  yalnız icra-başına açıq ACK ilə işləyir (`core/management/command_safety.py`
  allowlist); seed/demo komandaları üçün istehsal icazəsi yoxdur:

  ```bash
  docker exec -e MANAGEMENT_COMMAND_PRODUCTION_ACK=provision_student_credentials \
    educationmanagementstudentarena-app-1 python manage.py provision_student_credentials \
    --org qku --audience teachers --generate --csv /tmp/muellimler.csv
  docker cp educationmanagementstudentarena-app-1:/tmp/muellimler.csv /home/wcu/creds/
  ```

  Artıq qurulmuş hesablar (e-poçt təsdiqli + parol dəyişmə tələbi yox) ötürülür
  (`--force` olmadan); CSV-də parol var — serverdən kənara yalnız şifrəli kanalla.

---

## 5.4 2026-09-28 audit (F2) — image patching, dependency lock, DB timeouts, admission control

### OS patches reach the server build (AD-05)

`remote_deploy.sh` now exports `APT_SECURITY_REFRESH=$(date +%G%V)` (ISO year +
week, e.g. `202640`) before `docker compose build`; compose passes it to
`docker/Dockerfile.prod`, so the `apt-get upgrade` layer is rebuilt once a week
instead of being a permanent cache hit. Override in the shell/.env (e.g. the git
SHA) to force a refresh on every deploy.

**Build-once / registry option (owner decision, needs a token):** the image that
CI scans with Trivy is still not the image that runs — the server rebuilds from
source. The proper fix is: CI pushes `emsarena-prod:<sha>` to a private GHCR
repository (`packages: write` on the workflow), the server logs in once with a
read-only PAT (`docker login ghcr.io`, `read:packages`), and `remote_deploy.sh`
does `docker pull ghcr.io/<owner>/emsarena-prod@<digest>` + `docker tag … $APP_IMAGE`
instead of `docker compose build`. Until the token exists, the weekly
`APT_SECURITY_REFRESH` above plus the hash-locked Python deps below keep the
server build close to the scanned one.

### Hash-locked Python dependencies (AD-06)

`requirements/*.txt` stay the hand-edited **inputs** (direct `==` pins).
`requirements/production.lock` (Docker image) and `requirements/test.lock` (CI)
are generated, fully pinned (transitive deps included) and hashed; everything
installs with `pip install --require-hashes -r requirements/<x>.lock`. The lint
job fails when a lock is stale. Regenerate after changing a pin or merging a
Dependabot PR: `scripts/deps/lock.sh` (details: `DEPENDENCY_LOCK.md`).

### Role-level DB timeouts (DB-02)

The runtime role (`APP_DATABASE_USER`) gets
`statement_timeout=60s`, `lock_timeout=10s`,
`idle_in_transaction_session_timeout=120s` (`ALTER ROLE … SET`, idempotent).
Applied by `docker/postgres-init/10-create-app-role.sh` (fresh volume),
`scripts/provision-app-db-role.sh` (manual) and on **every deploy** by
`remote_deploy.sh::apply_app_role_timeouts` (warn-only; skipped when the app role
is unset or equals the owner). Override with `APP_DB_STATEMENT_TIMEOUT`,
`APP_DB_LOCK_TIMEOUT`, `APP_DB_IDLE_IN_TRANSACTION_TIMEOUT` in `.env` (`0` = off).
New values apply to **new** backend sessions; PgBouncer recycles server
connections within `server_lifetime` (or restart pgbouncer to apply at once).
The owner role (migrations, `release.sh`) is never limited. Long jobs raise the
limit only for themselves with `core.db_timeouts.long_statement(seconds)`
(Celery export job, plagiarism check).

nginx: `location /` now has `proxy_read_timeout 120s` (was 900 s). Explicit
locations keep longer windows: `/ws/` 900 s, OCR/import paths 900 s, AI and
large exports 300 s. `/jurnal/` and `/manage/` stay in `location /` (zone gate).

### Admission control (DB-03)

`core.middleware_concurrency.ConcurrencyLimitMiddleware` caps in-flight HTTP
requests per app process at `MAX_INFLIGHT_REQUESTS` (default 32, `0` disables);
excess requests wait up to `MAX_INFLIGHT_WAIT_SECONDS` (2 s) and then get
`503` + `Retry-After: 5`. Health, metrics, static, media and WebSocket paths are
exempt. Size it as `(PGBOUNCER_DEFAULT_POOL_SIZE + PGBOUNCER_RESERVE_POOL_SIZE) /
APP_REPLICAS` (≈ 25 for 8 replicas). **Note:** compose does not use `env_file`;
`MAX_INFLIGHT_REQUESTS` must be added to `x-app-env` in `docker-compose.prod.yml`
before a `.env` value reaches the containers (until then the default 32 applies).

## 5.5 2026-10-04 tutum auditi — konfiq tavanları hardware-dən əvvəl gəlməsin

Oxu-yalnız audit (`prod-audit.yml` §10 «Tutum / konfiqurasiya», run 37154205286): server
(10 vCPU / 31 GB) 20 %-dən az yüklüdür, amma pikdə ilk doyacaq yer konfiq tavanları idi.
Repoda düzəldilənlər (adi CI deploy ilə gəlir):

| Nə | Əvvəl | İndi |
|---|---|---|
| `app` / `nginx` konteyner `nofile` | Docker defoltu 1024 soft | `ulimits.nofile 65536` (compose) |
| nginx əsas konfiqi | image defoltu: `worker_connections 1024`, `worker_rlimit_nofile` yox | `docker/nginx/nginx-main.conf` → `/etc/nginx/nginx.conf` (8192 bağlantı/worker, rlimit 65536); deploy skripti hər iki faylın hash-ini yoxlayır |
| `node_exporter` | bridge şəbəkəsi — host NIC-ləri (ens*) görünmürdü, Monitorinq «Server» tabının şəbəkə qrafiki boş idi | `network_mode: host`, yalnız `172.18.0.1:9100`-ə bind (LAN-a açılmır); Prometheus hədəfi `172.18.0.1:9100` |
| `postgres_exporter` | `pg_stat_user_tables` kolektoru hər 15 s 219 ms (DB vaxtının ən böyük istehlakçısı, heç yerdə oxunmur) | `--no-collector.stat_user_tables --no-collector.statio_user_tables` |
| cadvisor | 7 günlük pikdə yaddaş limitinin 99.9 %-i | `--disable_metrics=…percpu,disk,diskIO`, 512M |
| PostgreSQL | `track_io_timing=off` | `on` (`POSTGRES_TRACK_IO_TIMING`) |

`.env` ilə (env-update.yml): `PGBOUNCER_DEFAULT_POOL_SIZE=110` (tələbat `APP_REPLICAS×MAX_INFLIGHT +
celery` = 107 > köhnə 40 + 50), `POSTGRES_WORK_MEM=32MB` (2 həftədə 2.2 GB temp fayl).
Host (`prod-host-maint.yml` → `tune`): `vm.overcommit_memory=1`, `vm.swappiness=10`
(`/etc/sysctl.d/99-emsarena.conf`), Docker `live-restore=true`; `prune` — 7 gündən köhnə build keşi;
`bridge-fw` — ufw «deny incoming» docker körpüsündən (172.18.0.0/16) host gateway-inə (172.18.0.1) gedən
trafiki də kəsir: node_exporter (9100) və arp-agent (8953) üçün yalnız körpü alt şəbəkəsindən icazə
(`scripts/ops/server_hardening.sh`-da da var; yeni serverdə mütləq).
Qalan (sahib qərarı): `legacy_import_*` cədvəlləri (1.2 GB) idxal bitəndə arxiv, 3 istifadəsiz
`registrar_lessonmark` indeksi, off-site backup hədəfi.

### Production build keşinin ölçüsü

`Production Docker build cache` hər uğurlu `main` yerləşdirməsindən sonra və hər saatın 17-ci və 47-ci dəqiqəsində işləyir. Normal halda 12 GiB hədəfi aşılarsa, BuildKit ən köhnə istifadə olunmuş, silinə bilən build qeydlərindən başlayır. Docker-in yerləşdiyi diskdə tətbiq üçün əlçatan boş yer 20%-ə və ya daha aşağıya düşərsə, bütün təhlükəsiz silinə bilən build keşi avtomatik təmizlənir. Aktiv build-in istifadəsində olan və image-lərlə paylaşılan laylar ümumi həcmə daxil ola bilər. İşləyən tətbiqin və saxlanan release image-lərinin identifikatorları təmizləmədən əvvəl və sonra yoxlanır.

Təcili yer boşaltmaq üçün Actions-da həmin workflow-un `clear-unused` rejimini seçin. Nəticədə Docker-in bildirdiyi silinmiş keş və fayl sistemində faktiki boş yer dəyişikliyi ayrıca göstərilir. Məlumat bazasının ehtiyat nüsxələri öz saxlama siyasətinə tabedir.

## 6. Static & Private Media Handling

### Static files

Static files (CSS, JS, images bundled with the application) are collected
into the `static_data` Docker volume during the image build step
(`python manage.py collectstatic --noinput`).  Nginx serves them directly
from this volume at `/static/` without touching Django.

### Public media files

Two media directories are served directly by Nginx without Django involvement:

| URL prefix | Nginx alias |
|------------|-------------|
| `/media/post_images/` | `/var/www/media/post_images/` |
| `/media/course_covers/` | `/var/www/media/course_covers/` |

### Private media files

All other files under `/media/` (avatars, exam files, submission attachments,
lab files, etc.) are **not** served directly.  Access is controlled by Django:

1. The browser requests `/media/<private_path>/`.
2. Nginx proxies the request to Django (the `app` container).
3. Django's `protected_media` view checks authentication/authorisation.
4. On success, Django responds with an `X-Accel-Redirect: /internal_media/<path>` header.
5. Nginx intercepts this header and serves the file from the `media_data` volume
   via the `location /internal_media/ { internal; ... }` block — the file data
   never passes through Django.
6. On failure, Django returns 403/404 directly.

The `MEDIA_ACCEL_REDIRECT_URL` environment variable controls the prefix
(default `/internal_media`) and must match the Nginx `location` block.

### Özəl FAQ videolarının bərpası

Deploy mövcud MP4 və VTT fayllarını manifestdəki SHA-256 ilə yoxlayır. Paket çatışmadıqda və ya dəyişdikdə onu şifrəli release arxivindən bərpa edir. «Install verified private FAQ recordings» addımı ehtiyat keçidin vaxtının bitdiyini bildirərsə, repozitoriyanın kökündə, qaralama release-i oxuya və `production` mühitinin sirlərini yeniləyə bilən operator hesabı ilə işlədin.

```bash
python3 -m scripts.deploy.refresh_faq_stock_urls
gh run rerun <run-id> --failed
```

Birinci əmr hər arxivdən bir bayt oxuyub HTTP cavabını və tam fayl ölçüsünü yoxlayır, sonra vaxtla məhdud keçidləri `production` mühitində yeniləyir. Quraşdırmanın sonunda deploy hər video və subtitrin bütövlüyünü ayrıca yoxlayır.

### Storage volume management

```bash
# List volumes
docker volume ls | grep emsarena

# One-off local media archive (the volume name carries the compose project
# prefix — check `docker volume ls | grep media_data`)
docker run --rm \
  -v <project>_media_data:/source:ro \
  -v $(pwd)/backup:/backup \
  alpine tar czf /backup/media-$(date +%Y%m%d).tar.gz -C /source .
```

The scheduled, encrypted **off-site** media backup is
`scripts/ops/offsite_backup.sh` (§12 «Off-site copy»).

---

## 7. Health Check & Smoke Test Verification

### Automated container health checks

Docker Compose defines health checks for every service.  Check their status:

```bash
docker compose -f docker-compose.prod.yml ps
```

All services should show `(healthy)`.

### HTTP endpoint checks

```bash
# Basic liveness ping — must return HTTP 200
curl -sf http://localhost/ping/ && echo "✅ Ping OK"

# Detailed health check — returns 200 (all OK) or 207 (some issues)
curl -sf http://localhost/health/ && echo "✅ Health OK"
```

From the internet (via the Load Balancer):

```bash
curl -sf https://emsarena.com/ping/ && echo "✅ Public ping OK"
curl -sf https://emsarena.com/health/ && echo "✅ Public health OK"
```

### Smoke test checklist (manual)

Run these steps in a browser to verify the core user flow:

- [ ] `https://emsarena.com/accounts/login/` — login page loads, form is visible.
- [ ] Log in with a test account — redirected to the dashboard.
- [ ] `https://emsarena.com/organizations/` — organisation dashboard renders.
- [ ] `https://emsarena.com/exams/` — exam list page loads.
- [ ] WebSocket test: open a live exam session; the WebSocket connection
      establishes (no browser console errors).

### Automated E2E smoke tests (optional)

The CI pipeline runs Playwright smoke tests against the production stack.
To run them locally against a deployed environment:

```bash
pip install pytest pytest-playwright playwright
playwright install chromium

BASE_URL=https://emsarena.com \
E2E_USERNAME=<your-test-user> \
E2E_PASSWORD=<your-test-password> \
    pytest tests/e2e/ -v
```

---

## 8. Rollback Plan

> Infra audit 2026-09-14 (P2-5): rollback is now built into
> `scripts/deploy/remote_deploy.sh`. The steps below describe what the script
> does and how to do the same by hand.

### How a deploy is tagged and gated

1. `resolve_build_git_sha` → `resolve_release_image` exports
   `APP_IMAGE=emsarena-prod:<sha>` (`manual-<UTC timestamp>` when no SHA is
   known). `docker compose build` writes **only** that tag — `latest` is
   untouched until the end.
2. `capture_previous_app_image` records the image tag of the currently running
   `app` container (`docker inspect --format '{{.Config.Image}}'`) as the
   rollback target, provided that tag still exists locally.
3. `postgres-backup /backup.sh` takes a pre-migration dump into
   `./backups/postgres/` (skip with `SKIP_PREDEPLOY_BACKUP=1`; a failing dump
   aborts the deploy before `release.sh`).
4. `release.sh` (migrate + collectstatic) runs from the new tag, then
   `app`/`celery_*` are recreated with it.
5. Health gate (container healthchecks → `/ping/` → `/health/` → `build.sha`
   drift check). **Any failure** → `rollback_to_previous_image` (unless
   `DEPLOY_ROLLBACK_ON_FAILURE=false`), then the deploy exits 1.
6. Success → `docker tag emsarena-prod:<sha> emsarena-prod:latest` and older
   release tags beyond `DEPLOY_KEEP_RELEASE_IMAGES` are removed (current tag
   and rollback target are always kept).

### Identify the previous working image

```bash
# Release tags, newest first (latest always points at the last HEALTHY release)
docker images emsarena-prod --format "table {{.Tag}}\t{{.CreatedAt}}\t{{.ID}}"

# What is running right now
docker inspect --format '{{.Config.Image}}' \
    "$(docker compose -f docker-compose.prod.yml ps -q app | head -n1)"
```

### Roll back the application containers (what the script does)

```bash
# Recreate only the image-bearing services from the previous tag; no migrate.
APP_IMAGE=emsarena-prod:<previous-sha> RUN_RELEASE_ON_START=false \
    docker compose -f docker-compose.prod.yml up -d --no-build \
    --scale app="${APP_REPLICAS:-8}" --scale celery_worker="${CELERY_REPLICAS:-2}" \
    app celery_worker celery_worker_heavy celery_beat

# nginx resolves upstream IPs at config load — refresh it after the recreate.
docker compose -f docker-compose.prod.yml exec -T nginx nginx -s reload

# Verify
curl -sk -H "Host: ${HEALTHCHECK_HOST}" https://127.0.0.1/health/
```

`RUN_RELEASE_ON_START=false` matters: the entrypoint would otherwise re-run
migrations from the old code. The automatic rollback **does not revert
migrations** — the old image runs against the new schema. Additive
migrations are normally harmless; for a destructive migration restore the
pre-deploy dump (below) or run the reverse migration first:

```bash
docker compose -f docker-compose.prod.yml exec app python manage.py showmigrations
docker compose -f docker-compose.prod.yml exec app python manage.py migrate <app_label> <migration_name>
```

### Roll back with git + full rebuild

Only needed when no release tag is available (first deploy after enabling
tagging, or tags pruned):

```bash
git checkout <good-commit-sha>
BUILD_GIT_SHA=<good-commit-sha> bash scripts/deploy/remote_deploy.sh
```

### Database rollback

The deploy script already dumps before every migration via the
`postgres-backup` sidecar (`./backups/postgres/last/`, plus the rotated
`daily/weekly/monthly` sets — see §12). Manual equivalent:

```bash
# Manual pre-deploy dump (what remote_deploy.sh runs before release.sh)
docker compose -f docker-compose.prod.yml exec -T postgres-backup /backup.sh
```

> **Never pipe a dump into the live `$POSTGRES_DB`** (audit 2026-09-28 AD-02,
> reproduced on a sandbox). The sidecar dumps are plain SQL **without**
> `--clean`: replaying one into the existing database fails half-way
> (`relation … already exists`), keeps post-backup rows in tables with a PK,
> **duplicates** rows in tables without one and leaves the newer schema in
> place — while `psql` without `ON_ERROR_STOP` still "succeeds".

To take the schema back, restore the pre-deploy dump into a **new** database
and swap names while the writers are stopped — full commands in §12
«Restore procedure»:

1. `scripts/ops/restore_drill.sh --keep --db emsarena_restore_<ts> backups/postgres/last/<dump>.sql.gz`
   — production keeps serving while this runs (atomic restore + sanity counts).
2. Stop `app celery_worker celery_worker_heavy celery_beat postgres-backup
   pgbouncer_exporter postgres_exporter pgbouncer`.
3. `ALTER DATABASE … RENAME` swap in one transaction (the old DB is kept as
   `<db>_pre_restore_<ts>` for rollback), re-run `scripts/provision-app-db-role.sh`.
4. Start the pooler/exporters, then the **previous** image with
   `RUN_RELEASE_ON_START=false` (the restored schema matches the old code).

---

## 9. Secrets Management Checklist

- [ ] `SECRET_KEY` is at least 50 random characters and unique per environment.
- [ ] `POSTGRES_PASSWORD` and `REDIS_PASSWORD` are strong random strings (≥32 chars).
- [ ] The `.env` file is listed in `.gitignore` and never committed.
- [ ] Secrets are rotated if they have ever been exposed in a commit or log.
- [ ] CI secrets (`E2E_USERNAME`, `E2E_PASSWORD`) are stored as repository
      Actions secrets, not hardcoded in workflow files.
- [ ] Gitleaks is enabled in CI to catch future accidental secret commits.
- [ ] Sentry DSN (if used) is treated as a secret and injected at runtime only.
- [ ] `ESD_FILE_KEYS` / `ESD_CA_KEYS` are in the server `.env` **before** the ESD code is merged (otherwise
      `check --deploy` stops every deploy), were never passed through `env-update.yml`, and have a copy kept apart
      from the backups — see [ESD_IMZA_MERKEZI.md](ESD_IMZA_MERKEZI.md).

---

## 10. Celery Background Tasks

EMS Arena uses **Celery with Redis** (DB 2) as the broker to offload heavy
operations (email delivery, audit logging, notifications) from the HTTP
request-response cycle.

### Services

The production Compose stack includes a `celery_worker` service alongside
the main `app` service.  Both share the same Docker image so no extra build
step is needed.

### Starting the worker

```bash
# The worker starts automatically via docker-compose.prod.yml.
# To start manually:
docker compose -f docker-compose.prod.yml up -d celery_worker

# Watch worker logs:
docker compose -f docker-compose.prod.yml logs -f celery_worker
```

### Local development

```bash
# Start the Celery worker in the background (requires Redis running):
celery -A config worker -l INFO

# Or run with the beat scheduler for periodic tasks:
celery -A config worker --beat -l INFO -S django
```

### Email delivery

All verification OTP emails and blog post subscriber notifications are
dispatched via Celery tasks defined in `core/email_tasks.py`.  Each task
retries up to 3 times with exponential back-off on transient SMTP errors.

### Email backend environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `EMAIL_BACKEND` | `django.core.mail.backends.smtp.EmailBackend` | Override for SendGrid/SES via django-anymail |
| `EMAIL_HOST` | `smtp-relay.brevo.com` | SMTP hostname |
| `EMAIL_PORT` | `587` | SMTP port |
| `EMAIL_USE_SSL` | `False` | Keep `False` for Brevo STARTTLS |
| `EMAIL_USE_TLS` | `True` | Explicit STARTTLS (port 587) |
| `EMAIL_TIMEOUT` | `10` | Connection timeout in seconds |
| `BREVO_SMTP_LOGIN` | _(empty)_ | Brevo SMTP login like `xxxx@smtp-brevo.com` |
| `BREVO_SMTP_KEY` | _(empty)_ | Brevo SMTP key used as the password |
| `BREVO_EMAIL` | `no-reply@emsarena.com` | Visible sender mailbox |
| `BREVO_FROM_EMAIL` | `no-reply@emsarena.com` | Optional explicit sender override |
| `DEFAULT_FROM_EMAIL` | `no-reply@emsarena.com` | Sender address |

---

## 11. Redis Caching Strategy

Redis DB 1 is used as the application cache backend.  The following data is
cached automatically:

| Cache key | TTL | Description |
|-----------|-----|-------------|
| `emsarena:blog:navbar_categories` | 300 s | Blog navbar categories (invalidated on post save/delete) |
| `emsarena:blog:sidebar_categories:<flag>` | 120 s | Blog sidebar categories (invalidated on post save/delete) |
| `emsarena:blog:popular_topics:<limit>` | 300 s | Blog popular topics (invalidated on post save/delete) |
| `emsarena:live_session:settings:<pk>` | 120 s | Live exam session settings |
| `emsarena:exam:questions:<pk>` | 300 s | Exam question ID list |
| `emsarena:exam:meta:<pk>` | 600 s | Exam metadata |

Cache entries are invalidated automatically by signals when the underlying
data changes (e.g. `post_save` / `post_delete` on the `Post` model).

---

## 12. Postgres Automatic Backups (audit step 5)

The `postgres-backup` service in `docker-compose.prod.yml`
(`prodrigestivill/postgres-backup-local`) produces a compressed `pg_dump`
on a schedule and rotates old dumps automatically.

| Env var | Default | Meaning |
|---------|---------|---------|
| `POSTGRES_BACKUP_SCHEDULE` | `@daily` | Cron-style schedule |
| `POSTGRES_BACKUP_KEEP_DAYS` | `7` | Daily dumps kept |
| `POSTGRES_BACKUP_KEEP_WEEKS` | `4` | Weekly dumps kept |
| `POSTGRES_BACKUP_KEEP_MONTHS` | `3` | Monthly dumps kept |

Dumps are written to `./backups/postgres/` on the host
(`daily/`, `weekly/`, `monthly/` subfolders, `.sql.gz`).

### Off-site copy (REQUIRED — audit 2026-09-28 AD-01)

Local dumps (`./backups/postgres`, `/var/backups/emsarena`) and the `media_data`
volume (exam answer files, uploaded documents, score-correction scans) live on
the same host: disk failure, ransomware or an accidental `down -v` loses all of
them at once. `scripts/ops/offsite_backup.sh` copies all three to an **off-host
restic repository** — encrypted client-side, deduplicated — every night, applies
retention (`forget --prune`, default 7 daily / 4 weekly / 6 monthly snapshots)
and writes `emsarena_offsite_backup_last_success_timestamp_seconds` for the
node_exporter textfile collector. The DB and the media
are two separate snapshots: only the newest dump is sent, as plain SQL, so
restic uploads just the changed parts each night. The media volume is mounted **read-only**
(`docker run --rm -v <media volume>:/backup/media:ro restic/restic:0.18.0 …`).

Alerts (`docker/prometheus/alerts.yml`, group `emsarena-celery-backup`):

| Alert | Fires when |
|---|---|
| `OffsiteBackupStale` (critical) | last successful off-site copy > 26 h old, **or never** (an unconfigured script writes 0) |
| `OffsiteBackupMetricMissing` (critical) | the metric is absent for 2 h — timer not installed / textfile dir not readable |
| `OffsiteBackupLastRunFailed` (warning) | the last nightly run failed (network, credentials, missing source) |
| `NodeTextfileCollectorError` (warning) | `/var/lib/node_exporter/textfile_collector` missing or a `.prom` file is broken |

**Owner steps (one-time, on the server):**

1. **Target** — a bucket or NAS that is *not* on this host (ideally another
   building/provider): S3-compatible (Backblaze B2, AWS, MinIO on the university
   NAS) or SFTP to a second server. Prefer versioning / object lock on the bucket
   (ransomware). Create credentials limited to that bucket/path.
2. **Encryption password** (without it nothing can be restored — keep a second
   copy OFF the server, e.g. the password manager):

   ```bash
   sudo install -d -m 700 /etc/emsarena
   sudo sh -c 'umask 077; openssl rand -base64 48 > /etc/emsarena/restic.pass'
   ```
3. **Config** — from the repo checkout:

   ```bash
   sudo install -m 600 scripts/ops/offsite-backup.env.example /etc/emsarena/offsite-backup.env
   sudoedit /etc/emsarena/offsite-backup.env   # OFFSITE_RESTIC_REPOSITORY + backend credentials
   ```
4. **Install, initialise, schedule:**

   ```bash
   sudo install -m 0755 scripts/ops/offsite_backup.sh /usr/local/sbin/emsarena-offsite-backup.sh
   sudo install -d -m 0755 /var/lib/node_exporter/textfile_collector
   sudo /usr/local/sbin/emsarena-offsite-backup.sh init        # creates the encrypted repository once
   sudo cp scripts/ops/systemd/emsarena-offsite-backup.service /etc/systemd/system/
   sudo cp scripts/ops/systemd/emsarena-offsite-backup.timer   /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now emsarena-offsite-backup.timer   # nightly 03:30, catch-up after downtime
   sudo systemctl start emsarena-offsite-backup.service        # first (full) upload now
   sudo /usr/local/sbin/emsarena-offsite-backup.sh snapshots   # verify
   ```
5. **Verify monitoring** — after the deploy that adds
   `--collector.textfile.directory` to `node_exporter`, Prometheus must show
   `emsarena_offsite_backup_last_success_timestamp_seconds` and
   `OffsiteBackupStale` must be green.

Until step 4 is done the script (if run) logs `NOT CONFIGURED`, writes the
metric as 0 and exits 3 — the alert keeps firing on purpose.

**Restore from the off-site copy** (host lost, or monthly proof that the copy
and the password work):

```bash
sudo install -d -m 700 /var/tmp/emsarena-offsite-restore
sudo OFFSITE_RESTORE_DIR=/var/tmp/emsarena-offsite-restore \
  /usr/local/sbin/emsarena-offsite-backup.sh restic restore latest --host emsarena-prod \
  --path /emsarena.sql --target /restore
sudo scripts/ops/restore_drill.sh /var/tmp/emsarena-offsite-restore/emsarena.sql
# media: `restore latest --path /backup/media`, then copy into the (empty) volume:
#   docker run --rm -v <project>_media_data:/media -v /var/tmp/emsarena-offsite-restore/backup/media:/src:ro \
#     alpine cp -a /src/. /media/
```

RPO with this setup: DB ≈ 24 h (nightly dump) + upload lag; media ≈ 24 h.

**Optional — point-in-time recovery (documented, NOT enabled):** RPO of minutes
needs WAL archiving: `wal_level=replica`, `archive_mode=on` and an
`archive_command` from a wal-g or pgBackRest sidecar pushing WAL + weekly base
backups to the same off-site bucket. It requires a Postgres restart and a
tested restore procedure (`restore_command`, `recovery_target_time`) — rehearse
on staging first; not part of the current stack.

### Restore procedure (restore into a NEW database, then swap)

Audit 2026-09-28 AD-02: the previous procedure piped the dump into the live
database and used stale service names (`celery-worker`) — it could not
restore. The procedure below never writes into the live DB until the final,
atomic rename.

Preconditions: free disk ≥ 2× the database size; the production `.env` loaded
in the shell (`set -a; . ./.env; set +a`) for `POSTGRES_DB` / `POSTGRES_USER`;
the image tag whose migrations match the dump (see §8 «Identify the previous
working image»).

```bash
# 0. Choose the dump (pre-deploy dump: last/; otherwise daily/weekly/monthly)
DUMP=$(ls -t backups/postgres/last/*.sql.gz | head -n1); echo "$DUMP"
TS=$(date +%Y%m%d_%H%M)
NEW_DB="emsarena_restore_${TS}"

# 1. Restore into a NEW database — production keeps serving meanwhile.
#    psql -v ON_ERROR_STOP=1 --single-transaction (pg_restore --exit-on-error for -Fc);
#    sanity counts (auth_user, organizations, lessonmark, finalgrade, attempts,
#    audit log, django_migrations). Any error → the new DB is dropped, exit ≠ 0.
scripts/ops/restore_drill.sh --keep --db "$NEW_DB" "$DUMP"

# 2. Look before you swap: latest migrations / key counts in the restored DB
docker exec -i emsarena-postgres psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$NEW_DB" \
  -c "SELECT app, name, applied FROM django_migrations ORDER BY applied DESC LIMIT 5;" \
  -c "SELECT (SELECT count(*) FROM auth_user) AS users, (SELECT count(*) FROM registrar_lessonmark) AS marks;"

# 3. Maintenance window: stop everything that holds a connection to $POSTGRES_DB
#    (writers, pooler, exporters, backup sidecar). Postgres itself stays up.
docker compose -f docker-compose.prod.yml stop \
  app celery_worker celery_worker_heavy celery_beat \
  postgres-backup pgbouncer_exporter postgres_exporter pgbouncer

# 4. Atomic swap (ALTER DATABASE … RENAME is transactional). The old DB is KEPT.
docker exec -i emsarena-postgres psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres \
  -v live="$POSTGRES_DB" -v new="$NEW_DB" -v old="${POSTGRES_DB}_pre_restore_${TS}" <<'SQL'
SELECT pg_terminate_backend(pid) FROM pg_stat_activity
 WHERE datname IN (:'live', :'new') AND pid <> pg_backend_pid();
BEGIN;
ALTER DATABASE :"live" RENAME TO :"old";
ALTER DATABASE :"new" RENAME TO :"live";
COMMIT;
SQL

# 5. Database-level grants are not in pg_dump (GRANT CONNECT for the app role) —
#    re-provision (idempotent). Re-apply any `ALTER ROLE … IN DATABASE` settings too.
APP_DATABASE_USER=… APP_DATABASE_PASSWORD='…' ./scripts/provision-app-db-role.sh

# 6. Pooler/exporters/sidecar first, then the app from the image matching the restored schema
docker compose -f docker-compose.prod.yml up -d pgbouncer postgres_exporter pgbouncer_exporter postgres-backup
APP_IMAGE=emsarena-prod:<sha-matching-the-dump> RUN_RELEASE_ON_START=false \
  docker compose -f docker-compose.prod.yml up -d --no-build \
  --scale app="${APP_REPLICAS:-8}" --scale celery_worker="${CELERY_REPLICAS:-2}" \
  app celery_worker celery_worker_heavy celery_beat
docker compose -f docker-compose.prod.yml exec -T nginx nginx -s reload
curl -sk -H "Host: ${HEALTHCHECK_HOST}" https://127.0.0.1/health/
```

Undo the restore (restored data turns out wrong): repeat steps 3–4 with
`live → ${POSTGRES_DB}_bad_${TS}` and `${POSTGRES_DB}_pre_restore_${TS} → live`.
When the restored DB is confirmed (a few days), free the disk:
`docker exec emsarena-postgres dropdb -U "$POSTGRES_USER" "${POSTGRES_DB}_pre_restore_${TS}"`.

### Monthly restore drill (RTO)

An untested backup is not a backup. Once a month, outside exam hours (the
restore uses CPU/IO and 1× DB size of disk on the production server):

```bash
scripts/ops/restore_drill.sh \
  --metrics-file /var/lib/node_exporter/textfile_collector/emsarena_restore_drill.prom \
  backups/postgres/daily
# → "RESTORE DRILL OK … restore_seconds=N" ; the scratch DB is dropped automatically
```

Record the result below. RTO ≈ `restore_seconds` + swap/start (~5 min). The
`RestoreDrillOverdue` alert fires when the last successful drill (with
`--metrics-file`) is older than 35 days. Every second month, drill from the
**off-site** copy instead (see «Restore from the off-site copy»).

| Date | Dump | Size | restore_seconds | Notes |
|---|---|---|---|---|
| 2026-09-28 | toy dump (sandbox, script validation only) | 3 KB | 0–1 | plain `.sql.gz` + `-Fc`, DSN and container modes; not a real-size drill |
| 2026-10-02 | production daily dump (`prod-restore-drill.yml`, GitHub run 36952865569) | 729 MB dump → 2925 MB restored | 393 | `RESTORE DRILL OK`: 204 tables, 9515 users; first real-size drill — RTO ≈ 6.5 min restore + swap/start (~5 min) ≈ 12 min |

---

## 13. Direct-edge DNS, firewall and TLS preflight

Production has one trusted proxy boundary: Nginx itself.

**Current production is `EDGE_PROXY_MODE=lan`** — an intranet deployment with no
public domain (emsarena.com is retired; users browse the LAN IP directly). In
lan mode the deploy skips the public-DNS preflight and accepts a self-signed
certificate whose SAN covers the LAN IP (`TLS_ALLOW_SELF_SIGNED_LOCAL=true`).
Regenerate it with:

```bash
openssl req -x509 -newkey rsa:2048 -nodes -days 730 \
  -keyout docker/nginx/certs/origin.key -out docker/nginx/certs/origin.crt \
  -subj "/O=WCU/CN=10.0.2.42" \
  -addext "subjectAltName=IP:10.0.2.42,IP:127.0.0.1,DNS:localhost"
docker compose -f docker-compose.prod.yml exec -T nginx nginx -s reload
```

The steps below apply only if production ever moves back to a public domain
(`EDGE_PROXY_MODE=direct`):

1. **DNS**: point the canonical domain A/AAAA records directly to the server
   public address(es), then put that exact set in `DIRECT_ORIGIN_IPS`. The
   deploy resolves `HEALTHCHECK_HOST` and requires exact equality; stale proxy
   or parking addresses block release.
2. **Firewall**: allow public TCP 80/443 to the host, restrict SSH/admin
   management ports to operator networks, and keep Postgres/Redis/Daphne
   unexposed. The deploy removes historical `EMSARENA-CF-WEB*` Docker chains;
   inspect `iptables -S DOCKER-USER` once after the first direct-edge rollout.
3. **TLS material**: provision a public-CA certificate outside Git. Copy the
   full chain to `docker/nginx/certs/origin.crt` and the matching private key to
   `docker/nginx/certs/origin.key` (`0600`, deploy user readable). The deploy
   does not generate a self-signed fallback; it checks expiry, SAN/hostname,
   public trust and key match before touching containers.
4. **Renewal**: configure the ACME client renewal hook to atomically refresh
   those two files and run `docker compose -f docker-compose.prod.yml exec -T
   nginx nginx -s reload`. Keep at least the
   `TLS_CERT_MIN_VALIDITY_SECONDS` window (default seven days).
5. **Verification**:

   ```bash
   dig +short A emsarena.com
   dig +short AAAA emsarena.com
   openssl s_client -connect emsarena.com:443 -servername emsarena.com </dev/null
   curl --fail --show-error https://emsarena.com/health/
   ```

   The resolved addresses must equal `DIRECT_ORIGIN_IPS`; the certificate chain
   and hostname must verify without `-k`.



## Backup RESTORE runbook (Faza 7, audit 2026-07-02)

Backuplar `postgres-backup` servisi ilə gündəlik `./backups/postgres/` altına
yazılır (`-Z6 --blobs`, custom format deyil — plain `pg_dump | gzip`, `--clean`
YOXDUR). **Aylıq drill** və istehsal bərpası §12-dədir («Monthly restore drill»,
«Restore procedure») — audit 2026-09-28 AD-02-dən sonra bərpa HƏMİŞƏ yeni bazaya
edilir (`scripts/ops/restore_drill.sh`: `ON_ERROR_STOP`, tək tranzaksiya, say
yoxlaması, müddət/RTO), canlı baza yalnız atomik `ALTER DATABASE … RENAME` ilə
dəyişdirilir.

```bash
# Drill (canlı bazaya TOXUNMUR, sonda scratch bazanı silir)
scripts/ops/restore_drill.sh backups/postgres/daily
```

Tam fəlakət ssenarisində (host itirilib): yeni hostda repo + `.env` bərpa et →
off-site nüsxədən dump-ları və media-nı qaytar (§12 «Restore from the off-site
copy») → `docker compose -f docker-compose.prod.yml up -d postgres` (təzə volume —
`$POSTGRES_DB` BOŞ yaranır) → dump-ı həmin boş bazaya atomik yüklə:

```bash
gunzip -c <dump>.sql.gz | docker exec -i emsarena-postgres \
  sh -c 'psql -X -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
APP_DATABASE_USER=… APP_DATABASE_PASSWORD='…' ./scripts/provision-app-db-role.sh
```

→ sonra qalan stack-i qaldır. Off-site nüsxə `scripts/ops/offsite_backup.sh`
(restic, şifrəli; DB dump-ları + `media_data`) ilə alınır — quraşdırılana qədər
`OffsiteBackupStale` alerti yanır (host itkisi = backup itkisi).
