from django.apps import AppConfig


def _deny_direct_media(user, path) -> bool:
    """Şifrli blob heç kimə birbaşa verilmir — yalnız icazəni yoxlayan yükləmə view-u açır."""
    return False


class EsdConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.esd"
    label = "esd"
    verbose_name = "Elektron sənəd dövriyyəsi"

    def ready(self):
        from core.media_policies import register_media_policy

        from . import checks  # noqa: F401
        from .cabinet.menu import register_hooks

        register_media_policy("esd/", _deny_direct_media)
        register_hooks()
