"""QA 2026-12-26 (F9, F10) — ortaq kompüter: A-nın açıq qalmış səhifəsi B-nin sessiyası ilə göndərilir.

Bütün jurnal formaları səhifəni açan hesabı (``page_user``) daşıyır; sessiyadakı hesab fərqlidirsə heç nə yazılmır.
Sahəni göndərməyən köhnə açıq səhifələr əvvəlki kimi işləyir.
"""

from __future__ import annotations

import re
from pathlib import Path
from unittest import mock

from django.conf import settings
from django.contrib.messages import get_messages
from django.test import Client
from django.urls import reverse

from apps.registrar import journal_extras
from apps.registrar.models import SelfWorkMark, SelfWorkTopic
from apps.registrar.tests.test_component_tabs_no_loss_2026_12_23 import _seen
from apps.registrar.tests.test_documented_change_gates import _JournalGateSetup
from core.rls import bypass_rls


class PageUserTest(_JournalGateSetup):
    def setUp(self):
        super().setUp()
        with bypass_rls():
            self.offering.instructor = self.plain_teacher
            self.offering.save(update_fields=["instructor"])
            self.topic = journal_extras.add_selfwork_topic(offering=self.offering, title="Bir")
            SelfWorkTopic.objects.filter(pk=self.topic.pk).update(max_points=5)
        self.cell = f"{self.topic.pk}__{self.enrollment.pk}"
        self.url = reverse("registrar:journal_selfwork_action", args=[self.offering.pk])
        self.browser = Client(enforce_csrf_checks=True)

    def _login(self, user):
        self.browser.force_login(user)
        session = self.browser.session
        session["active_organization"] = self.org.slug
        session.save()

    def _ping(self):
        return self.browser.get(reverse("accounts:session_ping"), HTTP_X_REQUESTED_WITH="XMLHttpRequest").json()

    def _open(self):
        self._login(self.plain_teacher)
        page = self.browser.get(reverse("registrar:journal_detail", args=[self.offering.pk]), {"jt": "serbest"})
        self.assertEqual(page.status_code, 200)
        owners = set(re.findall(r'name="page_user" value="([^"]*)"', page.content.decode()))
        self.assertEqual(owners, {str(self.plain_teacher.pk)})
        return {**dict(_seen(page)), "page_user": owners.pop()}

    def _mark(self):
        with bypass_rls():
            return SelfWorkMark.objects.filter(topic=self.topic, enrollment=self.enrollment).first()

    def test_page_of_teacher_a_is_not_written_under_user_b(self):
        fields = self._open()
        self._login(self.ikt_teacher)
        ping = self._ping()
        self.assertEqual(ping["user_id"], str(self.ikt_teacher.pk))
        response = self.browser.post(
            self.url, {**fields, f"swp__{self.cell}": "4", "csrfmiddlewaretoken": ping["csrf_token"]}
        )
        self.assertRedirects(response, reverse("accounts:profile"), fetch_redirect_response=False)
        self.assertEqual(len(get_messages(response.wsgi_request)), 1)
        self.assertIsNone(self._mark())
        self.assertNotIn("ems_drafts_saved", self.browser.session)

    def test_own_page_and_old_page_without_the_field_still_save(self):
        fields = self._open()
        token = self._ping()["csrf_token"]
        self.browser.post(self.url, {**fields, f"swp__{self.cell}": "4", "csrfmiddlewaretoken": token})
        self.assertEqual(self._mark().points, 4)
        with bypass_rls():
            SelfWorkMark.objects.all().delete()
        fields.pop("page_user")
        self.browser.post(self.url, {**fields, f"swp__{self.cell}": "3", "csrfmiddlewaretoken": token})
        self.assertEqual(self._mark().points, 3)

    def test_every_journal_post_view_refuses_another_accounts_page(self):
        self._login(self.ikt_teacher)
        token = self._ping()["csrf_token"]
        pk = self.offering.pk
        zero = "00000000-0000-0000-0000-000000000000"
        urls = [
            reverse("registrar:journal_detail", args=[pk]),
            self.url,
            reverse("registrar:journal_coursework_save", args=[pk]),
            reverse("registrar:journal_creative_work_save", args=[pk]),
            reverse("registrar:journal_kollokvium_save", args=[pk]),
            reverse("registrar:joint_journal", args=[zero, "lecture"]),
            reverse("registrar:journal_lesson_action", args=[pk, zero]),
        ]
        data = {"page_user": str(self.plain_teacher.pk), "csrfmiddlewaretoken": token}
        for url in urls:
            with self.subTest(url=url):
                response = self.browser.post(url, data)
                self.assertRedirects(response, reverse("accounts:profile"), fetch_redirect_response=False)
                ajax = self.browser.post(url, data, HTTP_X_REQUESTED_WITH="XMLHttpRequest")
                self.assertEqual((ajax.status_code, ajax.json()["code"]), (409, "user_changed"))

    def test_withdraw_of_another_account_is_refused(self):
        self._login(self.ikt_teacher)
        token = self._ping()["csrf_token"]
        url = reverse("registrar:journal_unwritten_withdraw")
        data = {"offering": str(self.offering.pk), "kind": "mark", "cell": "a__b", "csrfmiddlewaretoken": token}
        with mock.patch("apps.registrar.journal_unwritten_views.service.withdraw", return_value=0) as closed:
            refused = self.browser.post(
                url, {**data, "page_user": str(self.plain_teacher.pk)}, HTTP_X_REQUESTED_WITH="XMLHttpRequest"
            )
            self.assertEqual((refused.status_code, refused.json()["code"]), (409, "user_changed"))
            closed.assert_not_called()
            own = self.browser.post(url, {**data, "page_user": str(self.ikt_teacher.pk)})
            self.assertTrue(own.json()["ok"])
            self.assertTrue(self.browser.post(url, data).json()["ok"])


class PageUserFieldTest(_JournalGateSetup):
    def test_every_journal_form_carries_page_user(self):
        root = Path(settings.BASE_DIR) / "apps/registrar/templates/registrar/partials"
        for name in (
            "_jd_grid",
            "_jd_kollokvium",
            "_jd_lesson_modal",
            "_jd_selfwork",
            "_jd_coursework",
            "_jd_creative_work",
            "_joint_journal_grid",
            "_joint_journal_lesson",
        ):
            html = (root / f"{name}.html").read_text(encoding="utf-8")
            forms = len(re.findall(r"<form\b[^>]*method=\"post\"", html))
            self.assertTrue(forms, name)
            self.assertEqual(html.count('name="page_user"'), forms, name)
