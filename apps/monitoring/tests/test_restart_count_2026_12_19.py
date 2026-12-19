"""2026-12-19 (K): «Son 24 saatda xidmətlər 40 dəfə yenidən başlayıb» — 37-si 12-18 23:27 UTC planlı host
reboot-u idi (konteynerlər yerində start olur), 3-ü Prometheus-un OOM restartları.

* restart sayı host boot-u ilə gələn startları çıxır (queries.container_restarts_promql);
* PromQL davranışı promtool ilə ``tests/prometheus/alert-noise.yml``-də yoxlanılır — oradakı ifadə buradakı
  Python sətri ilə EYNİ olmalıdır, yoxsa test real sorğunu deyil, köhnə surətini yoxlayar;
* ContainerRestartLoop alerti ``changes()`` sayır (``increase()`` vaxt damğasında tək restartda yanırdı).
"""

import time
from pathlib import Path
from unittest import mock

from django.test import SimpleTestCase

import yaml

from apps.monitoring import queries, summary_metrics

ROOT = Path(__file__).resolve().parents[3]
PROMTOOL_TESTS = ROOT / "tests" / "prometheus" / "alert-noise.yml"
ALERT_RULES = ROOT / "docker" / "prometheus" / "alerts.yml"


def _promtool_exprs() -> set[str]:
    data = yaml.safe_load(PROMTOOL_TESTS.read_text(encoding="utf-8"))
    return {case["expr"].strip() for test in data["tests"] for case in test.get("promql_expr_test", [])}


class RestartCountPromqlTests(SimpleTestCase):
    def test_summary_and_container_tab_queries_are_the_promtool_tested_ones(self):
        exprs = _promtool_exprs()
        self.assertIn(queries.container_restarts_promql(queries.CONTAINER_RE), exprs)
        self.assertIn(queries.container_restarts_promql(queries.CONTAINER_RE, by_name=True), exprs)

    def test_restart_query_ignores_host_boot_and_falls_back_without_node_exporter(self):
        promql = queries.container_restarts_promql(queries.CONTAINER_RE)
        self.assertIn("node_boot_time_seconds @ end()", promql)
        self.assertIn(f"> {queries.BOOT_GRACE_SECONDS})", promql)
        self.assertIn(" or sum(changes(container_start_time_seconds", promql)

    def test_summary_uses_boot_aware_restart_query_in_slow_cache(self):
        restarts = summary_metrics.SCALAR_QUERIES["restarts_24h"]
        self.assertTrue(restarts.startswith(f"({queries.container_restarts_promql(queries.CONTAINER_RE)})"))
        self.assertTrue(restarts.endswith(" or vector(0)"))
        self.assertIn("restarts_24h", summary_metrics.SLOW_SCALARS)
        self.assertIn("oom_24h", summary_metrics.SLOW_SCALARS)
        self.assertNotIn("cpu_percent", summary_metrics.SLOW_SCALARS)

    @mock.patch("apps.monitoring.queries.PrometheusClient")
    def test_container_tab_reports_boot_aware_restarts_per_container(self, client_class):
        now = time.time()
        client = client_class.return_value

        def _query(promql):
            if promql.startswith("container_last_seen"):
                return [{"metric": {"name": "emsarena-prometheus", "image": "prom"}, "value": [now, str(now)]}]
            if "changes(" in promql:
                return [{"metric": {"name": "emsarena-prometheus"}, "value": [now, "3"]}]
            return []

        client.query.side_effect = _query

        rows = queries.containers_section(page=1, page_size=10)["data"]["containers"]

        restart_queries = [call.args[0] for call in client.query.call_args_list if "changes(" in call.args[0]]
        self.assertEqual(len(restart_queries), 1)
        self.assertIn("sum by (name) (changes(", restart_queries[0])
        self.assertIn("node_boot_time_seconds @ end()", restart_queries[0])
        self.assertEqual(rows[0]["restarts_24h"], 3)


class RestartLoopAlertTests(SimpleTestCase):
    def test_restart_loop_counts_starts_not_seconds(self):
        groups = yaml.safe_load(ALERT_RULES.read_text(encoding="utf-8"))["groups"]
        rule = next(r for g in groups for r in g["rules"] if r.get("alert") == "ContainerRestartLoop")
        expr = " ".join(rule["expr"].split())
        self.assertIn("changes(container_start_time_seconds", expr)
        self.assertNotIn("increase(container_start_time_seconds", expr)
        self.assertTrue(expr.endswith(">= 3"))
