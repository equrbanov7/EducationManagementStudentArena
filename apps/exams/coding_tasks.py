"""Praktiki imtahan təhvilinin Celery-də qiymətləndirilməsi (2026-12-19).

``config/celery.py`` ``include``-unda qeydiyyatdadır (``tasks.py`` 600-sətir tavanındadır). Növbə: «heavy»
(``CELERY_TASK_ROUTES``) — imtahan sonundakı 200 təhvil dəqiqəlik sweep-ləri saxlamır, Piston-a eyni
anda gedən sorğunu isə worker sayı + ``coding_runner_gate`` məhdudlaşdırır.
"""

from __future__ import annotations

import logging

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(
    name="exams.grade_coding_attempt",
    bind=True,
    time_limit=900,
    soft_time_limit=840,
    max_retries=10,
    default_retry_delay=60,
)
def grade_coding_attempt(self, attempt_id):
    from apps.exams.services.coding_runtime.finalize import RunnerUnavailable, grade_deferred_attempt
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    try:
        with rls_worker_atomic(), bypass_rls():
            outcome = grade_deferred_attempt(attempt_id)
    except RunnerUnavailable as exc:
        logger.warning("grade_coding_attempt: runner unavailable for attempt %s — retrying", attempt_id)
        raise self.retry(exc=exc)
    logger.info("grade_coding_attempt: attempt=%s %s", attempt_id, outcome)
    return outcome
