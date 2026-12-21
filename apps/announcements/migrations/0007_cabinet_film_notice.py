"""Kabinet filmləri dərc olunur: hər kəsə məcburi elan (sahibin qərarı, 2026-12-21).

Elan bağlanmır, «Təsdiq edirəm» deyilənədək hər tam səhifədə çıxır və «Videoya bax» düyməsi
«Ən çox verilən suallar»ın başındakı rol filminə aparır (o səhifə popup-dan azaddır).
Təkrar işə düşsə eyni başlıqlı elanı ikinci dəfə yaratmır.
"""

from django.db import migrations
from django.utils import timezone

TITLE = "Kabinetinizin video təqdimatı"
SUMMARY = "Kabinetinizdə nələri edə biləcəyinizi göstərən video hazırdır. Zəhmət olmasa, ona baxın."
BODY = (
    "Hörmətli istifadəçi!\n\n"
    "Hər rol üçün kabinetin video təqdimatı hazırlanıb. Videoda menyunun bölmələri və gündəlik işlər "
    "addım-addım, canlı göstərilir: müraciət, jurnal, cədvəl, dərs yükü və digər imkanlar.\n\n"
    "«Videoya bax» düyməsi öz kabinetinizin videosunu açır. Ona istənilən vaxt «Ən çox verilən suallar» "
    "bölməsinin ən başından da baxa bilərsiniz.\n\n"
    "Videoya baxdıqdan sonra bu elanı təsdiqləyin."
)


def publish(apps, schema_editor):
    # Prod-da cədvəl FORCE RLS altındadır: bypass-sız INSERT rədd olunardı.
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")
    Organization = apps.get_model("organizations", "Organization")
    Announcement = apps.get_model("announcements", "Announcement")
    now = timezone.now()
    for organization in Organization.objects.filter(is_active=True):
        if Announcement.objects.filter(organization=organization, title=TITLE, is_deleted=False).exists():
            continue
        Announcement.objects.create(
            organization=organization,
            title=TITLE,
            summary=SUMMARY,
            body=BODY,
            category="general",
            priority=1,
            is_pinned=True,
            status="published",
            publish_at=now,
            published_at=now,
            show_as_popup=True,
            requires_ack=True,
            audience_families=["staff", "students", "teachers"],
            audience_units=[],
            apply_mode="url",
            apply_url="/accounts/profile/?section=faq#faq-guide",
            apply_label="Videoya bax",
            languages=[],
            translations={},
        )
        # Popup «aktiv elan varmı?» sualına təşkilatın xülasəsindən cavab verir.
        from apps.announcements.services.snapshot import sync_snapshot
        from apps.organizations.models import Organization as LiveOrganization

        sync_snapshot(LiveOrganization.objects.get(pk=organization.pk))


class Migration(migrations.Migration):
    dependencies = [
        ("announcements", "0006_announcement_image_languages"),
    ]

    operations = [migrations.RunPython(publish, migrations.RunPython.noop)]
