import os

"""EMS Arena base settings — security komponenti.

Bu fayl `config/settings/base.py` tərəfindən paylaşılan namespace-də
`exec`-include olunur (django-split-settings üslubu). Ona görə burada
ayrıca import yoxdur — os, Path, messages, CSP sabitləri və `_env_*`
köməkçiləri base.py-dən gəlir. Sıra base.py-dəki _COMPONENTS siyahısı ilə
idarə olunur (asılılıqlar: bax base.py).
"""

# flake8: noqa: F821  (paylaşılan namespace: adlar base.py-dən gəlir)

# Password validation
# Sadə parol siyasəti (sahib 2026-10-15): ən azı 8 simvol («Sistem tənzimləmələri» → password.min_length),
# tərkib tələbi YOX, yalnız qısa qadağa siyahısı + istifadəçi adı. Bax apps/accounts/password_policy.py.
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "apps.accounts.password_policy.MinimumLengthValidator"},
    {"NAME": "apps.accounts.password_policy.TrivialPasswordValidator"},
    # SEC-1 F5 (2026-10-17): YALNIZ rəhbər hesablarda (superadmin, RİM rəhbəri, rektor, QŞ sədri, `*` rolu)
    # tam rəqəm / tarix parolu rədd olunur; tələbə və müəllim üçün qayda dəyişmir.
    {"NAME": "apps.accounts.password_policy.PrivilegedPasswordValidator"},
]

# Login / logout settings
LOGIN_URL = "/accounts/login/"
# E-university cabinet: one login → the canonical `/kabinet/` entry, which
# role-routes each user (teaching staff → teacher cabinet, students + all other
# roles → the unified role-aware profile cabinet). Routing happens on this
# follow-up request, where the active-organization role context is bound. A
# `?next=` target still takes priority; an invalid/malicious `next` falls back
# here (a safe internal URL). Override with LOGIN_REDIRECT_URL.
LOGIN_REDIRECT_URL = os.getenv("LOGIN_REDIRECT_URL", "/accounts/kabinet/")
LOGOUT_REDIRECT_URL = "/"

# ---------------------------------------------------------------------------
# Public self-registration (e-university provisioning policy)
# ---------------------------------------------------------------------------
# EMSArena is an e-university platform. Following the account-provisioning model
# used by real universities (UNEC, ADA, Western Caspian, …), end users do NOT
# self-register: the university administration provisions accounts and assigns
# roles (see docs/operations/ACCOUNT_PROVISIONING.md).
# Owner decision 2026-10-10 (URL audit A5/B8): the public signup flow
# (`accounts/register/`, `verify-code/`, `verify-email/`, `resend-code/`) was
# DELETED. This flag is now INERT — nothing reads it; the line stays only so the
# documented env switch (docker-compose / .env examples) keeps parsing.
PUBLIC_SIGNUP_ENABLED = _env_bool_setting("PUBLIC_SIGNUP_ENABLED", False)

# ---------------------------------------------------------------------------
# Session timeout settings
# ---------------------------------------------------------------------------
# Absolute lifetime of the session cookie (seconds).  After this period the
# browser discards the cookie and the user must log in again regardless of
# activity.  Default: 7 days.
SESSION_COOKIE_AGE = int(os.getenv("SESSION_COOKIE_AGE", str(7 * 24 * 60 * 60)))

# Expire the session cookie when the browser is closed (no persistent cookie).
# Set to True for higher-security deployments; False keeps the cookie across
# browser restarts up to SESSION_COOKIE_AGE.
SESSION_EXPIRE_AT_BROWSER_CLOSE = False

# Inactivity timeout enforced by SessionTimeoutMiddleware (seconds).
# Users who have not made any request within this window are automatically
# logged out on their next request, even if SESSION_COOKIE_AGE has not yet
# elapsed.  Default: 3 days.
SESSION_INACTIVITY_TIMEOUT = int(os.getenv("SESSION_INACTIVITY_TIMEOUT", str(3 * 24 * 60 * 60)))

