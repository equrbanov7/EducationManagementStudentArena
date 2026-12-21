"""EMS Arena base settings — admin_ratelimit komponenti.

Bu fayl `config/settings/base.py` tərəfindən paylaşılan namespace-də
`exec`-include olunur (django-split-settings üslubu). Ona görə burada
ayrıca import yoxdur — os, Path, messages, CSP sabitləri və `_env_*`
köməkçiləri base.py-dən gəlir. Sıra base.py-dəki _COMPONENTS siyahısı ilə
idarə olunur (asılılıqlar: bax base.py).
"""

# flake8: noqa: F821  (paylaşılan namespace: adlar base.py-dən gəlir)

# ---------------------------------------------------------------------------
# Admin security settings
# ---------------------------------------------------------------------------
# URL path segment for the Django admin panel.  Change this in production to
# avoid exposing the well-known /admin/ endpoint (set via ADMIN_URL_PREFIX
# environment variable).  The value must end with a slash.
ADMIN_URL_PREFIX = os.getenv("ADMIN_URL_PREFIX", "admin/")

# IP allowlist for admin access.  When non-empty, only requests from these
# addresses can reach the admin panel; all others receive HTTP 403.
# Set ADMIN_ALLOWED_IPS as a comma-separated list in the environment, e.g.:
#   ADMIN_ALLOWED_IPS=192.168.1.1,10.0.0.2
_raw_admin_ips = os.getenv("ADMIN_ALLOWED_IPS", "")
ADMIN_ALLOWED_IPS = [ip.strip() for ip in _raw_admin_ips.split(",") if ip.strip()]

# Rate limit for the admin login form (POST to /admin/login/).
# Accepts the same "count/period" format used by other rate limits.
ADMIN_LOGIN_RATE_LIMIT = os.getenv("ADMIN_LOGIN_RATE_LIMIT", "5/5m")
ADMIN_2FA_REQUIRED = os.getenv("ADMIN_2FA_REQUIRED", "False").strip().lower() in {"1", "true", "yes", "on"}
ADMIN_OTP_VERIFY_RATE_LIMIT = os.getenv("ADMIN_OTP_VERIFY_RATE_LIMIT", "5/10m")
ADMIN_OTP_RESEND_RATE_LIMIT = os.getenv("ADMIN_OTP_RESEND_RATE_LIMIT", "3/10m")

# Rate limiting configuration
RATELIMIT_ENABLE = True  # Can be set to False in development if needed
RATELIMIT_USE_CACHE = "default"
LOGIN_RATE_LIMIT = os.getenv("LOGIN_RATE_LIMIT", "5/10m")

# İP-əsaslı login limiti (cihaz cookie-sindən ASILI OLMAYAN qapı).
#
# Cihaz limiti (`LOGIN_RATE_LIMIT`) yalnız imzalanmış cookie üzərində işləyir —
# cookie göndərməyən klient hər sorğuda təzə vedrə alır, yəni brute-force açıq
# qalır. İP vedrəsi bunu bağlayır. Hədd QƏSDƏN daha genişdir: universitet NAT-ı
# arxasında yüzlərlə istifadəçi eyni İP-dən gəlir, ona görə normal səhv-parol
# trafiki bloklanmamalı, amma seriyalı hücum dayandırılmalıdır.
LOGIN_IP_RATE_LIMIT = os.getenv("LOGIN_IP_RATE_LIMIT", "60/10m")

# Superadmin «qaçış yolu» vedrəsi (2026-09-13 access auditi, F-01).
#
# Login limiti dolanda superadmin düzgün parolla yenə də girə bilir — bu QƏSDƏN
# saxlanılır: hücumçu superadmin adına səhv cəhdlərlə vedrəni doldurub yeganə
# bərpa hesabını kilidləyə bilməməlidir (kilid = DoS). Amma əvvəl bu qaçış
# yolunun ÖZÜ limitsiz idi — limit dolandan sonra hər cəhd yenə parolu yoxlayırdı,
# yəni superadmin üçün brute-force sərhədsiz qalırdı. İndi qaçış yolu ayrıca,
# çox dar vedrəyə bağlıdır: İP + istifadəçi adı üzrə saatda 3 parol yoxlaması.
LOGIN_SUPERADMIN_ESCAPE_RATE_LIMIT = os.getenv("LOGIN_SUPERADMIN_ESCAPE_RATE_LIMIT", "3/1h")

