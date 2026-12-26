"""EMS Arena base settings — celery_cache komponenti.

Bu fayl `config/settings/base.py` tərəfindən paylaşılan namespace-də
`exec`-include olunur (django-split-settings üslubu). Ona görə burada
ayrıca import yoxdur — os, Path, messages, CSP sabitləri və `_env_*`
köməkçiləri base.py-dən gəlir. Sıra base.py-dəki _COMPONENTS siyahısı ilə
idarə olunur (asılılıqlar: bax base.py).
"""

# flake8: noqa: F821  (paylaşılan namespace: adlar base.py-dən gəlir)

# Channel Layers for WebSocket support
REDIS_URL = os.getenv("REDIS_URL", "redis://127.0.0.1:6379/0").strip()
REDIS_CACHE_URL = _redis_url_with_db(REDIS_URL, 1)
CELERY_BROKER_URL = _redis_url_with_db(REDIS_URL, 2)

CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "channels_redis.core.RedisChannelLayer",
        "CONFIG": {
            "hosts": [REDIS_URL],
            # Live-proctor fan-out at 5000 WS: buffer more per channel before
            # dropping, and shed stale events faster than the 60s library default.
            "capacity": _env_int_setting("CHANNEL_LAYER_CAPACITY", 1500, minimum=100),
            "expiry": _env_int_setting("CHANNEL_LAYER_EXPIRY", 20, minimum=5),
        },
    },
}

# Cache configuration (sessions/cached_db, rate-limits, request-queue + exam-start
# locks all hit this alias). Bound the socket so a slow/saturated Redis fails fast
# (callers already tolerate cache errors) instead of hanging a scarce sync worker
# thread forever, which would take the whole app down under exam-day peak.
CACHES = {
    "default": {
        "BACKEND": "core.redis_cache.RedisCache",
        "LOCATION": REDIS_CACHE_URL,
        "OPTIONS": {
            # django.core.cache RedisCache passes OPTIONS straight to redis-py's
            # ConnectionPool.from_url — use redis-py's lowercase kwarg names
            # (NOT the uppercase django-redis third-party names).
            "socket_connect_timeout": _env_int_setting("REDIS_CACHE_CONNECT_TIMEOUT", 2, minimum=1),
            "socket_timeout": _env_int_setting("REDIS_CACHE_TIMEOUT", 2, minimum=1),
            "max_connections": _env_int_setting("REDIS_CACHE_MAX_CONNECTIONS", 100, minimum=10),
        },
    }
}

# ─────────────────────────────────────────────────────────────────────────
# Celery — background task processing
# Broker: Redis DB 2  |  Results: Redis DB 2  |  Worker: see docker-compose
# ─────────────────────────────────────────────────────────────────────────
CELERY_RESULT_BACKEND = CELERY_BROKER_URL
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TASK_SERIALIZER = "json"
CELERY_RESULT_SERIALIZER = "json"
CELERY_TIMEZONE = "Asia/Baku"
CELERY_TASK_TRACK_STARTED = True
CELERY_TASK_TIME_LIMIT = 300  # 5 minutes hard limit per task
CELERY_TASK_SOFT_TIME_LIMIT = 240  # 4 minutes soft limit (raises SoftTimeLimitExceeded)

