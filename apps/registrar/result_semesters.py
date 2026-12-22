"""İmtahan nəticəsinin tədris ili / semestri və 25% təkrar imtahan əlaməti (sahib 2026-12-23).

«Dəyərləndirilmiş nəticələr» və «Apellyasiyalar» səhifələrinin «Tədris ili», «Semestr» və «Təkrar imtahan (25%)»
süzgəcləri EYNİ qaydanı buradan götürür:

* adi onlayn cəhd — verildiyi günə qədər başlamış SON dövr (qış sessiyası payıza, yay sessiyası yaza düşür; iki dövr
  arasındakı günlər əvvəlki dövrə aiddir);
* 25% cəhdi — imtahanın verildiyi tarix deyil, fənnin KƏSİLDİYİ semestr (müraciətin qeydiyyatı);
* 25% cəhdi nədir — «25% müraciəti» şans qeydindən SONRA başlanmış həmin imtahanın cəhdi
  (``retake_results.application_for_attempt`` ilə eyni qayda, burada DB ifadəsi kimi).
"""

from __future__ import annotations

import datetime
from bisect import bisect_right

from django.db.models import Exists, OuterRef, Q, Subquery
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.organizations.models import AcademicPeriod

from .models import ExamChanceGrant, ExamChanceReason, ResitRecord, RetakeApplication
from .models.grading import ResitStatus


class SemesterCatalog:
    """Təşkilatın başlamış dövrləri: seçici variantları, tarix → dövr, seçim → dövr id-ləri / tarix aralıqları."""

    def __init__(self, organization, *, today=None):
        rows = []
        if organization is not None:
            rows = list(
                AcademicPeriod.objects.filter(
                    organization=organization, start_date__lte=today or timezone.localdate()
                ).order_by("start_date")
            )
        self.periods = rows
        self._starts = [self._midnight(period.start_date) for period in rows]

    @staticmethod
    def _midnight(day):
        return timezone.make_aware(datetime.datetime.combine(day, datetime.time.min))

    @property
    def years(self) -> list[str]:
        return list(dict.fromkeys(period.year_display for period in reversed(self.periods)))

    @property
    def seasons(self) -> list[str]:
        """Semestr adları tədris ilindəki ardıcıllıqla (Payız, Yaz, Yay)."""
        return sorted(
            {period.name for period in self.periods},
            key=lambda name: min((p.start_date.month - 9) % 12 for p in self.periods if p.name == name),
        )

    def clean(self, year, season) -> tuple[str, str]:
        """Siyahıda olmayan dəyər boşa çevrilir (köhnə / səhv link bütün sətirləri gizlətməsin)."""
        year, season = (year or "").strip(), (season or "").strip()
        return (year if year in self.years else "", season if season in self.seasons else "")

    def label(self, period_id) -> str:
        return next((f"{p.year_display} {p.name}" for p in self.periods if p.pk == period_id), "")

    def matching_ids(self, year, season) -> set:
        return {
            period.pk
            for period in self.periods
            if (not year or period.year_display == year) and (not season or period.name == season)
        }

    def resolve(self, moment):
        """``moment`` anına qədər başlamış son dövrün id-si."""
        if moment is None:
            return None
        index = bisect_right(self._starts, moment) - 1
        return self.periods[index].pk if index >= 0 else None

    def moment_q(self, ids, *, prefix="") -> Q:
        """Cəhdin bitmə (yoxdursa başlama) anı seçilmiş dövrlərdən birinə düşür — ``resolve`` ilə eyni qayda."""
        condition = Q(pk__in=[])
        finished, started = f"{prefix}finished_at", f"{prefix}started_at"
        for index, period in enumerate(self.periods):
            if period.pk not in ids:
                continue
            bounds = {"gte": self._starts[index]}
            if index + 1 < len(self._starts):
                bounds["lt"] = self._starts[index + 1]
            condition |= Q(**{f"{finished}__{op}": value for op, value in bounds.items()})
            condition |= Q(**{f"{finished}__isnull": True}, **{f"{started}__{op}": v for op, v in bounds.items()})
        return condition


def _attempt_grants(prefix=""):
    """Cəhdə aid 25% şans qeydləri (``prefix`` — sorğunun cəhdə yolu, məs. ``attempt__``)."""
    return ExamChanceGrant.objects.filter(
        reason=ExamChanceReason.RETAKE_25,
        application__isnull=False,
        student_id=OuterRef(f"{prefix}user_id"),
        exam_id=OuterRef(f"{prefix}exam_id"),
        created_at__lte=Coalesce(OuterRef(f"{prefix}started_at"), OuterRef(f"{prefix}finished_at")),
    )


def is_retake_attempt(prefix=""):
    """DB şərti: cəhd 25% təkrar imtahan cəhdidir."""
    return Exists(_attempt_grants(prefix))


def retake_period_id(prefix=""):
    """25% cəhdinin aid olduğu (fənnin kəsildiyi) dövr — alt-sorğu; adi cəhddə NULL."""
    return Subquery(
        _attempt_grants(prefix).order_by("-created_at").values("application__enrollment__offering__period_id")[:1]
    )


def attempt_semester_q(catalog, year, season, *, prefix="") -> Q:
    """Cəhdləri (və ya ``prefix`` ilə bağlı sətirləri) tədris ili / semestr üzrə süzən şərt."""
    ids = catalog.matching_ids(year, season)
    retake_here = Exists(_attempt_grants(prefix).filter(application__enrollment__offering__period_id__in=list(ids)))
    return Q(retake_here) | (~Q(is_retake_attempt(prefix)) & catalog.moment_q(ids, prefix=prefix))


def recorded_resits(organization, *, instructor_id=None, online_pairs=()):
    """Balı yazılmış 25% nəticələri (``ResitRecord``): köhnə sistemdən köçürülən və əl ilə daxil edilən.

    ``online_pairs`` — ``(student_id, exam_id)``: balı sistemdəki cəhddən gələnlər; onlar cəhd sətri kimi onsuz da
    görünür, burada təkrarlanmır. ``result_at`` — balın yazılma anı (köhnə sistem sətirlərində NULL)."""
    rows = ResitRecord.objects.filter(
        organization=organization, status=ResitStatus.COMPLETED, resit_score__isnull=False
    )
    if instructor_id is not None:
        rows = rows.filter(enrollment__offering__instructor_id=instructor_id)
    pairs = set(online_pairs)
    if pairs:
        granted = ExamChanceGrant.objects.filter(
            organization=organization,
            reason=ExamChanceReason.RETAKE_25,
            application__isnull=False,
            student_id__in={student_id for student_id, _exam in pairs},
            exam_id__in={exam_id for _student, exam_id in pairs},
        ).values_list("student_id", "exam_id", "application__enrollment_id")
        rows = rows.exclude(
            enrollment_id__in={
                enrollment_id for student_id, exam_id, enrollment_id in granted if (student_id, exam_id) in pairs
            }
        )
    recorded = RetakeApplication.objects.filter(enrollment_id=OuterRef("enrollment_id")).exclude(
        result_recorded_at=None
    )
    return rows.annotate(result_at=Subquery(recorded.order_by("-result_recorded_at").values("result_recorded_at")[:1]))


__all__ = [
    "SemesterCatalog",
    "attempt_semester_q",
    "is_retake_attempt",
    "recorded_resits",
    "retake_period_id",
]
