"""
config/celery.py
────────────────
Celery application setup for EMS Arena.

The Celery app is wired into Django's settings via the ``CELERY_*`` keys
defined in ``config/settings/base.py``.  The broker and result backend both
use Redis (the same Redis instance already used for channel layers and caching,
but on a separate logical DB).

Usage
-----
Start a worker::

    celery -A config worker -l INFO

Start the beat scheduler (optional, for periodic tasks)::

    celery -A config beat -l INFO

Run both in development with a single command::

    celery -A config worker --beat -l INFO -S django
"""

from __future__ import annotations

import os

from celery import Celery, signals

from core.celery_logging import install_worker_filters, protect_mail_headers

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.local")

# apps.exams.coding_tasks — tasks.py 600-sətir tavanındadır, ona görə ayrıca modul (2026-12-19).
app = Celery("emsarena", include=["core.email_tasks", "apps.exams.coding_tasks"])
signals.before_task_publish.connect(protect_mail_headers)
signals.after_setup_logger.connect(install_worker_filters)
signals.after_setup_task_logger.connect(install_worker_filters)

# Namespace all Celery config keys with ``CELERY_`` so they do not clash with
# other Django settings.
app.config_from_object("django.conf:settings", namespace="CELERY")

# Auto-discover tasks in each installed Django app (looks for tasks.py).
app.autodiscover_tasks()


@app.on_after_configure.connect
def _register_retention_beat(sender, **kwargs):
    """AI köməkçisi jurnalının saxlama süpürgəsi (2026-09-14, audit F-08).

    Beat cədvəli ``CELERY_BEAT_SCHEDULE`` (settings) ilə gəlir; bu giriş konfiq
    yükləndikdən sonra ona əlavə olunur ki, iş adı ilə (import-suz) qeyd olunsun.
    Hər gecə 03:20 (``CELERY_TIMEZONE`` = Asia/Baku) — pik saatlardan kənar.
    """
    from celery.schedules import crontab

    # Celery `Settings` prefiksli açarı (`CELERY_BEAT_SCHEDULE`) `changes`
    # qatından ÖNCƏ tapır — yeni dict təyin etmək settings-dəki cədvəli əvəz
    # etmir. Ona görə mövcud lüğət YERİNDƏ dəyişdirilir; settings-də açar
    # yoxdursa (test) boş lüğət təyin olunur.
    schedule = sender.conf.beat_schedule
    if not isinstance(schedule, dict):
        schedule = {}
        sender.conf.beat_schedule = schedule
    schedule.setdefault(
        "ai-assistant-purge-logs",
        {"task": "ai_assistant.purge_logs", "schedule": crontab(hour=3, minute=20)},
    )
    # Sahib 2026-12-05: rəsmi saata qədər «Passiv» dərslər — bu günə qədər sığmayan saat hər gecə yenidən yerləşir.
    schedule.setdefault(
        "registrar-passive-autofill",
        {"task": "registrar.passive_autofill_nightly", "schedule": crontab(hour=2, minute=40)},
    )
    # Sahib 2026-12-08: «Risk altında olan tələbələr» — hər səhər 08:10 (Asia/Baku): tələbəyə ilk dəfə həddi keçəndə
    # bildiriş; tyutor və dekanlığa həftəlik siyahı «Sistem tənzimləmələri»ndəki gündə (defolt bazar ertəsi).
    schedule.setdefault(
        "registrar-at-risk-alerts",
        {"task": "registrar.at_risk_alerts", "schedule": crontab(hour=8, minute=10)},
    )
