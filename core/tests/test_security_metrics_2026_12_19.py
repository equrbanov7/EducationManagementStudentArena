"""Təhlükəsizlik sayğacları mövcud çağırış yerlərində — sərtləşdirmə 2026-12-19.

``ems_hardening_events_total{event=...}``: uğursuz kabinet girişi, 429 blok, PLAT-05 e-poçt kodu səhvi.
Label-də yalnız sabit hadisə adı olur (IP/istifadəçi yox).
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import Client, RequestFactory, override_settings
from django.urls import reverse

import pytest

from core.metrics import REGISTRY
from core.security_metrics import record_security_event

LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "sec-metrics-1219"}}


def _metric(event):
    return REGISTRY.get_sample_value("ems_hardening_events_total", {"event": event}) or 0.0


def test_unknown_event_name_goes_to_other_label():
    before = _metric("other")
    record_security_event("alice@10.0.0.1")
    assert _metric("other") == before + 1
    assert REGISTRY.get_sample_value("ems_hardening_events_total", {"event": "alice@10.0.0.1"}) is None


@pytest.mark.django_db
@override_settings(CACHES=LOCMEM, LOGIN_RATE_LIMIT="2/5m", LOGIN_IP_RATE_LIMIT="10/5m")
def test_failed_login_and_lockout_are_counted_once_each():
    cache.clear()
    get_user_model().objects.create_user("metricuser", "metricuser@example.com", "StrongPass123!")
    client = Client()
    url = reverse("accounts:staff_login")
    client.get(url)  # cihaz kukisi
    failed, locked = _metric("login_failed"), _metric("login_locked")

    first = client.post(url, {"username": "metricuser", "password": "wrong-pass"})
    assert first.status_code == 200
    assert (_metric("login_failed"), _metric("login_locked")) == (failed + 1, locked)

    client.post(url, {"username": "metricuser", "password": "wrong-pass"})
    blocked = client.post(url, {"username": "metricuser", "password": "wrong-pass"})
    assert blocked.status_code == 429
    assert (_metric("login_failed"), _metric("login_locked")) == (failed + 2, locked + 1)
    cache.clear()


@pytest.mark.django_db
@override_settings(CACHES=LOCMEM)
def test_successful_login_counts_nothing():
    cache.clear()
    get_user_model().objects.create_user("okuser", "okuser@example.com", "StrongPass123!")
    client = Client()
    url = reverse("accounts:staff_login")
    client.get(url)
    failed, locked = _metric("login_failed"), _metric("login_locked")
    client.post(url, {"username": "okuser", "password": "StrongPass123!"})
    assert (_metric("login_failed"), _metric("login_locked")) == (failed, locked)
    cache.clear()


def test_privileged_otp_wrong_code_is_counted():
    from apps.accounts.views.auth import privileged_otp as view

    request = RequestFactory().post("/", {"action": "verify", "code": "000000"})
    user = SimpleNamespace(email="rim@example.com", pk=1)
    before = _metric("privileged_otp_failed")
    with (
        mock.patch.object(view, "verify_email_otp", return_value=SimpleNamespace(success=False)),
        mock.patch.object(view, "_audit"),
        mock.patch.object(view, "otp_failure_message", return_value="x"),
        mock.patch.object(view.messages, "error"),
    ):
        assert view._verify(request, user) is None
    assert _metric("privileged_otp_failed") == before + 1


def test_privileged_otp_right_code_is_not_counted():
    from apps.accounts.views.auth import privileged_otp as view

    request = RequestFactory().post("/", {"action": "verify", "code": "123456"})
    request.session = {}
    user = SimpleNamespace(email="rim@example.com", pk=1)
    before = _metric("privileged_otp_failed")
    with (
        mock.patch.object(view, "verify_email_otp", return_value=SimpleNamespace(success=True)),
        mock.patch.object(view, "_audit"),
        mock.patch.object(view.policy, "mark_verified"),
    ):
        view._verify(request, user)
    assert _metric("privileged_otp_failed") == before


def test_import_does_not_require_multiproc_dir():
    """Regressiya 2026-12-19: deploy preflight-ı PROMETHEUS_MULTIPROC_DIR qovluğu OLMADAN modelləri import edir."""
    import os
    import subprocess
    import sys
    from pathlib import Path

    env = {
        **os.environ,
        "PROMETHEUS_MULTIPROC_DIR": "/nonexistent-ems-multiproc",
        "DJANGO_SETTINGS_MODULE": "config.settings.test",
    }
    code = (
        "import sys, core.security_metrics, core.upload_av, core.upload_security;"
        "assert 'core.metrics' not in sys.modules, 'core.metrics import zəncirindədir';"
        "core.security_metrics.record_security_event('totp_failed')"
    )
    root = Path(__file__).resolve().parents[2]
    result = subprocess.run(
        [sys.executable, "-c", code], cwd=root, env=env, capture_output=True, text=True, timeout=120
    )
    assert result.returncode == 0, result.stderr[-2000:]
