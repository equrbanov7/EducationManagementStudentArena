"""Köçürülmüş nəticələr növbəsində canlı balı köhnə balla EYNİ olan sətirlərin avtomatik təsdiqi.

Sahibin qərarı (2026-12-22): «Köçürülmüş nəticələrin dəqiqləşdirilməsi» növbəsində indiki imtahan balı
(``FinalGrade.exam_score``) köhnə sistemin hər hansı imtahan balı ilə artıq üst-üstə düşən sətirlər avtomatik
«Təsdiqlənib» sayılır ki, İmtahan Mərkəzi yalnız HƏQİQİ fərqlərlə işləsin.

QAYDA (``scripts/prod_ops/legacy_review_triage_probe.py`` ilə EYNİDİR, dözüm 0.01):

* ``official`` — eyni qeydiyyatın rəsmi yekunu (``yekun`` cədvəli; ilk mövcud imtahan/təkrar dəyəri) ilə eynidir;
* ``own``      — sətrin öz imtahan və ya təkrar imtahan balı ilə eynidir;
* ``other``    — eyni qeydiyyatın başqa köhnə imtahan/təkrar balı ilə eynidir.

Qeydiyyata bağlanmayan, canlı balı olmayan, müqayisə üçün köhnə imtahan balı olmayan və ya dəqiq uyğunluq
tapılmayan sətirlərə TOXUNULMUR. Artıq ən azı bir qərarı olan fakta ikinci qərar yazılmır.

YAZI: hər sətrə bir ``LegacyGradeReview`` (``VERIFIED``, ``reason_code=auto_matched_live_score``) — mövcud
``legacy_grade_review_actions._write_review`` yolu ilə (model ``full_clean`` + icazə/əhatə yoxlaması + DB
trigger-i), kateqoriya möhürü ``matched_category_codes`` + ``encode_category_codes`` ilə. Rəyçi — təşkilatın
sahibi. Paket üçün BİR audit sətri. ``FinalGrade`` və heç bir bal DƏYİŞMİR.

GERİ ALMA: ``LegacyGradeReview`` append-only-dir (model + DB trigger DELETE/UPDATE-i rədd edir), ona görə
geri alma da YENİ sətirdir: paketin hələ «son qərar» olaraq qalan hər avtomatik təsdiqinin üstünə
``DISPUTED`` + ``reason_code=auto_matched_live_score_withdrawn`` qərarı yazılır (eyni kateqoriya möhürü ilə).
Transkript nişanı (``review_required``) dərhal geri qayıdır; növbə səhifəsinin bu sətri «Baxılmayıb» kimi
göstərməsi üçün səhifə ``REASON_AUTO_WITHDRAWN``-u tanımalıdır (bax :func:`withdrawn_fact_ids`).
Sonradan İmtahan Mərkəzinin özü qərar yazdığı fakta toxunulmur.
"""

from __future__ import annotations

import re
import secrets
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from decimal import Decimal

from django.db import transaction
from django.db.models import F, Window
from django.db.models.functions import RowNumber
from django.utils import timezone

from core.audit import log_action
from core.constants import AuditAction
from core.rls import apply_rls_request_context

from .legacy_grade_review import annotated_facts, category_map, encode_category_codes, matched_category_codes
from .legacy_grade_review_actions import _write_review
from .models import FinalGrade, LegacyGradeFact, LegacyGradeReview, LegacyGradeReviewDecision

REASON_AUTO_MATCHED = "auto_matched_live_score"
REASON_AUTO_WITHDRAWN = "auto_matched_live_score_withdrawn"

BATCH_PREFIX = "amlg"
BATCH_RE = re.compile(r"amlg-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}")
DECISION_DATE = "2026-12-22"

EXACT = Decimal("0.01")
ROUNDING = Decimal("0.5")
OFFICIAL_TABLE = "yekun"
DEFAULT_CHUNK = 500
SAMPLE_SIZE = 20
_READ_CHUNK = 5000