# Hesab qatı (Audit 2026-09-28 SA-03 / AD-04): İP-dən və cihazdan ASILI OLMAYAN,
# hesab başına uğursuz-giriş vedrəsi (paylanmış «credential spray»-ə qarşı) və
# bir hesaba fərqli İP-lərdən gələn uğursuz cəhdlər üçün WARNING həddi.
# Kod eyni default-lara düşür (apps/accounts/views/auth/constants.py).
LOGIN_ACCOUNT_RATE_LIMIT = os.getenv("LOGIN_ACCOUNT_RATE_LIMIT", "20/1h")
LOGIN_ACCOUNT_DISTINCT_IP_ALERT = _env_int_setting("LOGIN_ACCOUNT_DISTINCT_IP_ALERT", 10, minimum=1)
OTP_VERIFY_RATE_LIMIT = os.getenv("OTP_VERIFY_RATE_LIMIT", "5/10m")
OTP_RESEND_RATE_LIMIT = os.getenv("OTP_RESEND_RATE_LIMIT", "3/10m")

# İP-əsaslı OTP qapıları (2026-09-13 access auditi, F-09).
#
# `send/resend/verify-otp` JSON endpoint-ləri və parol-bərpa formaları əvvəl
# yalnız e-poçt üzrə (saatda 5 göndəriş, OTP başına 5 cəhd) məhdudlaşırdı —
# bir İP-dən fərqli e-poçtlara sonsuz «spray» mümkün idi. Hədlər kampus NAT-ı
# nəzərə alınaraq genişdir: göndəriş 40/10dəq, kod yoxlaması 100/10dəq.
OTP_SEND_IP_RATE_LIMIT = os.getenv("OTP_SEND_IP_RATE_LIMIT", "40/10m")
OTP_VERIFY_IP_RATE_LIMIT = os.getenv("OTP_VERIFY_IP_RATE_LIMIT", "100/10m")
SUBSCRIBE_RATE_LIMIT = os.getenv("SUBSCRIBE_RATE_LIMIT", "3/10m")
LIVE_EXAM_JOIN_RATE_LIMIT = os.getenv("LIVE_EXAM_JOIN_RATE_LIMIT", "20/5m")
# Live-quiz İP vedrələri (Audit 2026-09-28 D / AD-04): qoşulma və PIN təxmini
# İP başına; kampus NAT-ı üçün QƏSDƏN geniş. Default-lar
# apps/live_exam/views/player/constants.py ilə eynidir.
# Audit 2026-09-28 LX-SEC (LXS-05): 90–150 tələbə EYNİ NAT İP-sindən qoşulur.
# JOIN_IP — pin+İP üzrə YALNIZ yeni oyunçu cəhdləri (≥ 3 × 150 hərəkət; reconnect
# sayılmır); PIN_IP — İP üzrə YALNIZ UĞURSUZ PIN axtarışları (bütün giriş nöqtələri).
LIVE_EXAM_JOIN_IP_RATE_LIMIT = os.getenv("LIVE_EXAM_JOIN_IP_RATE_LIMIT", "600/10m")
LIVE_PIN_IP_RATE_LIMIT = os.getenv("LIVE_PIN_IP_RATE_LIMIT", "300/10m")
# 2026-09-29 (LX-BE): WS qoşulmaları kimlik üzrə limitlənir + (PIN, İP) üzrə geniş tavan —
# bir sinif (150 telefon) Wi-Fi kəsilmələrində təkrar qoşulanda bloklanmasın.
LIVE_WS_CONNECT_IP_RATE_LIMIT = os.getenv("LIVE_WS_CONNECT_IP_RATE_LIMIT", "1000/1m")
LIVE_STATE_RATE_LIMIT = os.getenv("LIVE_STATE_RATE_LIMIT", "120/1m")
LIVE_REACTION_RATE_LIMIT = os.getenv("LIVE_REACTION_RATE_LIMIT", "3/10s")
# WebSocket-specific rate limits
LIVE_WS_CONNECT_RATE_LIMIT = os.getenv("LIVE_WS_CONNECT_RATE_LIMIT", "20/1m")
LIVE_ANSWER_RATE_LIMIT = os.getenv("LIVE_ANSWER_RATE_LIMIT", "10/1m")
LIVE_WS_MSG_RATE_LIMIT = os.getenv("LIVE_WS_MSG_RATE_LIMIT", "60/1m")
# AI per-user rate limit (protects shared Gemini API quota).
# Paid Tier 1: 10K RPD / 1K RPM on gemini-2.5-flash.  100 req/h is safe
# for a platform with <50 teachers sharing a $5/mo budget.
AI_RATE_LIMIT = os.getenv("AI_RATE_LIMIT", "100/1h")
AI_ASSISTANT_RATE_LIMIT = os.getenv("AI_ASSISTANT_RATE_LIMIT", "25/1h")
# Bütün sistem üzrə gündəlik AI tavanı (xərc nəzarəti, 2026-10-01).
AI_ASSISTANT_GLOBAL_RATE_LIMIT = os.getenv("AI_ASSISTANT_GLOBAL_RATE_LIMIT", "2000/1d")
# Practical/coding exams are still being hardened. Keep them available in
# local/test by default, but let production disable the feature explicitly.
PRACTICAL_EXAMS_ENABLED = os.getenv("PRACTICAL_EXAMS_ENABLED", "True").strip().lower() in {
    "1",
    "true",
    "yes",
    "on",
}
# Sahib 2026-10-10 («lazım deyilsə göstərmə»): rubrik (meyar-meyar) qiymətləndirməsi
# gizlidir — `jurnal/<uuid>/rubrik/<uuid>/` 404, kataloqun «Rubriklər» tabı yoxdur.
# Modellər, `rubrics.py` xidməti və mövcud data QALIR; .env ilə geri açılır.
REGISTRAR_RUBRICS_ENABLED = _env_bool_setting("REGISTRAR_RUBRICS_ENABLED", False)
EXAM_SUPERVISION_ENABLED = os.getenv("EXAM_SUPERVISION_ENABLED", "True").strip().lower() in {
    "1",
    "true",
    "yes",
    "on",
}
# Post management delete endpoints
POST_DELETE_RATE_LIMIT = os.getenv("POST_DELETE_RATE_LIMIT", "10/5m")

