"""
Test settings for EMS Arena project.
Fast, isolated configuration for running tests.
"""

import os

from django.core.management.utils import get_random_secret_key

import dj_database_url
from dotenv import load_dotenv

from .base import (
    ADMIN_2FA_REQUIRED,
    ADMIN_OTP_RESEND_RATE_LIMIT,
    ADMIN_OTP_VERIFY_RATE_LIMIT,
    AI_ASSISTANT_LOG_MAX_CHARS,
    AI_ASSISTANT_LOG_RETENTION_DAYS,
    ASGI_APPLICATION,
    AUTH_OTP_EXPIRY_SECONDS,
    AUTH_PASSWORD_VALIDATORS,
    AUTHENTICATION_BACKENDS,
    BASE_DIR,
    CELERY_ACCEPT_CONTENT,
    CELERY_RESULT_SERIALIZER,
    CELERY_TASK_SERIALIZER,
    CELERY_TASK_SOFT_TIME_LIMIT,
    CELERY_TASK_TIME_LIMIT,
    CELERY_TASK_TRACK_STARTED,
    CELERY_TIMEZONE,
    CONTENT_SECURITY_POLICY,
    CSRF_COOKIE_HTTPONLY,
    CSRF_COOKIE_SAMESITE,
    CSRF_FAILURE_VIEW,
    DATA_UPLOAD_MAX_MEMORY_SIZE,
    DATA_UPLOAD_MAX_MEMORY_SIZE_EXAM,
    DATA_UPLOAD_MAX_NUMBER_FIELDS,
    DEFAULT_AUTO_FIELD,
    EXAM_ANSWER_FILE_MAX_SIZE_MB,
    EXAM_ANSWER_MAX_FILES_PER_QUESTION,
    EXAM_AUTOSAVE_BINARY_UPLOADS_ENABLED,
    EXAM_AUTOSAVE_INTERVAL_MS,
    EXAM_AUTOSAVE_JITTER_MS,
    EXAM_OFFLINE_SYNC_WINDOW_SECONDS,
    EXAM_PAINT_MAX_BASE64_CHARS,
    EXAM_PDF_OCR_DPI,
    EXAM_PDF_OCR_ENABLED,
    EXAM_PDF_OCR_HIGHLIGHT,
    EXAM_PDF_OCR_HIGHLIGHT_MIN_RATIO,
    EXAM_PDF_OCR_LANG,
    EXAM_PDF_OCR_MAX_PAGES,
    EXAM_RANDOMIZER_USAGE_CACHE_SECONDS,
    EXAM_START_GLOBAL_CONCURRENCY,
    EXAM_START_LOCK_LEASE_SECONDS,
    EXAM_START_PER_EXAM_CONCURRENCY,
    EXAM_START_POLL_INTERVAL_SECONDS,
    EXAM_START_WAIT_TIMEOUT_SECONDS,
    EXAM_SUBMIT_GRACE_SECONDS,
    FILE_UPLOAD_SECURITY_MAX_SIZE_MB,
    HEALTH_CHECK_CACHE_SECONDS,
    INSTALLED_APPS,
    LANGUAGE_CODE,
    LANGUAGE_COOKIE_AGE,
    LANGUAGE_COOKIE_HTTPONLY,
    LANGUAGE_COOKIE_SAMESITE,
    LANGUAGES,
    LICENSE_CANARY_URL,
    LICENSE_HOST,
    LICENSE_MODE,
    LICENSE_PUBLIC_KEY,
    LICENSE_TOKEN,
    LIVE_ANSWER_RATE_LIMIT,
    LIVE_EXAM_JOIN_RATE_LIMIT,
    LIVE_REACTION_RATE_LIMIT,
    LIVE_STATE_RATE_LIMIT,
    LIVE_WS_CONNECT_RATE_LIMIT,
    LIVE_WS_MSG_RATE_LIMIT,
    LOCALE_PATHS,
    LOGIN_IP_RATE_LIMIT,
    LOGIN_RATE_LIMIT,
    LOGIN_REDIRECT_URL,
    LOGIN_SUPERADMIN_ESCAPE_RATE_LIMIT,
    LOGIN_URL,
    LOGOUT_REDIRECT_URL,
    MEDIA_ROOT,
    MEDIA_URL,
    MESSAGE_TAGS,
    MICROSOFT_CLARITY_AUTHENTICATED,
    MICROSOFT_CLARITY_PROJECT_ID,
    MIDDLEWARE,
    OTP_RESEND_RATE_LIMIT,
    OTP_SEND_IP_RATE_LIMIT,
    OTP_VERIFY_IP_RATE_LIMIT,
    OTP_VERIFY_RATE_LIMIT,
    PASSWORD_RESET_TIMEOUT,
    POST_DELETE_RATE_LIMIT,
    RATELIMIT_ENABLE,
    RATELIMIT_USE_CACHE,
    REQUEST_QUEUE_CACHE_ALIAS,
    REQUEST_QUEUE_ENABLED,
    REQUEST_QUEUE_EXCLUDED_PATH_PREFIXES,
    REQUEST_QUEUE_GLOBAL_UNSAFE_LIMIT,
    REQUEST_QUEUE_LOCAL_LOCK_TTL_SECONDS,
    REQUEST_QUEUE_LOCK_LEASE_SECONDS,
    REQUEST_QUEUE_LOCK_POLL_INTERVAL_SECONDS,
    REQUEST_QUEUE_PER_ACTOR_SERIALIZATION,
    REQUEST_QUEUE_RETRY_AFTER_SECONDS,
    REQUEST_QUEUE_UNSAFE_METHODS,
    REQUEST_QUEUE_WAIT_TIMEOUT_SECONDS,
    ROOT_URLCONF,
    SCORE_WRITE_RATE_LIMIT,
    SECURE_CONTENT_TYPE_NOSNIFF,
    SECURE_REFERRER_POLICY,
    SECURITY_RESPONSE_HEADERS,
    SERVE_MEDIA,
    SESSION_COOKIE_AGE,
    SESSION_COOKIE_HTTPONLY,
    SESSION_COOKIE_SAMESITE,
    SESSION_EXPIRE_AT_BROWSER_CLOSE,
    SESSION_INACTIVITY_TIMEOUT,
    SITE_BRAND_NAME,
    SITE_BRAND_SHORT,
    STATIC_ROOT,
    STATIC_URL,
    STATICFILES_DIRS,
    SUBSCRIBE_RATE_LIMIT,
    TEMPLATES,
    TIME_ZONE,
    USE_I18N,
    USE_TZ,
    WHITENOISE_ALLOW_ALL_ORIGINS,
    WSGI_APPLICATION,
    X_FRAME_OPTIONS,
)

