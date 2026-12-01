"""«Əvvəlki jurnal» çipinin TARİXLİ izahı (sahib 2026-12-01).

Ssenari (canlı hal: TATAROVA NİGAR, 236 BİO az → 236 BİO ing ADİAK): tələbə əkiz
jurnaldan birləşmə ilə köçürülüb; hədəf jurnalda hər yer «i/e», çipdə isə «2 q/b»
— tələbə də, müəllim də «bu q/b haradandır?» deyə çaşırdı. Qərar: qeydlər SİLİNMİR,
hər köçürülmüş q/b / bal öz tarixi, dərs növü, saatı və mənbə qrupu ilə göstərilir.

Yoxlanan invariantlar:

* qurucu (``carry_over_map``) hər işarəni tarixə görə SIRALI qaytarır: status,
  bal, dərs növü, saat, mənbə qrup; isti yol (``with_entry_score=False``) siyahını
  qurmur və sayğaclar dəyişmir;
* müəllim qridi: çip DÜYMƏDİR və tarixli dialoqu açır (gg.aa.iiii);
* tələbə: «Fənlərim» kartında və «Elektron jurnal» detalında eyni siyahı;
* SIZMA YOXDUR — başqa tələbə öz kabinetində bu qeydləri görmür.
"""

import datetime

from django.test import override_settings
from django.urls import reverse

from apps.registrar import guest_merge, guest_roster
from apps.registrar.models import AttendanceStatus, Enrollment, Lesson, LessonKind, LessonMark
from apps.registrar.tests.subgroup_evidence_fixture import attach_guest_document
from core.rls import bypass_rls

from .test_guest_roster_merge import REASON, _MergeBase

#: Canlı halın təkrarı: 21.09 iştirak (bal 7), 25.09 və 28.09 qayıb — QƏSDƏN qarışıq sırada yaradılır.
SOURCE_MARKS = (
    (datetime.date(2025, 9, 28), AttendanceStatus.ABSENT, None, LessonKind.SEMINAR, datetime.time(13, 0)),
    (datetime.date(2025, 9, 21), AttendanceStatus.PRESENT, 7, LessonKind.SEMINAR, datetime.time(9, 0)),
    (datetime.date(2025, 9, 25), AttendanceStatus.ABSENT, None, LessonKind.LECTURE, None),
)


class _CarryDatesBase(_MergeBase):
    def _merge_with_dated_marks(self):
        with bypass_rls():
            source = self._source_enrollment()
            for day, status, score, kind, start in SOURCE_MARKS:
                lesson = Lesson.objects.create(
                    organization=self.org,
                    offering=self.other_offering,
                    date=day,
                    kind=kind,
                    hours=2,
                    start_time=start,
                    end_time=(
                        (datetime.datetime.combine(day, start) + datetime.timedelta(minutes=80)).time()
                        if start
                        else None
                    ),
                )
                LessonMark.objects.create(
                    organization=self.org, lesson=lesson, enrollment=source, status=status, score=score
                )
            target = guest_roster.add_guest_student(
                offering=self.offering,
                student=self.guest,
                by_user=self.coordinator,
                source_group=self.group2,
                reason=REASON,
                release_source=True,
            )
            attach_guest_document(target, self.coordinator)
        return source, target


class CarryOverItemsBuilderTest(_CarryDatesBase):
    def test_items_are_dated_ordered_and_complete(self):
        source, target = self._merge_with_dated_marks()
        with bypass_rls():
            summary = guest_merge.carry_over_map([target.pk])[target.pk]
        items = summary["items"]
        self.assertEqual(
            [item["date"] for item in items],
            [datetime.date(2025, 9, 21), datetime.date(2025, 9, 25), datetime.date(2025, 9, 28)],
        )
        self.assertEqual([item["status_short"] for item in items], ["i/e", "q/b", "q/b"])
        self.assertEqual([item["is_absent"] for item in items], [False, True, True])
        self.assertEqual(items[0]["score"], 7)
        self.assertIsNone(items[1]["score"])
        self.assertEqual(items[0]["kind"], LessonKind.SEMINAR)
        self.assertEqual(items[1]["kind"], LessonKind.LECTURE)
        self.assertEqual(items[0]["start_time"], datetime.time(9, 0))
        self.assertIsNone(items[1]["start_time"])
        self.assertEqual({item["group"] for item in items}, {"G2"})
        self.assertEqual({item["source_enrollment_id"] for item in items}, {str(source.pk)})
        self.assertNotIn("_order", items[0])
        # Sayğaclar əvvəlki kimi: 2 q/b × 2 saat — siyahı yalnız izahdır.
        self.assertEqual((summary["absence_count"], summary["absence_hours"], summary["marks"]), (2, 4, 3))

    def test_hot_path_does_not_build_items_and_counters_are_unchanged(self):
        _source, target = self._merge_with_dated_marks()
        with bypass_rls():
            hot = guest_merge.carry_over_map([target.pk], with_entry_score=False)[target.pk]
            target.refresh_from_db()
        self.assertNotIn("items", hot)
        self.assertEqual(hot["absence_hours"], 4)
        self.assertEqual(target.absence_hours, 4)
        self.assertEqual(guest_merge.carried_absence_hours(target), 4)

    def test_items_can_be_requested_explicitly_without_scores(self):
        _source, target = self._merge_with_dated_marks()
        with bypass_rls():
            summary = guest_merge.carry_over_map([target.pk], with_entry_score=False, with_items=True)[target.pk]
        self.assertEqual(len(summary["items"]), 3)
        self.assertNotIn("entry_score", summary)