CLASS_OFFICIAL = "official"
CLASS_OWN = "own"
CLASS_OTHER = "other"
MATCH_CLASSES = (CLASS_OFFICIAL, CLASS_OWN, CLASS_OTHER)
#: Probe ilə eyni sıra — önizləmə saylarını probe-un çıxışı ilə yan-yana tutuşdurmaq üçün.
ALL_CLASSES = (*MATCH_CLASSES, "rounding", "differs", "no_live", "no_evidence", "unlinked")

_FACT_FIELDS = ("pk", "enrollment_id", "source_table", "source_pk", "exam_score", "resit_score")
_FIELD_LABELS = {"exam_score": "imtahan", "resit_score": "təkrar imtahan"}


class AutoConfirmError(Exception):
    """Əmrin rədd kodu (``CommandError: <kod>`` kimi çap olunur)."""


@dataclass(frozen=True)
class Match:
    klass: str
    live: Decimal | None = None
    source_table: str = ""
    source_pk: int | None = None
    field_name: str = ""


@dataclass
class Plan:
    queue_total: int = 0
    classes: Counter = field(default_factory=Counter)
    eligible: list = field(default_factory=list)  # [(fact_id, Match)]
    already_reviewed: Counter = field(default_factory=Counter)
    per_category: dict = field(default_factory=dict)  # code -> Counter
    samples: list = field(default_factory=list)  # [(source_ref, klass, live)]


def new_batch() -> str:
    return f"{BATCH_PREFIX}-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def format_score(value) -> str:
    """``Decimal("17.00")`` → ``"17"``, ``Decimal("17.50")`` → ``"17.5"`` (elmi notasiyasız)."""
    text = format(Decimal(value).normalize(), "f")
    return text


def _same(a, b) -> bool:
    return abs(Decimal(a) - Decimal(b)) <= EXACT


def _values(fact):
    """Faktın imtahan dəyərləri — ``(sahə, dəyər)``; probe-dakı ``_exam_values`` ilə eyni sıra."""
    return [(name, Decimal(fact[name])) for name in ("exam_score", "resit_score") if fact[name] is not None]


def classify(row, live, facts) -> Match:
    """Bir növbə sətrini təsnif et — ``legacy_review_triage_probe.py``-nin qaydası, sözbəsöz.

    ``facts`` eyni qeydiyyatın BÜTÜN köhnə faktlarıdır (sətrin özü daxil), ``live`` canlı imtahan balı.
    """
    if not row["enrollment_id"]:
        return Match("unlinked")
    if live is None:
        return Match("no_live")
    ordered = sorted(facts, key=lambda f: (f["source_table"], f["source_pk"]))
    everything = [(f, name, value) for f in ordered for name, value in _values(f)]
    if not everything:
        return Match("no_evidence", live)
    for f in ordered:
        if f["source_table"] != OFFICIAL_TABLE:
            continue
        first = _values(f)[:1]
        if first and _same(live, first[0][1]):
            return Match(CLASS_OFFICIAL, live, f["source_table"], f["source_pk"], first[0][0])
    for name, value in _values(row):
        if _same(live, value):
            return Match(CLASS_OWN, live, row["source_table"], row["source_pk"], name)
    for f, name, value in everything:
        if _same(live, value):
            return Match(CLASS_OTHER, live, f["source_table"], f["source_pk"], name)
    if any(abs(live - value) <= ROUNDING for _f, _n, value in everything):
        return Match("rounding", live)
    return Match("differs", live)


def review_note(match: Match, batch: str) -> str:
    score = format_score(match.live)
    tail = f"({DECISION_DATE}, sahibin qərarı). Paket: {batch}."
    label = _FIELD_LABELS.get(match.field_name, "imtahan")
    if match.klass == CLASS_OFFICIAL:
        what = f"köhnə sistemin rəsmi yekun balı ilə eynidir ({match.source_table} #{match.source_pk})"
    elif match.klass == CLASS_OWN:
        what = f"bu köhnə sətrin öz {label} balı ilə eynidir"
    else:
        what = f"eyni tələbə və fənnin başqa köhnə {label} balı ilə eynidir ({match.source_table} #{match.source_pk})"
    return f"Avtomatik təsdiq: indiki imtahan balı {score} {what} {tail}"


