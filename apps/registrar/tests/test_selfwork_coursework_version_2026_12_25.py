"""Sərbəst iş və kurs işi: gördüyünü deməyən (versiyasız) göndəriş yeni balı əvəz etmir (sahib 2026-12-25).

Köhnə açıq vərəq / başqa cihaz / gecikmiş sorğu ``sworig__`` və ya ``cwseen__`` sahəsi olmadan gələndə əvvəl bazadakı
FƏRQLİ balın üstünə yazılırdı. İndi belə göndəriş yalnız boş xananı doldurur; qalan hallarda yazılmır, «uğurlu» da
sayılmır və cari dəyər müəllimə göstərilir.
"""

from __future__ import annotations

import datetime
from decimal import Decimal
from types import SimpleNamespace

from django.test import SimpleTestCase
from django.urls import reverse

from apps.registrar import coursework_save, journal_extras
from apps.registrar import selfwork_points as rules
from apps.registrar import selfwork_version
from apps.registrar.models import CourseWork, SelfWorkMark, SelfWorkTopic
from apps.registrar.tests.test_component_tabs_no_loss_2026_12_23 import _levels, _seen
from apps.registrar.tests.test_documented_change_gates import _JournalGateSetup
from core.rls import bypass_rls


class SelfWorkVerdictTest(SimpleTestCase):
    """``selfwork_version.verdict`` — bal mövzusu (maks. 5), xana ``expected`` aparmır."""

    topic = SimpleNamespace(max_points=Decimal(5))

    def _mark(self, points):
        if points is None:
            return None
        return SimpleNamespace(done=True, points=Decimal(points), source=rules.SOURCE_JOURNAL)

    def _verdict(self, stored, wanted, **cell):
        done = wanted is not None
        cell = {"points": "" if wanted is None else str(wanted), **cell}
        return selfwork_version.verdict(cell, self.topic, self._mark(stored), done, Decimal(wanted) if done else None)

    def test_unversioned_first_write_into_empty_cell_is_written(self):
        self.assertEqual(self._verdict(None, 4), selfwork_version.OK)

    def test_unversioned_same_value_is_a_noop(self):
        self.assertEqual(self._verdict(4, 4), selfwork_version.UNCHANGED)

    def test_unversioned_blank_never_erases(self):
        self.assertEqual(self._verdict(4, None), selfwork_version.UNCHANGED)

    def test_unversioned_different_value_is_refused(self):
        self.assertEqual(self._verdict(4, 2), selfwork_version.CONFLICT)

    def test_versioned_rules_are_unchanged(self):
        self.assertEqual(self._verdict(4, 2, expected="4"), selfwork_version.OK)
        self.assertEqual(self._verdict(4, 2, expected=""), selfwork_version.CONFLICT)
        self.assertEqual(self._verdict(4, None, expected=""), selfwork_version.UNCHANGED)
        self.assertEqual(self._verdict(2, 2, expected=""), selfwork_version.UNCHANGED)


class SelfWorkUnversionedPostTest(_JournalGateSetup):
    def setUp(self):
        super().setUp()
        with bypass_rls():
            self.topic = journal_extras.add_selfwork_topic(offering=self.offering, title="Bir")
            SelfWorkTopic.objects.filter(pk=self.topic.pk).update(max_points=5)  # bal mövzusu (swp__)
        self.client_ = self._client(self.ikt_teacher)
        self.save_url = reverse("registrar:journal_selfwork_action", args=[self.offering.id])
        self.key = f"swp__{self.topic.pk}__{self.enrollment.pk}"

    def _points(self):
        with bypass_rls():
            mark = SelfWorkMark.objects.filter(topic=self.topic, enrollment=self.enrollment, done=True).first()
            return mark.points if mark else None

    def test_page_sends_the_seen_value_for_every_editable_cell(self):
        page = self.client_.get(reverse("registrar:journal_detail", args=[self.offering.pk]), {"jt": "serbest"})
        self.assertIn(self.key.replace("swp__", "sworig__"), _seen(page))

    def test_unversioned_post_fills_empty_cell(self):
        response = self.client_.post(self.save_url, {self.key: "4"})
        self.assertEqual(self._points(), Decimal(4))
        self.assertIn("success", _levels(response))

    def test_unversioned_post_does_not_replace_newer_score(self):
        self.client_.post(self.save_url, {self.key: "4"})
        response = self.client_.post(self.save_url, {self.key: "2"})  # köhnə vərəq / gecikmiş sorğu
        self.assertEqual(self._points(), Decimal(4), "versiyasız göndəriş yeni balı əvəz etdi")
        levels = _levels(response)
        self.assertNotIn("success", levels)
        warning = " ".join(levels["warning"])
        self.assertIn("dg_student", warning)
        self.assertIn("4", warning)  # cari dəyər göstərilir

    def test_unversioned_repeat_of_same_value_is_not_an_error(self):
        self.client_.post(self.save_url, {self.key: "4"})
        levels = _levels(self.client_.post(self.save_url, {self.key: "4"}))
        self.assertEqual(self._points(), Decimal(4))
        self.assertNotIn("warning", levels)
        self.assertNotIn("danger", levels)

    def test_late_request_from_stale_page_does_not_replace_newer_score(self):
        seen = {self.key.replace("swp__", "sworig__"): ""}  # iki vərəq də boş xana görüb
        self.client_.post(self.save_url, {**seen, self.key: "4"})
        response = self.client_.post(self.save_url, {**seen, self.key: "2"})
        self.assertEqual(self._points(), Decimal(4))
        self.assertNotIn("success", _levels(response))


