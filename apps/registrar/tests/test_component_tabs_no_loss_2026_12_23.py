"""Avtomatik yazılmayan bal tabları — müəllimin yazdığı heç nə səssiz itmir (sahib 2026-12-23).

Hər tab üçün üç hal: köhnə açıq qalmış vərəq yeni dəyəri silmir / əvəz etmir; qayda ilə yazılmayan xana «uğurlu»
sayılmır (tələbənin adı göstərilir); vərəq açıq ikən jurnal bağlanıbsa açıq xəta çıxır.
"""

from __future__ import annotations

import datetime
import re
from decimal import Decimal

from django.contrib.messages import get_messages
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from apps.registrar import creative_work, gradebook, journal_extras
from apps.registrar.models import ComponentScore, CourseWork, SelfWorkMark
from apps.registrar.tests import test_kollokvium_stale_guard_2026_12_09 as stale_guard
from apps.registrar.tests.test_creative_work_2026_12_04 import _CreativeFixture
from apps.registrar.tests.test_documented_change_gates import _JournalGateSetup
from core import form_drafts
from core.rls import bypass_rls

DRAFT = {form_drafts.FIELD: "draft-0001x"}
_HIDDEN = re.compile(r'<input type="hidden" name="((?:crorig|sworig|cwseen)__[^"]+)" value="([^"]*)"')


def _seen(response) -> dict:
    """Səhifənin render etdiyi «gördüyüm dəyər» sahələri — brauzer onları olduğu kimi geri göndərir."""
    return dict(_HIDDEN.findall(response.content.decode()))


def _levels(response) -> dict:
    """Yalnız BU cavabın mesajları (oxunmamış əvvəlkilər sayılmır)."""
    out = {}
    for message in get_messages(response.wsgi_request)._queued_messages:
        out.setdefault(message.level_tag, []).append(str(message))
    return out


def _close(offering):
    with bypass_rls():
        scheme = gradebook.ensure_assessment_scheme(offering=offering)
        type(scheme).objects.filter(pk=scheme.pk).update(is_published=True, approval_status="approved")


class CreativeWorkNoLossTest(_CreativeFixture, TestCase):
    def setUp(self):
        super().setUp()
        self.offering = self.offerings["M1"]
        self.client_ = self._client(self.teacher)
        self.empty = self.enrollments["M1"]["esd_s2"]  # bal yoxdur
        self.graded = self.enrollments["M1"]["esd_s0"]  # 7
        self.save_url = reverse("registrar:journal_creative_work_save", args=[self.offering.pk])

    def _page(self):
        """Vərəqin formasının tam POST-u (seçicilər gördüyü dəyərdədir)."""
        page = self.client_.get(reverse("registrar:journal_detail", args=[self.offering.pk]), {"jt": creative_work.TAB})
        seen = _seen(page)
        cells = {key.replace("crorig__", "crscore__"): value for key, value in seen.items()}
        shown = {
            f"crscore__{self.empty.pk}": "",
            f"crscore__{self.graded.pk}": "7",
        }  # qoruma olmasa da brauzer göndərir
        return {**shown, **seen, **cells}

    def _score(self, enrollment):
        with bypass_rls():
            return (
                ComponentScore.objects.filter(component__kind=creative_work.KIND, enrollment=enrollment)
                .values_list("score", flat=True)
                .first()
            )

    def _name(self, enrollment):
        return enrollment.student.get_full_name() or enrollment.student.username

    def test_stale_blank_does_not_delete_newer_score(self):
        page_a, page_b = self._page(), self._page()
        self.client_.post(self.save_url, {**page_a, f"crscore__{self.empty.pk}": "8"})
        self.assertEqual(self._score(self.empty), Decimal(8))
        response = self.client_.post(self.save_url, {**page_b, f"crscore__{self.graded.pk}": "9"})
        self.assertEqual(self._score(self.empty), Decimal(8), "köhnə vərəqin boş xanası balı sildi")
        self.assertEqual(self._score(self.graded), Decimal(9))
        self.assertIn("success", _levels(response))

    def test_page_without_seen_values_never_deletes_by_blank(self):
        self.client_.post(self.save_url, {f"crscore__{self.graded.pk}": ""})
        self.assertEqual(self._score(self.graded), Decimal(7))

    def test_changed_elsewhere_cell_is_refused_and_named_others_are_saved(self):
        page_a, page_b = self._page(), self._page()
        self.client_.post(self.save_url, {**page_a, f"crscore__{self.empty.pk}": "8"})
        response = self.client_.post(
            self.save_url, {**page_b, **DRAFT, f"crscore__{self.empty.pk}": "5", f"crscore__{self.graded.pk}": "9"}
        )
        self.assertEqual((self._score(self.empty), self._score(self.graded)), (Decimal(8), Decimal(9)))
        warning = " ".join(_levels(response)["warning"])
        self.assertIn(self._name(self.empty), warning)
        self.assertIn("8", warning)
        self.assertNotIn(self._name(self.graded), warning)
        self.assertNotIn(form_drafts.SESSION_KEY, self.client_.session)  # qismən yazı qaralamanı silmir

    def test_deliberate_clear_and_repeat_are_success(self):
        page = {**self._page(), f"crscore__{self.graded.pk}": "", **DRAFT}
        response = self.client_.post(self.save_url, page)
        self.assertIsNone(self._score(self.graded))
        self.assertIn("success", _levels(response))
        self.assertEqual(self.client_.session[form_drafts.SESSION_KEY], [DRAFT[form_drafts.FIELD]])
        response = self.client_.post(self.save_url, page)  # cavabı itən göndərişin təkrarı
        self.assertNotIn("warning", _levels(response))

    def test_expired_window_names_students_instead_of_success(self):
        page = self._page()
        with bypass_rls():
            ComponentScore.objects.filter(enrollment=self.graded).update(
                created_at=timezone.now() - datetime.timedelta(minutes=16)
            )
        response = self.client_.post(self.save_url, {**page, f"crscore__{self.graded.pk}": "9", **DRAFT})
        self.assertEqual(self._score(self.graded), Decimal(7))
        levels = _levels(response)
        self.assertNotIn("success", levels)
        self.assertIn(self._name(self.graded), " ".join(levels["warning"]))
        self.assertNotIn(form_drafts.SESSION_KEY, self.client_.session)

    def test_closed_journal_is_an_error(self):
        page = self._page()
        _close(self.offering)
        response = self.client_.post(self.save_url, {**page, f"crscore__{self.empty.pk}": "8"})
        self.assertIsNone(self._score(self.empty))
        levels = _levels(response)
        self.assertIn("danger", levels)
        self.assertNotIn("success", levels)


