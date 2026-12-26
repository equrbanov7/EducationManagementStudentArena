"""Eyni anda göndərilən səhv parollar: həddən artıq heç biri yoxlanılmır."""

import threading
import time
import uuid
from types import SimpleNamespace
from unittest import mock

from django.core.cache import cache
from django.test import RequestFactory, SimpleTestCase

from apps.esd.errors import EsdError
from apps.esd.services import reauth


class ParallelReauthTest(SimpleTestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.checked = []
        self.user = SimpleNamespace(pk=f"race-{uuid.uuid4().hex}", check_password=self._check)
        self.step = SimpleNamespace(pk=uuid.uuid4(), document_id=uuid.uuid4(), organization=None)
        for name, value in (("_audit", None), ("confirmed_device", None)):
            patcher = mock.patch.object(reauth, name, return_value=value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def _check(self, password):
        self.checked.append(password)
        time.sleep(0.05)
        return password == "düz"

    def attempt(self, password="yanlış"):
        try:
            reauth.confirm_identity(
                RequestFactory().post("/"), user=self.user, step=self.step, password=password, code=""
            )
        except EsdError as exc:
            return exc.code
        return "ok"

    def test_burst_checks_no_more_than_the_limit(self):
        results, start = [], threading.Barrier(40)

        def run():
            start.wait(10)
            results.append(self.attempt())

        with self.settings(OTP_VERIFY_RATE_LIMIT="5/10m", TOTP_USER_RATE_LIMIT="15/1h"):
            threads = [threading.Thread(target=run) for _ in range(40)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join(30)
            self.assertEqual(len(self.checked), 5)
            self.assertEqual((results.count("permission.reauth"), results.count("limit.reauth")), (5, 35))
            self.assertEqual(self.attempt("düz"), "limit.reauth")

    def test_success_clears_the_counter(self):
        with self.settings(OTP_VERIFY_RATE_LIMIT="3/10m", TOTP_USER_RATE_LIMIT="3/1h"):
            for _ in range(3):
                self.assertEqual([self.attempt(), self.attempt(), self.attempt("düz")][-1], "ok")
