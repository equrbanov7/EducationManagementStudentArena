"""«Tələbə məmnuniyyəti sorğusu»nu (Word anketi, sahib 2026-12-03) QARALAMA kimi yaradır — idempotent.

Sorğu anonim + məxfi açarlıdır (cavab verəni yalnız sahib hesabı aça bilər), auditoriya — tələbələr.
Tarixlər və məcburilik qurucuda seçilib dərc olunur::

    python manage.py surveys_seed_satisfaction --org qku            # quru icra
    python manage.py surveys_seed_satisfaction --org qku --apply
"""

from __future__ import annotations

import secrets

from django.apps import apps as django_apps
from django.core.management.base import BaseCommand, CommandError

from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic


class Command(BaseCommand):
    help = "Tələbə məmnuniyyəti sorğusunu (cədvəl sualları ilə) qaralama kimi yaradır."

    def add_arguments(self, parser):
        parser.add_argument("--org", dest="org_slug", required=True, help="Təşkilat (slug)")
        parser.add_argument("--apply", action="store_true", help="Yaz (defolt — quru icra)")

    def handle(self, *args, **options):
        from apps.surveys.constants import Audience, QuestionKind, SurveyKind, SurveyStatus
        from apps.surveys.models import Survey, SurveyPage, SurveyQuestion
        from apps.surveys.satisfaction_form import DESCRIPTION, MATRIX_HELP, PAGES, TITLE
        from apps.surveys.services.survey_builder import create_survey

        Organization = django_apps.get_model("organizations", "Organization")
        with rls_worker_atomic(), bypass_rls():
            organization = Organization.objects.filter(slug=options["org_slug"]).first()
            if organization is None:
                raise CommandError(f"Təşkilat tapılmadı: {options['org_slug']}")
            existing = (
                Survey.objects.filter(organization=organization, title=TITLE)
                .exclude(status=SurveyStatus.ARCHIVED)
                .first()
            )
            questions = sum(len(items) for _title, items in PAGES)
            if existing is not None:
                self.stdout.write(f"{organization.slug}: «{TITLE}» artıq var ({existing.pk}, {existing.status}).")
                return
            if not options["apply"]:
                self.stdout.write(f"{organization.slug}: yaradılacaq — {len(PAGES)} bölmə, {questions} sual.")
                self.stdout.write(self.style.WARNING("Quru icra — heç nə yazılmadı (--apply ilə təkrarlayın)."))
                return
            survey = create_survey(organization, kind=SurveyKind.GENERAL, title=TITLE, audience=Audience.STUDENTS)
            survey.description = DESCRIPTION
            survey.anonymous = True
            survey.confidential = True
            survey.save(update_fields=["description", "anonymous", "confidential", "updated_at"])
            SurveyPage.objects.filter(template_id=survey.template_id).delete()
            order = 0
            for page_index, (page_title, items) in enumerate(PAGES):
                page = SurveyPage.objects.create(
                    organization=organization,
                    template_id=survey.template_id,
                    title=page_title,
                    order=(page_index + 1) * 10,
                )
                for item in items:
                    order += 10
                    if item[0] == "matrix":
                        _kind, text, rows = item
                        kind, help_text, required = QuestionKind.MATRIX, MATRIX_HELP, True
                        options_ = {"rows": [{"key": secrets.token_hex(3), "label": row} for row in rows], "na": True}
                    else:
                        kind, text, help_text, required = item
                        options_ = {}
                    SurveyQuestion.objects.create(
                        organization=organization,
                        template_id=survey.template_id,
                        page=page,
                        code=f"q{secrets.token_hex(3)}",
                        section="general",
                        kind=kind,
                        text=text,
                        help_text=help_text,
                        required=required,
                        in_index=False,
                        order=order,
                        options=options_,
                    )
            self.stdout.write(self.style.SUCCESS(f"{organization.slug}: yaradıldı {survey.pk} — {questions} sual."))