# Load local test credentials when running pytest outside CI. Existing
# environment variables still win because python-dotenv does not override them
# by default.
load_dotenv(BASE_DIR / ".env")

# Use environment secret for tests when provided; otherwise generate ephemeral key.
SECRET_KEY = os.getenv("SECRET_KEY") or get_random_secret_key()

# Debug should be False for tests to catch issues
DEBUG = False
MANAGEMENT_COMMAND_ENVIRONMENT = "test"
# Source connection details are materialized only after explicit attestation opt-in.
LEGACY_MARIADB_SOURCE_ATTEST_ENABLED = os.getenv("LEGACY_MARIADB_SOURCE_ATTEST_ENABLED", "") == "1"
LEGACY_MARIADB_SOURCE_LOCAL_DISPOSABLE = (
    os.getenv("LEGACY_MARIADB_SOURCE_LOCAL_DISPOSABLE", "") == "local-container-only"
)
if LEGACY_MARIADB_SOURCE_ATTEST_ENABLED:
    LEGACY_MARIADB_SOURCE_SNAPSHOT_SHA256 = os.getenv("LEGACY_MARIADB_SOURCE_SNAPSHOT_SHA256", "")
    LEGACY_MARIADB_SOURCE_HOST = os.getenv("LEGACY_MARIADB_SOURCE_HOST", "")
    LEGACY_MARIADB_SOURCE_PORT = os.getenv("LEGACY_MARIADB_SOURCE_PORT", "")
    LEGACY_MARIADB_SOURCE_USER = os.getenv("LEGACY_MARIADB_SOURCE_USER", "")
    LEGACY_MARIADB_SOURCE_PASSWORD = os.getenv("LEGACY_MARIADB_SOURCE_PASSWORD", "")
    LEGACY_MARIADB_SOURCE_DATABASE = os.getenv("LEGACY_MARIADB_SOURCE_DATABASE", "")
    LEGACY_MARIADB_SOURCE_CA_PATH = os.getenv("LEGACY_MARIADB_SOURCE_CA_PATH", "")
    LEGACY_MARIADB_SOURCE_CONNECT_TIMEOUT = os.getenv("LEGACY_MARIADB_SOURCE_CONNECT_TIMEOUT", "5")
    LEGACY_MARIADB_SOURCE_READ_TIMEOUT = os.getenv("LEGACY_MARIADB_SOURCE_READ_TIMEOUT", "60")
    LEGACY_MARIADB_SOURCE_WRITE_TIMEOUT = os.getenv("LEGACY_MARIADB_SOURCE_WRITE_TIMEOUT", "10")