def withdrawal_note(batch: str) -> str:
    return (
        f"Avtomatik təsdiq geri alındı (paket: {batch}) — sətir yenidən İmtahan Mərkəzinin baxışına qayıdır. "
        f"Canlı bala toxunulmayıb."
    )


def _chunks(items, size):
    items = list(items)
    for start in range(0, len(items), size):
        yield items[start : start + size]


def _load_rows(pks):
    rows = {}
    for chunk in _chunks(pks, _READ_CHUNK):
        for row in LegacyGradeFact.objects.filter(pk__in=chunk).values(*_FACT_FIELDS):
            rows[row["pk"]] = row
    return rows


def _load_live_and_evidence(organization, enrollments, *, lock=False):
    live, evidence = {}, defaultdict(list)
    for chunk in _chunks(enrollments, _READ_CHUNK):
        grades = FinalGrade.objects.filter(enrollment_id__in=chunk)
        if lock:
            # Yazı anında canlı bal dəyişə bilməsin: sətir kilidi paket tranzaksiyası bitənə qədər qalır.
            grades = grades.select_for_update()
        for grade in grades.values("enrollment_id", "exam_score"):
            if grade["exam_score"] is not None:
                live[grade["enrollment_id"]] = Decimal(grade["exam_score"])
        for fact in LegacyGradeFact.objects.filter(organization=organization, enrollment_id__in=chunk).values(
            *_FACT_FIELDS
        ):
            evidence[fact["enrollment_id"]].append(fact)
    return live, evidence


def _classify_rows(organization, rows, *, lock=False):
    enrollments = sorted({str(r["enrollment_id"]) for r in rows.values() if r["enrollment_id"]})
    live, evidence = _load_live_and_evidence(organization, enrollments, lock=lock)
    return {
        pk: classify(row, live.get(row["enrollment_id"]), evidence.get(row["enrollment_id"], []))
        for pk, row in rows.items()
    }


def _reviewed_ids(organization, pks):
    reviewed = set()
    for chunk in _chunks(pks, _READ_CHUNK):
        reviewed.update(
            LegacyGradeReview.objects.filter(organization=organization, fact_id__in=chunk).values_list(
                "fact_id", flat=True
            )
        )
    return reviewed


def build_plan(organization) -> Plan:
    """Önizləmə — HEÇ NƏ yazmır. Növbə səhifənin özünün kateqoriya şərtlərindən qurulur."""
    base = annotated_facts(organization=organization)
    queue_by_code = {
        code: set(base.filter(spec.condition).values_list("pk", flat=True))
        for code, spec in category_map(organization).items()
    }
    queue = set().union(*queue_by_code.values()) if queue_by_code else set()
    rows = _load_rows(queue)
    matches = _classify_rows(organization, rows)
    reviewed = _reviewed_ids(organization, list(queue))

    plan = Plan(queue_total=len(queue))
    plan.classes = Counter(match.klass for match in matches.values())
    for pk in sorted(matches, key=lambda p: (rows[p]["source_table"], rows[p]["source_pk"])):
        match = matches[pk]
        if match.klass not in MATCH_CLASSES:
            continue
        if pk in reviewed:
            plan.already_reviewed[match.klass] += 1
            continue
        plan.eligible.append((pk, match))
        if len(plan.samples) < SAMPLE_SIZE:
            row = rows[pk]
            plan.samples.append((f"{row['source_table']}:{row['source_pk']}", match.klass, format_score(match.live)))
    eligible_ids = {pk for pk, _match in plan.eligible}
    for code, pks in queue_by_code.items():
        counter = Counter(matches[pk].klass for pk in pks if matches[pk].klass in MATCH_CLASSES)
        counter["queue"] = len(pks)
        counter["eligible"] = len(pks & eligible_ids)
        plan.per_category[code] = counter
    return plan


def resolve_owner(organization):
    owner = getattr(organization, "owner", None)
    if owner is None or not owner.is_active:
        raise AutoConfirmError("owner_missing_or_inactive")
    return owner


