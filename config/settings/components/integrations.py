"""EMS Arena base settings — integrations komponenti.

Bu fayl `config/settings/base.py` tərəfindən paylaşılan namespace-də
`exec`-include olunur (django-split-settings üslubu). Ona görə burada
ayrıca import yoxdur — os, Path, messages, CSP sabitləri və `_env_*`
köməkçiləri base.py-dən gəlir. Sıra base.py-dəki _COMPONENTS siyahısı ilə
idarə olunur (asılılıqlar: bax base.py).
"""

# flake8: noqa: F821  (paylaşılan namespace: adlar base.py-dən gəlir)

# ---------------------------------------------------------------------------
# AI / Gemini configuration
# ---------------------------------------------------------------------------
# Google AI Studio / Gemini API key for AI-powered exam analytics summaries.
# Set via GEMINI_API_KEY environment variable.  When empty, the AI summary
# feature degrades gracefully (shows a "not configured" message).
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
# Sahib açarı (2026-09-20): vidcet görünür, amma çat söndürülüb («tezliklə»).
# Açar verilməyibsə vidcet onsuz da «hələ qoşulmayıb» vəziyyətini göstərir.
AI_ASSISTANT_ENABLED = os.getenv("AI_ASSISTANT_ENABLED", "true").strip().lower() in {"1", "true", "yes", "on"}

# 2026-09-14 (audit F-08, §27 «AI PII/retention»): AI köməkçisi jurnalı
# (`AIAssistantLog`) istifadəçi prompt-unu saxlayır. Saxlanan mətn
# AI_ASSISTANT_LOG_MAX_CHARS ilə kəsilir; AI_ASSISTANT_LOG_RETENTION_DAYS-dən
# köhnə sətirlər `ai_assistant.purge_logs` beat işi ilə silinir (0 → silinmə
# söndürülür). Tam e-poçt provayderə artıq göndərilmir (`***@domain`).
AI_ASSISTANT_LOG_RETENTION_DAYS = _env_int_setting("AI_ASSISTANT_LOG_RETENTION_DAYS", 90, minimum=0)
AI_ASSISTANT_LOG_MAX_CHARS = _env_int_setting("AI_ASSISTANT_LOG_MAX_CHARS", 8000, minimum=0)

# ---------------------------------------------------------------------------
# Practical coding exam — sandbox execution backend
# ---------------------------------------------------------------------------
# Selects which executor runs student-submitted code for practical/coding
# exams. The Django process itself never executes the code.
#
#   - "docker" : run in local Docker (best isolation, requires daemon access).
#   - "piston" : forward to a Piston HTTP server (used by Render/Heroku/etc).
#   - "auto"   : prefer Docker when available, else fall back to Piston.
#   - "disabled" / "none": never execute submitted code.
#
# Default is "auto" so local-with-Docker dev keeps using Docker but production
# (where the Docker daemon is unreachable) automatically uses Piston instead
# of returning "Docker sandbox is not available on this server".
CODING_EXECUTION_BACKEND = os.getenv("CODING_EXECUTION_BACKEND", "auto").lower()

# Docker sandbox konteynerinin istifadəçisi (``--user``). Default ``nobody``
# (65534:65534); root (``0``/``root``) verilsə kod onu yox sayıb default-u işlədir.
CODING_EXECUTION_DOCKER_USER = os.getenv("CODING_EXECUTION_DOCKER_USER", "65534:65534")

# Piston endpoint. Defaults to the public emkc.org instance; in production
# you should point this at a self-hosted instance to remove the public-API
# rate limit (≈5 req/s) and to keep student code on infrastructure you control.
CODING_PISTON_URL = os.getenv("CODING_PISTON_URL", "https://emkc.org/api/v2/piston")

# Optional Authorization header for protected (self-hosted) Piston instances.
# Leave empty for the public emkc.org instance, which does not require auth.
CODING_PISTON_AUTH_TOKEN = os.getenv("CODING_PISTON_AUTH_TOKEN", "")