# Sahib 2026-10-27 (bax apps/accounts/session_policy.py; RİM «Sistem tənzimləmələri → Sessiya» bunları üstələyir):
# * kimin sessiya kukisi brauzer bağlananda silinir — "off" | "staff" (müəllim + əməkdaş) | "all";
# * açıq səhifədən bu qədər dəqiqə HEÇ BİR sorğu (fon pingi daxil) gəlməsə sessiya bitir (brauzer bağlanıb /
#   kompüter sönüb / yuxu rejimi). 0 — söndürülü. Yalnız yuxarıdakı əhatəyə aiddir; imtahan gedişində tətbiq olunmur.
SESSION_BROWSER_CLOSE_SCOPE = os.getenv("SESSION_BROWSER_CLOSE_SCOPE", "staff")
SESSION_PRESENCE_MINUTES = int(os.getenv("SESSION_PRESENCE_MINUTES", "30"))
# Açıq jurnalda bu qədər dəqiqə hərəkət olmasa — avtomatik yadda saxla, sonra bağla. 0 — söndürülü.
JOURNAL_IDLE_CLOSE_MINUTES = int(os.getenv("JOURNAL_IDLE_CLOSE_MINUTES", "30"))

# ---------------------------------------------------------------------------
# Session storage backend (performance)
# ---------------------------------------------------------------------------
# Default to ``cached_db``: session reads are served from Redis (no DB hit on
# every authenticated request) while writes still persist to the DB so a Redis
# restart does not log everyone out mid-exam. Combined with the throttled
# ``last_activity`` write in SessionTimeoutMiddleware (see below), this removes
# the per-request session write that previously serialised authenticated
# traffic on the database under load. Override with SESSION_ENGINE=... if a
# deployment prefers pure-cache or pure-db sessions.
SESSION_ENGINE = os.getenv("SESSION_ENGINE", "django.contrib.sessions.backends.cached_db")
SESSION_CACHE_ALIAS = os.getenv("SESSION_CACHE_ALIAS", "default")

# SessionTimeoutMiddleware records the last activity timestamp on the session.
# Writing it on EVERY request marks the session dirty and forces a save (and a
# DB write under cached_db/db) on every hit. Instead we only persist the
# timestamp once per this interval; inactivity is still enforced accurately
# because the stored value is at most this many seconds stale relative to the
# multi-hour inactivity timeout. Default: 5 minutes.
SESSION_ACTIVITY_WRITE_INTERVAL = int(os.getenv("SESSION_ACTIVITY_WRITE_INTERVAL", str(5 * 60)))

# ---------------------------------------------------------------------------
# Cookie security settings
# ---------------------------------------------------------------------------
# Session cookie: HttpOnly prevents JS access; Lax blocks cross-site POST.
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"

# CSRF cookie: SameSite=Lax protects against CSRF on cross-site requests.
# HttpOnly must be False so the JS CSRF helper can read the token.
CSRF_COOKIE_HTTPONLY = False
CSRF_COOKIE_SAMESITE = "Lax"

# Custom CSRF failure view: logs full diagnostic context (reason, Origin,
# Referer, cookie presence) and shows a user-friendly page instead of
# Django's bare 403.  Used to pinpoint the source of production login 403s.
CSRF_FAILURE_VIEW = "core.views.csrf_failure"

# Language cookie: HttpOnly and SameSite to protect the i18n cookie
# set by /i18n/setlang/.
LANGUAGE_COOKIE_HTTPONLY = True
LANGUAGE_COOKIE_SAMESITE = "Lax"
# Sahib 2026-10-27: seçilmiş dil brauzer bağlananda itməsin. Django defoltu ``None`` — dil kukisi brauzer
# sessiyası ilə silinir və növbəti açılışda dil brauzerin ``Accept-Language``-inə düşür (ingilis dilli Chrome-da
# «Səhifə köhnəlib» / giriş səhifəsi ingiliscə çıxırdı). Sessiya kukisi indi müəllim/əməkdaş üçün brauzer
# bağlananda silindiyindən dil kukisi ondan ayrı, 1 il yaşayır (şəxsi məlumat deyil — yalnız dil kodu).
LANGUAGE_COOKIE_AGE = int(os.getenv("LANGUAGE_COOKIE_AGE", str(365 * 24 * 60 * 60)))

# ---------------------------------------------------------------------------
# Security headers (apply to all environments; stricter values in production)
# ---------------------------------------------------------------------------
# Prevent the browser from MIME-sniffing a response away from the declared
# content-type.
SECURE_CONTENT_TYPE_NOSNIFF = True

# Instruct browsers not to render this site inside a frame (clickjacking).
X_FRAME_OPTIONS = "DENY"
SECURE_REFERRER_POLICY = os.getenv("REFERRER_POLICY", "strict-origin-when-cross-origin")