def apply_plan(plan: Plan, *, organization, owner, batch: str, chunk_size: int = DEFAULT_CHUNK) -> Counter:
    """Hər uyğun sətrə bir ``VERIFIED`` qərarı — paket-paket, hər paket ayrıca tranzaksiyada.

    Hər paketdə yazıdan ƏVVƏL yenidən yoxlanılır: (1) fakta bu arada qərar yazılıbmı, (2) canlı bal hələ də
    eyni köhnə balla üst-üstə düşürmü (``FinalGrade`` sətirləri kilidlənir), (3) fakt hələ növbədədirmi.
    """
    counts = Counter()
    ids = [pk for pk, _match in plan.eligible]
    for chunk in _chunks(ids, max(1, int(chunk_size))):
        with transaction.atomic():
            apply_rls_request_context(user_id=owner.pk, org_id=organization.pk, bypass=True)
            rows = _load_rows(chunk)
            fresh = _classify_rows(organization, rows, lock=True)
            reviewed = _reviewed_ids(organization, chunk)
            facts = {f.pk: f for f in LegacyGradeFact.objects.filter(organization=organization, pk__in=chunk)}
            for pk in chunk:
                if pk in reviewed:
                    counts["skipped_reviewed"] += 1
                    continue
                match = fresh.get(pk)
                if match is None or match.klass not in MATCH_CLASSES:
                    counts["skipped_changed"] += 1
                    continue
                codes = matched_category_codes(organization=organization, fact_id=pk)
                if not codes:
                    counts["skipped_left_queue"] += 1
                    continue
                _write_review(
                    organization=organization,
                    fact=facts[pk],
                    decision=LegacyGradeReviewDecision.VERIFIED,
                    reason_code=REASON_AUTO_MATCHED,
                    note=review_note(match, batch),
                    actor=owner,
                    category_codes=encode_category_codes(codes),
                )
                counts["written"] += 1
                counts[match.klass] += 1
    if counts["written"]:  # boş qaçış audit izi yaratmır
        with transaction.atomic():
            apply_rls_request_context(user_id=owner.pk, org_id=organization.pk, bypass=True)
            log_action(
                action=AuditAction.UPDATE,
                user=owner,
                organization=organization,
                reason=(
                    f"legacy grade auto-confirm: {REASON_AUTO_MATCHED} — canlı imtahan balı köhnə balla eyni "
                    f"(sahibin qərarı {DECISION_DATE}); paket {batch}"
                ),
                resource_type="registrar.legacy_grade_review",
                resource_id=batch,
                new_values={"batch": batch, **{key: int(value) for key, value in sorted(counts.items())}},
                changes=[{"field": "decision", "old": "—", "new": f"verified×{counts['written']}"}],
            )
    return counts


# ── Geri alma ────────────────────────────────────────────────────────────────


def _latest_review_ids(organization, fact_ids):
    """``fact_id -> son qərarın pk-si`` (səhifənin ``_latest_reviews`` sırası: created_at, id)."""
    latest = {}
    for chunk in _chunks(fact_ids, _READ_CHUNK):
        ranked = (
            LegacyGradeReview.objects.filter(organization=organization, fact_id__in=chunk)
            .order_by()
            .annotate(
                _rank=Window(
                    expression=RowNumber(),
                    partition_by=(F("fact_id"),),
                    order_by=(F("created_at").desc(), F("id").desc()),
                )
            )
            .values("fact_id", "pk", "_rank")
        )
        for row in ranked:
            if row["_rank"] == 1:
                latest[row["fact_id"]] = row["pk"]
    return latest


def open_auto_reviews(organization, batch: str = ""):
    """Hələ də faktın SON qərarı olan avtomatik təsdiqlər (istəyə görə bir paketə daraldılmış)."""
    auto = LegacyGradeReview.objects.filter(organization=organization, reason_code=REASON_AUTO_MATCHED)
    if batch:
        auto = auto.filter(note__contains=batch)
    auto = list(auto.order_by("created_at", "id"))
    if batch:
        auto = [review for review in auto if _batch_of(review) == batch]
    latest = _latest_review_ids(organization, {review.fact_id for review in auto})
    return [review for review in auto if latest.get(review.fact_id) == review.pk], len(auto)


