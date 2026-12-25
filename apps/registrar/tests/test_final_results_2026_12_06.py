"""«Yekun imtahan nəticələri» semestr dəsti + süzgəc / sıralama / ÜMG (sahib 2026-12-06).

Fikstura ``_AnalyticsBase``-dəndir (bir fənn, üç tələbə):

* an_student0 — giriş 40 + imtahan 45 + bonus 5 = 90 → keçdi;
* an_student1 — giriş 10 + imtahan 20 = 30 → kəsildi;
* an_student2 — imtahan yoxdur → nəticə yoxdur.

Burada an_student0-a apellyasiya tarixçəsi də yazılır: ilkin 40 → apellyasiya 45.
"""

from __future__ import annotations

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from apps.registrar import final_results
from apps.registrar import final_results_query as query
from apps.registrar import finals
from apps.registrar.exam_score_entry import record_appeal_score_change
from apps.registrar.models import ExamScoreEntry
from apps.registrar.tests.test_analytics import _AnalyticsBase
from core.rls import bypass_rls


class FinalResultsDatasetTests(_AnalyticsBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        enrollment = cls.enrollments["an_student0"]
        with bypass_rls():
            ExamScoreEntry.objects.create(
                organization=cls.org,
                enrollment=enrollment,
                kind="initial",
                new_score=40,
                entered_by=cls.teacher,
                entered_by_name="Müəllim",
            )
            record_appeal_score_change(
                enrollment=enrollment, old_score=40, new_score=45, by_user=cls.teacher, appeal_id=7
            )

    def setUp(self):
        cache.clear()
        with bypass_rls():
            self.data = final_results.build_dataset(self.org, self.period)

    def _by_user(self, rows=None):
        out = {}
        for item in query.serialize(self.data, rows if rows is not None else self.data["rows"]):
            out[item["username"]] = item
        return out

    def test_rows_carry_entry_exam_total_letter_status(self):
        rows = self._by_user()
        self.assertEqual(set(rows), {"an_student0", "an_student1", "an_student2"})
        passed = rows["an_student0"]
        self.assertEqual(passed["entry"], 40)
        self.assertEqual(passed["total"], 90)
        self.assertEqual(passed["letter"], finals.score_to_letter(90, self.org)[0])
        self.assertEqual(passed["status"], "passed")
        self.assertEqual(passed["group"], "KE-101")
        failed = rows["an_student1"]
        self.assertEqual(failed["status"], "failed")
        self.assertEqual(failed["letter"], finals.score_to_letter(30, self.org)[0])
        self.assertIn("Kəsildi", failed["status_label"])
        none = rows["an_student2"]
        self.assertEqual(none["status"], "none")
        self.assertIsNone(none["total"])
        self.assertEqual(none["letter"], "")

    def test_appeal_shows_score_before_and_after(self):
        passed = self._by_user()["an_student0"]
        self.assertEqual(passed["exam"], 40)
        self.assertEqual(passed["appeal"], 45)
        self.assertEqual(passed["appeal_delta"], 5)
        self.assertIsNone(self._by_user()["an_student1"]["appeal"])

    def test_status_filters(self):
        def users(**params):
            flt = query.Filters.from_params(params)
            return set(self._by_user(query.filter_rows(self.data, flt)))

        self.assertEqual(users(status="failed"), {"an_student1"})
        self.assertEqual(users(status="passed"), {"an_student0"})
        self.assertEqual(users(status="none"), {"an_student2"})
        self.assertEqual(users(status="appeal"), {"an_student0"})
        self.assertEqual(users(group=str(self.group.pk)), {"an_student0", "an_student1", "an_student2"})
        self.assertEqual(users(group="00000000-0000-0000-0000-000000000000"), set())
        self.assertEqual(users(subject=str(self.subject.pk)), {"an_student0", "an_student1", "an_student2"})
        # Naməlum dəyər süzgəci boşaltmır — nəzərə alınmır.
        self.assertEqual(len(users(status="__nope__")), 3)

    def test_search_matches_username(self):
        flt = query.Filters.from_params({"q": "an_student1"})
        self.assertEqual(set(self._by_user(query.filter_rows(self.data, flt))), {"an_student1"})

    def test_sort_by_total_desc(self):
        flt = query.Filters.from_params({"sort": "total", "dir": "desc"})
        rows = query.serialize(self.data, query.sort_rows(self.data, query.filter_rows(self.data, flt), flt))
        self.assertEqual(rows[0]["username"], "an_student0")
        self.assertEqual(rows[1]["username"], "an_student1")

    def test_summary_counts(self):
        summary = query.summary(self.data["rows"])
        self.assertEqual(summary["count"], 3)
        self.assertEqual(summary["passed"], 1)
        self.assertEqual(summary["failed"], 1)
        self.assertEqual(summary["none"], 1)
        self.assertEqual(summary["appeal"], 1)
        self.assertEqual(summary["graded"], 2)
        self.assertEqual(summary["pass_rate"], 50)
        self.assertEqual(sum(item["count"] for item in summary["letters"]), 2)

    def test_top_uomg_ranks_by_weighted_total(self):
        top = query.top_uomg([self.data], query.Filters())
        self.assertEqual([item["username"] for item in top], ["an_student0", "an_student1"])
        self.assertEqual(top[0]["uomg"], 90)
        self.assertEqual(top[1]["fails"], 1)
        # Fənn / status süzgəci tələbə ortalamasını dəyişmir.
        self.assertEqual(query.top_uomg([self.data], query.Filters(status="failed")), top)

    def test_uomg_scores_use_the_same_numbers_as_the_ranking(self):
        """«Yeni il yolkası» ortalamanı buradan götürür — reytinqlə eyni toplayıcı, ayrıca düstur yoxdur."""
        top = query.top_uomg([self.data], query.Filters())
        scores = query.uomg_scores([self.data])
        by_name = {self.data["students"][student_id][1]: value for student_id, value in scores.items()}
        self.assertEqual(by_name, {item["username"]: (item["uomg"], item["credits"]) for item in top})
        self.assertEqual(query.uomg_scores([]), {})

    def test_options_cascade(self):
        opts = query.options(self.data, query.Filters())
        self.assertIn({"id": str(self.group.pk), "text": "KE-101"}, opts["group"])
        self.assertTrue(any(item["id"] == str(self.subject.pk) for item in opts["subject"]))
        self.assertTrue(any(item["id"] == str(self.faculty.pk) for item in opts["faculty"]))

    @override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
    def test_dataset_is_cached_until_refresh(self):
        cache.clear()
        with bypass_rls():
            first = final_results.dataset(self.org, self.period)
            again = final_results.dataset(self.org, self.period)
            fresh = final_results.dataset(self.org, self.period, refresh=True)
        self.assertEqual(first["built_at"], again["built_at"])
        self.assertGreaterEqual(fresh["built_at"], first["built_at"])
        self.assertEqual(len(fresh["rows"]), 3)

    def test_resolve_period_defaults_to_current(self):
        with bypass_rls():
            period, items = final_results.resolve_period(self.org)
            chosen, _ = final_results.resolve_period(self.org, period_id=str(self.period.pk))
        self.assertEqual(period, self.period)
        self.assertEqual(chosen, self.period)
        self.assertIn(self.period, items)


def _synthetic(rows):
    """Minimal dataset: one group, one offering; rows given as partial dicts."""
    defaults = dict(
        offering="o1",
        entry=0,
        exam=None,
        exam_before=None,
        appeal=None,
        total=None,
        letter="",
        status="none",
        reason="",
        credit=5,
        uomg=False,
        resit=False,
        kind="",
        points=0,
        # 2026-12-08: güzəşt + 25 % sahələri (``ROW_FIELDS``-ə əlavə olunub).
        con_entry=None,
        con_exam=None,
        resit_score=None,
        resit_appeal=None,
        total_before=None,
    )
    data = {
        "rows": [],
        "students": {},
        "groups": {"g1": ("G-1", 1, "", "")},
        "offerings": {"o1": ("s1", "Fənn", "g1", (), "")},
        "units": {},
    }
    for index, partial in enumerate(rows):
        values = {**defaults, "id": f"e{index}", "student": partial.get("student", f"u{index}"), **partial}
        data["rows"].append(tuple(values.get(name) for name in final_results.ROW_FIELDS))
        data["students"].setdefault(values["student"], (values["student"], values["student"], "", "full_time"))
    return data


class FinalResultsReviewCasesTests(SimpleTestCase):
    def test_barred_subject_counts_in_uomg_with_entry_score(self):
        rows = [dict(student="s", total=90, points=90, letter="A", status="passed", uomg=True) for _ in range(3)] + [
            dict(student="s", total=None, points=15, letter="F", status="failed", reason="qb", uomg=True)
        ]
        top = query.top_uomg([_synthetic(rows)], query.Filters())
        self.assertEqual(top[0]["uomg"], 71.25)
        self.assertEqual(top[0]["fails"], 1)

    def test_letter_shares_never_exceed_hundred_percent(self):
        rows = [dict(total=95, letter="A", status="passed")] * 2 + [dict(letter="F", status="failed", reason="qb")] * 2
        summary = query.summary(_synthetic(rows)["rows"])
        shares = {item["letter"]: item["pct"] for item in summary["letters"]}
        self.assertEqual((shares["A"], shares["F"]), (50, 50))

    def test_resit_after_appeal_shows_effective_exam(self):
        data = _synthetic([dict(exam=30, exam_before=10, appeal=15, total=50, resit=True, status="failed")])
        item = query.serialize(data, data["rows"])[0]
        self.assertEqual((item["exam"], item["appeal"], item["appeal_delta"]), (30, 15, 5))

    def test_course_label_is_one_translatable_string(self):
        self.assertEqual(query.course_label(3), "3-cü kurs")
