"""QA 2026-12-19 (brauzerdə A–Z): müəllimin «Qeyd daxil etdiyiniz» sayı və passiv avto-doldurma tarixçəsi."""

from __future__ import annotations

from apps.registrar.journal_own_history import recorded_lessons

from .test_own_history_table_2026_11_26 import OwnHistoryTableTests


class RecordedLessonsSkipAutoPassiveTest(OwnHistoryTableTests):
    """Sistemin avtomatik passiv dərsi müəllimin «yazdığı» dərs sayılmır (11 real + 19 auto ≠ 30)."""

    def test_auto_passive_is_not_counted(self):
        offering = self.offering(instructor=self.teacher)
        real = self.lesson(offering, days_ago=2, kind="lecture", instructor=self.teacher)
        auto = self.lesson(
            offering, days_ago=3, kind="lecture", instructor=self.teacher, is_passive=True, auto_passive=True
        )
        manual_passive = self.lesson(
            offering, days_ago=4, kind="lecture", instructor=self.teacher, is_passive=True, created_by=self.teacher
        )
        ids = set(recorded_lessons(self.teacher).filter(offering=offering).values_list("pk", flat=True))
        self.assertEqual(ids, {real.pk, manual_passive.pk})
        self.assertNotIn(auto.pk, ids)


# Valideyn sinfin testləri burada təkrar işləməsin.
for _name in [name for name in vars(OwnHistoryTableTests) if name.startswith("test_")]:
    setattr(RecordedLessonsSkipAutoPassiveTest, _name, None)