# Classroom protection for the Run Code endpoint.
CODING_RUN_RATE_LIMIT_PER_MINUTE = os.getenv("CODING_RUN_RATE_LIMIT_PER_MINUTE", "120")
CODING_RUN_MAX_CONCURRENT_PER_USER = os.getenv("CODING_RUN_MAX_CONCURRENT_PER_USER", "2")
# 2026-12-19: bütün replikalar üzrə Piston-a eyni anda gedən sorğu tavanı (apps/exams/services/
# coding_runner_gate.py). PISTON_MAX_CONCURRENT_JOBS-a bərabər saxlayın: Piston növbəsində gözləmə
# HTTP timeout-a düşməsin. 0 = qapı yoxdur (lokal/test).
CODING_RUNNER_MAX_CONCURRENT = os.getenv("CODING_RUNNER_MAX_CONCURRENT", "0")
# «İşlət» yer üçün bu qədər gözləyir, sonra 429 + avtomatik təkrar; «Təhvil ver» uzun gözləyir.
CODING_RUN_SLOT_WAIT_SECONDS = os.getenv("CODING_RUN_SLOT_WAIT_SECONDS", "0.5")
CODING_RUNNER_SLOT_WAIT_SECONDS = os.getenv("CODING_RUNNER_SLOT_WAIT_SECONDS", "120")
# Dil çəkisi: bir icra neçə qapı yeri tutur (``"java:4,cpp:2"``). JVM/javac 2 CPU-da paralel çox olanda
# Piston-un 10 s kompilyasiya limitinə düşür (bench 2026-12-19) — Java eyni anda az işləsin.
CODING_RUNNER_LANGUAGE_WEIGHTS = os.getenv("CODING_RUNNER_LANGUAGE_WEIGHTS", "")
# Laboratoriya otağının kod redaktoru (2026-12-25, apps/exams/services/lab_runner.py): imtahandan ayrı, aşağı limit.
LAB_CODE_RUNNER_ENABLED = os.getenv("LAB_CODE_RUNNER_ENABLED", "True").strip().lower() in {"1", "true", "yes", "on"}
LAB_CODE_MAX_CONCURRENT = os.getenv("LAB_CODE_MAX_CONCURRENT", "2")
LAB_CODE_RUNS_PER_MINUTE = os.getenv("LAB_CODE_RUNS_PER_MINUTE", "10")
LAB_CODE_RUNS_PER_DAY = os.getenv("LAB_CODE_RUNS_PER_DAY", "300")
# Celery qiymətləndirməsində bir təhvilin neçə test keysi eyni anda işləsin (heavy worker concurrency=2).
CODING_GRADING_PARALLEL_CASES = int(os.getenv("CODING_GRADING_PARALLEL_CASES", "4"))
# Təhvilin test keysləri ilə qiymətləndirilməsi Celery-də (apps/exams/services/coding_runtime/finalize.py):
# imtahan sonunda eyni anda təhvil app thread-lərini tutmasın. Lokal/test: False (sinxron, əvvəlki kimi).
CODING_SUBMIT_DEFERRED_GRADING = os.getenv("CODING_SUBMIT_DEFERRED_GRADING", "False").strip().lower() in {
    "1",
    "true",
    "yes",
    "on",
}

# Microsoft Clarity analytics. The project id is public by design; keep it
# overridable so staging/production can use different Clarity projects.
MICROSOFT_CLARITY_PROJECT_ID = os.getenv("MICROSOFT_CLARITY_PROJECT_ID", "x2xrg3vw2i").strip()

# 2026-09-13 (Codex audit §11): Clarity session-replay AUTENTİFİKASİYALI
# səhifələrdə (kabinet: tələbə PII, qiymətlər, sənədlər) susmaya görə
# YÜKLƏNMİR — məxfilik üzrə standart təcrübə. Yalnız açıq (anonim) səhifələr
# izlənir. Bu bayraq açıq şəkildə `true` olanda kabinet də izlənir (deployment
# qərarı; saxlanma siyasəti və maskalama Clarity layihəsində ayrıca yoxlanmalıdır).
# Şablon `microsoft_clarity_enabled` bayrağına baxır (`core.context_processors`).
MICROSOFT_CLARITY_AUTHENTICATED = _env_bool_setting("MICROSOFT_CLARITY_AUTHENTICATED", False)

MICROSOFT_CLARITY_SCRIPT_SRC = (
    "https://www.clarity.ms",
    "https://*.clarity.ms",
)
MICROSOFT_CLARITY_CONNECT_SRC = (
    "https://www.clarity.ms",
    "https://*.clarity.ms",
    "https://c.bing.com",
)
MICROSOFT_CLARITY_IMG_SRC = (
    "https://*.clarity.ms",
    "https://c.bing.com",
)

