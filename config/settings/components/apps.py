"""EMS Arena base settings — apps komponenti.

Bu fayl `config/settings/base.py` tərəfindən paylaşılan namespace-də
`exec`-include olunur (django-split-settings üslubu). Ona görə burada
ayrıca import yoxdur — os, Path, messages, CSP sabitləri və `_env_*`
köməkçiləri base.py-dən gəlir. Sıra base.py-dəki _COMPONENTS siyahısı ilə
idarə olunur (asılılıqlar: bax base.py).
"""

# flake8: noqa: F821  (paylaşılan namespace: adlar base.py-dən gəlir)

# Application definition
INSTALLED_APPS = [
    "apps.courses.apps.CoursesConfig",
    "apps.blog",
    "apps.contact.apps.ContactConfig",
    "channels",
    "apps.live_exam",
    "apps.assignments",
    "apps.accounts.apps.AccountsConfig",
    "apps.notifications.apps.NotificationsConfig",
    "apps.projects",
    "apps.labs",
    "apps.organizations.apps.OrganizationsConfig",
    "apps.registrar.apps.RegistrarConfig",
    "apps.syllabus.apps.SyllabusConfig",
    "apps.workload.apps.WorkloadConfig",
    "apps.legacy_import.apps.LegacyImportConfig",
    "apps.audit.apps.AuditConfig",
    "apps.monitoring.apps.MonitoringConfig",
    "apps.ai_assistant.apps.AIAssistantConfig",
    "daphne",
    "apps.exams",
    "apps.appeals.apps.AppealsConfig",
    "apps.applications.apps.ApplicationsConfig",
    # Anonim müəllim qiymətləndirmə sorğusu (2026-09-25) — bax apps/surveys/public.py.
    "apps.surveys.apps.SurveysConfig",
    # «Elanlar» (2026-10-06) — elanlar, birdəfəlik popup, «Müraciət et». Bax apps/announcements/public.py.
    "apps.announcements.apps.AnnouncementsConfig",
    # Avtomatik dərs cədvəli generatoru (2026-09-25) — bax apps/timetable/public.py.
    "apps.timetable.apps.TimetableConfig",
    # Fənn qovluğu — materiallar, sərbəst iş, ev tapşırığı (2026-09-25) — bax apps/subject_folder/public.py.
    "apps.subject_folder.apps.SubjectFolderConfig",
    "apps.trial_exams.apps.TrialExamsConfig",
    # Sənəd yoxlaması (2026-10-18) — QR + kod, publik /yoxla/<kod>/. Bax apps/verification/public.py.
    "apps.verification.apps.VerificationConfig",
    # «Əmək müqavilələri» (2026-10-19) — HR qeydiyyatı, bitmə xatırlatmaları. Bax apps/hr_contracts/public.py.
    "apps.hr_contracts.apps.HrContractsConfig",
    # Elektron sənəd dövriyyəsi (2026-12-27) — reyestr, marşrut, təsdiq. Bax apps/esd/public.py.
    "apps.esd.apps.EsdConfig",
    # Daxili elektron imza mərkəzi (2026-12-27) — sertifikatlar, PDF möhürü. Bax apps/digital_signatures/public.py.
    "apps.digital_signatures.apps.DigitalSignaturesConfig",
    "core.admin_apps.SecureAdminConfig",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "csp",
]

