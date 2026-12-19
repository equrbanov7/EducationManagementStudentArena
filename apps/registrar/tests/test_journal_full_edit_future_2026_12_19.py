"""«Data bərpası»: gələcək tarixli yeni dərs üçün səbəb soruşulmur (QA 2026-12-19 D/B4) — onsuz da rədd olunur."""

from __future__ import annotations

import datetime as dt
from unittest import mock

from django.test import SimpleTestCase
from django.utils import timezone

from apps.registrar import gradebook, journal_edit_windows, journal_full_edit


class FutureLessonNeedsNoReasonTests(SimpleTestCase):
    def test_future_date_does_not_ask_for_reason(self):
        tomorrow = timezone.localdate() + dt.timedelta(days=1)
        with (
            mock.patch.object(gradebook, "journal_is_locked", return_value=False),
            mock.patch.object(journal_edit_windows, "lesson_date_error", return_value="xəta"),
        ):
            self.assertFalse(journal_full_edit.lesson_needs_bypass(object(), tomorrow.isoformat()))
            old = timezone.localdate() - dt.timedelta(days=40)
            self.assertTrue(journal_full_edit.lesson_needs_bypass(object(), old.isoformat()))