# Additional response headers that tighten browser-side defaults without
# requiring per-view duplication.
#
# An env var set to an empty string ("") removes the header — useful in HTTP
# dev where browsers ignore the COOP header anyway and only emit a noisy
# console warning ("origin was untrustworthy"). Production must always send
# the header, so we keep "same-origin" as the default.
SECURITY_RESPONSE_HEADERS = {
    k: v
    for k, v in {
        "Referrer-Policy": SECURE_REFERRER_POLICY,
        # Təhlükəsizlik auditi 2026-10-07: göndərilən JS yalnız fullscreen və clipboard
        # işlədir (grep: static/, apps/*/static) — istifadə olunmayan güclü API-lər də
        # (ödəniş, USB/serial/HID/Bluetooth/MIDI, ekran paylaşımı, sensorlar) bağlanır ki,
        # XSS/üçüncü tərəf skripti onları istəyə bilməsin.
        "Permissions-Policy": os.getenv(
            "PERMISSIONS_POLICY",
            "camera=(), geolocation=(), microphone=(), payment=(), usb=(), serial=(), hid=(), "
            "bluetooth=(), midi=(), display-capture=(), accelerometer=(), gyroscope=(), magnetometer=()",
        ),
        "Cross-Origin-Resource-Policy": os.getenv("CROSS_ORIGIN_RESOURCE_POLICY", "same-origin"),
        "Cross-Origin-Opener-Policy": os.getenv("CROSS_ORIGIN_OPENER_POLICY", "same-origin"),
    }.items()
    if v
}

# Authentication backends
AUTHENTICATION_BACKENDS = [
    "apps.accounts.backends.EmailOrUsernameBackend",
]

# Password reset token expiry defaults to the same short-lived OTP window.
# 2026-10-25: EMS bərpa linki bunu yox, işləmə vaxtındakı OTP ömrünü işlədir (apps/accounts/tokens.py) —
# «Sistem tənzimləmələri»ndə 60 dəq olanda link 5 dəqiqədə ölürdü. Bu dəyər yalnız Django defoltu üçün qalır.
PASSWORD_RESET_TIMEOUT = int(os.getenv("PASSWORD_RESET_TIMEOUT", str(AUTH_OTP_EXPIRY_SECONDS)))

# ── Şəbəkə zonası (publik domen çıxışı, sahib 2026-09-21) — bax apps/accounts/network_zone.py
# INTERNAL_NETWORKS: universitet daxili CIDR-lər; NETWORK_ZONE_ENFORCED açılanda
# /jurnal/ və inzibati hesablar yalnız bu şəbəkələrdən işləyir.
INTERNAL_NETWORKS = [
    item.strip() for item in os.getenv("INTERNAL_NETWORKS", "10.0.0.0/8,127.0.0.0/8,::1/128").split(",") if item.strip()
]
NETWORK_ZONE_ENFORCED = os.getenv("NETWORK_ZONE_ENFORCED", "False").strip().lower() in ("1", "true", "yes")
# Sahib 2026-10-28: yalnız açıq seçilmiş hesablar öz Wi-Fi bağlantısından jurnala girə bilər.
# Sabit user ID-ləri; boş siyahı = heç kim. RBAC/tenant/2FA qapıları qüvvədə qalır.
JOURNAL_REMOTE_USER_IDS = tuple(
    item.strip() for item in os.getenv("JOURNAL_REMOTE_USER_IDS", "").split(",") if item.strip().isdigit()
)
# nginx-in qoyduğu X-EMS-Zone başlığına inanılsın? Yalnız nginx müştəri başlığını əzəndə (prod).
NETWORK_ZONE_TRUST_HEADER = os.getenv("NETWORK_ZONE_TRUST_HEADER", "False").strip().lower() in ("1", "true", "yes")
# Sahib 2026-09-29: kənardan YALNIZ elektron jurnal (/jurnal/) bağlıdır; inzibati hesablar da internetdən
# daxil ola bilir. True → əvvəlki sərt qayda (inzibati hesablar yalnız universitet şəbəkəsindən).
NETWORK_ZONE_STAFF_INTERNAL_ONLY = os.getenv("NETWORK_ZONE_STAFF_INTERNAL_ONLY", "False").strip().lower() in (
    "1",
    "true",
    "yes",
)
# Təhlükəsizlik auditi 2026-12-12 (PLAT-05, sahib təsdiqi): ``*`` rollu hesab (RİM rəhbəri, rektor, QŞ sədri) kənar
# zonadan parol + e-poçt kodu ilə girir (apps/accounts/privileged_login_otp.py). Yalnız NETWORK_ZONE_ENFORCED açıq olanda.
PRIVILEGED_OUTSIDE_OTP_REQUIRED = _env_bool_setting("PRIVILEGED_OUTSIDE_OTP_REQUIRED", True)
# Sahib 2026-10-05: superadmin hesabı YALNIZ universitet şəbəkəsindən (NETWORK_ZONE_ENFORCED açıq olanda).
NETWORK_ZONE_SUPERADMIN_INTERNAL_ONLY = os.getenv("NETWORK_ZONE_SUPERADMIN_INTERNAL_ONLY", "True").strip().lower() in (
    "1",
    "true",
    "yes",
)

