"""«Yekun nəticələr» arxa plan işləri (2026-12-09): ``ensure`` idempotentdir və kilidlidir, beat üst-üstə düşmür,
növbədəki təkrar iş təzə dəsti yenidən qurmur, beat cari + əvvəlki + illik ÜMG semestrlərini seçir."""

from __future__ import annotations

import datetime
import time
from types import SimpleNamespace
from unittest import mock

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from apps.exams.services import final_results_warm
from apps.registrar import final_results, final_results_cache

_LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "finres-warm2"}}


def _data(tag, built_at=None):
    return {
        "version": final_results.CACHE_VERSION,
        "tag": tag,
        "rows": [],
        "seconds": 0.1,
        "built_at": time.time() if built_at is None else built_at,
    }


@override_settings(CACHES=_LOCMEM)
class EnsureTests(SimpleTestCase):
    org = SimpleNamespace(pk="org-1", slug="o")
    period = SimpleNamespace(pk="period-1")

    def setUp(self):
        cache.clear()
        final_results_cache.memo_clear()
        self.key = final_results.cache_key(self.org.pk, self.period.pk)

    def test_second_run_is_a_no_op(self):
        with mock.patch.object(final_results, "build_dataset", side_effect=lambda *a, **k: _data("x")) as build:
            self.assertEqual(final_results.ensure(self.org, self.period), "built")
            self.assertEqual(final_results.ensure(self.org, self.period), "fresh")
        build.assert_called_once()

    def test_stale_dataset_is_rebuilt_once(self):
        with mock.patch.object(final_results, "build_dataset", side_effect=lambda *a, **k: _data("x")) as build:
            final_results.ensure(self.org, self.period)
            self.assertEqual(final_results.ensure(self.org, self.period, max_age=0), "built")
        self.assertEqual(build.call_count, 2)

    def test_running_build_elsewhere_is_not_duplicated(self):
        with mock.patch.object(final_results, "build_dataset", return_value=_data("old", built_at=1)):
            final_results.dataset(self.org, self.period, refresh=True)
        cache.add(f"{self.key}:lock", 1, 60)  # başqa işçi qurur
        with mock.patch.object(final_results, "build_dataset") as build:
            self.assertEqual(final_results.ensure(self.org, self.period), "busy")
        build.assert_not_called()

    def test_schedule_instead_of_inline_build(self):
        schedule = mock.Mock()
        with mock.patch.object(final_results, "build_dataset") as build:
            self.assertEqual(final_results.ensure(self.org, self.period, schedule=schedule), "queued")
        build.assert_not_called()
        schedule.assert_called_once_with(self.org, self.period)


@override_settings(CACHES=_LOCMEM)
class WarmLockTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def test_overlapping_beat_run_does_nothing(self):
        cache.add("finres:warm:recent", 1, 60)
        with mock.patch.object(final_results_warm.final_results, "ensure") as ensure:
            self.assertEqual(final_results_warm.warm_periods("recent"), ["skip: busy"])
        ensure.assert_not_called()

    def test_lock_released_after_run(self):
        manager = mock.Mock()
        manager.filter.return_value.order_by.return_value = []
        with mock.patch.object(
            final_results_warm.django_apps, "get_model", return_value=SimpleNamespace(objects=manager)
        ):
            self.assertEqual(final_results_warm.warm_periods("all"), [])
        self.assertIsNone(cache.get("finres:warm:all"))

    def test_nightly_queues_every_period(self):
        org = SimpleNamespace(slug="o", pk="org")
        periods = [SimpleNamespace(pk="a"), SimpleNamespace(pk="b")]
        manager = mock.Mock()
        manager.filter.return_value.order_by.return_value = [org]
        with (
            mock.patch.object(
                final_results_warm.django_apps, "get_model", return_value=SimpleNamespace(objects=manager)
            ),
            mock.patch.object(final_results_warm.final_results, "periods", return_value=periods),
            mock.patch.object(final_results_warm.final_results, "ensure", return_value="queued") as ensure,
        ):
            done = final_results_warm.warm_periods("all")
        self.assertEqual(done, ["o a: queued", "o b: queued"])
        for call in ensure.call_args_list:
            self.assertIs(call.kwargs["schedule"], final_results_warm.schedule_rebuild)
            self.assertEqual(call.kwargs["max_age"], final_results_warm.NIGHTLY_MAX_AGE)

    def test_queued_rebuild_skips_a_fresh_dataset(self):
        org, period = SimpleNamespace(pk="org-2", slug="o"), SimpleNamespace(pk="period-2")

        def get_model(app, name):
            return SimpleNamespace(
                DoesNotExist=LookupError,
                objects=SimpleNamespace(get=lambda **kw: org if name == "Organization" else period),
            )

        with (
            mock.patch.object(final_results_warm.django_apps, "get_model", side_effect=get_model),
            mock.patch.object(final_results_warm, "online_kinds", return_value=dict),
            mock.patch.object(final_results, "build_dataset", side_effect=lambda *a, **k: _data("x")) as build,
        ):
            first = final_results_warm.rebuild_period("org-2", "period-2")
            second = final_results_warm.rebuild_period("org-2", "period-2")
        self.assertTrue(first.endswith("built"), first)
        self.assertTrue(second.endswith("fresh"), second)
        build.assert_called_once()


class RecentPeriodsTests(SimpleTestCase):
    def test_current_previous_and_same_year(self):
        def period(pk, year, start):
            return SimpleNamespace(pk=pk, academic_year=year, start_date=datetime.date.fromisoformat(start))

        spring = period("spring", "2025/2026", "2026-02-10")
        autumn = period("autumn", "2025/2026", "2025-09-15")
        old = period("old", "2024/2025", "2025-02-10")
        items = [spring, autumn, old]
        for current, expected in ((spring, ["spring", "autumn"]), (autumn, ["autumn", "old", "spring"])):
            with mock.patch.object(final_results_warm.final_results, "resolve_period", return_value=(current, items)):
                picked = final_results_warm.recent_periods(SimpleNamespace())
            self.assertEqual([p.pk for p in picked], expected)
