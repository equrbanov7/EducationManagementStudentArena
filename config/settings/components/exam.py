"""EMS Arena base settings — exam komponenti.

Bu fayl `config/settings/base.py` tərəfindən paylaşılan namespace-də
`exec`-include olunur (django-split-settings üslubu). Ona görə burada
ayrıca import yoxdur — os, Path, messages, CSP sabitləri və `_env_*`
köməkçiləri base.py-dən gəlir. Sıra base.py-dəki _COMPONENTS siyahısı ilə
idarə olunur (asılılıqlar: bax base.py).
"""

# flake8: noqa: F821  (paylaşılan namespace: adlar base.py-dən gəlir)

# Autosave interval. Cavablar dərhal brauzer localStorage-inə yazılır; server
# DB yazıları bu intervalla batch olunur. QEYD (2026-07-13): əvvəlki 5 dəq
# nəzarətçinin "çiyni üzərindən" canlı görüntüsünü faktiki yararsız edirdi
# (snapshot serverdəki answers-i oxuyur → 5 dəq gecikmə). LAN exam-center
# miqyasında 30s həm canlı monitorinqi işlək edir, həm yükü məqbul saxlayır.
# .env ilə override oluna bilər (böyük miqyasda artırın).
EXAM_AUTOSAVE_INTERVAL_MS = _env_int_setting("EXAM_AUTOSAVE_INTERVAL_MS", 30_000, minimum=10_000)
EXAM_AUTOSAVE_JITTER_MS = _env_int_setting("EXAM_AUTOSAVE_JITTER_MS", 10_000, minimum=0)
# Sahib 2026-12-05: yazılı imtahanda tələbə kompüter dəyişəndə / brauzer çökəndə yüklədiyi fayl və rəsm də
# serverdə olsun — autosave onları da yazır (fayl yalnız seçimi dəyişən suala göndərilir, take_exam/draft_send.js).
EXAM_AUTOSAVE_BINARY_UPLOADS_ENABLED = _env_bool_setting("EXAM_AUTOSAVE_BINARY_UPLOADS_ENABLED", True)
# Audit 2026-09-13 EX-05: taymer 0-a düşəndə client 1,5 s sonra «finish»
# göndərir; server isə POST-u oxumadan cəhdi «expired» edirdi — son cavab(lar)
# itirdi. Deadline-dan sonra bu qədər saniyə ərzində gələn yazı kilid altında
# saxlanılır və cəhd «expired» statusu ilə bağlanır (şəbəkə/saat sürüşməsi
# payı); pəncərədən kənarda köhnə davranış qalır.
EXAM_SUBMIT_GRACE_SECONDS = _env_int_setting("EXAM_SUBMIT_GRACE_SECONDS", 15, minimum=0)
# Sahib 2026-12-05 («internet kəsiləndə yazdıqları itməsin»): brauzer vaxt bitəndə / «Bitir» şəbəkə
# xətası verəndə cavabları ``offline_flush=1`` ilə təkrar göndərir. Deadline-dan sonra bu qədər saniyə
# ərzində gələn belə təhvil kilid altında qəbul olunur — vaxta görə («expired») bağlanmış cəhdə də tətbiq
# edilir (bax apps/exams/services/offline_late_flush.py). 0 → söndürülür (cavablar yalnız sübut kimi saxlanır).
# Təhlükəsizlik auditi 2026-12-12 (EXAMS-02, sahib təsdiqi): 900 → 300 s — bayraq brauzerdən gəlir (sübut deyil),
# pəncərə qısaldı; hər gecikmiş qəbul audit sətri yazır və «Dəyişikliklərə nəzarət»də görünür.
EXAM_OFFLINE_SYNC_WINDOW_SECONDS = _env_int_setting("EXAM_OFFLINE_SYNC_WINDOW_SECONDS", 300, minimum=0)

# Written-answer uploads are accepted on explicit save/submit, but kept tight
# so a single student cannot push large multipart or canvas payloads repeatedly.
EXAM_ANSWER_FILE_MAX_SIZE_MB = _env_int_setting("EXAM_ANSWER_FILE_MAX_SIZE_MB", 5, minimum=1)
EXAM_ANSWER_MAX_FILES_PER_QUESTION = _env_int_setting("EXAM_ANSWER_MAX_FILES_PER_QUESTION", 3, minimum=1)
EXAM_PAINT_MAX_BASE64_CHARS = _env_int_setting("EXAM_PAINT_MAX_BASE64_CHARS", 1_500_000, minimum=100_000)

