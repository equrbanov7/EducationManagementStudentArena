from django.apps import AppConfig


class DigitalSignaturesConfig(AppConfig):
    """Daxili elektron imza mərkəzi: təşkilatın sertifikat zənciri, PDF möhürü və imza yoxlaması."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.digital_signatures"
    label = "digital_signatures"
    verbose_name = "Elektron imza mərkəzi"

    def ready(self):
        from . import checks  # noqa: F401 — production-da master açar yoxlaması
