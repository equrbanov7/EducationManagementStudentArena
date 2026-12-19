"""İmtahan balı ekranı — QA 2026-12-19 (agent E): bərabər apellyasiya «yazılmadı» deyil; rədd olunan sətirdə UUID yox, ad."""

from __future__ import annotations

from django.test import TestCase, override_settings

from apps.registrar import exam_score_verify
from apps.registrar.exam_score_labels import inactive_label
from apps.registrar.models import Enrollment
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

from . import test_exam_score_save_verify_2026_12_12 as verify_tests


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class EqualAppealIsNotLostTest(verify_tests.SaveVerifyTests):
    # Baza sinfin testləri burada təkrar işləməsin.
    test_all_saved_shows_no_warning = None
    test_silently_lost_row_is_listed_after_reload = None
    test_rule_refused_row_is_not_listed_but_marked_refused = None
    test_unsaved_rows_compares_only_changed_rows = None
    test_appeal_cell_is_compared_with_the_appeal_ledger = None
    test_session_result_is_one_shot_per_offering = None

    def test_appeal_equal_to_current_score_is_not_reported_as_unsaved(self):
        self.post({self.x: ("30", "")})
        same = {"enrollment_id": str(self.x.pk), "score": "30", "orig": "", "appeal_cell": True}
        higher = {"enrollment_id": str(self.x.pk), "score": "40", "orig": "", "appeal_cell": True}
        with bypass_rls():
            self.assertEqual(
                exam_score_verify.unsaved_rows(offering=self.offering, assessment="final", rows=[same]), []
            )
            lost = exam_score_verify.unsaved_rows(offering=self.offering, assessment="final", rows=[higher])
        self.assertEqual([item["id"] for item in lost], [str(self.x.pk)])


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class InactiveLabelTest(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("ilb")
        cls.x = cls.enrollments[0]

    def test_name_even_when_enrollment_is_no_longer_active(self):
        with bypass_rls():
            Enrollment.objects.filter(pk=self.x.pk).update(status="dropped")
            label = inactive_label(str(self.x.pk), self.offering)
        expected = self.x.student.get_full_name() or self.x.student.username
        self.assertEqual(label, expected)
        self.assertNotIn(str(self.x.pk), label)

    def test_garbage_key_gives_generic_text(self):
        with bypass_rls():
            self.assertEqual(inactive_label("not-a-uuid"), "Siyahıda olmayan tələbə")
            self.assertEqual(inactive_label("00000000-0000-0000-0000-000000000000"), "Siyahıda olmayan tələbə")


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class RefusedRowsStayVisibleTest(verify_tests.SaveVerifyTests):
    test_all_saved_shows_no_warning = None
    test_silently_lost_row_is_listed_after_reload = None
    test_rule_refused_row_is_not_listed_but_marked_refused = None
    test_unsaved_rows_compares_only_changed_rows = None
    test_appeal_cell_is_compared_with_the_appeal_ledger = None
    test_session_result_is_one_shot_per_offering = None

    def test_refused_value_and_reason_are_listed_persistently(self):
        self.post({self.x: ("35", "")})
        # Köhnə səhifə: X açılanda boş idi, indi 35-dir — 30 rədd olunur; əvvəl yalnız 3 s-lik toast idi.
        response, _ = self.post({self.x: ("30", ""), self.y: ("20", "")})
        body = response.content.decode()
        self.assertIn("data-ese-refused", body)
        block = body.split("data-ese-refused", 1)[1].split("</ul>", 1)[0]
        name = self.x.student.get_full_name() or self.x.student.username
        self.assertIn(name, block)
        self.assertIn(">30<", block)
        self.assertIn("səhifəni yeniləyin", block)
        self.assertNotIn(str(self.x.pk), block)