# --- HTTP form body limits (Django request parsing) -------------------------
# When a student finishes a WRITTEN exam the whole form is re-submitted, so the
# request carries one text field per question PLUS the canvas/paint answers,
# which travel as base64 *text* fields (`paint_data_<qid>`), not as file uploads.
# Django sums every non-file field against DATA_UPLOAD_MAX_MEMORY_SIZE (default
# 2.5MB) and counts the fields against DATA_UPLOAD_MAX_NUMBER_FIELDS (default
# 1000). A single drawn answer can be ~1.5MB, so heavy/large exams silently trip
# RequestDataTooBig / TooManyFieldsSent → HTTP 400 raised during request parsing.
# That 400 is logged only to the `django.security` logger (no app traceback),
# which is why the server "looks fine" while some students cannot submit.
# File uploads stream to disk and do NOT count here; only text + paint do. We
# keep the exam ceiling under nginx `client_max_body_size` (64M) so oversized
# bodies still get a clean Django 400 instead of an opaque proxy 413.
#
# Security audit 2026-10-05: the 50 MB ceiling used to be GLOBAL — every POST
# (login, surveys, search, anonymous forms) could pin 50 MB of RAM per request.
# Global is now 5 MB; only the exam answer POST (`exams:take_exam`, whole-form
# submit with base64 paint fields) keeps the large limit, applied per request by
# `core.upload_limits.ExamAnswerUploadLimitMiddleware` via `RequestScopedLimit`.
from core.upload_limits import RequestScopedLimit  # noqa: E402

DATA_UPLOAD_MAX_MEMORY_SIZE = RequestScopedLimit(
    _env_int_setting("DATA_UPLOAD_MAX_MEMORY_SIZE_MB", 5, minimum=3) * 1024 * 1024
)
DATA_UPLOAD_MAX_MEMORY_SIZE_EXAM = _env_int_setting("DATA_UPLOAD_MAX_MEMORY_SIZE_EXAM_MB", 50, minimum=5) * 1024 * 1024
DATA_UPLOAD_MAX_NUMBER_FIELDS = _env_int_setting("DATA_UPLOAD_MAX_NUMBER_FIELDS", 10_000, minimum=1_000)
# Sized to DB write capacity (pgbouncer pool ~150 / Postgres max_connections),
# NOT the legacy CPU cap. At 12/6 only a dozen students could start system-wide
# and the rest blocked a sync thread (sleep-poll) up to the wait timeout →
# simultaneous exam start froze the whole app. See docs/performance/OPTIMIZATION_5000_USERS.md.
EXAM_START_GLOBAL_CONCURRENCY = _env_int_setting("EXAM_START_GLOBAL_CONCURRENCY", 500, minimum=0)
EXAM_START_PER_EXAM_CONCURRENCY = _env_int_setting("EXAM_START_PER_EXAM_CONCURRENCY", 250, minimum=0)
EXAM_START_WAIT_TIMEOUT_SECONDS = _env_float_setting("EXAM_START_WAIT_TIMEOUT_SECONDS", 30.0, minimum=0.0)
# How long a start request may HOLD a worker thread waiting for a capacity slot
# before it bounces to the auto-retry page. Kept short so a stampede on ONE exam
# (e.g. 1000 simultaneous starts) never exhausts the ASGI thread pool → no crash;
# waiters get a lightweight self-refreshing page and drain in waves. The 100-user
# case never waits (well under the per-exam limit), so it is unaffected.
EXAM_START_CAPACITY_WAIT_SECONDS = _env_float_setting("EXAM_START_CAPACITY_WAIT_SECONDS", 4.0, minimum=0.0)
# Client auto-retry backoff window (seconds) for the "exam starting" page.
EXAM_START_RETRY_AFTER_SECONDS = _env_int_setting("EXAM_START_RETRY_AFTER_SECONDS", 3, minimum=1)
EXAM_START_POLL_INTERVAL_SECONDS = _env_float_setting("EXAM_START_POLL_INTERVAL_SECONDS", 0.05, minimum=0.01)
EXAM_START_LOCK_LEASE_SECONDS = _env_int_setting("EXAM_START_LOCK_LEASE_SECONDS", 120, minimum=1)
EXAM_RANDOMIZER_USAGE_CACHE_SECONDS = _env_int_setting("EXAM_RANDOMIZER_USAGE_CACHE_SECONDS", 30, minimum=0)
EXAM_PDF_OCR_ENABLED = _env_bool_setting("EXAM_PDF_OCR_ENABLED", True)
EXAM_PDF_OCR_LANG = os.getenv("EXAM_PDF_OCR_LANG", "aze").strip() or "aze"
# Tesseract-in rəsmi tövsiyəsi ən azı 300 DPI-dir. OCR yalnız axtarış/anchor
# metadata-sı üçündür; tələbəyə göstərilən vizual ayrıca source-render olunur.
EXAM_PDF_OCR_DPI = _env_int_setting("EXAM_PDF_OCR_DPI", 300, minimum=300)
# Real bank faylları (o cümlədən 52 səhifəlik regression nümunəsi) səssiz
# kəsilməsin. Worker time-limit-i və upload byte limiti ayrıca DoS sərhədidir.
EXAM_PDF_OCR_MAX_PAGES = _env_int_setting("EXAM_PDF_OCR_MAX_PAGES", 100, minimum=1)
EXAM_PDF_OCR_HIGHLIGHT = _env_bool_setting("EXAM_PDF_OCR_HIGHLIGHT", True)
EXAM_PDF_OCR_HIGHLIGHT_MIN_RATIO = _env_float_setting("EXAM_PDF_OCR_HIGHLIGHT_MIN_RATIO", 0.10, minimum=0.0)
EXAM_IMPORT_STASH_RETENTION_HOURS = _env_int_setting("EXAM_IMPORT_STASH_RETENTION_HOURS", 48, minimum=1)
# Fon işi tutumu 2026-10-07: bitmiş TextExtractionJob sətirləri (çıxarılmış mətn + export faylı)
# bu qədər gündən sonra exams.purge_finished_extraction_jobs ilə silinir; 0 → söndürülür.
EXAM_EXTRACTION_JOB_RETENTION_DAYS = _env_int_setting("EXAM_EXTRACTION_JOB_RETENTION_DAYS", 14, minimum=0)