class SelfWorkNoLossTest(_JournalGateSetup):
    """2024/2025 dövrü — sərbəst iş və kurs işi tabları açıqdır."""

    def setUp(self):
        super().setUp()
        with bypass_rls():
            self.topics = [
                journal_extras.add_selfwork_topic(offering=self.offering, title=title) for title in ("Bir", "İki")
            ]
        self.client_ = self._client(self.ikt_teacher)
        self.save_url = reverse("registrar:journal_selfwork_action", args=[self.offering.id])

    def _page(self):
        page = self.client_.get(reverse("registrar:journal_detail", args=[self.offering.pk]), {"jt": "serbest"})
        seen = _seen(page)
        return {**seen, **{key.replace("sworig__", "sw__"): value for key, value in seen.items()}}

    def _key(self, topic):
        return f"sw__{topic.pk}__{self.enrollment.pk}"

    def _done(self, topic):
        with bypass_rls():
            return SelfWorkMark.objects.filter(topic=topic, enrollment=self.enrollment, done=True).exists()

    def test_stale_board_does_not_undo_newer_mark(self):
        page_a, page_b = self._page(), self._page()
        self.assertEqual(page_a[self._key(self.topics[0])], "0")
        self.client_.post(self.save_url, {**page_a, self._key(self.topics[0]): "1"})
        self.assertTrue(self._done(self.topics[0]))
        response = self.client_.post(self.save_url, {**page_b, self._key(self.topics[1]): "1"})
        self.assertTrue(self._done(self.topics[0]), "köhnə vərəq təhvil işarəsini sildi")
        self.assertTrue(self._done(self.topics[1]))
        self.assertIn("success", _levels(response))

    def test_expired_undo_names_student(self):
        self.client_.post(self.save_url, {**self._page(), self._key(self.topics[0]): "1"})
        page = self._page()
        with bypass_rls():
            self._freeze(SelfWorkMark.objects.filter(topic=self.topics[0]), field="updated_at")
        response = self.client_.post(self.save_url, {**page, self._key(self.topics[0]): "0"})
        self.assertTrue(self._done(self.topics[0]))
        levels = _levels(response)
        self.assertNotIn("success", levels)
        self.assertIn("dg_student", " ".join(levels["warning"]))

    def test_closed_journal_is_an_error(self):
        page = self._page()
        _close(self.offering)
        response = self.client_.post(self.save_url, {**page, self._key(self.topics[0]): "1"})
        self.assertFalse(self._done(self.topics[0]))
        self.assertIn("bağlı", " ".join(_levels(response)["danger"]))


