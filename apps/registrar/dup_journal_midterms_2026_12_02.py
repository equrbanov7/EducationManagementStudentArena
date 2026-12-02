"""Ləğv olunmuş TƏKRAR jurnalda qalmış tələbələr və onların Midterm balları — TAPICI (2026-12-02).

709/6 SBİO: əsl jurnal «Biologiyanın müasir problemləri» (QKU-2190, aktiv) + köhnə plandan açılmış dərssiz təkrar
«Biologiyanın müasir problemləri və perspektivləri» (QKU-2682). İmtahan Mərkəzi 23.11-də Midterm-i TƏKRAR jurnala
yazıb; sonra təkrar jurnal «Ləğv et» ilə söndürülüb (``semester_actions._cancel_offering`` →
``journal_hygiene_guard.drop_cancelled_offering`` yalnız BOŞ qeydiyyatları düşürür — balı olanlar ``enrolled``
qalır), ona görə tələbə kabinetində 5 əvəzinə 6 fənn görünür, əsl jurnalda isə Midterm boşdur.

Bu modul YALNIZ OXUYUR (köçürmə: :mod:`apps.registrar.dup_journal_midterms_move_2026_12_02`):

* **mənbə** — cari dövrün (``AcademicPeriod.is_current``) qrup açılışı, ``is_active=False``, ən azı bir
  düşürülməmiş qeydiyyatı var; qeydiyyatların datası ``journal_hygiene_rows.evidence_counts`` ilə sayılır
  (jurnal təmizliyi ilə EYNİ mənbə siyahısı — Midterm / dərs xanası / imtahan daxiletməsi / yekun …);
* **hədəf** — EYNİ qrup + dövrün AKTİV açılışı, fənni «eyni kurs»dur (:func:`match_kind`): eyni fənn id-si,
  normallaşdırılmış ad bərabərdir («… və perspektivləri» şəkilçisi atılır) və ya ad söz sərhədində prefiksdir;
* **hər tələbə üçün TƏK hədəf** — tələbə uyğun aktiv açılışların yalnız birində ``enrolled`` olmalıdır; iki
  hədəf → ``ambiguous``, heç biri → ``no_target``; tələbələr müxtəlif hədəflərə düşürsə cüt ``mixed_targets``-dir.

Avtomatik (``--auto``) yalnız qüsursuz, datalı və ``subject`` / ``name`` uyğunluqlu cütləri götürür; ``prefix``
uyğunluğu yalnız açıq ``--pairs src:dst`` ilə. Nəticədə ŞƏXS ADI YOXDUR — yalnız id-lər və saylar.
"""

from __future__ import annotations

import re
import unicodedata

from django.apps import apps as django_apps

#: Təkrar plan adlarının «geniş» şəkilçiləri — normallaşdırmada atılır (sona yapışıq olmalıdır).
NAME_SUFFIXES = ("və perspektivləri", "ve perspektivleri")
#: ``--auto``-nun qəbul etdiyi uyğunluq növləri (``prefix`` yalnız açıq cütlə).
AUTO_MATCHES = ("subject", "name")
_PUNCT = re.compile(r"[«»\"'“”„‘’.,;:()\[\]/\\_-]+")


def _model(name: str, app: str = "registrar"):
    return django_apps.get_model(app, name)


def normalize_name(name) -> str:
    """Fənn adı → müqayisə açarı: kiçik hərf, durğu işarəsiz, tək boşluq, «və perspektivləri» atılmış."""
    text = unicodedata.normalize("NFC", str(name or "")).replace("İ", "i").replace("I", "ı").casefold()
    text = " ".join(_PUNCT.sub(" ", text).split())
    for suffix in NAME_SUFFIXES:
        if text.endswith(" " + suffix):
            text = text[: -len(suffix) - 1].rstrip()
    return text


def match_kind(source_subject, target_subject) -> str:
    """İki fənn «eyni kurs»dursa uyğunluğun növü (``subject`` / ``name`` / ``prefix``), deyilsə boş sətir."""
    if source_subject.pk == target_subject.pk:
        return "subject"
    left, right = normalize_name(source_subject.name), normalize_name(target_subject.name)
    if not left or not right:
        return ""
    if left == right:
        return "name"
    if left.startswith(right + " ") or right.startswith(left + " "):
        return "prefix"
    return ""


def current_periods(organization) -> list:
    return list(_model("AcademicPeriod", "organizations").objects.filter(organization=organization, is_current=True))


def live_enrollments(offering):
    Enrollment = _model("Enrollment")
    return Enrollment.objects.filter(offering=offering).exclude(status=Enrollment.Status.DROPPED)


def candidate_targets(source) -> list:
    """``[(açılış, uyğunluq)]`` — mənbə ilə eyni qrup + dövrün «eyni kurs» AKTİV açılışları."""
    CourseOffering = _model("CourseOffering")
    rows = (
        CourseOffering.objects.filter(
            organization_id=source.organization_id,
            period_id=source.period_id,
            group_id=source.group_id,
            is_active=True,
        )
        .exclude(pk=source.pk)
        .select_related("subject")
        .order_by("pk")
    )
    result = []
    for offering in rows:
        kind = match_kind(source.subject, offering.subject)
        if kind:
            result.append((offering, kind))
    return result


