"""«Siz dediniz — biz etdik» (sahib 2026-12-08) — sorğudan sonra görülən tədbirlər.

İdarə (yalnız yaradan / RİM / superadmin), görünüş (auditoriya + yalnız dərc olunmuş bəndlər),
bildiriş (dərc partiyası üçün bir dəfə) və sabit sorğu büdcəsi."""

from __future__ import annotations

from types import SimpleNamespace

from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import translation

from apps.notifications.models import InAppNotification
from apps.organizations.models import Membership
from apps.surveys.models import SurveyActionItem
from apps.surveys.services import survey_actions as actions
from core.rls import bypass_rls

from .builder_world import make_survey, manager
from .factories import build_world, client_for, member

PROFILE = "/accounts/profile/"
EVENT = actions.EVENT_ACTIONS_PUBLISHED


def _item(survey, said, *, published=True, did="Cavab müddəti 3 iş gününə endirildi."):
    data = {"said": said, "did": did, "status": "done", "is_published": "1" if published else ""}
    with bypass_rls():
        return actions.add_item(survey, data)


def _payload(**extra):
    data = {"op": "add", "said": "Müraciətlərə gec cavab verilir", "did": "Onlayn müraciət növbəsi açıldı"}
    data.update(extra)
    return data


class ActionManageTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svact", students=2)
        cls.creator = manager(cls.w)
        cls.other_manager = manager(cls.w, "qch2")
        with bypass_rls():
            cls.rim = member(cls.w["org"], "svact_rim", "ikt_rehber")
        cls.survey = make_survey(cls.w)
        cls.url = reverse("surveys:builder_actions", args=[cls.survey.pk])

    def test_creator_adds_edits_reorders_and_deletes(self):
        client = client_for(self.w["org"], self.creator)
        response = client.post(self.url, _payload(is_published="1"))
        self.assertEqual(response.status_code, 302)
        self.assertIn("tab=actions", response["Location"])
        first = SurveyActionItem.objects.get(survey=self.survey)
        self.assertTrue(first.is_published)
        self.assertIsNotNone(first.published_at)
        self.assertEqual(first.organization_id, self.w["org"].pk)
        client.post(self.url, _payload(said="Kitabxana gec açılır"))
        second = SurveyActionItem.objects.get(said="Kitabxana gec açılır")
        self.assertFalse(second.is_published)
        client.post(
            self.url,
            {
                "op": "update",
                "item": str(second.pk),
                "said": "Kitabxana",
                "did": "08:00-dan açılır",
                "status": "in_progress",
                "responsible": "Kitabxana",
                "due_on": "2027-01-15",
                "is_published": "1",
            },
        )
        second.refresh_from_db()
        self.assertEqual((second.said, second.status, str(second.due_on)), ("Kitabxana", "in_progress", "2027-01-15"))
        self.assertTrue(second.is_published)
        client.post(self.url, {"op": "move", "item": str(second.pk), "direction": "up"})
        orders = list(
            SurveyActionItem.objects.filter(survey=self.survey).order_by("order").values_list("pk", flat=True)
        )
        self.assertEqual(orders, [second.pk, first.pk])
        client.post(self.url, {"op": "delete", "item": str(first.pk)})
        self.assertFalse(SurveyActionItem.objects.filter(pk=first.pk).exists())

    def test_rim_can_manage(self):
        response = client_for(self.w["org"], self.rim).post(self.url, _payload())
        self.assertEqual(response.status_code, 302)
        self.assertTrue(SurveyActionItem.objects.filter(survey=self.survey).exists())

    def test_tab_is_rendered_for_manager(self):
        _item(self.survey, "Yeməkxana bahadır")
        client = client_for(self.w["org"], self.creator)
        with translation.override("az"):
            html = client.get(
                PROFILE + f"?section=surveys-builder&survey={self.survey.pk}&tab=actions"
            ).content.decode()
        self.assertIn("Görülən tədbirlər", html)
        self.assertIn("Yeməkxana bahadır", html)
        self.assertIn("Bildiriş göndər", html)

    def test_non_managers_cannot_add_or_edit(self):
        item = _item(self.survey, "Orijinal")
        for user in (self.w["teacher_a"], self.w["students"][0]):
            client = client_for(self.w["org"], user)
            with self.subTest(user=user.username):
                self.assertEqual(client.post(self.url, _payload()).status_code, 403)
                response = client.post(self.url, {"op": "update", "item": str(item.pk), "said": "x", "did": "y"})
                self.assertEqual(response.status_code, 403)
        # survey.manage daşıyan, amma sorğunu yaratmayan idarəçi — sorğu ona görünmür (404).
        response = client_for(self.w["org"], self.other_manager).post(self.url, _payload())
        self.assertEqual(response.status_code, 404)
        item.refresh_from_db()
        self.assertEqual(item.said, "Orijinal")
        self.assertEqual(SurveyActionItem.objects.filter(survey=self.survey).count(), 1)

    def test_validation_errors_do_not_create(self):
        client = client_for(self.w["org"], self.creator)
        client.post(self.url, _payload(said=""))
        client.post(self.url, _payload(status="bogus"))
        client.post(self.url, _payload(due_on="15.01.2027"))
        self.assertFalse(SurveyActionItem.objects.filter(survey=self.survey).exists())

    def test_teacher_evaluation_set_has_no_actions(self):
        from apps.surveys.services.templates import ensure_default_template

        with bypass_rls():
            template = ensure_default_template(self.w["org"])
        response = client_for(self.w["org"], self.creator).post(
            reverse("surveys:builder_actions", args=[template.survey.pk]), _payload()
        )
        self.assertEqual(response.status_code, 404)


class ActionVisibilityTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svactv", students=2)
        cls.creator = manager(cls.w)
        cls.survey = make_survey(cls.w, title="Məmnuniyyət sorğusu")
        cls.teacher_survey = make_survey(cls.w, title="Müəllim rifahı", audience="teachers")
        _item(cls.survey, "Şikayətlərə cavab gecikir")
        _item(cls.survey, "GİZLİ QARALAMA", published=False)
        _item(cls.teacher_survey, "Müəllim otağı soyuqdur")

    def _html(self, user, query="?section=surveys-inbox&sv_actions=1"):
        client = client_for(self.w["org"], user)
        with translation.override("az"):
            return client.get(PROFILE + query).content.decode()

    def test_student_in_audience_sees_published_items_only(self):
        inbox = self._html(self.w["students"][0], "?section=surveys-inbox")
        self.assertIn("svba-teaser", inbox)
        self.assertIn("Siz dediniz — biz etdik", inbox)
        html = self._html(self.w["students"][0])
        self.assertIn("Məmnuniyyət sorğusu", html)
        self.assertIn("Şikayətlərə cavab gecikir", html)
        self.assertIn("Cavab müddəti 3 iş gününə endirildi.", html)
        self.assertNotIn("GİZLİ QARALAMA", html)
        self.assertNotIn("Müəllim otağı soyuqdur", html)
        self.assertNotIn('style="', html)

    def test_student_outside_audience_sees_nothing(self):
        with bypass_rls():
            outsider = member(self.w["org"], "svactv_out", "student")  # akademik qeydi yoxdur — auditoriyada deyil
        inbox = self._html(outsider, "?section=surveys-inbox")
        self.assertNotIn("svba-teaser", inbox)
        html = self._html(outsider)
        self.assertNotIn("Şikayətlərə cavab gecikir", html)
        self.assertIn("Hələ dərc olunmuş tədbir yoxdur", html)

    def test_teacher_sees_own_audience_survey(self):
        html = self._html(self.w["teacher_a"])
        self.assertIn("Müəllim otağı soyuqdur", html)
        self.assertNotIn("Şikayətlərə cavab gecikir", html)

    def test_creator_staff_sees_survey_without_being_in_audience(self):
        html = self._html(self.creator)
        self.assertIn("Şikayətlərə cavab gecikir", html)
        self.assertNotIn("GİZLİ QARALAMA", html)

    def test_unpublished_items_stay_hidden(self):
        survey = make_survey(self.w, title="Yataqxana sorğusu")
        _item(survey, "Yataqxanada internet zəifdir", published=False)
        html = self._html(self.w["students"][1])
        self.assertNotIn("Yataqxana sorğusu", html)
        self.assertNotIn("Yataqxanada internet zəifdir", html)

    def test_closed_survey_stays_listed(self):
        from apps.surveys.services import survey_builder as builder

        survey = make_survey(self.w, title="Bağlanan sorğu")
        _item(survey, "Wi-Fi zəifdir")
        with bypass_rls():
            builder.close(survey)
        html = self._html(self.w["students"][0])
        self.assertIn("Wi-Fi zəifdir", html)
        self.assertIn("Sorğu bağlanıb", html)


class ActionNotifyTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svactn", students=3)
        cls.creator = manager(cls.w)
        cls.survey = make_survey(cls.w)
        cls.url = reverse("surveys:builder_actions", args=[cls.survey.pk])

    def _notify(self):
        client = client_for(self.w["org"], self.creator)
        with self.captureOnCommitCallbacks(execute=True):
            return client.post(self.url, {"op": "notify"})

    def _sent(self):
        with bypass_rls():
            return InAppNotification.objects.filter(metadata__event=EVENT).count()

    def test_notification_sent_once_per_publish_batch(self):
        _item(self.survey, "Birinci", published=True)
        _item(self.survey, "Qaralama", published=False)
        self.assertEqual(self._notify().status_code, 302)
        self.assertEqual(self._sent(), 3)
        with bypass_rls():
            recipients = set(
                InAppNotification.objects.filter(metadata__event=EVENT).values_list("recipient_id", flat=True)
            )
        self.assertEqual(recipients, {student.pk for student in self.w["students"]})
        # Təkrar basmaq — yeni dərc olunmuş bənd yoxdur, heç nə getmir.
        self._notify()
        self.assertEqual(self._sent(), 3)
        # Yeni dərc partiyası — bir bildiriş daha.
        _item(self.survey, "İkinci", published=True)
        self._notify()
        self.assertEqual(self._sent(), 6)
        self._notify()
        self.assertEqual(self._sent(), 6)

    def test_publishing_alone_does_not_notify(self):
        client = client_for(self.w["org"], self.creator)
        with self.captureOnCommitCallbacks(execute=True):
            client.post(self.url, _payload(is_published="1"))
        self.assertEqual(self._sent(), 0)


class ActionQueryBudgetTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svactq", students=1)
        cls.creator = manager(cls.w)

    def _request(self, user):
        with bypass_rls():
            memberships = list(
                Membership.objects.filter(organization=self.w["org"], user=user, is_active=True).select_related(
                    "role", "scope_unit"
                )
            )
        return SimpleNamespace(organization=self.w["org"], user=user, org_memberships=memberships, is_view_as=False)

    def _count(self, user):
        request = self._request(user)
        with bypass_rls(), CaptureQueriesContext(connection) as ctx:
            rows = actions.visible_action_surveys(request)
        return len(ctx.captured_queries), rows

    def test_query_count_is_constant(self):
        student = self.w["students"][0]
        _item(make_survey(self.w, title="S1"), "a1")
        _item(make_survey(self.w, title="S2", audience_filter={"units": [str(self.w["faculty"].pk)]}), "a2")
        few, rows = self._count(student)
        self.assertEqual(len(rows), 2)
        filters = ({"units": [str(self.w["chair_a"].pk)]}, {"course_years": [2]}, {}, {}, {"units": []})
        for index, flt in enumerate(filters, start=3):
            survey = make_survey(self.w, title=f"S{index}", audience_filter=flt)
            _item(survey, f"a{index}")
            _item(survey, f"b{index}")
        many, rows = self._count(student)
        self.assertEqual(len(rows), 7)
        self.assertEqual(few, many)
        # Əməkdaş (yaradan — auditoriyada deyil, nəticəni görür) üçün də sabitdir.
        staff_many, staff_rows = self._count(self.creator)
        self.assertEqual(len(staff_rows), 7)
        self.assertLessEqual(staff_many, few + 3)