# --- Final imtahan mərkəzi (/exams/final/) giriş siyahısı --------------------
# Vergüllə ayrılmış IP və ya CIDR (məs. "10.0.0.5,192.168.10.0/24").
# BOŞ siyahı = hamıya açıq (hazırkı rejim). Doldurulanda yalnız bu
# ünvanlardan gələn sorğular final səhifəsinə girə bilir.
# QEYD: MAC ünvanı HTTP səviyyəsində serverə çatmır (yalnız lokal şəbəkə
# kadrlarında mövcuddur) — MAC-əsaslı məhdudiyyət gələcəkdə imtahan zalı
# şlüzü/agenti vasitəsilə tətbiq oluna bilər; server tərəfi IP/CIDR yoxlayır.
FINAL_EXAM_ALLOWED_IPS = [item.strip() for item in os.getenv("FINAL_EXAM_ALLOWED_IPS", "").split(",") if item.strip()]

# --- Final/midterm yalnız universitet şəbəkəsindən (2026-10-13, gecə) ---------
# Sahibin tələbi: «ancaq universitet şəbəkəsinə qoşulu olarkən ... final və midterm
# imtahanını verə bilər». True → final/midterm imtahanının giriş (/exams/final/), start,
# cavab yazısı, təhvil və nəzarət heartbeat-i YALNIZ daxili zonadan (``core.network_zone``:
# nginx ``X-EMS-Zone`` / ``INTERNAL_NETWORKS``) qəbul olunur — ``NETWORK_ZONE_ENFORCED``-dən
# ASILI DEYİL. Test ayarları bunu import etmir (kod defoltu False); testlər override edir.
EXAM_FINAL_INTERNAL_ONLY = _env_bool_setting("EXAM_FINAL_INTERNAL_ONLY", True)