# ── Queue separation (audit: the single highest-leverage change) ──────────────
# Heavy/bursty jobs (OCR, AI generation, Excel export) go to a dedicated "heavy"
# queue consumed by the celery_worker_heavy pool, so a slow OCR/AI job can NEVER
# starve the latency-sensitive 60s attempt-expiry sweeps + notifications, which
# stay on the default "celery" queue.
CELERY_TASK_DEFAULT_QUEUE = "celery"
CELERY_TASK_ROUTES = {
    "exams.run_text_extraction_job": {"queue": "heavy"},
    "exams.run_ai_generation_job": {"queue": "heavy"},
    "exams.run_export_job": {"queue": "heavy"},
    # 2026-10-06: fərdi PIN-lərin toplu PBKDF2 hash-i (CPU-bound, gecikməyə dözümlü —
    # PIN şifrəli nüsxədən dərhal görünür, ilk giriş tək sətri özü hash edir).
    "exams.hash_pending_student_pins": {"queue": "heavy"},
    # «Yekun imtahan nəticələri» keş isitməsi (~30 s DB oxuması) — dəqiqəlik imtahan süpürgələrini saxlamasın.
    "exams.warm_final_results": {"queue": "heavy"},
    "exams.rebuild_final_results": {"queue": "heavy"},
    # «Akademik qeydlər» qutuları (6–8 s DB oxuması) — sahib 2026-12-25.
    "accounts.refresh_academic_records_summary": {"queue": "heavy"},
    "accounts.warm_academic_records_summary": {"queue": "heavy"},
    # 2026-12-19: praktiki imtahan təhvilinin qiymətləndirilməsi (Piston-u gözləyir, imtahan sonunda sıçrayış).
    "exams.grade_coding_attempt": {"queue": "heavy"},
}
# A long OCR/AI job must not hold prefetched slots hostage; re-queue on crash.
CELERY_WORKER_PREFETCH_MULTIPLIER = _env_int_setting("CELERY_PREFETCH_MULTIPLIER", 1, minimum=1)
CELERY_TASK_ACKS_LATE = True
# Bound the Redis result backend so it can't grow unbounded under maxmemory-noeviction.
CELERY_RESULT_EXPIRES = _env_int_setting("CELERY_RESULT_EXPIRES", 3600, minimum=60)

# Periodic tasks (require running `celery -A config beat`).
# crontab lokal ad kimi qalır (kiçik hərf → Django setting olmur); beat
# cədvəlindəki gündəlik fixed-time işlər üçün lazımdır.
from celery.schedules import crontab  # noqa: E402

