"""EXAMS-02 (təhlükəsizlik auditi 2026-12-12, sahib təsdiqi): oflayn təhvil pəncərəsi 15 → 5 dəq. və iz.

``offline_flush=1`` bayrağı brauzerdən gəlir — server kəsilmənin sübutunu görmür. Ona görə pəncərə qısaldı və hər
gecikmiş qəbul (açıq cəhd də) audit sətri yazır; «Dəyişikliklərə nəzarət» onları göstərir.
"""

from django.conf import settings
from django.test import SimpleTestCase, override_settings

from apps.exams.services import offline_late_flush as service
from apps.exams.tests.test_offline_late_flush import LOCMEM, _Base


class DefaultWindowTest(SimpleTestCase):
    def test_default_window_is_five_minutes(self):
        self.assertEqual(settings.EXAM_OFFLINE_SYNC_WINDOW_SECONDS, 300)
        from pathlib import Path

        compose = (Path(settings.BASE_DIR) / "docker-compose.prod.yml").read_text(encoding="utf-8")
        self.assertIn("EXAM_OFFLINE_SYNC_WINDOW_SECONDS: ${EXAM_OFFLINE_SYNC_WINDOW_SECONDS:-300}", compose)


@override_settings(CACHES=LOCMEM, EXAM_OFFLINE_SYNC_WINDOW_SECONDS=300, EXAM_SUBMIT_GRACE_SECONDS=15)
class FiveMinuteWindowTest(_Base):
    def test_open_attempt_three_minutes_late_is_accepted_and_traced(self):
        self.backdate(minutes_past_deadline=3)
        data = self.post(**{str(self.q1.id): "oflayn"}).json()
        self.assertTrue(data["offline_synced"])
        self.assertEqual(self.text(self.q1), "oflayn")
        row = self.audit_rows(service.AUDIT_LATE_OPEN).get()
        self.assertGreaterEqual(row.new_values["late_seconds"], 170)
        self.assertEqual(row.new_values["meta"]["offline_reason"], "time_up")
        self.assertEqual(row.user_id, self.student.pk)

    def test_seven_minutes_late_is_refused_now(self):
        self.backdate(minutes_past_deadline=7)
        self.assert_refused(self.post(**{str(self.q1.id): "gec"}), service.REFUSED_WINDOW_PASSED)
        self.assertEqual(self.text(self.q1), "")
        self.assertFalse(self.audit_rows(service.AUDIT_LATE_OPEN).exists())

    def test_on_time_finish_with_flag_writes_no_late_row(self):
        self.post(reason="finish", **{str(self.q1.id): "vaxtında"})
        self.assertFalse(self.audit_rows(service.AUDIT_LATE_OPEN).exists())
