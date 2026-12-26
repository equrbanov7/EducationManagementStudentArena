"""Elektron sənəd dövriyyəsi — faylların diskdə şifrələnməsi üçün əsas (master) açarlar.

``ESD_FILE_KEYS``: ``açar-id:base64(32 bayt)`` cütləri, vergüllə. Rotasiya: yeni cütü ƏLAVƏ et, ``ESD_FILE_ACTIVE_KEY_ID``-ni
ona keçir; köhnə açar köhnə faylları oxumaq üçün siyahıda QALMALIDIR. Boş sətir (compose defoltu) təyin olunmamış sayılır.
Açarın özü heç vaxt loglanmır; yoxlama — ``apps/esd/checks.py``.
"""

import os  # noqa: E402

ESD_FILE_KEYS = {
    _pair.partition(":")[0].strip(): _pair.partition(":")[2].strip()
    for _pair in (os.getenv("ESD_FILE_KEYS") or "").split(",")
    if _pair.strip()
}
ESD_FILE_ACTIVE_KEY_ID = (os.getenv("ESD_FILE_ACTIVE_KEY_ID") or "").strip()
