"""Apellyasiya Celery tapşırıqları (sahib 2026-12-19, «Saxlasın» — bax ``services/delivery.py``).

Qərar jurnala və tələbəyə 5 dəqiqəlik redaktə pəncərəsindən SONRA çatır:

* ``appeals.deliver_appeal_result`` — qərar təsdiqlənəndə ``countdown`` (pəncərə + 5 s) ilə növbəyə düşür;
* ``appeals.deliver_due_appeal_results`` — beat sweep (hər 60 s): itmiş countdown task-larının ehtiyatı.

Beat cədvəli (``config/settings/components/celery_cache.py``)::

    "appeals-deliver-due-results": {"task": "appeals.deliver_due_appeal_results", "schedule": 60.0},

Request konteksti yoxdur → ``rls_worker_atomic()`` + ``bypass_rls()`` (imtahan sweep-ləri ilə eyni nümunə);
jurnal yazısı imtahanın ÖZ təşkilatına gedir.
"""

from __future__ import annotations

import logging
from contextlib import contextmanager

from celery import shared_task

logger = logging.getLogger(__name__)


@contextmanager
def _worker_scope():
    """Hər çatdırılma: öz tranzaksiyası (flaq açıqdırsa) + RLS bypass."""
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    with rls_worker_atomic(), bypass_rls():
        yield


@shared_task(name="appeals.deliver_appeal_result", ignore_result=True)
def deliver_appeal_result(appeal_id):
    """Bir müraciətin nəticəsini çatdır (pəncərə hələ açıqdırsa boş keçir — sonrakı task / sweep çatdırır)."""
    from .services.delivery import deliver_appeal_result as deliver

    with _worker_scope():
        return deliver(appeal_id)


@shared_task(name="appeals.deliver_due_appeal_results", ignore_result=True)
def deliver_due_appeal_results():
    """Vaxtı keçmiş bütün çatdırılmamış müraciətlər — hər biri öz tranzaksiyasında."""
    from .services.delivery import deliver_due_results

    delivered = deliver_due_results(scope=_worker_scope)
    if delivered:
        logger.info("deliver_due_appeal_results: delivered %d appeal result(s)", delivered)
    return delivered
