"""«Yekun imtahan nəticələri» — sürət və yüklənmə (sahib 2026-12-09: «açılış yavaşdır, nə baş verdiyi bilinmir»).

* Sorğu büdcəsi sətir sayından asılı deyil (kiçik və böyük dəst eyni sayda sorğu; isti keşdə ≤ 7).
* ``parts=table`` / ``parts=stats`` — brauzer ikisini paralel istəyir; defolt cavab köhnə formadadır.
* Sətir JSON-u tələbənin ``User`` id-sini daşıyır (``student_id`` — «Tələbənin yekun bal vərəqi» ``?student=``).
* Keş: data versiyası (bal yazısı köhnə dəsti rədd edir), köhnəlmiş dəst dərhal göstərilib arxa planda yenilənir
  (Excel isə həmişə təzə dəstdən), səhifə vərəqləmək dəsti yenidən süzüb sıralamır.
* İcazə dəyişməyib: tələbə / müəllim 403.
"""

from __future__ import annotations

import time
from unittest import mock

from django.core.cache import cache
from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from apps.accounts.models import ProfileRole
from apps.exams.services import final_results_warm
from apps.exams.tests._final_results_scale import build_scale
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.exams.views.exam_center import final_results as results_view
from apps.organizations.models import AcademicPeriod
from apps.registrar import final_results, final_results_cache, final_results_query, final_results_store
from apps.registrar.tests.test_analytics import User, _AnalyticsBase
from core.constants import AcademicPeriodType
from core.rls import bypass_rls

_LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "finres-perf"}}
URL = "exams:exam_center_results_data"
#: İsti keşdə uç sorğusu: sessiya, istifadəçi, RLS konteksti, üzvlük, dövrlər — sətirdən asılı deyil.
WARM_BUDGET = 7


def _count(client, **params):
    with CaptureQueriesContext(connection) as ctx:
        response = client.get(reverse(URL), params)
    assert response.status_code == 200, response.status_code
    return len(ctx.captured_queries), response.json()


class QueryBudgetTests(TestCase):
    """Sorğu sayı sətir sayı ilə böyümür (N+1 yoxdur) — 6 və 54 yazılış."""

    @classmethod
    def setUpTestData(cls):
        cls.small = build_scale("qbs", groups=1, students=3, subjects=2)
        cls.large = build_scale("qbl", groups=3, students=6, subjects=3)

    def setUp(self):
        cache.clear()
        final_results_cache.memo_clear()

    def _cold(self, fixture, **params):
        self.client.force_login(fixture[2])
        return _count(self.client, **params)

    def test_cold_query_count_does_not_grow_with_rows(self):
        small, small_payload = self._cold(self.small)
        large, large_payload = self._cold(self.large)
        self.assertEqual((small_payload["total"], large_payload["total"]), (6, 54))
        self.assertEqual(small, large)

    @override_settings(CACHES=_LOCMEM)
    def test_warm_query_count_is_small_and_constant(self):
        for fixture, rows in ((self.small, 6), (self.large, 54)):
            with self.subTest(rows=rows):
                cache.clear()
                final_results_cache.memo_clear()
                self.client.force_login(fixture[2])
                _count(self.client)  # soyuq — dəst qurulur
                for params in ({"parts": "table"}, {"parts": "stats"}, {"page": "1", "rows_only": "1"}):
                    queries, payload = _count(self.client, **params)
                    self.assertLessEqual(queries, WARM_BUDGET, params)
                self.assertEqual(payload["total"], rows)

    # Bal yazısından sonrakı sorğu yalnız toxunulan açılışı hesablayır — sorğu sayı semestrin ölçüsündən asılı deyil.
    @override_settings(CACHES=_LOCMEM)
    def test_request_after_a_score_write_patches_one_offering_with_constant_queries(self):
        counts = []
        for fixture in (self.small, self.large):
            cache.clear()
            final_results_cache.memo_clear()
            self.client.force_login(fixture[2])
            _queries, payload = _count(self.client)  # dəst qurulur
            org, period = fixture[0], fixture[1]
            offering = payload["rows"][0]["offering"]
            final_results_store.mark(final_results.cache_key(org.pk, period.pk), [offering])
            with mock.patch.object(final_results, "build_dataset", wraps=final_results.build_dataset) as build:
                queries, payload = _count(self.client, parts="table")
            self.assertEqual(build.call_args.kwargs["offering_ids"], [offering])
            self.assertFalse(payload["stale"])
            counts.append(queries)
        self.assertEqual(counts[0], counts[1])


