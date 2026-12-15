"""Redis keş backend-i — sayğac artımı ATOMİK (2026-12-16).

Django-nun ``RedisCacheClient.incr`` metodu iki ayrı əmrdir: ``EXISTS`` → ``INCRBY``. Açarın müddəti məhz bu ikisinin
arasında bitəndə ``INCRBY`` onu MÜDDƏTSİZ yenidən yaradır. Pəncərəli limit sayğacı bir daha sıfırlanmır, hədd keçiləndən
sonra isə istifadəçi həmişəlik 429 alır — prod-da «Sistem Monitorinqi» və «IP blokları» belə bağlandı. Giriş, OTP və
imtahan PIN-i sayğacları da eyni əməliyyatı işlədir.

Burada yoxlama və artım bir Lua skriptidir. Müddətsiz qalmış sayğac da yox sayılır: silinir və Django müqaviləsi ilə
``ValueError`` atılır — çağıran onu öz müddəti ilə yenidən qurur. Ona görə ``timeout=None`` ilə yaradılan (daimi) sayğac
bu backend-də artırıla BİLMƏZ; layihədə belə sayğac yoxdur.
"""

from __future__ import annotations

from django.core.cache.backends.redis import RedisCache as DjangoRedisCache
from django.core.cache.backends.redis import RedisCacheClient

# PTTL: -2 — açar yoxdur, -1 — müddəti yoxdur (ilişmiş sayğac).
_INCR_SCRIPT = """
local ttl = redis.call('PTTL', KEYS[1])
if ttl == -1 then redis.call('DEL', KEYS[1]) end
if ttl < 0 then return false end
return redis.call('INCRBY', KEYS[1], ARGV[1])
"""


class AtomicRedisCacheClient(RedisCacheClient):
    def incr(self, key, delta):
        client = self.get_client(key, write=True)
        value = client.eval(_INCR_SCRIPT, 1, key, delta)
        if value is None:
            raise ValueError("Key '%s' not found." % key)
        return value


class RedisCache(DjangoRedisCache):
    def __init__(self, server, params):
        super().__init__(server, params)
        self._class = AtomicRedisCacheClient
