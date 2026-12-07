"""Registrar — Celery dövri işləri.

Sahib 2026-12-05: rəsmi saata qədər «Passiv» avto-doldurma gələcək tarixə dərs yazmır; semestrin keçmiş günlərinə
sığmayan saat (``unplaced``) hər gecə yenidən sınanır. Beat girişi ``config/celery.py``-də
(``registrar-passive-autofill``, hər gecə 02:40 Asia/Baku). Açar: ``journal.passive_autofill``.
"""

from __future__ import annotations

import io

from celery import shared_task


@shared_task(name="registrar.passive_autofill_nightly")
def passive_autofill_nightly() -> str:
    """Bütün təşkilatlar üzrə ``passive_autofill --apply`` — xülasə sətirlərini qaytarır."""
    from django.core.management import call_command

    from core import academic_rules
    from core.rls_pooling import rls_worker_atomic

    if not academic_rules.passive_autofill_enabled():
        return "disabled"
    out = io.StringIO()
    with rls_worker_atomic():
        call_command("passive_autofill", org="all", apply=True, stdout=out)
    return out.getvalue()


@shared_task(name="registrar.at_risk_alerts")
def at_risk_alerts() -> str:
    """«Risk altında olan tələbələr» (sahib 2026-12-08): tələbəyə ilk dəfə həddi keçəndə bildiriş, tyutor və
    dekanlığa həftəlik siyahı (``at_risk.digest_weekday``). Beat hər səhər işləyir — həftəlik gün «Sistem
    tənzimləmələri»ndən oxunur; təkrar işləmə heç nəyi ikinci dəfə göndərmir (:mod:`apps.registrar.at_risk_notify`)."""
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    from .at_risk_notify import run_all

    with rls_worker_atomic(), bypass_rls():
        return str(run_all())
