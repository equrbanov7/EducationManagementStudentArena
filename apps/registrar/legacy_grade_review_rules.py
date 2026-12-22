"""Source-aware review predicates; historical evidence is never rewritten.

The 50-point rule is established for ordinary legacy journals, not every raw
attempt. Historical language/Level exceptions are documented in
``docs/migration/reports/SUBHELI_BALLAR_2026-09-03.md`` §2/§5. Unknown scales
remain review candidates rather than being labelled corrupt scores.
"""

from decimal import Decimal

from django.db.models import Q

from .language_levels import LEVEL_RE
from .models import LegacyGradeEvidenceKind

LEGACY_ENTRY_MAX = Decimal("50")
LEGACY_EXAM_MAX = Decimal("50")
LEGACY_RESIT_MAX = Decimal("50")
LEGACY_FINAL_MAX = Decimal("100")


def _known_sources() -> Q:
    return Q(source_system="myedu_mariadb") & (
        Q(source_table="yekun", evidence_kind=LegacyGradeEvidenceKind.SUMMARY)
        | Q(
            source_table__in=("journals_dates_points", "journals_dates_points_archive"),
            evidence_kind__in=(LegacyGradeEvidenceKind.EXAM, LegacyGradeEvidenceKind.RESIT),
        )
    )


#: Language/Level subject names (case-insensitive). Matched against the SUBJECT table, never per fact row.
LANGUAGE_SUBJECT_RE = f"xarici dil|akademik kommunikasiya|level|{LEVEL_RE.pattern}"


def language_subject_names():
    """Names of language/Level subjects — an uncorrelated subquery over the SUBJECT table.

    Perf 2026-12-22: the regex used to be a per-fact ``subject.name ~* …``; the queue screen
    repeated it ~28 times per row (every counter, the queue OR, the severity sort), so 169k
    facts x 28 regex evaluations were ~90% of the 33 s first-page load. ``name IN (…)`` is a
    hashed SubPlan: the regex runs once per subject instead.

    The answer is identical, three-valued logic included: the regex depends only on the name,
    so a name is in the set exactly when it matches; ``name`` is NOT NULL, so a non-matching
    name gives FALSE (never NULL); and an unlinked fact (no subject row) gives NULL, as before.
    It stays a lookup on the SAME field and join path (``…subject__name``) on purpose — the
    ORM's join promotion and its ``IS NOT NULL`` additions under ``~Q`` depend on the path, and
    a different path (``subject_id``, an ``F()`` expression) changed the result for unlinked
    facts. ``test_legacy_grade_review_equivalence`` pins this against the original regex.
    """
    from .models import Subject

    return Subject.objects.filter(name__iregex=LANGUAGE_SUBJECT_RE).order_by().values("name")


def _language_scale() -> Q:
    return Q(legacy_level__gt=0) | Q(enrollment__offering__subject__name__in=language_subject_names())


def _known_fifty_scale() -> Q:
    return (
        _known_sources()
        & Q(enrollment__offering__assessment_scheme__entry_score_max=50)
        & ~Q(enrollment__offering__subject__name="")
        & ~_language_scale()
        # A summary without the source's Level marker does not establish its scale.
        & (Q(legacy_level=0) | ~Q(evidence_kind=LegacyGradeEvidenceKind.SUMMARY))
    )


def _component_above_fifty() -> Q:
    return Q(entry_score__gt=LEGACY_ENTRY_MAX) | Q(exam_score__gt=LEGACY_EXAM_MAX) | Q(resit_score__gt=LEGACY_RESIT_MAX)


def out_of_range_condition() -> Q:
    """Hard 0..100 bound, plus the verified ordinary-journal 0..50 rule."""
    condition = _known_fifty_scale() & _component_above_fifty()
    for field in ("entry_score", "exam_score", "resit_score", "final_score"):
        condition |= Q(**{f"{field}__lt": 0}) | Q(**{f"{field}__gt": LEGACY_FINAL_MAX})
    return condition


def unknown_scale_condition() -> Q:
    """A 50..100 value alone is not proof of corruption or an appeal loss."""
    return (
        _component_above_fifty()
        & ~(_known_fifty_scale() | (_known_sources() & _language_scale()))
        & ~out_of_range_condition()
    )
