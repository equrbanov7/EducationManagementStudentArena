"""Tarixçənin hash zənciri: yazılış, yoxlama və günlük ümumi həş.

Hər hadisənin həşi öz sahələrinin kanonik JSON-u + əvvəlki hadisənin həşi üzərindədir. Zəncirin başı sənədin
``event_count`` / ``last_event_hash`` sahələrindədir ki, axırdan silinmiş sətir də görünsün. Yoxlama zəncirdən sonra
sənəd, versiya, addım və imzalanmış nüsxə sətirlərini də hadisələrin yazdığı ilə tutuşdurur (:mod:`replay`),
imzalanmış nüsxələrin saxlanmış fayllarını isə açıb həşini yoxlayır.
"""

from __future__ import annotations

import datetime
import hashlib
import json
from dataclasses import dataclass

from django.db import transaction
from django.utils import timezone

from ..models import Document, DocumentEvent
from . import signed_copies
from .people import snapshot
from .replay import mismatch


def _sha(value) -> str:
    text = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode()).hexdigest()


def event_hash(event) -> str:
    return _sha(
        {
            "id": str(event.pk),
            "organization": str(event.organization_id),
            "document": str(event.document_id),
            "sequence": event.sequence,
            "kind": str(event.kind),
            "actor": event.actor_ref,
            "actor_name": event.actor_name,
            "actor_role": event.actor_role,
            "payload": event.payload,
            "created_at": event.created_at.astimezone(datetime.UTC).isoformat(timespec="microseconds"),
            "prev_hash": event.prev_hash,
        }
    )


def record_event(document, kind, *, actor=None, payload=None) -> DocumentEvent:
    """Zəncirə bir hadisə əlavə edir. ``document`` sətri ÇAĞIRAN tərəfindən kilidlənmiş olmalıdır."""
    person = snapshot(actor, document.organization) if actor is not None else None
    event = DocumentEvent(
        organization_id=document.organization_id,
        document_id=document.pk,
        sequence=document.event_count + 1,
        kind=str(kind),
        actor=actor,
        actor_ref=str(actor.pk) if actor is not None else "",
        actor_name=person.name if person else "",
        actor_role=person.position if person else "",
        # Status hər hadisədə yazılır: sətirdəki status sonuncu hadisəninkindən fərqlənə bilməz.
        payload=json.loads(json.dumps({**(payload or {}), "status": document.status}, default=str)),
        created_at=timezone.now(),
        prev_hash=document.last_event_hash,
    )
    event.hash = event_hash(event)
    event.save(force_insert=True)
    document.event_count = event.sequence
    document.last_event_hash = event.hash
    Document.objects.filter(pk=document.pk).update(event_count=event.sequence, last_event_hash=event.hash)
    return event


@dataclass(frozen=True)
class ChainReport:
    ok: bool
    checked: int
    broken_sequence: int | None = None
    #: zəncir: ``missing`` / ``link`` / ``content`` / ``head``; sətirlər: ``document`` / ``files`` / ``steps``;
    #: ``signed`` — imzalanmış nüsxənin sətri və ya saxlanmış faylı uyğun gəlmir
    reason: str = ""


@transaction.atomic
def verify_chain(document) -> ChainReport:
    """Zəncirin İLK qırıq halqasını, zəncir bütövdürsə hadisələrlə sətirlərin fərqini bildirir."""
    # Kilid: yoxlama gedərkən qərar yazılsa, yarımçıq vəziyyət saxta fərq kimi görünərdi.
    current = Document.objects.select_for_update(of=("self",)).select_related("current_version").get(pk=document.pk)
    head = (current.event_count, current.last_event_hash)
    previous, checked, events = "", 0, []
    for event in DocumentEvent.objects.filter(document_id=document.pk).order_by("sequence"):
        expected = checked + 1
        if event.sequence != expected:
            return ChainReport(False, checked, expected, "missing")
        if event.prev_hash != previous:
            return ChainReport(False, checked, expected, "link")
        if event_hash(event) != event.hash:
            return ChainReport(False, checked, expected, "content")
        previous, checked = event.hash, expected
        events.append(event)
    if (checked, previous) != head:
        return ChainReport(
            False, checked, min(checked + 1, max(head[0], 1)), "missing" if checked < head[0] else "head"
        )
    difference = mismatch(current, events) or ("signed" if signed_copies.damaged(current) else "")
    return ChainReport(not difference, checked, None, difference)


@dataclass(frozen=True)
class DailyDigest:
    day: datetime.date
    documents: int
    digest: str


def daily_digest(organization, day: datetime.date) -> DailyDigest:
    """Həmin gün toxunulmuş bütün sənədlərin günün sonundakı həşləri üzərində bir həş (yerli təqvim günü).

    Sonrakı günlərin hadisələri nəticəni dəyişmir, ona görə köhnə gün istənilən vaxt yenidən hesablana bilər.
    """
    start = timezone.make_aware(datetime.datetime.combine(day, datetime.time.min))
    end = timezone.make_aware(datetime.datetime.combine(day + datetime.timedelta(days=1), datetime.time.min))
    last: dict[str, str] = {}
    rows = (
        DocumentEvent.objects.filter(organization=organization, created_at__gte=start, created_at__lt=end)
        .order_by("document_id", "sequence")
        .values_list("document_id", "hash")
    )
    for document_id, value in rows.iterator():
        last[str(document_id)] = value
    body = {"organization": str(organization.pk), "day": day.isoformat(), "documents": sorted(last.items())}
    return DailyDigest(day, len(last), _sha(body))


__all__ = ["ChainReport", "DailyDigest", "daily_digest", "event_hash", "record_event", "verify_chain"]
