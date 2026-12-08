"""«Yekun imtahan nəticələri» keşi: dogpile kilidi, cari semestr isitməsi, beat / növbə qeydiyyatı (2026-12-06)."""

from __future__ import annotations

import time
from types import SimpleNamespace
from unittest import mock

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings

from apps.exams.services import final_results_warm
from apps.registrar import final_results, final_results_cache

_LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "finres-warm"}}


def _data(tag):
    return {"version": final_results.CACHE_VERSION, "tag": tag, "rows": [], "seconds": 0.1, "built_at": time.time()}


@override_settings(CACHES=_LOCMEM)
class DatasetLockTests(SimpleTestCase):
    org = SimpleNamespace(pk="org-1")
    period = SimpleNamespace(pk="period-1")

    def setUp(self):
        cache.clear()
        final_results_cache.memo_clear()
        self.key = final_results.cache_key(self.org.pk, self.period.pk)

    def test_waits_for_parallel_builder_instead_of_building_again(self):
        cache.add(f"{self.key}:lock", 1, 60)  # başqa proses qurur

        def other_process_finishes(_seconds):
            # Digər proses də cari data versiyası ilə yazır (2026-12-09: versiyasız / köhnə versiyalı dəst rədd olunur).
            token, _stamp = final_results_cache.versions(self.key)
            final_results_cache.store(self.key, {**_data("other"), "token": token}, 60)

        with (
            mock.patch.object(final_results, "build_dataset") as build,
            mock.patch.object(final_results.time, "sleep", side_effect=other_process_finishes),
        ):
            data = final_results.dataset(self.org, self.period)
        build.assert_not_called()
        self.assertEqual(data["tag"], "other")

    def test_builds_itself_when_wait_times_out(self):
        cache.add(f"{self.key}:lock", 1, 60)
        with (
            mock.patch.object(final_results, "BUILD_WAIT_SECONDS", 0),
            mock.patch.object(final_results, "build_dataset", return_value=_data("mine")) as build,
        ):
            data = final_results.dataset(self.org, self.period)
        build.assert_called_once()
        self.assertEqual(data["tag"], "mine")
        self.assertIsNone(cache.get(f"{self.key}:lock"))

    def test_lock_released_even_when_build_fails(self):
        with mock.patch.object(final_results, "build_dataset", side_effect=RuntimeError("boom")):
            with self.assertRaises(RuntimeError):
                final_results.dataset(self.org, self.period)
        self.assertIsNone(cache.get(f"{self.key}:lock"))

    def test_refresh_rebuilds_over_cached_value(self):
        cache.set(self.key, _data("old"), 60)
        with mock.patch.object(final_results, "build_dataset", return_value=_data("new")):
            self.assertEqual(final_results.dataset(self.org, self.period, refresh=True)["tag"], "new")
        self.assertEqual(final_results.dataset(self.org, self.period)["tag"], "new")


class WarmCurrentPeriodsTests(SimpleTestCase):
    def test_refreshes_each_active_org_and_survives_one_failure(self):
        orgs = [SimpleNamespace(slug="a", pk=1), SimpleNamespace(slug="b", pk=2), SimpleNamespace(slug="c", pk=3)]
        periods = {1: SimpleNamespace(pk="p1"), 2: None, 3: SimpleNamespace(pk="p3")}
        manager = mock.Mock()
        manager.filter.return_value.order_by.return_value = orgs
        model = SimpleNamespace(objects=manager)

        def resolve(org):
            return periods[org.pk], []

        def build(org, period, *, online_kinds, refresh):
            self.assertTrue(refresh)
            self.assertTrue(callable(online_kinds))
            if org.slug == "a":
                raise RuntimeError("boom")
            return {"rows": [1, 2], "seconds": 1.5}

        with (
            mock.patch.object(final_results_warm.django_apps, "get_model", return_value=model),
            mock.patch.object(final_results_warm.final_results, "resolve_period", side_effect=resolve),
            mock.patch.object(final_results_warm.final_results, "dataset", side_effect=build) as dataset,
        ):
            done = final_results_warm.warm_current_periods()
        self.assertEqual(dataset.call_count, 2)  # "b" — dövr yoxdur
        self.assertEqual(done, ["c: 2 sətir, 1.5 san"])


class WarmScheduleTests(SimpleTestCase):
    def test_beat_entry_and_heavy_queue(self):
        # Test settings beat cədvəlini daşımır — prod/base cədvəli birbaşa yoxlanır.
        from config.settings import base

        entries = [e for e in base.CELERY_BEAT_SCHEDULE.values() if e["task"] == "exams.warm_final_results"]
        self.assertEqual(len(entries), 1)
        self.assertEqual(base.CELERY_TASK_ROUTES["exams.warm_final_results"], {"queue": "heavy"})

    def test_task_is_registered(self):
        import apps.exams.tasks  # noqa: F401
        from config.celery import app

        self.assertIn("exams.warm_final_results", app.tasks)