# The rehearsal orchestrator refuses to touch a target database without this
# explicit opt-in; the sentinel string mirrors the MariaDB disposable flag.
# Provision the target with:
#   CREATE DATABASE emsarena_rehearsal_<12hex>;
#   ALTER DATABASE emsarena_rehearsal_<12hex> SET emsarena.rehearsal_target = 'disposable';
LEGACY_REHEARSAL_TARGET_DISPOSABLE = os.getenv("LEGACY_REHEARSAL_TARGET_DISPOSABLE", "") == "disposable-local-only"

ALLOWED_HOSTS = ["localhost", "127.0.0.1", "testserver"]

# Use PostgreSQL for tests to match the production environment.
# The DATABASE_URL environment variable is set by the CI pipeline.
# For local development, fall back to a dedicated test database.
_DEFAULT_TEST_DB_URL = "postgres://localhost/test_emsarena"
DATABASES = {
    "default": dj_database_url.config(
        default=os.getenv("DATABASE_URL", _DEFAULT_TEST_DB_URL),
        conn_max_age=0,
        conn_health_checks=False,
    )
}

# Rəy 2026-10-21 (R05): testlər YALNIZ PostgreSQL-də işləyir — RLS siyasətləri, triggerlər, CHECK
# məhdudiyyətləri və xam SQL miqrasiyaları SQLite-da yoxdur; orada testlər çaşdırıcı xətalar verir
# (məs. trigger/RLS «yoxdur» deyə keçən və ya miqrasiyada yıxılan testlər). Fail-fast: aydın mesaj.
_TEST_DB_ENGINE = str(DATABASES["default"].get("ENGINE") or "")
if not any(name in _TEST_DB_ENGINE for name in ("postgresql", "postgis")):
    from django.core.exceptions import ImproperlyConfigured

    raise ImproperlyConfigured(
        "Testlər yalnız PostgreSQL ilə işləyir (RLS, triggerlər, CHECK-lər, miqrasiyalar) — "
        f"DATABASE_URL mühərriki: {_TEST_DB_ENGINE or 'boş'}. DATABASE_URL=postgres://… verin "
        "(lokal: scripts/claude_pg_sandbox.sh və ya agent Postgres :55432). / "
        "Tests require PostgreSQL (RLS, triggers, CHECK constraints, migrations); "
        f"got database engine {_TEST_DB_ENGINE or 'empty'}. Set DATABASE_URL=postgres://…"
    )

# CI (2026-09-25): repo private olandan sonra GitHub runner-ləri 2 vCPU-dur — 4 xdist worker-in
# hər biri bütün miqrasiyaları AYRICA işlədəndə test DB qurulumu 300 s-lik pytest-timeout-u
# keçirdi. CI job-u miqrasiyanı BİR dəfə şablon bazaya işlədir və `EMS_TEST_DB_TEMPLATE`-i
# verir; worker-lərin test bazaları `CREATE DATABASE … TEMPLATE` ilə klonlanır (sonrakı
# `migrate` boş plandır). Dəyişən boşdursa (lokal) davranış dəyişmir.
_TEST_DB_TEMPLATE = os.getenv("EMS_TEST_DB_TEMPLATE", "").strip()
if _TEST_DB_TEMPLATE:
    DATABASES["default"]["TEST"] = {**DATABASES["default"].get("TEST", {}), "TEMPLATE": _TEST_DB_TEMPLATE}

# Use in-memory channel layer for tests
CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "channels.layers.InMemoryChannelLayer",
    },
}

# Use MD5 password hasher for fast tests
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.MD5PasswordHasher",
]

# Use dummy cache for tests
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.dummy.DummyCache",
    }
}