CELERY_BEAT_SCHEDULE = {
    "applications-close-stale-waiting-info": {
        "task": "applications.close_stale_waiting_info",
        "schedule": 3600.0,
    },
    # Auto-finish supervised attempts whose resume window elapsed without the
    # student returning.  Runs every minute so the supervision monitor never
    # shows stale open rows long after an exam has ended.
    "exams-expire-stale-resumed-attempts": {
        "task": "exams.expire_stale_resumed_attempts",
        "schedule": 60.0,  # seconds
    },
    # Vaxtı bitmiş (deadline-ı keçmiş) draft/in_progress cəhdləri avtomatik
    # bitirir ki, imtahan heç yerdə (zal monitoru, müəllim nəzarəti, nəticə)
    # "gözləmədə/davam edir" kimi ilişib qalmasın — tələbənin brauzeri bağlı
    # olub client-side avtomatik təqdim işləməsə belə. Hər dəqiqə.
    "exams-expire-overdue-attempts": {
        "task": "exams.expire_overdue_attempts",
        "schedule": 60.0,  # seconds
    },
    # Cavabsız bitmiş yazılı / praktiki cəhd yoxlama növbəsində ilişib qalmasın (sahib 2026-12-05):
    # oflayn pəncərə bağlanandan sonra 0 balla «yoxlanılıb» bağlanır. 5 dəqiqədən bir.
    "exams-close-empty-manual-attempts": {
        "task": "exams.close_empty_manual_attempts",
        "schedule": 300.0,  # seconds
    },
    # Apellyasiya qərarı jurnala / tələbəyə 5 dəqiqəlik redaktə pəncərəsindən SONRA çatır (sahib 2026-12-19).
    # Əsas yol qərar anında növbəyə düşən countdown task-ıdır; bu sweep itmiş task-ların (worker restartı,
    # broker xətası) ehtiyatıdır — idempotentdir (``Appeal.result_delivered_at`` / ``result_notified_at``).
    "appeals-deliver-due-results": {
        "task": "appeals.deliver_due_appeal_results",
        "schedule": 60.0,  # seconds
    },
    # Apellyasiya qərarı jurnala / tələbəyə 5 dəqiqəlik redaktə pəncərəsindən SONRA çatır (sahib 2026-12-19).
    # Əsas yol qərar anında növbəyə düşən countdown task-ıdır; bu sweep itmiş task-ların (worker restartı,
    # broker xətası) ehtiyatıdır — idempotentdir (``Appeal.result_delivered_at`` / ``result_notified_at``).
    "appeals-deliver-due-results": {
        "task": "appeals.deliver_due_appeal_results",
        "schedule": 60.0,  # seconds
    },
    # Sorğu platforması (2026-09-30): açılış tarixi çatmış sorğular üçün auditoriyaya in-app
    # bildiriş (hər sorğu üçün bir dəfə — `notified_at`). Saatda bir.
    "surveys-notify-due": {
        "task": "surveys.notify_due_surveys",
        "schedule": 3600.0,
    },
    # Final imtahanı yaxınlaşan tələbələrə xatırlatma bildirişi (saatda bir).
    # Dublikat FinalExamTicket.reminder_stage ilə əngəllənir, ona görə saatlıq
    # işləmə spam yaratmır.
    "exams-notify-upcoming-final-exams": {
        "task": "exams.notify_upcoming_final_exams",
        "schedule": 3600.0,  # seconds
    },
    # EXAM-P1-15: crash olub PROCESSING-də ilişmiş text-extraction/AI job-ları
    # lease vaxtından sonra FAILED-ə keçir ki, istifadəçi yenidən cəhd edə bilsin.
    "exams-reap-stuck-extraction-jobs": {
        "task": "exams.reap_stuck_extraction_jobs",
        "schedule": 300.0,  # seconds
    },
    "exams-purge-expired-import-stashes": {
        "task": "exams.purge_expired_import_stashes",
        "schedule": 3600.0,  # seconds
    },
    # Sistem Monitorinqi: worker/queue statistikası cache-ə → /metrics/
    # gauge-ları (CeleryWorkersDown/CeleryBeatStale alert-lərinin mənbəyi).
    "monitoring-collect-celery-stats": {
        "task": "monitoring.collect_celery_stats",
        "schedule": 60.0,  # seconds
    },
    # 2026-10-02: «resolved» webhook-u çatmayan köhnə insidentləri Alertmanager-in aktiv siyahısı ilə uzlaşdır.
    "journal-watch-outbox-recovery": {
        "task": "monitoring.recover_journal_watch_outbox",
        "schedule": 300.0,
    },
    "monitoring-reconcile-incidents": {
        "task": "monitoring.reconcile_incidents",
        "schedule": 600.0,  # seconds
    },
    # Backup təzəliyi (BackupTooOld alerti üçün) — 15 dəqiqədən bir.
    "monitoring-collect-backup-age": {
        "task": "monitoring.collect_backup_age",
        "schedule": 900.0,  # seconds
    },
    # Gün sonu təhlükəsizlik süpürgəsi: hər gün 22:00-da (Asia/Baku) hələ açıq
    # qalmış zal oturumlarını avtomatik bağlayır — aktivləri bitirir, giriş açıq
    # amma başlamamışları ləğv edir. Heç bir imtahan gecəyə qalmasın deyə.
    # «Yekun imtahan nəticələri» (2026-12-06): cari semestr dəsti prod-da soyuq ~30 s qurulur — iş saatlarında
    # (07:00–21:59 Asia/Baku) 10 dəqiqədən bir keşə əvvəlcədən yazılır (keş 30 dəq, ``heavy`` növbəsi).
    "exams-warm-final-results": {
        "task": "exams.warm_final_results",
        "schedule": crontab(minute="*/10", hour="7-21"),
    },
    # 2026-12-09: gecə bütün semestrlər (heç açılmamış da) — ekran heç vaxt soyuq qurulmanı gözləməsin.
    "exams-final-results-nightly": {
        "task": "exams.warm_final_results",
        "schedule": crontab(hour=3, minute=20),
        "kwargs": {"scope": "all"},
    },
    "exams-auto-close-daily-room-sessions": {
        "task": "exams.auto_close_daily_room_sessions",
        "schedule": crontab(hour=22, minute=0),
    },
    # Fənn qovluğu (2026-09-25): jurnala düşməmiş (pending) sərbəst iş ballarının təkrar sinxronu
    # və müəllimlərə yeni təhvil digest-i (hər təhvil üçün ayrıca bildiriş əvəzinə).
    "subject-folder-sync-journal": {
        "task": "subject_folder.sync_journal_pending",
        "schedule": crontab(minute="*/10"),
    },
    "subject-folder-digests": {
        "task": "subject_folder.send_submission_digests",
        "schedule": crontab(minute="*/15"),
    },
    # Sahib 2026-11-10: qovluq sahibin həmin fənn + semestrdə tədris etdiyi YENİ açılışlara avtomatik təyin olunur
    # (sonradan yaranan / təhvil alınan qruplar). Söndürmək: SUBJECT_FOLDER_AUTO_ASSIGN=False.
    "subject-folder-auto-assign-groups": {
        "task": "subject_folder.auto_assign_groups",
        "schedule": crontab(minute="5,35"),
    },
    # Fon işi tutumu 2026-10-07: böyüyən cədvəllərin gecəlik saxlama süpürgələri (pik
    # saatlardan kənar, hissə-hissə silmə — core/batch_purge.py). Əvvəl heç biri işləmirdi:
    # django_session (cached_db) vaxtı keçmiş sətirləri, OTP-lər və istifadəçinin sildiyi
    # bildirişlər sonsuz qalırdı.
    # Sahib 2026-12-25: «Akademik qeydlər» qutuları iş saatlarında həmişə hazır dursun.
    "accounts-warm-academic-records-summary": {
        "task": "accounts.warm_academic_records_summary",
        "schedule": crontab(minute="10,40", hour="7-20"),
    },
    "accounts-purge-expired-sessions": {
        "task": "accounts.purge_expired_sessions",
        "schedule": crontab(hour=3, minute=40),
    },
    "accounts-purge-stale-otps": {
        "task": "accounts.purge_stale_otps",
        "schedule": crontab(hour=3, minute=45),
    },
    # Sahib 2026-12-22: «yeni cihazdan giriş» bildirişinin cihaz yaddaşı — 180 gün görünməyən cihaz unudulur.
    "accounts-purge-stale-login-devices": {
        "task": "accounts.purge_stale_login_devices",
        "schedule": crontab(hour=3, minute=47),
    },
    "notifications-purge-old": {
        "task": "notifications.purge_old",
        "schedule": crontab(hour=3, minute=50),
    },
    "exams-purge-finished-extraction-jobs": {
        "task": "exams.purge_finished_extraction_jobs",
        "schedule": crontab(hour=4, minute=0),
    },
    # «Əmək müqavilələri» (2026-10-19): bitmə xatırlatmaları HR-a və işçiyə — gündə bir dəfə, iş saatının
    # əvvəlində. İdempotentdir (hər hədd müqavilə başına bir dəfə — DB unikal indeksi); əl ilə / ehtiyat:
    # `python manage.py send_contract_reminders [--dry-run]`.
    "hr-contracts-send-reminders": {
        "task": "hr_contracts.send_contract_reminders",
        "schedule": crontab(hour=8, minute=30),
    },
    # Elektron sənəd dövriyyəsi və imza mərkəzi (2026-12-26). İmza mərkəzi qurulmayıbsa heç biri heç nə etmir.
    # Günlük həş gün bitən kimi yazılır: növbəti gecəlik baza nüsxəsinə, onunla da serverdən kənar nüsxəyə düşür.
    "esd-store-daily-digest": {
        "task": "esd.store_daily_digest",
        "schedule": crontab(hour=0, minute=20),
    },
    # Hər ləğv siyahısı 30 gün qüvvədədir. Əl ilə: `python manage.py esd_ca_crl --organization <slug>`.
    "digital-signatures-refresh-crl": {
        "task": "digital_signatures.refresh_revocation_lists",
        "schedule": crontab(day_of_week=1, hour=4, minute=15),
    },
    "digital-signatures-remind-seal-expiry": {
        "task": "digital_signatures.remind_seal_expiry",
        "schedule": crontab(hour=8, minute=40),
    },
    "digital-signatures-remind-personal-expiry": {
        "task": "digital_signatures.remind_personal_expiry",
        "schedule": crontab(hour=8, minute=45),
    },
}