# Bal yazan / idxal edən JSON endpoint-lər (2026-09-13 backend auditi, F-15 — 2026-09-14):
# `workload:assign`, `student_registry_action`, `exam_score_import_apply`, `rim_action`.
# İstifadəçi başına, QƏSDƏN geniş — toplu bal daxiletməsi (bir dəqiqədə onlarla sətir)
# toxunulmur, yalnız skriptlə «spray» kəsilir (bax `core/write_rate_limit.py`).
SCORE_WRITE_RATE_LIMIT = os.getenv("SCORE_WRITE_RATE_LIMIT", "120/1m")

# Publik sənəd yoxlaması (`/yoxla/<kod>/`, 2026-10-18) — İP başına. Kod 80 bitdir; limit sadalamanı
# yox, səs-küyü kəsir. «Tapılmadı» büdcəsi bitəndə kod ümumiyyətlə həll olunmur (apps/verification).
DOCUMENT_VERIFY_RATE_LIMIT = os.getenv("DOCUMENT_VERIFY_RATE_LIMIT", "60/10m")
DOCUMENT_VERIFY_MISS_RATE_LIMIT = os.getenv("DOCUMENT_VERIFY_MISS_RATE_LIMIT", "15/10m")
DOCUMENT_VERIFY_UPLOAD_RATE_LIMIT = os.getenv("DOCUMENT_VERIFY_UPLOAD_RATE_LIMIT", "10/10m")


# ---------------------------------------------------------------------------
# FAIL-CLOSED konfiqurasiya yoxlaması (2026-09-02 audit, P2-5)
# ---------------------------------------------------------------------------
# Səhv yazılmış env dəyəri (məs. ``5/10min`` — düzgünü ``5/10m``) əvvəllər ya
# sükutla limiti söndürürdü, ya da yalnız İLK sorğuda 500 verirdi: yəni login
# və OTP limitləri xəbərsiz itə bilirdi.  İndi proses BAŞLAYARKƏN çökür.
from core.rate_limit import validate_rate_limit_settings  # noqa: E402

validate_rate_limit_settings(dict(globals()))

# Məcburi kabinet videosu (2026-12-21): defolt vəziyyət. RİM paneldəki «Məcburi video təlimat» bundan üstündür;
# mühit dəyişəni yalnız təcili söndürmə / söndürülmüş deploy üçündür.
CABINET_FILM_GATE_ENABLED = _env_bool_setting("CABINET_FILM_GATE_ENABLED", True)