# --- Midterm imtahan mərkəzi vasitəsilə (/exams/midterm/, sahib 2026-10-20) ----
# «Sistem tənzimləmələri» → ``exam.midterm_via_center`` açarının DEFOLTU (RİM rəhbəri dəyişə bilir).
# True → midterm final kimi zal axını ilə verilir (kabinetdən başlamır). Test ayarları bunu import
# etmir (kod defoltu False — köhnə kabinet axını); mərkəz testləri override edir.
EXAM_MIDTERM_VIA_CENTER = _env_bool_setting("EXAM_MIDTERM_VIA_CENTER", True)

# --- İmtahan zalı MAC yoxlaması (ARP agenti) ---------------------------------
# "off" → köhnə IP-əsaslı kompüter yoxlaması (dev/test default).
# "arp_agent" → müştəri MAC-ı host-un ARP cədvəlindən (docker/arp-agent
# sidecar-ı vasitəsilə) oxunur və ExamRoomComputer qeydləri MAC ilə
# tutuşdurulur — DHCP IP dəyişəndə giriş pozulmur. MAC yalnız serverlə eyni
# L2 seqmentdəki müştərilər üçün görünür; kənar/marşrutlanmış sorğular üçün
# MAC yoxdur → giriş rədd edilir (fail-closed).
EXAM_CLIENT_MAC_RESOLUTION = os.getenv("EXAM_CLIENT_MAC_RESOLUTION", "off").strip() or "off"
EXAM_ARP_AGENT_URL = os.getenv("EXAM_ARP_AGENT_URL", "http://172.18.0.1:8953").strip()
EXAM_ARP_AGENT_TIMEOUT_SECONDS = _env_float_setting("EXAM_ARP_AGENT_TIMEOUT_SECONDS", 0.5, minimum=0.05)

# --- Final imtahan PIN siyasəti ----------------------------------------------
# Hər tələbəyə imtahan üçün fərdi, kriptoqrafik təsadüfi PIN verilir.
# Saxlanma: salted hash (doğrulama) + Fernet şifrəli nüsxə (icazəli göstərmə);
# oturum bitdikdə şifrəli nüsxə silinir. Xam PIN log/URL-lərə düşmür.
FINAL_EXAM_PIN_LENGTH = _env_int_setting("FINAL_EXAM_PIN_LENGTH", 8, minimum=6)
# PIN oturumun planlaşdırılan sonundan neçə dəqiqə sonra avtomatik keçərsizləşir.
FINAL_EXAM_PIN_EXPIRY_GRACE_MINUTES = _env_int_setting("FINAL_EXAM_PIN_EXPIRY_GRACE_MINUTES", 120, minimum=0)
# Ardıcıl yanlış PIN cəhdlərindən sonra biletin müvəqqəti kilidi.
FINAL_EXAM_PIN_MAX_FAILURES = _env_int_setting("FINAL_EXAM_PIN_MAX_FAILURES", 5, minimum=3)
FINAL_EXAM_PIN_LOCK_MINUTES = _env_int_setting("FINAL_EXAM_PIN_LOCK_MINUTES", 10, minimum=1)
# Giriş səhifəsi üçün IP-əsaslı rate limit (cəhd / dəqiqə).
FINAL_EXAM_ENTRY_RATE_PER_MINUTE = _env_int_setting("FINAL_EXAM_ENTRY_RATE_PER_MINUTE", 10, minimum=3)
# Tələbə panelində PIN imtahan başlamazdan neçə dəqiqə əvvəl görünür.
# 0 = erkən pəncərə məhdudiyyəti YOXDUR → imtahan mərkəzi oturumu hazırlayıb PIN
# yaradan kimi tələbə öz PIN-ini kabinetdə görür ("həmin vaxt"). PIN yenə yalnız
# biletin öz sahibinə və oturum hazırlıq/giriş/aktiv fazasında göstərilir; oturum
# bitdikdə şifrəli nüsxə silinir. Erkən görünüşü məhdudlaşdırmaq üçün env ilə >0 verin.
FINAL_EXAM_PIN_VISIBILITY_MINUTES = _env_int_setting("FINAL_EXAM_PIN_VISIBILITY_MINUTES", 0, minimum=0)
# Final imtahan xatırlatma bildirişlərinin göndərildiyi eşiklər (gün, vergüllə).
# Hər eşik üçün bir dəfə (dublikat reminder_stage ilə əngəllənir).
FINAL_EXAM_REMINDER_DAYS = tuple(
    int(v.strip())
    for v in os.getenv("FINAL_EXAM_REMINDER_DAYS", "3,1").split(",")
    if v.strip().isdigit() and int(v.strip()) > 0
)


