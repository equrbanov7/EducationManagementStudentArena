"""Kabinet filmi elanı arxivə keçir: onu məcburi baxış axını əvəz edir (sahib, 2026-12-21).

Elan təsdiqlənməklə bağlanırdı, baxış isə yoxlanmırdı. İndi eyni xatırlatmanı ``apps.accounts.cabinet_film`` verir;
elan qalsaydı, istifadəçi hər səhifədə iki ayrı məcburi bildiriş görərdi. Qəbzlər və elanın özü saxlanılır.
"""

import importlib

from django.db import migrations

TITLE = importlib.import_module("apps.announcements.migrations.0007_cabinet_film_notice").TITLE


def retire(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")
    Announcement = apps.get_model("announcements", "Announcement")
    notices = Announcement.objects.filter(title=TITLE, status="published")
    organization_ids = set(notices.values_list("organization_id", flat=True))
    notices.update(status="archived")
    if organization_ids:
        from apps.announcements.services.snapshot import sync_snapshot
        from apps.organizations.models import Organization

        for organization in Organization.objects.filter(pk__in=organization_ids):
            sync_snapshot(organization)


class Migration(migrations.Migration):
    dependencies = [
        ("announcements", "0007_cabinet_film_notice"),
        ("accounts", "0046_cabinet_film_progress_2026_12_21"),
    ]

    operations = [migrations.RunPython(retire, migrations.RunPython.noop)]
