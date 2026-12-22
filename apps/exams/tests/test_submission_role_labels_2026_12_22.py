"""Sual göndərişinin zaman xətti: ``actor_role`` xam açarı AZ etiketlə göstərilir (2026-12-22)."""

from __future__ import annotations

from types import SimpleNamespace

from django.test import SimpleTestCase

from apps.exams.views.teacher.submission_page_ui import timeline


def _event(role):
    return SimpleNamespace(
        actor_label="Ad Soyad",
        actor_role=role,
        created_at=None,
        action="custom",
        reason="",
        get_action_display=lambda: "Hadisə",
    )


class SubmissionTimelineRoleLabelTests(SimpleTestCase):
    def test_raw_actor_roles_are_translated(self):
        cases = {
            "exam_center": "Ad Soyad · İmtahan mərkəzi",
            "chair_head": "Ad Soyad · Kafedra müdiri",
            "dean": "Ad Soyad · Dekan",
            "teacher": "Ad Soyad · Müəllim",
            "": "Ad Soyad",
            "unknown_role_key": "Ad Soyad",
        }
        for role, expected in cases.items():
            with self.subTest(role=role):
                self.assertEqual(timeline([_event(role)])[0]["who"], expected)