class CourseWorkUnversionedPostTest(_JournalGateSetup):
    def setUp(self):
        super().setUp()
        self.client_ = self._client(self.ikt_teacher)
        self.save_url = reverse("registrar:journal_coursework_save", args=[self.offering.id])

    def _post(self, *, topic="Mövzu", score="", date="", **extra):
        pk = str(self.enrollment.pk)
        data = {"cw_enrollment": pk, "cw_topic": topic, "cw_score": score, "cw_date": date, **extra}
        return self.client_.post(self.save_url, data)

    def _work(self):
        with bypass_rls():
            return CourseWork.objects.get(enrollment=self.enrollment)

    def test_page_sends_the_seen_version(self):
        page = self.client_.get(reverse("registrar:journal_detail", args=[self.offering.pk]), {"jt": "kurs-isi"})
        self.assertEqual(_seen(page)[f"cwseen__{self.enrollment.pk}"], "")
        self._post(score="80")
        page = self.client_.get(reverse("registrar:journal_detail", args=[self.offering.pk]), {"jt": "kurs-isi"})
        self.assertEqual(_seen(page)[f"cwseen__{self.enrollment.pk}"], coursework_save.version(self._work()))

    def test_unversioned_first_write_is_saved(self):
        response = self._post(score="80")
        self.assertEqual(self._work().score, Decimal(80))
        self.assertIn("success", _levels(response))

    def test_unversioned_post_does_not_replace_newer_score(self):
        self._post(score="80")
        response = self._post(score="60")
        self.assertEqual(self._work().score, Decimal(80), "versiyasız göndəriş yeni balı əvəz etdi")
        levels = _levels(response)
        self.assertNotIn("success", levels)
        self.assertIn("Mövzu, 80", " ".join(levels["warning"]))

    def test_unversioned_post_does_not_replace_topic_or_date(self):
        self._post(topic="Yeni mövzu", score="80", date="2024-10-12")
        self.assertNotIn("success", _levels(self._post(topic="Köhnə mövzu")))
        self.assertNotIn("success", _levels(self._post(topic="Yeni mövzu", date="2024-10-01")))
        work = self._work()
        self.assertEqual((work.topic, work.score), ("Yeni mövzu", Decimal(80)))
        self.assertEqual(work.submitted_on, datetime.date(2024, 10, 12))

    def test_unversioned_post_fills_only_empty_fields(self):
        self._post(topic="Mövzu")
        response = self._post(topic="Mövzu", score="75", date="2024-10-12")
        work = self._work()
        self.assertEqual((work.topic, work.score), ("Mövzu", Decimal(75)))
        self.assertEqual(work.submitted_on, datetime.date(2024, 10, 12))
        self.assertIn("success", _levels(response))

    def test_unversioned_repeat_and_blank_fields_change_nothing(self):
        self._post(score="80", date="2024-10-12")
        before = self._work().updated_at
        self.assertIn("success", _levels(self._post(score="80", date="2024-10-12")))  # cavabı itən göndərişin təkrarı
        self._post()  # yalnız mövzu, bal/tarix boş — heç nə silinmir
        work = self._work()
        self.assertEqual((work.score, work.submitted_on), (Decimal(80), datetime.date(2024, 10, 12)))
        self.assertEqual(work.updated_at, before)

    def test_unversioned_cw_filled_cannot_erase(self):
        self._post(score="80")
        self._post(cw_filled=str(self.enrollment.pk))
        self.assertEqual(self._work().score, Decimal(80))