def _batch_of(review) -> str:
    found = BATCH_RE.search(review.note or "")
    return found.group(0) if found else ""


def resolve_undo_batch(organization, batch: str) -> str:
    batch = (batch or "").strip()
    if batch and batch != "latest":
        if not BATCH_RE.fullmatch(batch):
            raise AutoConfirmError("batch_format_invalid")
        return batch
    open_reviews, _total = open_auto_reviews(organization)
    if not open_reviews:
        raise AutoConfirmError("no_open_batch")
    return _batch_of(max(open_reviews, key=lambda review: (review.created_at, str(review.pk))))


def withdraw_batch(open_reviews, *, organization, owner, batch: str, chunk_size: int = DEFAULT_CHUNK) -> Counter:
    counts = Counter()
    for chunk in _chunks(open_reviews, max(1, int(chunk_size))):
        with transaction.atomic():
            apply_rls_request_context(user_id=owner.pk, org_id=organization.pk, bypass=True)
            # Paket daxilində də yenidən yoxla: bu arada İmtahan Mərkəzi qərar yazıbsa, ona toxunma.
            latest = _latest_review_ids(organization, {review.fact_id for review in chunk})
            facts = LegacyGradeFact.objects.in_bulk([review.fact_id for review in chunk])
            for review in chunk:
                if latest.get(review.fact_id) != review.pk:
                    counts["skipped_superseded"] += 1
                    continue
                _write_review(
                    organization=organization,
                    fact=facts[review.fact_id],
                    decision=LegacyGradeReviewDecision.DISPUTED,
                    reason_code=REASON_AUTO_WITHDRAWN,
                    note=withdrawal_note(batch),
                    actor=owner,
                    category_codes=review.category_codes,
                )
                counts["withdrawn"] += 1
    if counts["withdrawn"]:  # boş qaçış audit izi yaratmır
        with transaction.atomic():
            apply_rls_request_context(user_id=owner.pk, org_id=organization.pk, bypass=True)
            log_action(
                action=AuditAction.UPDATE,
                user=owner,
                organization=organization,
                reason=f"legacy grade auto-confirm undo: {REASON_AUTO_WITHDRAWN}; paket {batch}",
                resource_type="registrar.legacy_grade_review",
                resource_id=batch,
                new_values={"batch": batch, **{key: int(value) for key, value in sorted(counts.items())}},
                changes=[{"field": "decision", "old": "verified", "new": f"withdrawn×{counts['withdrawn']}"}],
            )
    return counts


def withdrawn_fact_ids(organization):
    """Son qərarı «avtomatik təsdiq geri alındı» olan faktlar — səhifənin «Baxılmayıb» sayması üçün.

    Növbə səhifəsi (``legacy_grade_review._reviewed_fact_ids`` / ``_apply_status_filter``) bunu
    ``reviewed_condition``-dan çıxmalıdır ki, geri alınmış sətir yenidən «Baxılmayıb» görünsün.
    """
    ranked = (
        LegacyGradeReview.objects.filter(organization=organization)
        .order_by()
        .annotate(
            _rank=Window(
                expression=RowNumber(),
                partition_by=(F("fact_id"),),
                order_by=(F("created_at").desc(), F("id").desc()),
            )
        )
        .values("pk", "_rank")
    )
    latest = LegacyGradeReview.objects.filter(organization=organization, pk__in=ranked.filter(_rank=1).values("pk"))
    return latest.filter(reason_code=REASON_AUTO_WITHDRAWN).values("fact_id")


__all__ = [
    "ALL_CLASSES",
    "AutoConfirmError",
    "BATCH_RE",
    "MATCH_CLASSES",
    "Plan",
    "REASON_AUTO_MATCHED",
    "REASON_AUTO_WITHDRAWN",
    "apply_plan",
    "build_plan",
    "classify",
    "new_batch",
    "open_auto_reviews",
    "resolve_owner",
    "resolve_undo_batch",
    "review_note",
    "withdraw_batch",
    "withdrawn_fact_ids",
]