class FinalResultsPartsTests(_AnalyticsBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.center = User.objects.create_user("efrp_center", "efrp_center@qku.edu.az", "pw")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")

    def setUp(self):
        cache.clear()
        final_results_cache.memo_clear()
        self.client.force_login(self.center)

    def _get(self, **params):
        response = self.client.get(reverse(URL), params)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_rows_carry_the_students_user_id_and_no_extra_personal_data(self):
        payload = self._get()
        by_username = {row["username"]: row for row in payload["rows"]}
        for student in self.students:
            self.assertEqual(by_username[student.username]["student_id"], str(student.pk))
        # Yeganə yeni açar ``student_id`` — başqa şəxsi məlumat (e-poçt, telefon və s.) əlavə olunmayıb.
        self.assertEqual(set(payload["rows"][0]) - _PREVIOUS_ROW_KEYS, {"student_id"})

    def test_parts_split_table_and_stats(self):
        table = self._get(parts="table")
        self.assertEqual(len(table["rows"]), 3)
        self.assertIn("options", table)
        self.assertEqual(table["group_sheets"], [])
        self.assertNotIn("summary", table)
        self.assertNotIn("top", table)
        self.assertFalse(table["stale"])
        stats = self._get(parts="stats")
        self.assertNotIn("rows", stats)
        self.assertNotIn("options", stats)
        self.assertEqual(stats["summary"]["passed"], 1)
        self.assertEqual(stats["top"][0]["username"], "an_student0")
        self.assertEqual(stats["total"], 3)
        full = self._get()
        for key in ("rows", "options", "summary", "top"):
            self.assertIn(key, full)

    def test_group_filter_lists_the_whole_group_sheet(self):
        payload = self._get(parts="table", group=str(self.group.pk))
        self.assertEqual(payload["group_sheets"], [{"offering": str(self.offering.pk), "subject": "Proqramlaşdırma"}])

    def test_permissions_unchanged_for_parts(self):
        for user in (self.students[0], self.teacher):
            self.client.force_login(user)
            for parts in ("table", "stats"):
                with self.subTest(user=user.username, parts=parts):
                    self.assertEqual(self.client.get(reverse(URL), {"parts": parts}).status_code, 403)


#: 2026-12-08 sətir açarları (``final_results_query.serialize``) — 2026-12-09-a qədər.
_PREVIOUS_ROW_KEYS = {
    "id", "offering", "name", "username", "fin", "group", "course", "subject", "kind", "kind_label", "entry",
    "exam", "appeal", "appeal_delta", "total", "letter", "status", "reason", "status_label", "resit",
    "entry_base", "main_exam", "con_entry", "con_exam", "concession", "resit_score", "resit_appeal",
    "resit_appeal_delta", "total_before",
    "con_resit",  # 25 % balına güzəşt (2026-12-24)
}  # fmt: skip


@override_settings(CACHES=_LOCMEM)
class FinalResultsCacheTests(_AnalyticsBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.center = User.objects.create_user("efrc_center", "efrc_center@qku.edu.az", "pw")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")

    def setUp(self):
        cache.clear()
        final_results_cache.memo_clear()
        self.client.force_login(self.center)
        self.key = final_results.cache_key(self.org.pk, self.period.pk)

    def _get(self, name=URL, **params):
        response = self.client.get(reverse(name), params)
        self.assertEqual(response.status_code, 200)
        return response

    def test_page_flip_reuses_cached_order(self):
        self._get(parts="table")
        with mock.patch.object(
            final_results_query, "ordered_indices", wraps=final_results_query.ordered_indices
        ) as ordered:
            self._get(page="1", rows_only="1")
            self._get(page="1", rows_only="1")
            ordered.assert_not_called()  # eyni filtr + sıra — keşdən
            self._get(page="1", rows_only="1", sort="total", dir="desc")
            ordered.assert_called_once()

    def test_score_write_invalidates_even_a_build_that_raced_it(self):
        self._get(parts="table")
        with self.captureOnCommitCallbacks(execute=True):
            final_results.invalidate(self.org.pk, self.period.pk)
        with mock.patch.object(final_results, "build_dataset", wraps=final_results.build_dataset) as build:
            self._get(parts="table")
            build.assert_called_once()
        # Qurulma zamanı yazı gəlib: köhnə versiya ilə yazılmış dəst qəbul olunmur.
        token, _stamp = final_results_cache.versions(self.key)
        stale = {**cache.get(self.key), "token": token}
        final_results_cache.store(self.key, stale, 600)
        final_results_cache.bump(self.key)
        with mock.patch.object(final_results, "build_dataset", wraps=final_results.build_dataset) as build:
            self._get(parts="stats")
            build.assert_called_once()

    def _age_cached_dataset(self):
        self._get(parts="table")
        data = dict(cache.get(self.key))
        data["built_at"] = time.time() - final_results.CACHE_TTL - 60
        final_results_cache.memo_clear()
        final_results_cache.store(self.key, data, final_results.STALE_TTL)

    def test_stale_dataset_is_shown_at_once_and_rebuilt_in_background(self):
        self._age_cached_dataset()
        with (
            mock.patch.object(final_results, "build_dataset") as build,
            mock.patch("apps.exams.tasks.rebuild_final_results.delay") as delay,
        ):
            payload = self._get(parts="table").json()
            self._get(parts="stats")
        build.assert_not_called()
        self.assertTrue(payload["stale"])
        self.assertEqual(len(payload["rows"]), 3)
        delay.assert_called_once_with(str(self.org.pk), str(self.period.pk))  # bir dəfə — ikinci sorğu növbədədir

    def test_background_rebuild_refreshes_the_dataset(self):
        self._age_cached_dataset()
        with bypass_rls():
            result = final_results_warm.rebuild_period(str(self.org.pk), str(self.period.pk))
        self.assertIn("built", result)
        self.assertFalse(self._get(parts="table").json()["stale"])

    def test_excel_export_never_waits_for_a_full_build(self):
        # 2026-12-09: Excel ekranın dəstindən (yazılar calanmış) — köhnəlmiş dəst arxa planda yenilənir.
        self._age_cached_dataset()
        with (
            mock.patch.object(final_results, "build_dataset", wraps=final_results.build_dataset) as build,
            mock.patch.object(results_view, "schedule_rebuild") as schedule,
        ):
            response = self._get("exams:exam_center_results_export")
        self.assertEqual(response.status_code, 200)
        build.assert_not_called()
        schedule.assert_called()


@override_settings(CACHES=_LOCMEM)
class YearUomgPendingTests(_AnalyticsBase):
    """Review 2026-12-09: illik ÜMG-də semestri hələ qurulmayıbsa reytinq bir semestrdən «illik» kimi göstərilmir —
    ``top_pending``, qurulma növbəyə verilir, natamam nəticə keşə yazılmır; hər iki semestr hazır olanda tam reytinq."""

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.center = User.objects.create_user("efry_center", "efry_center@qku.edu.az", "pw")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
            cls.spring = AcademicPeriod.objects.create(
                organization=cls.org,
                name="2024/2025 Yaz",
                period_type=AcademicPeriodType.SEMESTER,
                academic_year=cls.period.academic_year,
                start_date="2025-02-01",
                end_date="2025-06-30",
            )

    def setUp(self):
        cache.clear()
        final_results_cache.memo_clear()
        self.client.force_login(self.center)

    def _stats(self, uomg="year"):
        response = self.client.get(reverse(URL), {"parts": "stats", "uomg": uomg, "period": str(self.period.pk)})
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_missing_semester_gives_pending_ranking_not_a_one_semester_annual_one(self):
        self._stats(uomg="semester")  # seçilmiş semestr qurulur (kiçik — sorğuda)
        with (
            mock.patch.object(final_results_store, "_small", return_value=False),
            mock.patch.object(results_view, "schedule_rebuild") as schedule,
            mock.patch.object(final_results, "remember", wraps=final_results.remember) as remember,
        ):
            payload = self._stats()
            semester = self._stats(uomg="semester")
        self.assertTrue(payload["top_pending"])
        self.assertEqual(payload["top"], [])
        self.assertEqual(payload["summary"]["count"], 3)  # xülasə seçilmiş semestrdən — gözləmir
        schedule.assert_any_call(self.org, self.spring)
        stats_calls = [call for call in remember.call_args_list if call.args[0] == "stats"]
        self.assertEqual(len(stats_calls), 1, "only the complete (semester) result is cached")
        self.assertEqual(len(stats_calls[0].args[1]), 1)
        self.assertNotIn("top_pending", semester)  # semestr əhatəsi təsirlənmir
        self.assertTrue(semester["top"])

    def test_full_ranking_once_every_semester_is_built(self):
        with bypass_rls():
            spring = final_results.dataset(self.org, self.spring)
        payload = self._stats()
        self.assertNotIn("top_pending", payload)
        with bypass_rls():
            fall = final_results.dataset(self.org, self.period)
        expected = final_results_query.top_uomg([fall, spring], final_results_query.Filters())
        self.assertEqual(payload["top"], expected)
        self.assertTrue(payload["top"])
