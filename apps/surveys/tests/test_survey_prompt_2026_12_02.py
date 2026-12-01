"""Sahib 2026-12-02 — dərc olunmuş sorğunu istifadəçi mütləq görsün.

* MƏCBURİ ümumi sorğu (növ «Ümumi», auditoriya tələbə / müəllim / heyət / hamı): kabinet qapısı
  siyasətə görə bağlayır (``block`` dərhal, ``skip_once`` bir dəfə, ``defer_days`` möhlət daxilində);
  doldurulandan sonra açılır; auditoriyadan kənar, bağlı və hələ açılmamış sorğu bağlamır.
* KÖNÜLLÜ sorğu: kabinet qabığının başında «Sizin üçün doldurulmalı sorğu var» lenti — yalnız
  auditoriyada olan, hələ doldurmamış / keçməmiş istifadəçiyə; «Sonra» kukisi ilə gizlənir.
"""

from __future__ import annotations

import datetime

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from apps.surveys.models import Survey
from apps.surveys.services.gate_snapshot import sync_gate_snapshot
from apps.surveys.services.reminder import LATER_COOKIE
from core.rls import bypass_rls

from .builder_world import answer_payload, make_survey
from .factories import build_world, client_for, member

PROFILE = "/accounts/profile/"
HOME = reverse("surveys:home")
NOTICE = "data-svn"


def _gated(response) -> bool:
    return response.status_code == 302 and response["Location"] == HOME


