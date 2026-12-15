"""Müddətsiz qalan limit sayğacı (prod 2026-12-16: monitorinq API-si daimi 429).

Django Redis ``incr``-i ``EXISTS`` + ``INCRBY``-dir; açar arada bitəndə sayğac müddətsiz yaranırdı. Redis testləri
``REDIS_URL`` əlçatan olanda (CI-da həmişə) işləyir.
"""

import os
import uuid
from unittest import mock

from django.core.cache.backends.locmem import LocMemCache
from django.test import SimpleTestCase, override_settings

import pytest
import redis

from core import rate_limit
from core.redis_cache import RedisCache

URL = os.getenv("REDIS_URL", "redis://127.0.0.1:6379/0")


@pytest.fixture
def cache():
    try:
        redis.Redis.from_url(URL, socket_connect_timeout=1).ping()
    except redis.RedisError:
        if os.getenv("CI"):
            raise
        pytest.skip("Redis əlçatan deyil")
    backend = RedisCache(URL, {"KEY_PREFIX": f"test-{uuid.uuid4().hex}"})
    yield backend
    client = backend._cache.get_client(None, write=True)
    for key in client.scan_iter(f"{backend.key_prefix}:*"):
        client.delete(key)


def _pttl(cache, key):
    return cache._cache.get_client(None, write=True).pttl(cache.make_key(key))


def test_incr_keeps_ttl_and_decr_works(cache):
    cache.set("n", 1, 60)
    assert cache.incr("n") == 2
    assert cache.incr("n", 3) == 5
    assert cache.decr("n") == 4
    assert cache.get("n") == 4
    assert 0 < _pttl(cache, "n") <= 60_000


def test_incr_on_missing_key_raises_and_creates_nothing(cache):
    with pytest.raises(ValueError):
        cache.incr("missing")
    assert _pttl(cache, "missing") == -2


def test_incr_drops_a_counter_left_without_ttl(cache):
    cache.set("stuck", 999, None)
    with pytest.raises(ValueError):
        cache.incr("stuck")
    assert cache.add("stuck", 1, 60)


def test_record_hit_recovers_from_a_stuck_counter(cache):
    count_key, _expires = rate_limit._cache_keys("probe", ("u",))
    cache.set(count_key, 999, None)
    with override_settings(RATELIMIT_ENABLE=True), mock.patch.object(rate_limit, "_rate_limit_cache", lambda: cache):
        assert rate_limit.record_rate_limit_hit("probe", "5/1m", "u")[0] is False
    assert 0 < _pttl(cache, count_key) <= 60_000


class ReadOnlyCheckTests(SimpleTestCase):
    """``is_rate_limited`` sayğacı artırmır — ilişmiş sayğaca müddəti özü qaytarmalıdır."""

    def setUp(self):
        self.cache = LocMemCache(f"stuck-{uuid.uuid4().hex}", {})
        self.count_key, self.expires_key = rate_limit._cache_keys("probe", ("u",))
        patcher = mock.patch.object(rate_limit, "_rate_limit_cache", lambda: self.cache)
        patcher.start()
        self.addCleanup(patcher.stop)

    @override_settings(RATELIMIT_ENABLE=True)
    def test_stuck_counter_expires_after_one_window(self):
        self.cache.set(self.count_key, 999, None)
        with mock.patch.object(self.cache, "touch", wraps=self.cache.touch) as touch:
            for _ in range(3):
                self.assertTrue(rate_limit.is_rate_limited("probe", "5/1m", "u")[0])
        touch.assert_called_once_with(self.count_key, 60)  # təkrar yoxlama pəncərəni uzatmır
        raw_key = self.cache.make_and_validate_key(self.count_key)
        self.assertIsNotNone(self.cache._expire_info[raw_key])

    @override_settings(RATELIMIT_ENABLE=True)
    def test_normal_window_is_not_extended(self):
        for _ in range(5):
            rate_limit.record_rate_limit_hit("probe", "5/1m", "u")
        with mock.patch.object(self.cache, "touch") as touch:
            self.assertTrue(rate_limit.is_rate_limited("probe", "5/1m", "u")[0])
        touch.assert_not_called()
