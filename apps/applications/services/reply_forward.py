"""Cavab + yönləndirmə BİR əməliyyatda (sahib 2026-12-20, MR-001995).

Emalçı «Cavab ver» qutusuna mətn yazıb müraciəti başqa şöbəyə ötürəndə mətn itirdi. İndi cavab
müraciət sahibinə (sənədləri ilə) göndərilir və müraciət yönləndirilir: ikisindən biri alınmasa,
heç biri yazılmır — təkrar basanda cavab ikiləşmir.
"""

from django.db import transaction

from .workflow import add_comment, forward


@transaction.atomic
def forward_with_reply(*, application, user, reply: str = "", files=None, request=None, **options):
    if (reply or "").strip():
        add_comment(application=application, user=user, text=reply, files=files, request=request)
    return forward(application=application, user=user, request=request, **options)


__all__ = ["forward_with_reply"]