class MandatoryGeneralGateTest(TestCase):
    """Qurucu sorğusu (növ «Ümumi») hər auditoriya üçün kabineti bağlayır."""

    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svpg", students=2)
        with bypass_rls():
            cls.rector = member(cls.w["org"], "svpg_rector", "rector")

    def setUp(self):
        self.student = client_for(self.w["org"], self.w["students"][0])
        self.teacher = client_for(self.w["org"], self.w["teacher_a"])
        self.staff = client_for(self.w["org"], self.rector)

    def test_staff_audience_blocks_only_staff_until_answered(self):
        survey = make_survey(self.w, audience="staff", mandatory=True, policy="block")
        self.assertTrue(_gated(self.staff.get(PROFILE)))
        self.assertFalse(_gated(self.student.get(PROFILE)))
        self.assertFalse(_gated(self.teacher.get(PROFILE)))
        self.assertContains(self.staff.get(HOME), survey.title)
        response = self.staff.post(reverse("surveys:take", args=[survey.pk]), answer_payload(survey))
        self.assertEqual(response.status_code, 302)
        self.assertEqual(self.staff.get(PROFILE).status_code, 200)

    def test_everyone_audience_blocks_students_teachers_and_staff(self):
        make_survey(self.w, audience="everyone", mandatory=True, policy="block")
        for client in (self.student, self.teacher, self.staff):
            with self.subTest(client=client):
                self.assertTrue(_gated(client.get(PROFILE)))
                self.assertTrue(_gated(client.get(PROFILE + "?section=dashboard")))

    def test_teacher_unblocked_after_answering(self):
        survey = make_survey(self.w, audience="teachers", mandatory=True, policy="block")
        self.assertTrue(_gated(self.teacher.get(PROFILE)))
        self.assertEqual(self.teacher.get(reverse("surveys:take", args=[survey.pk])).status_code, 200)
        self.teacher.post(reverse("surveys:take", args=[survey.pk]), answer_payload(survey))
        self.assertEqual(self.teacher.get(PROFILE).status_code, 200)
        other = client_for(self.w["org"], self.w["teacher_b"])
        self.assertTrue(_gated(other.get(PROFILE)))  # başqa müəllim hələ doldurmayıb

    def test_other_builder_kinds_gate_the_same_way(self):
        for kind in ("course_feedback", "event"):
            with self.subTest(kind=kind):
                survey = make_survey(self.w, title=f"Sorğu {kind}", kind=kind, mandatory=True, policy="block")
                client = client_for(self.w["org"], self.w["students"][1])
                self.assertTrue(_gated(client.get(PROFILE)))
                client.post(reverse("surveys:take", args=[survey.pk]), answer_payload(survey))
                self.assertFalse(_gated(client.get(PROFILE)))

    def test_narrowed_audience_gates_only_members_of_the_unit(self):
        make_survey(
            self.w,
            audience="teachers",
            mandatory=True,
            policy="block",
            audience_filter={"units": [str(self.w["chair_b"].pk)]},
        )
        self.assertFalse(_gated(self.teacher.get(PROFILE)))  # kafedra A
        teacher_b = client_for(self.w["org"], self.w["teacher_b"])
        self.assertTrue(_gated(teacher_b.get(PROFILE)))  # kafedra B

    def test_closed_and_scheduled_surveys_do_not_gate(self):
        survey = make_survey(self.w, audience="students", mandatory=True, policy="block")
        self.assertTrue(_gated(self.student.get(PROFILE)))
        with bypass_rls():
            from apps.surveys.services import survey_builder

            survey_builder.close(survey)
        self.assertFalse(_gated(client_for(self.w["org"], self.w["students"][0]).get(PROFILE)))
        tomorrow = timezone.localdate() + datetime.timedelta(days=1)
        make_survey(
            self.w, title="Sabah açılır", audience="students", mandatory=True, policy="block", opens_on=tomorrow
        )
        self.assertFalse(_gated(client_for(self.w["org"], self.w["students"][1]).get(PROFILE)))

    def test_voluntary_never_gates_any_audience(self):
        make_survey(self.w, audience="everyone", mandatory=False)
        for client in (self.student, self.teacher, self.staff):
            with self.subTest(client=client):
                self.assertEqual(client.get(PROFILE).status_code, 200)

    def test_skip_once_for_teacher_audience(self):
        survey = make_survey(self.w, audience="teachers", mandatory=True, policy="skip_once")
        self.assertTrue(_gated(self.teacher.get(PROFILE)))
        self.teacher.post(reverse("surveys:skip", args=[survey.pk]))
        self.assertEqual(self.teacher.get(PROFILE).status_code, 200)
        self.assertTrue(_gated(client_for(self.w["org"], self.w["teacher_a"]).get(PROFILE)))

    def test_defer_days_for_staff_audience(self):
        survey = make_survey(self.w, audience="staff", mandatory=True, policy="defer_days", defer_days=2)
        self.assertTrue(_gated(self.staff.get(PROFILE)))
        self.staff.post(reverse("surveys:survey_defer", args=[survey.pk]))
        self.assertEqual(self.staff.get(PROFILE).status_code, 200)
        with bypass_rls():
            Survey.objects.filter(pk=survey.pk).update(opens_on=timezone.localdate() - datetime.timedelta(days=5))
            sync_gate_snapshot(self.w["org"])
        fresh = client_for(self.w["org"], self.rector)
        fresh.post(reverse("surveys:survey_defer", args=[survey.pk]))  # möhlət bitib — qəbul olunmur
        self.assertTrue(_gated(fresh.get(PROFILE)))