# «Sistem tənzimləmələri» (core.runtime_settings): testlərdə bazaya baxılmır — defoltlar işləyir, sorğu büdcəsi
# testləri pozulmur. Xüsusiyyətin öz testləri `override_settings(RUNTIME_SETTINGS_ENABLED=True)` ilə açır.
RUNTIME_SETTINGS_ENABLED = False
# Hücum qalxanı (SOC 2026-12-15): DummyCache ilə əl qaydaları hər sorğuda DB-dən oxunardı (+1 sorğu) —
# sorğu büdcəsi testləri pozulmasın deyə testlərdə SÖNÜLÜ; öz testləri `override_settings(ATTACK_SHIELD_ENABLED=True)`.
ATTACK_SHIELD_ENABLED = False
# «Brauzer açıq deyil» limiti (sahib 2026-10-27, prod defoltu 30 dəq.): saatı irəli çəkən köhnə testlərdə heyət
# sessiyası gözlənilmədən bitməsin — testlərdə SÖNÜLÜ; öz testləri (`*_2026_10_27.py`) `override_settings` ilə açır.
SESSION_PRESENCE_MINUTES = 0
# Sillabus kafedra təsdiqi (sahib 2026-10-25: prod defoltu SÖNÜLÜ = avtomatik təsdiq). Testlərdə mövcud kafedra
# iş axını qalır; avtomatik yolu testlər `override_settings(SYLLABUS_APPROVAL_REQUIRED=False)` ilə yoxlayır.
SYLLABUS_APPROVAL_REQUIRED = True

# «Gec yazılıb» nəzarətinin başlanğıc tarixi (journal.late_check_from, 2026-10-25): istehsal defoltu 2026-10-26-dır,
# amma köhnə tarixli test datası (2025) «gec» qaydasını yoxlayır — testlərdə qayda hər tarix üçün işləsin.
# Başlanğıc tarixinin öz testləri `override_settings(JOURNAL_LATE_CHECK_FROM=...)` ilə qoyur.
JOURNAL_LATE_CHECK_FROM = "2000-01-01"

# Məcburi profil məlumatları qapısı (2026-10-17, apps/accounts/profile_completion.py): fixture istifadəçilərinin
# əksəriyyətində FİN / telefon yoxdur — qapı testlərdə defolt SÖNÜLÜDÜR ki, giriş axını testləri pozulmasın.
# Qapının öz testləri `override_settings(PROFILE_COMPLETION_ENABLED=True)` ilə açır.
PROFILE_COMPLETION_ENABLED = False
# Məcburi kabinet videosu (2026-12-21, apps/accounts/cabinet_film.py): eyni səbəb — öz testləri açır.
CABINET_FILM_GATE_ENABLED = False

# Use console email backend for tests
EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
SITE_URL = "http://testserver"

# Keep the public marketing surfaces reachable in tests so the existing
# home/about/contact/nav tests exercise them. Production defaults to
# UNIVERSITY_MODE=True (login → cabinet only); the mode-specific behaviour is
# covered by tests that opt in via @override_settings(UNIVERSITY_MODE=True).
UNIVERSITY_MODE = False
# Açıq «Əlaqə» səhifəsi prod-da defolt GİZLİDİR (sahib 2026-10-20); mövcud contact testləri açıq halda işləyir,
# gizli hal apps/contact/test_hidden_2026_10_20.py-də override_settings ilə yoxlanılır.
CONTACT_PAGE_ENABLED = True

# Celery — run tasks synchronously (eagerly) in tests so that no broker
# connection is required.  Email tasks will use the console backend above.
CELERY_TASK_ALWAYS_EAGER = True
CELERY_TASK_EAGER_PROPAGATES = True
CELERY_BROKER_URL = "memory://"
CELERY_RESULT_BACKEND = "cache+memory://"

# Static files - simple storage for tests
STATICFILES_STORAGE = "django.contrib.staticfiles.storage.StaticFilesStorage"
WHITENOISE_USE_FINDERS = True
WHITENOISE_AUTOREFRESH = True

# Disable migrations for faster tests (optional)
# class DisableMigrations:
#     def __contains__(self, item):
#         return True
#     def __getitem__(self, item):
#         return None
# MIGRATION_MODULES = DisableMigrations()

# EXAM-P0-01: test/CI DB rolu qanuni olaraq superuser-dir (test runner). DB-rol
# system check-i (organizations.W011) burada söndürülür ki, strict
# `manage.py check --fail-level WARNING` / `check --deploy` yanlış fail verməsin.
# Prod-da compose `EMS_DB_ROLE_ENFORCE=warn` (sonra error) təyin edir.
EMS_DB_ROLE_ENFORCE = "off"

# Kənardan TOTP qapısı (2026-12-19, apps/accounts/outside_totp.py) NETWORK_ZONE_ENFORCED-dən asılı deyil, test
# ayarlarında isə INTERNAL_NETWORKS yoxdur — hər sorğu «kənar» sayılardı və superadmin / RİM rəhbəri ilə işləyən
# bütün testlər TOTP səhifəsinə yönlənərdi. Testlərdə SÖNÜLÜ; öz testləri override_settings ilə açır.
PRIVILEGED_OUTSIDE_TOTP_REQUIRED = False