# Sahib 2026-12-19: KƏNAR zonadan girişdə RİM rəhbəri (ikt_rehber) və superadmin üçün Authenticator (TOTP) kodu
# (apps/accounts/outside_totp.py). NETWORK_ZONE_ENFORCED-dən asılı deyil — yalnız zona aşkarlanmasından. Digər ``*`` rollar
# e-poçt kodunda (PLAT-05) qalır.
PRIVILEGED_OUTSIDE_TOTP_REQUIRED = _env_bool_setting("PRIVILEGED_OUTSIDE_TOTP_REQUIRED", True)
# Sahib 2026-12-19 (2026-10-05 qaydasını əvəz edir): superadmin kənardan YALNIZ TOTP ilə. False → köhnə sərt rədd.
NETWORK_ZONE_SUPERADMIN_OUTSIDE_TOTP = _env_bool_setting("NETWORK_ZONE_SUPERADMIN_OUTSIDE_TOTP", True)

# ── Hücum qalxanı (SOC 2026-12-15) — bax apps/monitoring/shield/ və docs/security/SOC_RUNBOOK.md
# Kəşfiyyat skanı / zərərli sorğu / parol çiləmə aşkarlanır, hadisə + bildiriş yaranır; xal həddi keçən KƏNAR IP
# müvəqqəti bloklanır (universitet şəbəkəsi və özəl ünvanlar heç vaxt avtomatik bloklanmır). Əl ilə bloklar
# «Sistem idarəetməsi → IP blokları»ndadır. Təcili söndürmə: ATTACK_SHIELD_ENABLED=False (hamısı) və ya
# ATTACK_SHIELD_BLOCK_ENABLED=False (yalnız avtomatik blok; aşkarlama qalır).
ATTACK_SHIELD_ENABLED = _env_bool_setting("ATTACK_SHIELD_ENABLED", True)
ATTACK_SHIELD_BLOCK_ENABLED = _env_bool_setting("ATTACK_SHIELD_BLOCK_ENABLED", True)
ATTACK_SHIELD_STRIKE_WINDOW = int(os.getenv("ATTACK_SHIELD_STRIKE_WINDOW", "600"))
ATTACK_SHIELD_BLOCK_THRESHOLD = int(os.getenv("ATTACK_SHIELD_BLOCK_THRESHOLD", "6"))
ATTACK_SHIELD_BLOCK_DURATIONS = tuple(
    int(item) for item in os.getenv("ATTACK_SHIELD_BLOCK_DURATIONS", "900,3600,86400").split(",") if item.strip()
)
ATTACK_SHIELD_404_THRESHOLD = int(os.getenv("ATTACK_SHIELD_404_THRESHOLD", "60"))
ATTACK_SHIELD_ALLOWLIST = [item.strip() for item in os.getenv("ATTACK_SHIELD_ALLOWLIST", "").split(",") if item.strip()]
# Sahib 2026-12-22: data mərkəzi (AWS/Google Cloud/Azure/Hetzner…) IP-si İLK şübhəli hadisədə bloklanır
# (apps/monitoring/shield/datacenter.py). False → sərt söndürmə; «Sistem tənzimləmələri»ndə də açar var.
ATTACK_SHIELD_DATACENTER_ENABLED = _env_bool_setting("ATTACK_SHIELD_DATACENTER_ENABLED", True)
# RFC 9116 /.well-known/security.txt — boşdursa 404 (əlaqə ünvanını sahib verməlidir, məs. mailto:it@wcu.edu.az).
SECURITY_TXT_CONTACT = os.getenv("SECURITY_TXT_CONTACT", "").strip()