# Admission control (Audit 2026-09-28 DB-03): proses (app replikası) başına
# eyni anda işlənən HTTP sorğusu tavanı — BÜTÜN metodlar. `ASGI_THREADS` bunu
# etmir (Django hər sorğuya ayrıca thread verir). Dolanda sorğu
# MAX_INFLIGHT_WAIT_SECONDS gözləyir, sonra 503 + Retry-After alır (sessiya/DB-yə
# çatmadan). 0 = söndürülüb. Ölçü: MAX_INFLIGHT_REQUESTS × APP_REPLICAS ≤ PgBouncer
# pool-u (bax docs/performance/OPTIMIZATION_5000_USERS.md). Middleware:
# core/middleware_concurrency.py.
MAX_INFLIGHT_REQUESTS = _env_int_setting("MAX_INFLIGHT_REQUESTS", 32, minimum=0)
# Bound login GET/POST separately so login bursts leave shared capacity for exams.
MAX_INFLIGHT_LOGIN_REQUESTS = _env_int_setting("MAX_INFLIGHT_LOGIN_REQUESTS", 4, minimum=0)
# Login növbəsində gözləmə (503-dən əvvəl) — parol hash-i növbəsi qısa sıçrayışı udsun.
MAX_INFLIGHT_LOGIN_WAIT_SECONDS = _env_float_setting("MAX_INFLIGHT_LOGIN_WAIT_SECONDS", 15.0, minimum=0.0)
MAX_INFLIGHT_WAIT_SECONDS = _env_float_setting("MAX_INFLIGHT_WAIT_SECONDS", 2.0, minimum=0.0)
MAX_INFLIGHT_RETRY_AFTER_SECONDS = _env_int_setting("MAX_INFLIGHT_RETRY_AFTER_SECONDS", 5, minimum=1)
MAX_INFLIGHT_EXEMPT_PATH_PREFIXES = (
    "/static/",
    "/media/",
    "/internal_media/",
    "/metrics/",
    "/ping/",
    "/health/",
    "/ws/",
)