# Message tags for toast notifications
MESSAGE_TAGS = {
    messages.DEBUG: "debug",
    messages.INFO: "info",
    messages.SUCCESS: "success",
    messages.WARNING: "warning",
    messages.ERROR: "danger",
}


# ---------------------------------------------------------------------------
# Sistem Monitorinqi (apps.monitoring) — backend-only asılılıq ünvanları.
# Bunlar YALNIZ daxili Docker şəbəkəsindəki servislərdir; heç vaxt frontend-ə
# ötürülmür. Boş/əlçatmaz olduqda API-lar "degraded" cavab qaytarır.
# ---------------------------------------------------------------------------
MONITORING_PROMETHEUS_URL = os.getenv("MONITORING_PROMETHEUS_URL", "http://prometheus:9090")
MONITORING_LOKI_URL = os.getenv("MONITORING_LOKI_URL", "http://loki:3100")
MONITORING_ALERTMANAGER_URL = os.getenv("MONITORING_ALERTMANAGER_URL", "http://alertmanager:9093")
# Alertmanager webhook-unun paylaşılan tokeni (docker-compose alertmanager
# servisi eyni dəyəri __WEBHOOK_TOKEN__ kimi alır). Boşdursa webhook bağlıdır.
ALERTMANAGER_WEBHOOK_TOKEN = os.getenv("ALERTMANAGER_WEBHOOK_TOKEN", "")

# ---------------------------------------------------------------------------
# Push bildirişləri — Firebase Cloud Messaging HTTP v1 (sahib 2026-10-25)
# ---------------------------------------------------------------------------
# Bildiriş yarananda istifadəçinin qeydiyyatlı telefonlarına (Android + iOS, FCM vasitəsilə) push gedir.
# FCM_SERVICE_ACCOUNT_JSON: Firebase service account açarı — FAYL YOLU, base64 və ya xam JSON. Boşdursa
# push NO-OP-dur (bildirişlər əvvəlki kimi yalnız kabinetdə). FCM_PROJECT_ID boşdursa JSON-dakı project_id.
# Söndürmə: «Sistem tənzimləmələri» → «Bildirişlər» → «Push bildirişləri aktivdir» (defolt bu dəyər).
FCM_PROJECT_ID = os.getenv("FCM_PROJECT_ID", "").strip()
FCM_SERVICE_ACCOUNT_JSON = os.getenv("FCM_SERVICE_ACCOUNT_JSON", "").strip()
PUSH_NOTIFICATIONS_ENABLED = os.getenv("PUSH_NOTIFICATIONS_ENABLED", "true").strip().lower() in {
    "1",
    "true",
    "yes",
    "on",
}
# Bir Celery işində ən çox bu qədər bildiriş (toplu bildiriş — məs. 500 tələbə — hissələrə bölünür).
PUSH_SEND_CHUNK = _env_int_setting("PUSH_SEND_CHUNK", 100, minimum=1)
# Push-dakı mütləq keçidin (`data.url`) kökü. Boşdursa DOCUMENT_VERIFY_BASE_URL (publik domen), sonra SITE_URL.
PUSH_LINK_BASE_URL = os.getenv("PUSH_LINK_BASE_URL", "").strip()

# ── Yüklənən faylların antivirus yoxlaması (sərtləşdirmə 2026-12-19) — core/upload_av.py, clamav servisi.
# Defolt SÖNÜLÜ: clamav konteyneri sağlam olandan sonra CLAMAV_ENABLED=True. FAIL_CLOSED=True → clamd cavab
# verməyəndə yükləmə rədd olunur (defolt: icazə + xəbərdarlıq/metrik).
CLAMAV_ENABLED = _env_bool_setting("CLAMAV_ENABLED", False)
CLAMAV_HOST = os.getenv("CLAMAV_HOST", "clamav").strip() or "clamav"
CLAMAV_PORT = _env_int_setting("CLAMAV_PORT", 3310, minimum=1)
CLAMAV_TIMEOUT = _env_int_setting("CLAMAV_TIMEOUT", 10, minimum=1)
CLAMAV_FAIL_CLOSED = _env_bool_setting("CLAMAV_FAIL_CLOSED", False)
CLAMAV_MAX_SCAN_BYTES = _env_int_setting("CLAMAV_MAX_SCAN_BYTES", 64 * 1024 * 1024, minimum=0)