class CarryOverTeacherGridTest(_CarryDatesBase):
    def test_chip_is_a_button_opening_the_dated_dialog(self):
        _source, target = self._merge_with_dated_marks()
        page = (
            self._client(self.coordinator)
            .get(reverse("registrar:journal_detail", args=[self.offering.id]))
            .content.decode()
        )
        dialog_id = f"jgsCarry-{target.pk}"
        self.assertIn(f'data-ems-overlay-open="{dialog_id}"', page)
        self.assertIn(f'id="{dialog_id}"', page)
        self.assertIn("js/ems_ui/overlay.js", page)
        self.assertIn("registrar/css/carry_over_marks.css", page)
        dialog = page[page.index(f'id="{dialog_id}"') :]
        for day in ("21.09.2025", "25.09.2025", "28.09.2025"):
            self.assertIn(day, dialog)
        self.assertLess(dialog.index("21.09.2025"), dialog.index("25.09.2025"))
        self.assertLess(dialog.index("25.09.2025"), dialog.index("28.09.2025"))
        self.assertIn("09:00–10:20", dialog)
        self.assertIn("7 bal", dialog)
        self.assertIn("Bu qeydlər tələbə əvvəlki jurnalda (G2) olarkən yazılıb", dialog)
        # Mövcud cəmlər çipdə qalır.
        self.assertIn("2 q/b", page)


@override_settings(UNIVERSITY_MODE=True)
class CarryOverStudentViewsTest(_CarryDatesBase):
    def _section(self, user, query):
        return self._client(user).get(reverse("accounts:profile") + query)

    def test_my_subjects_card_lists_the_dated_marks(self):
        self._merge_with_dated_marks()
        response = self._section(self.guest, "?section=my-subjects")
        self.assertEqual(response.status_code, 200)
        page = response.content.decode()
        self.assertIn("data-msx-carry", page)
        self.assertIn("25.09.2025", page)
        self.assertIn("28.09.2025", page)
        self.assertIn("Bu qeydlər siz əvvəlki jurnalda (G2) olarkən yazılıb", page)

    def test_student_journal_detail_lists_the_dated_marks(self):
        _source, target = self._merge_with_dated_marks()
        response = self._section(self.guest, f"?section=my-journal&subject={target.pk}")
        self.assertEqual(response.status_code, 200)
        page = response.content.decode()
        self.assertIn("data-sj-carry", page)
        panel = page[page.index("data-sj-carry") :]
        self.assertLess(panel.index("21.09.2025"), panel.index("25.09.2025"))
        self.assertIn("28.09.2025", panel)
        self.assertIn("7 bal", panel)

    def test_journal_cards_flag_the_carried_subject(self):
        self._merge_with_dated_marks()
        page = self._section(self.guest, "?section=my-journal").content.decode()
        self.assertIn("əvvəlki jurnal: 2 q/b", page)

    def test_other_student_never_sees_carried_marks(self):
        _source, target = self._merge_with_dated_marks()
        with bypass_rls():
            host_enrollment = Enrollment.objects.get(student=self.host, offering=self.offering)
        for query in (
            "?section=my-subjects",
            "?section=my-journal",
            f"?section=my-journal&subject={host_enrollment.pk}",
            # Başqasının qeydiyyatını URL-də versə də detal açılmır (IDOR yoxdur).
            f"?section=my-journal&subject={target.pk}",
        ):
            with self.subTest(query=query):
                page = self._section(self.host, query).content.decode()
                self.assertNotIn("data-msx-carry", page)
                self.assertNotIn("data-sj-carry", page)
                self.assertNotIn("25.09.2025", page)
