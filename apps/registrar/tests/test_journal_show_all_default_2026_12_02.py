"""Jurnal dərs pəncərəsinin yeni defoltu (sahib 2026-12-02: müəllimlər köhnə dərsləri «itib» sanırdı).

* ≤ 30 dərs → hamısı göstərilir, naviqasiya zolağı yoxdur;
* > 30 dərs → sahib 2026-12-07-dən HAMISI (grid sona qədər sürüşür); pəncərə 30 yalnız xana sayı (tələbə × dərs)
  ``CELL_BUDGET``-i keçəndə qalır — o halda «Əvvəlki dərslər (N)» gizlənən köhnə dərslərin sayı ilə qabarıqdır;
* ``?lw=0`` (hamısı) və açıq ``?lw=`` (məs. 20) əvvəlki kimi işləyir.
"""

from __future__ import annotations

import datetime
from unittest import mock

from django.test import TestCase
from django.urls import reverse

from apps.registrar import journal_window
from apps.registrar.models import Lesson, LessonKind
from core.rls import bypass_rls

from . import test_journal_views as _jv  # modul importu — pytest JournalViewTest-i təkrar toplamasın


class JournalShowAllDefaultTest(TestCase):
    # Fiksturu ``JournalViewTest``-dən götürürük, onun testlərini TƏKRAR işə salmadan (miras yox).
    setUpTestData = classmethod(_jv.JournalViewTest.setUpTestData.__func__)
    _client = _jv.JournalViewTest._client

    def _lessons(self, count):
        start = datetime.date(2024, 9, 2)
        with bypass_rls():
            return Lesson.objects.bulk_create(
                [
                    Lesson(
                        organization=self.org,
                        offering=self.offering,
                        date=start + datetime.timedelta(days=index),
                        kind=LessonKind.SEMINAR,
                        topic=f"Dərs {index + 1}",
                    )
                    for index in range(count)
                ]
            )

    def _get(self, **params):
        return self._client(self.teacher).get(reverse("registrar:journal_detail", args=[self.offering.id]), params)

    def test_default_window_is_thirty(self):
        self.assertEqual(journal_window.DEFAULT_LESSON_WINDOW, 30)
        self.assertIn(20, journal_window.WINDOW_CHOICES)  # köhnə ``?lw=20`` keçidləri

    def test_journal_with_thirty_lessons_shows_all_without_paging(self):
        self._lessons(30)
        page = self._get()
        window = page.context["journal"]["lesson_window"]
        self.assertEqual((window["total"], window["shown"], window["enabled"]), (30, 30, False))
        self.assertEqual(len(page.context["journal"]["lessons"]), 30)
        self.assertNotContains(page, "data-jd-older-lessons")

    def test_more_than_thirty_shows_every_lesson_so_the_grid_scrolls_to_the_end(self):
        # Sahib 2026-12-07: 38 dərsli jurnalda grid 30-cu sütunda dayanırdı — indi bütün dərslər bir səhifədədir.
        lessons = self._lessons(42)
        page = self._get()
        journal = page.context["journal"]
        self.assertEqual(len(journal["lessons"]), 42)
        self.assertEqual([row.pk for row in journal["lessons"]], [row.pk for row in reversed(lessons)])
        self.assertFalse(journal["lesson_window"]["enabled"])
        self.assertNotContains(page, "data-jd-older-lessons")
        self.assertContains(page, f'id="jd-lesson-{lessons[0].pk}"')  # ən köhnə dərs sütunu

    @mock.patch("apps.registrar.journal_window.CELL_BUDGET", 1)
    def test_huge_journal_keeps_window_and_shows_hidden_count(self):
        lessons = self._lessons(42)
        page = self._get()
        journal = page.context["journal"]
        window = journal["lesson_window"]
        self.assertEqual((window["total"], window["shown"], window["older_count"]), (42, 30, 12))
        self.assertTrue(window["enabled"])
        # Ən yeni 30 dərs görünür (sütun sırası tərsdir), ən köhnə 12-si gizlidir.
        self.assertEqual([row.pk for row in journal["lessons"]], [row.pk for row in reversed(lessons[12:])])
        self.assertContains(page, "data-jd-older-lessons")
        self.assertContains(page, "jd2-lwnav__older")
        self.assertContains(page, "(12)")
        self.assertContains(page, "lw=30&amp;lo=30")

    @mock.patch("apps.registrar.journal_window.CELL_BUDGET", 1)
    def test_older_page_has_no_hidden_older_lessons(self):
        self._lessons(42)
        window = self._get(lo=30).context["journal"]["lesson_window"]
        self.assertEqual((window["shown"], window["older_count"], window["has_next"]), (12, 0, False))

    def test_show_all_and_explicit_window_still_work(self):
        self._lessons(42)
        everything = self._get(lw=0)
        self.assertEqual(len(everything.context["journal"]["lessons"]), 42)
        self.assertContains(everything, "lw=30")  # «Son 30 dərs» geri dönüş keçidi
        twenty = self._get(lw=20).context["journal"]
        self.assertEqual((len(twenty["lessons"]), twenty["lesson_window"]["older_count"]), (20, 22))

    def test_unknown_window_size_falls_back_to_default(self):
        self._lessons(35)
        self.assertEqual(len(self._get(lw=7).context["journal"]["lessons"]), 35)
        with mock.patch("apps.registrar.journal_window.CELL_BUDGET", 1):
            self.assertEqual(len(self._get(lw=7).context["journal"]["lessons"]), 30)