MIDDLEWARE = [
    "core.middleware.RequestIdMiddleware",
    "core.middleware.MetricsMiddleware",
    # Lisenziya qapısı — icazəsiz quraşdırmanı erkən bağlayır (off rejimində özünü söndürür).
    "core.license_gate.LicenseGateMiddleware",
    # SOC 2026-12-15: bloklanmış IP → 403, kəşfiyyat skanı → 404 — sessiya/auth/DB işindən ƏVVƏL.
    "apps.monitoring.shield.middleware.AttackShieldMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "core.middleware.SecurityHeadersMiddleware",
    "core.static_middleware.StaticFilesMiddleware",
    # Təhlükəsizlik auditi 2026-10-05: qlobal gövdə limiti 5 MB; yalnız imtahan cavabı
    # POST-u böyük limit alır — POST-u oxuyan hər middleware-dən (CSRF) ƏVVƏL.
    "core.upload_limits.ExamAnswerUploadLimitMiddleware",
    # Audit 2026-09-28 DB-03: admission control — sessiya/auth/DB işindən ƏVVƏL.
    # Metrics/RequestId-dən sonra (503-lər ölçülür və req_id daşıyır); statik
    # fayllar WhiteNoise-da artıq qaytarılıb. Bax core/middleware_concurrency.py.
    "core.middleware_concurrency.ConcurrencyLimitMiddleware",
    "csp.middleware.CSPMiddleware",
    "core.admin_security.AdminSecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    # Admin 2FA gate: parol keçmiş amma OTP təsdiqlənməmiş admin istifadəçini
    # verify-otp-dan başqa hər yerdən saxlayır (auth-dan dərhal sonra — pending
    # session heç bir authenticated səhifəyə çıxmasın). Bax core.admin_auth.
    "core.admin_auth.AdminOTPGateMiddleware",
    "core.middleware.RequestQueueMiddleware",
    "apps.accounts.middleware.SessionTimeoutMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "apps.accounts.middleware.PostLoginRedirectGuardMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    # "View as" — OrganizationMiddleware-dən ƏVVƏL: user swap-dan sonra
    # org/RLS konteksti hədəf istifadəçinin üzvlüyü üzərində qurulur.
    "apps.accounts.middleware.ViewAsMiddleware",
    "apps.organizations.middleware.OrganizationMiddleware",
    # Rədd auditi rollback-dən sonra (ATOMIC_REQUESTS) — org RLS kontekstinin İÇİNDƏ, view-dan kənarda. Bax core/deferred_audit.py.
    "core.deferred_audit.DeferredAuditMiddleware",
    "apps.accounts.middleware.SuspendedOrganizationMiddleware",
    # Şəbəkə zonası (publik domen): jurnal + inzibati hesablar yalnız daxili şəbəkədən.
    "apps.accounts.network_zone.NetworkZoneMiddleware",
    # 2026-12-12 (PLAT-05): kənardan girən ``*`` rollu hesab e-poçt kodunu təsdiqləyənə qədər «Giriş təsdiqi».
    "apps.accounts.middleware_privileged_otp.PrivilegedOTPGateMiddleware",
    # First-login lock: provisioned users must set their own password + verify
    # email before using the system. Runs last (after auth/org/suspend checks) so
    # request.user and tenant context are resolved and a suspended org still logs
    # out first. Exempts the set-password view, logout, static, admin (see mw).
    "apps.accounts.middleware.FirstLoginPasswordMiddleware",
    # Məcburi profil məlumatları (2026-10-17): boş FİN / telefon / e-poçt → «Məlumatlarınızı tamamlayın».
    # İlk-giriş axınından SONRA (o üstündür), sorğu qapısından ƏVVƏL. Bax apps/accounts/profile_completion.py.
    "apps.accounts.middleware_profile_completion.ProfileCompletionMiddleware",
    # Məcburi kabinet videosu (2026-12-21): 4 gün xatırlatma, sonra kabinet yalnız videodan sonra açılır.
    "apps.accounts.middleware_cabinet_film.CabinetFilmMiddleware",
    # Anonim sorğu qapısı (2026-09-25): məcburi kampaniya doldurulmayınca tələbə
    # kabineti /sorgu/-ya yönlənir. İlk-giriş axınından SONRA (o, üstündür); view-as,
    # heyət və kabinetdən kənar yollar üçün sıfır sorğu. Bax apps/surveys/middleware.py.
    "apps.surveys.middleware.SurveyGateMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.template.context_processors.i18n",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
                "apps.blog.context_processors.blog_navigation_context",
                "apps.organizations.context_processors.organization_context",
                "apps.accounts.context_processors.view_as_context",
                "core.context_processors.seo_context",
                "core.context_processors.feature_flags",
                # 2026-10-21: imtahan zalı sessiyasında sayt «chrome»-u gizlədilir (templates/base.html).
                "apps.exams.context_processors.hall_session_chrome",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"