# Request queueing for mutating HTTP calls. This protects every app view from
# duplicate/bursty writes by serialising unsafe methods per user/session and by
# limiting concurrent write requests per worker process.
# Set REQUEST_QUEUE_GLOBAL_UNSAFE_LIMIT=1 if deployment needs strict
# one-write-at-a-time behaviour.
REQUEST_QUEUE_ENABLED = _env_bool_setting("REQUEST_QUEUE_ENABLED", True)
REQUEST_QUEUE_UNSAFE_METHODS = tuple(
    method.strip().upper()
    for method in os.getenv("REQUEST_QUEUE_UNSAFE_METHODS", "POST,PUT,PATCH,DELETE").split(",")
    if method.strip()
)
REQUEST_QUEUE_PER_ACTOR_SERIALIZATION = _env_bool_setting("REQUEST_QUEUE_PER_ACTOR_SERIALIZATION", True)
REQUEST_QUEUE_GLOBAL_UNSAFE_LIMIT = _env_int_setting("REQUEST_QUEUE_GLOBAL_UNSAFE_LIMIT", 8, minimum=0)
REQUEST_QUEUE_WAIT_TIMEOUT_SECONDS = _env_float_setting("REQUEST_QUEUE_WAIT_TIMEOUT_SECONDS", 60.0, minimum=0.0)
REQUEST_QUEUE_LOCK_POLL_INTERVAL_SECONDS = _env_float_setting(
    "REQUEST_QUEUE_LOCK_POLL_INTERVAL_SECONDS",
    0.05,
    minimum=0.01,
)
REQUEST_QUEUE_LOCK_LEASE_SECONDS = _env_int_setting("REQUEST_QUEUE_LOCK_LEASE_SECONDS", 600, minimum=1)
REQUEST_QUEUE_LOCAL_LOCK_TTL_SECONDS = _env_int_setting("REQUEST_QUEUE_LOCAL_LOCK_TTL_SECONDS", 300, minimum=1)
REQUEST_QUEUE_RETRY_AFTER_SECONDS = _env_int_setting("REQUEST_QUEUE_RETRY_AFTER_SECONDS", 2, minimum=1)
REQUEST_QUEUE_CACHE_ALIAS = os.getenv("REQUEST_QUEUE_CACHE_ALIAS", RATELIMIT_USE_CACHE)
# NOTE: Authentication / onboarding POST endpoints are intentionally excluded
# from the request queue. They are unauthenticated (so the per-actor lock keys
# every visitor behind a shared proxy IP onto the SAME lock, serialising all
# logins) and they must never be gated by the global write-concurrency
# semaphore — otherwise concurrent logins queue up to
# REQUEST_QUEUE_WAIT_TIMEOUT_SECONDS and time out under load. Authenticated
# mutating /accounts/ endpoints (profile, role/org management) are NOT listed
# here, so they keep their double-submit protection.
REQUEST_QUEUE_EXCLUDED_PATH_PREFIXES = tuple(
    prefix.strip()
    for prefix in os.getenv(
        "REQUEST_QUEUE_EXCLUDED_PATH_PREFIXES",
        (
            "/static/,/media/,/metrics/,/ping/,/health/,"
            "/accounts/login/,"
            # Audit 2026-09-28 AD-04: /accounts/{send,verify,resend}-otp/
            # marşrutları silinib (parolsuz OTP API), siyahıdan çıxarıldı.
            # Sahib 2026-10-10: açıq qeydiyyat (/accounts/{register,verify-code,resend-code}/) da silindi.
            "/accounts/password-reset/,/accounts/reset/,"
            # 2026-09-29 (LX-BE yük testi): canlı imtahanın ANONİM oyunçu POST-ları — eyni NAT
            # İP + eyni telefon modeli bir kilidə düşürdü (join p95 7.1 s). Öz limitləri və DB
            # sətir kilidləri var; host (/live/host/) yolları növbədə qalır.
            "/live/join/,/live/play/,/live/wait/,"
            # 2026-10-01 (PROC): imtahan nəzarəti heartbeat/siqnalları autosave-in arxasında
            # növbəyə düşməsin — öz sürət limitləri var, yalnız keşə/ProctoringLog-a yazırlar.
            "/exams/supervision/api/heartbeat/,/exams/supervision/api/signal/"
        ),
    ).split(",")
    if prefix.strip()
)
HEALTH_CHECK_CACHE_SECONDS = _env_float_setting("HEALTH_CHECK_CACHE_SECONDS", 2.0, minimum=0.0)
AUTH_OTP_EXPIRY_SECONDS = int(os.getenv("AUTH_OTP_EXPIRY_SECONDS", "300"))
AUTH_OTP_RESEND_COOLDOWN_SECONDS = int(os.getenv("AUTH_OTP_RESEND_COOLDOWN_SECONDS", "60"))
AUTH_OTP_MAX_ATTEMPTS = int(os.getenv("AUTH_OTP_MAX_ATTEMPTS", "5"))
AUTH_OTP_MAX_SENDS_PER_HOUR = int(os.getenv("AUTH_OTP_MAX_SENDS_PER_HOUR", "5"))
AUTH_PENDING_SIGNUP_TTL_SECONDS = int(os.getenv("AUTH_PENDING_SIGNUP_TTL_SECONDS", "86400"))

# --- Apellyasiya pəncərəsi (2026-10-13 gecə, sahib: «evdən 3 gün ərzində apellyasiya verilə») ---
# Nəticə tələbəyə AÇILDIĞI gündən sonra neçə TƏQVİM günü müraciət etmək olar (son günün sonuna
# qədər, ``APPEAL_WINDOW_TIMEZONE`` vaxtı ilə). İşləmə vaxtı «Sistem tənzimləmələri»ndən
# (``exam.appeal_window_days``) də dəyişir; bu dəyər onun defoltudur.
APPEAL_WINDOW_DAYS = _env_int_setting("APPEAL_WINDOW_DAYS", 3, minimum=1)
APPEAL_WINDOW_TIMEZONE = os.getenv("APPEAL_WINDOW_TIMEZONE", "Asia/Baku").strip() or "Asia/Baku"
