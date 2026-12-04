"""Hər məktəbin dekanlığına «Qrupların kursunun dəqiqləşdirilməsi» müraciəti + Word cədvəli (sahib 2026-12-05).

Məntiq: ``apps.applications.group_course_check_20261205``. Defolt QURU icra — heç nə yazılmır, yalnız hər məktəb üzrə
qrup / tələbə / şübhəli / bilinməyən sayları, dekanlıq emalçılarının sayı və vəziyyət çap olunur. ``--apply`` hər
uyğun məktəbə BİR müraciət yaradır (göndərən — ``--actor``). Emalçısı olmayan və artıq göndərilmiş məktəb ötürülür.

Çıxış (prod-data-ops; şəxsi məlumat yoxdur — məktəb adları və saylar)::

    course_check_school: name=Ekologiya məktəbi groups=24 students=410 doubt=6 unknown=2 handlers=3 status=ready
    course_check: mode=dry_run schools=10 ready=10 sent=0 no_handler=0 already_sent=0 skipped_groups=19

İstifadə::

    python manage.py send_group_course_check_20261205 --org qku --actor <istifadəçi adı>
    python manage.py send_group_course_check_20261205 --org qku --actor <istifadəçi adı> --apply
"""

from __future__ import annotations

import re

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from apps.applications import group_course_check_20261205 as check
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic


def failure_code(exc: Exception) -> str:
    slug = re.sub(r"[^a-z0-9_]+", "_", f"{type(exc).__name__}_{exc}".lower()).strip("_")
    return f"course_check_failed_{slug}"[:120]


class Command(BaseCommand):
    help = "Dekanlıqlara qrupların kursunu dəqiqləşdirmək üçün müraciət + Word cədvəli göndərir (defolt dry-run)."

    def add_arguments(self, parser):
        parser.add_argument("--org", dest="org_slug", required=True, help="Təşkilat (slug)")
        parser.add_argument("--actor", required=True, help="Göndərənin istifadəçi adı (RİM rəhbəri)")
        parser.add_argument("--apply", action="store_true", help="Müraciətləri faktiki göndər")

    def handle(self, *args, **options):
        try:
            self._run(options)
        except CommandError:
            raise
        except Exception as exc:  # noqa: BLE001 — prod-data-ops yalnız kodu göstərir (traceback gizlənir)
            raise CommandError(failure_code(exc)) from exc

    def _run(self, options):
        from apps.organizations.public import holiday_current_academic_year

        Organization = django_apps.get_model("organizations", "Organization")
        User = get_user_model()
        apply = bool(options["apply"])
        academic_year = str(holiday_current_academic_year())
        date_label = timezone.localdate().strftime("%d.%m.%Y")
        with rls_worker_atomic(), bypass_rls():
            organization = Organization.objects.filter(slug=options["org_slug"]).first()
            if organization is None:
                raise CommandError("org_not_found")
            actor = User.objects.filter(username=options["actor"], is_active=True).first()
            if actor is None:
                raise CommandError("actor_not_found")
            targets, skipped = check.plan(organization, actor=actor, academic_year=academic_year)
            counts = {"ready": 0, "sent": 0, "no_handler": 0, "already_sent": 0}
            for target in targets:
                if target.already_sent:
                    status = "already_sent"
                elif not target.handlers:
                    status = "no_handler"
                elif apply:
                    application = check.send(organization, target, actor=actor, date_label=date_label)
                    status = "sent"
                    self.stdout.write(f"course_check_sent: name={target.school.name} number={application.number}")
                else:
                    status = "ready"
                counts[status] += 1
                rows = target.rows
                self.stdout.write(
                    f"course_check_school: name={target.school.name} groups={len(rows)} "
                    f"students={sum(row.students for row in rows)} "
                    f"doubt={sum(1 for row in rows if row.status == 'doubt')} "
                    f"unknown={sum(1 for row in rows if row.status == 'unknown')} "
                    f"handlers={target.handlers} status={status}"
                )
            self.stdout.write(
                f"course_check: mode={'apply' if apply else 'dry_run'} schools={len(targets)} "
                + " ".join(f"{key}={value}" for key, value in counts.items())
                + f" skipped_groups={sum(skipped.values())}"
            )
            if not apply:
                self.stdout.write(self.style.WARNING("Quru icra — heç nə göndərilmədi (--apply ilə təkrarlayın)."))