class CourseWorkNoLossTest(_JournalGateSetup):
    def setUp(self):
        super().setUp()
        self.client_ = self._client(self.ikt_teacher)
        self.save_url = reverse("registrar:journal_coursework_save", args=[self.offering.id])

    def _page(self):
        page = self.client_.get(reverse("registrar:journal_detail", args=[self.offering.pk]), {"jt": "kurs-isi"})
        self.assertContains(page, "journal_coursework.js")
        return _seen(page)

    def _post(self, seen, *, topic="Mövzu", score="", date="", **extra):
        pk = str(self.enrollment.pk)
        data = {**seen, "cw_enrollment": pk, "cw_topic": topic, "cw_score": score, "cw_date": date, **extra}
        return self.client_.post(self.save_url, data)

    def _work(self):
        with bypass_rls():
            return CourseWork.objects.get(enrollment=self.enrollment)

    def test_stale_form_does_not_overwrite_newer_record(self):
        page_a, page_b = self._page(), self._page()
        self._post(page_a, topic="Yeni mövzu", score="80")
        response = self._post(page_b, topic="Köhnə mövzu")
        work = self._work()
        self.assertEqual((work.topic, work.score), ("Yeni mövzu", Decimal(80)))
        levels = _levels(response)
        self.assertNotIn("success", levels)
        self.assertIn("Yeni mövzu, 80", " ".join(levels["warning"]))
        self.assertIn("success", _levels(self._post(page_b, topic="Yeni mövzu", score="80")))  # təkrar göndəriş

    def test_blank_score_is_kept_unless_the_form_showed_it(self):
        self._post(self._page(), topic="Mövzu", score="80", date="2024-10-12")
        response = self._post(self._page(), topic="Düzəldilmiş mövzu")
        work = self._work()
        self.assertEqual((work.topic, work.score), ("Düzəldilmiş mövzu", Decimal(80)))
        self.assertEqual(work.submitted_on, datetime.date(2024, 10, 12))
        self.assertIn("warning", _levels(response))
        history = gradebook.grade_audit.get_grade_history(offering=self.offering)
        self.assertIn(
            ("Mövzu", "Düzəldilmiş mövzu"),
            [(change.get("old"), change.get("new")) for entry in history for change in entry["changes"]],
        )
        self._post(self._page(), topic="Düzəldilmiş mövzu", cw_filled=str(self.enrollment.pk))
        self.assertIsNone(self._work().score)

    def test_wrong_number_does_not_erase_score(self):
        self._post(self._page(), score="80")
        response = self._post(self._page(), score="səksən", cw_filled=str(self.enrollment.pk))
        self.assertEqual(self._work().score, Decimal(80))
        self.assertNotIn("success", _levels(response))

    def test_expired_window_and_closed_journal(self):
        self._post(self._page(), score="80")
        page = self._page()
        with bypass_rls():
            self._freeze(CourseWork.objects.filter(enrollment=self.enrollment))
        response = self._post(page, score="90")
        self.assertIn("dg_student", " ".join(_levels(response)["warning"]))
        _close(self.offering)
        response = self._post(page, score="90")
        self.assertIn("bağlı", " ".join(_levels(response)["danger"]))
        self.assertEqual(self._work().score, Decimal(80))


class MidtermNoLossTest(TestCase):
    _Midterm = stale_guard.KollokviumStaleGuardTest  # modul səviyyəsində olsa pytest onun testlərini təkrar yığar
    setUpTestData = classmethod(_Midterm.setUpTestData.__func__)
    _client = _Midterm._client
    _x, _y = _Midterm._x, _Midterm._y
    _post, _set, _score = _Midterm._post, _Midterm._set, _Midterm._score

    def _cells(self, x):
        return {f"kscore__{self._x()}": x, f"korig__{self._x()}": ""}

    def test_only_conflicts_is_not_a_success(self):
        self._set(self.enrollment, "15")
        levels = _levels(self._post(self._cells("9"), autosave=False))
        self.assertNotIn("success", levels)
        self.assertIn("kstale_student", " ".join(levels["warning"]))
        self.assertIn("15", " ".join(levels["warning"]))

    def test_closed_journal_is_refused(self):
        _close(self.offering)
        levels = _levels(self._post(self._cells("9"), autosave=False))
        self.assertNotIn("success", levels)
        self.assertIn("bağlı", " ".join(levels["danger"]))
        response = self._post(self._cells("9"))
        self.assertEqual((response.status_code, response.json()["code"]), (409, "locked"))
        self.assertIsNone(self._score(self.enrollment))


class DraftMarkerTest(_JournalGateSetup):
    """``core.form_drafts``: təsdiq yalnız yazılmış göndəriş üçündür və səhifədə ``data-saved``-ə düşür."""

    def test_marker_reaches_the_next_page(self):
        client = self._client(self.ikt_teacher)
        url = reverse("registrar:journal_selfwork_action", args=[self.offering.id])
        page = reverse("registrar:journal_detail", args=[self.offering.pk])
        client.post(url, {"action": "add_topic", "topic_title": "", **DRAFT})
        self.assertContains(client.get(page), 'data-saved=""')
        client.post(url, {"action": "add_topic", "topic_title": "Mövzu", form_drafts.FIELD: '"><script>'})
        self.assertContains(client.get(page), 'data-saved=""')
        client.post(url, {"action": "add_topic", "topic_title": "Mövzu", **DRAFT})
        self.assertContains(client.get(page), f'data-saved="{DRAFT[form_drafts.FIELD]}"')
