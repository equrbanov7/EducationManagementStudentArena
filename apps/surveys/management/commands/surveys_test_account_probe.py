"""``surveys_test_account_probe`` — test hesabları açıq sorğunu görürmü (YALNIZ OXU, sahib 2026-12-10).

Sahib: «testuserlərin sorğu yazmasını aktivləşdir». «İstifadəçi profilinə bax» rejimində sorğu inbox-u qəsdən boşdur,
ona görə prod-da yoxlama bu əmrlə: hər aktiv test hesabı (``audience_scope.test_account_q``) üçün inbox-un
(``inbox._surveys_for``) bu gün AÇIQ sorğuları və onların HƏDƏFİNƏ (iştirak faizinin məxrəci) düşüb-düşmədiyi.

Heç nə yazmır. Stdout-a YALNIZ bir ``survey_test_probe: açar=say …`` sətri (ad / istifadəçi adı çap olunmur).
"""

from __future__ import annotations

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "survey_test_probe:"


class Command(BaseCommand):
    help = "Test hesablarının açıq sorğuları görməsini yoxlayır (yalnız oxu)."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="Təşkilatın slug-ı (məs. qku)")

    def handle(self, *args, **options):
        from django.apps import apps as django_apps
        from django.contrib.auth import get_user_model

        from ...models import Survey
        from ...services.audience import audience_user_ids
        from ...services.audience_scope import test_account_q
        from ...services.inbox import _memberships, _surveys_for

        today = timezone.localdate()
        with rls_worker_atomic(), bypass_rls():
            organization = (
                django_apps.get_model("organizations", "Organization")
                .objects.filter(slug=str(options["org"]).strip())
                .first()
            )
            if organization is None:
                raise CommandError("survey_test_probe_org_unknown")
            users = list(
                get_user_model()
                .objects.filter(
                    test_account_q(),
                    is_active=True,
                    memberships__organization=organization,
                    memberships__is_active=True,
                )
                .distinct()
            )
            seeing, visible_total, open_ids = 0, 0, set()
            for user in users:
                surveys = [
                    survey
                    for survey in _surveys_for(organization, user, _memberships(user, organization))
                    if survey.is_active_on(today)
                ]
                open_ids.update(survey.pk for survey in surveys)
                visible_total += len(surveys)
                seeing += bool(surveys)
            user_ids = {user.pk for user in users}
            targeted = set()
            for survey in Survey.objects.filter(pk__in=open_ids):
                targeted |= audience_user_ids(survey) & user_ids
        self.stdout.write(
            f"{PREFIX} accounts={len(users)} accounts_seeing_open={seeing} open_surveys_seen={len(open_ids)} "
            f"visible_total={visible_total} in_targets={len(targeted)}"
        )
