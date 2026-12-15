from django.apps import AppConfig


class MonitoringConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.monitoring"
    verbose_name = "Sistem Monitorinqi"

    def ready(self):  # pragma: no cover - import side effects
        # Təhlükəsizlik hadisəsi siqnalları (uğursuz login və s.).
        # WebSocket qapısı (accounts.ws_gate) IP blokunu core qarmağı ilə soruşur — accounts → monitoring asılılığı yox.
        from core.ip_block_gate import register as register_ip_block_checker

        from . import journal_watch_events, security  # noqa: F401

        # Celery/backup gauge-ları scrape zamanı cache-dən oxuyan kollektor.
        from .collectors import register_cache_collector
        from .shield import login_watch  # noqa: F401  (SOC 2026-12-15: parol çiləmə və s.)
        from .shield.middleware import blocked_reason

        register_ip_block_checker(blocked_reason)

        register_cache_collector()