def student_targets(source, candidates) -> dict:
    """``{student_id: {hədəf açılış id}}`` — tələbənin uyğun aktiv açılışlarda ``enrolled`` qeydiyyatları."""
    Enrollment = _model("Enrollment")
    students = list(live_enrollments(source).values_list("student_id", flat=True))
    result = {student_id: set() for student_id in students}
    if not candidates or not students:
        return result
    rows = Enrollment.objects.filter(
        offering_id__in=[offering.pk for offering, _kind in candidates],
        student_id__in=students,
        status=Enrollment.Status.ENROLLED,
    ).values_list("student_id", "offering_id")
    for student_id, offering_id in rows:
        result.setdefault(student_id, set()).add(offering_id)
    return result


def _midterm_count(source) -> int:
    from .interim_assessment import MIDTERM_COMPONENT_NAME
    from .models import ComponentKind

    return (
        _model("ComponentScore")
        .objects.filter(
            enrollment__in=live_enrollments(source),
            component__offering=source,
            component__kind=ComponentKind.KOLLOKVIUM,
            component__name__iexact=MIDTERM_COMPONENT_NAME,
        )
        .count()
    )


def describe_source(source) -> dict:
    """Bir təkrar açılışın xülasəsi: hədəf (və ya problem), saylar. Ad yoxdur."""
    from .journal_hygiene_rows import evidence_counts

    enrollments = list(live_enrollments(source).values_list("pk", flat=True))
    evidence = evidence_counts(enrollments)
    candidates = candidate_targets(source)
    kinds = {offering.pk: kind for offering, kind in candidates}
    per_student = student_targets(source, candidates)
    targets, no_target, ambiguous = set(), 0, 0
    for offering_ids in per_student.values():
        if not offering_ids:
            no_target += 1
        elif len(offering_ids) > 1:
            ambiguous += 1
        else:
            targets |= offering_ids
    problem = ""
    if len(targets) > 1:
        problem = "mixed_targets"
    elif not targets:
        problem = "no_target"
    elif ambiguous:
        problem = "ambiguous"
    target_id = next(iter(targets)) if len(targets) == 1 else None
    return {
        "src": str(source.pk),
        "dst": str(target_id) if target_id else "",
        "match": kinds.get(target_id, "") if target_id else "",
        "problem": problem,
        "students": len(enrollments),
        "with_data": sum(1 for counts in evidence.values() if counts),
        "midterms": _midterm_count(source),
        "no_target": no_target,
        "ambiguous": ambiguous,
        "candidates": len(candidates),
    }


def inactive_sources(organization, periods=None):
    """Cari dövr(lər)in düşürülməmiş qeydiyyatı olan LƏĞV OLUNMUŞ qrup açılışları (sabit sıra)."""
    Enrollment = _model("Enrollment")
    periods = current_periods(organization) if periods is None else periods
    return (
        _model("CourseOffering")
        .objects.filter(
            organization=organization,
            period__in=periods,
            is_active=False,
            group__isnull=False,
            enrollments__status__in=[s for s in Enrollment.Status.values if s != Enrollment.Status.DROPPED],
        )
        .select_related("subject")
        .distinct()
        .order_by("pk")
    )


def find(organization, periods=None) -> list:
    """Bütün təkrar mənbələrin xülasələri (:func:`describe_source`)."""
    return [describe_source(source) for source in inactive_sources(organization, periods)]


def auto_pairs(rows) -> list:
    """``--auto``: qüsursuz, datalı, ``subject``/``name`` uyğunluqlu cütlər — ``[(src, dst)]``."""
    return [
        (row["src"], row["dst"])
        for row in rows
        if row["dst"] and not row["problem"] and row["with_data"] and row["match"] in AUTO_MATCHES
    ]


def validate_pair(organization, source_id, target_id):
    """Açıq cüt → ``(mənbə, hədəf, uyğunluq, "")`` və ya ``(None, None, "", xəta kodu)``."""
    CourseOffering = _model("CourseOffering")
    source = CourseOffering.objects.filter(organization=organization, pk=source_id).select_related("subject").first()
    target = CourseOffering.objects.filter(organization=organization, pk=target_id).select_related("subject").first()
    if source is None or target is None:
        return None, None, "", "pair_unknown"
    if source.is_active:
        return None, None, "", "pair_source_active"
    if not target.is_active:
        return None, None, "", "pair_target_inactive"
    if source.group_id is None or source.group_id != target.group_id or source.period_id != target.period_id:
        return None, None, "", "pair_other_group"
    kind = match_kind(source.subject, target.subject)
    if not kind:
        return None, None, "", "pair_not_same_course"
    return source, target, kind, ""


def parse_pairs(raw) -> list:
    """``"src:dst,src:dst"`` → ``[(src, dst)]``; yanlış format → ``ValueError``."""
    import uuid

    result = []
    for chunk in str(raw or "").split(","):
        chunk = chunk.strip()
        if not chunk:
            continue
        left, sep, right = chunk.partition(":")
        if not sep:
            raise ValueError("pairs_format")
        result.append((str(uuid.UUID(left.strip())), str(uuid.UUID(right.strip()))))
    if len({src for src, _dst in result}) != len(result):
        raise ValueError("pairs_duplicate_source")
    return result


__all__ = [
    "AUTO_MATCHES",
    "NAME_SUFFIXES",
    "auto_pairs",
    "candidate_targets",
    "describe_source",
    "find",
    "inactive_sources",
    "match_kind",
    "normalize_name",
    "parse_pairs",
    "student_targets",
    "validate_pair",
]