class VoluntaryNoticeTest(TestCase):
    """Könüllü sorğu — kabinet başında lent (doldurmamış, keçməmiş auditoriya üzvünə)."""

    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svpn", students=2)
        with bypass_rls():
            cls.rector = member(cls.w["org"], "svpn_rector", "rector")

    def setUp(self):
        self.student = client_for(self.w["org"], self.w["students"][0])

    def test_notice_shown_with_title_and_new_tab_link(self):
        survey = make_survey(self.w, title="Kitabxana məmnunluğu", audience="students")
        page = self.student.get(PROFILE)
        self.assertContains(page, NOTICE)
        self.assertContains(page, "Kitabxana məmnunluğu")
        self.assertContains(page, "Sizin üçün doldurulmalı sorğu var")
        self.assertContains(page, f'href="{reverse("surveys:take", args=[survey.pk])}" target="_blank" rel="noopener"')
        self.assertContains(page, "Sorğunu doldur")

    def test_hidden_outside_audience_and_without_surveys(self):
        self.assertNotContains(self.student.get(PROFILE), NOTICE)
        make_survey(self.w, audience="teachers")
        self.assertNotContains(self.student.get(PROFILE), NOTICE)
        self.assertContains(client_for(self.w["org"], self.w["teacher_a"]).get(PROFILE), NOTICE)
        self.assertNotContains(client_for(self.w["org"], self.rector).get(PROFILE), NOTICE)

    def test_not_shown_after_answer(self):
        survey = make_survey(self.w, audience="students")
        self.assertContains(self.student.get(PROFILE), NOTICE)
        self.student.post(reverse("surveys:take", args=[survey.pk]), answer_payload(survey))
        self.assertNotContains(self.student.get(PROFILE), NOTICE)
        other = client_for(self.w["org"], self.w["students"][1])
        self.assertContains(other.get(PROFILE), NOTICE)  # başqası hələ doldurmayıb

    def test_not_shown_after_skip_or_active_deferral(self):
        skip = make_survey(self.w, title="Keçilən", audience="students", mandatory=True, policy="skip_once")
        self.student.post(reverse("surveys:skip", args=[skip.pk]))
        page = self.student.get(PROFILE)
        self.assertEqual(page.status_code, 200)
        self.assertNotContains(page, NOTICE)
        defer = make_survey(self.w, title="Möhlətli", audience="students", mandatory=True, policy="defer_days")
        self.student.post(reverse("surveys:survey_defer", args=[defer.pk]))
        page = self.student.get(PROFILE)
        self.assertEqual(page.status_code, 200)
        self.assertNotContains(page, NOTICE)

    def test_later_cookie_hides_only_listed_surveys(self):
        first = make_survey(self.w, title="Birinci sorğu", audience="students")
        self.student.cookies[LATER_COOKIE] = str(first.pk)
        self.assertNotContains(self.student.get(PROFILE), NOTICE)
        make_survey(self.w, title="İkinci sorğu", audience="students")
        page = self.student.get(PROFILE)
        self.assertContains(page, "İkinci sorğu")
        self.assertNotContains(page, "Birinci sorğu")

    def test_counts_other_pending_surveys(self):
        make_survey(self.w, title="Birinci sorğu", audience="students")
        make_survey(self.w, title="İkinci sorğu", audience="everyone")
        page = self.student.get(PROFILE)
        self.assertContains(page, "Gözləyən digər sorğular: 1")

    def test_view_as_and_superuser_never_see_notice(self):
        from django.contrib.auth import get_user_model

        make_survey(self.w, audience="everyone")
        root = get_user_model().objects.create_superuser("svpn_root", "root@qku.edu.az", "SurveyPass123!")
        self.assertNotContains(client_for(self.w["org"], root).get(PROFILE), NOTICE)
        rector = client_for(self.w["org"], self.rector)
        rector.post(reverse("accounts:view_as_start"), {"user_id": self.w["students"][0].pk})
        self.assertNotContains(rector.get(PROFILE), NOTICE)

    def test_notice_reuses_gate_state_with_single_title_query(self):
        from django.test import RequestFactory

        from apps.organizations.models import Membership
        from apps.surveys.services import survey_gate
        from apps.surveys.services.reminder import pending_notice

        make_survey(self.w, audience="students")
        request = RequestFactory().get(PROFILE)
        request.user = self.w["students"][0]
        request.session = self.client.session
        request.COOKIES = {}
        request.is_view_as = False
        with bypass_rls():
            request.organization = type(self.w["org"]).objects.get(pk=self.w["org"].pk)
            request.org_memberships = list(
                Membership.objects.filter(user=request.user, organization=self.w["org"]).select_related(
                    "role", "scope_unit"
                )
            )
            entries = survey_gate.generic_entries(request, timezone.localdate())
            request.survey_gate_generic = survey_gate.compute_state(request, request.organization, entries)
            with self.assertNumQueries(1):
                notice = pending_notice(request)
            with self.assertNumQueries(0):
                self.assertIs(pending_notice(request), notice)
        self.assertEqual(notice["count"], 1)
