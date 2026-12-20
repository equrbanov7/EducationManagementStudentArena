"""İmtahan mərkəzi «İmtahan statistikaları» — Midterm / yekun nəticə analitikasının ortaq köməkçiləri (sahib 2026-12-18).

Statistika səhifəsinin filtrləri (tədris ili = başlanğıc təqvim ili, semestr = ``fall`` / ``spring`` / ``summer``,
fənn, qrup, fakültə, kafedra, müəllim, imtahan forması) burada registrar anlayışlarına çevrilir:

* :func:`periods_for` — ``AcademicPeriod`` siyahısı (il + semestr);
* :func:`current_selection` — bu günə düşən dövr → səhifənin defolt ``year`` / ``semester`` dəyəri;
* :func:`offering_instructors` — açılış → müəllim (sıralamalar və «Müəllim» filtri üçün, 1 sorğu);
* forma açarları (``test`` / ``written`` / ``practical`` / ``journal`` / ``unknown``) və onların etiketləri.
"""

from __future__ import annotations

from django.apps import apps as django_apps
from django.utils import timezone
from django.utils.translation import pgettext_lazy

_CTX = "exams.center.stats.results"

#: Semestr açarı → dövrün başladığı aylar (statistika səhifəsinin ``_SEMESTERS`` bölgüsü ilə eyni).
SEMESTER_MONTHS = {
    "fall": (9, 10, 11, 12, 1),
    "spring": (2, 3, 4, 5, 6),
    "summer": (7, 8),
}

#: Forma açarları — Midterm və yekun imtahan üçün eyni lüğət.
FORM_TEST = "test"
FORM_WRITTEN = "written"
FORM_PRACTICAL = "practical"
#: Midterm: mənbəsiz xana — balı müəllim jurnalda yazıb (köhnə K1–K3 və əl ilə yazılmış Midterm).
FORM_JOURNAL = "journal"
#: Yekun: forması qeyd olunmayan köhnə nəticə (köçürülmüş dövrlər).
FORM_UNKNOWN = "unknown"
FORM_EXEMPT = "exempt"

FORM_LABELS = {
    FORM_TEST: pgettext_lazy(_CTX, "Test (onlayn)"),
    FORM_WRITTEN: pgettext_lazy(_CTX, "Yazılı"),
    FORM_PRACTICAL: pgettext_lazy(_CTX, "Praktiki"),
    FORM_JOURNAL: pgettext_lazy(_CTX, "Jurnalda yazılıb"),
    FORM_UNKNOWN: pgettext_lazy(_CTX, "Forma qeyd olunmayıb"),
    FORM_EXEMPT: pgettext_lazy(_CTX, "Fəndən azad"),
}

#: Statistika səhifəsinin «İmtahan forması» dəyəri → forma açarı (``coding`` = onlayn praktiki imtahan).
#: ``mixed`` («Test + Yazılı») test sayılır: midterm tərəfi onlayn cəhdi həmişə «test» yazır, yekun dəst isə
#: ``final_results.ONLINE_KIND`` ilə eyni qalmalıdır.
FORMAT_TO_FORM = {
    "test": FORM_TEST,
    "written": FORM_WRITTEN,
    "practical": FORM_PRACTICAL,
    "coding": FORM_PRACTICAL,
    "mixed": FORM_TEST,
}


def form_label(form) -> str:
    return str(FORM_LABELS.get(form, form or "—"))


def season_of(period) -> str:
    """Dövrün semestr açarı — başlanğıc ayına görə (``Payız`` 15.09 → ``fall``)."""
    month = period.start_date.month
    for key, months in SEMESTER_MONTHS.items():
        if month in months:
            return key
    return ""


def academic_year_label(year_start) -> str:
    return f"{int(year_start)}/{int(year_start) + 1}"


def periods_for(organization, *, year_start=None, semester="") -> list:
    """Filtrə uyğun dövrlər (ən yenisi əvvəl). ``year_start`` — tədris ilinin başlanğıc ili (2026 = 2026/2027);
    ``None`` — bütün illər. ``semester`` boşdursa — ilin bütün semestrləri."""
    AcademicPeriod = django_apps.get_model("organizations", "AcademicPeriod")
    qs = AcademicPeriod.objects.filter(organization=organization)
    if year_start is not None:
        qs = qs.filter(academic_year=academic_year_label(year_start))
    items = list(qs.order_by("-start_date"))
    if semester in SEMESTER_MONTHS:
        items = [period for period in items if season_of(period) == semester]
    return items


def period_year_starts(organization) -> list:
    """Təşkilatın tədris dövrlərinin başlanğıc illəri (``2025/2026`` → 2025), təkrarsız. 1 sorğu."""
    AcademicPeriod = django_apps.get_model("organizations", "AcademicPeriod")
    years = set()
    for label in AcademicPeriod.objects.filter(organization=organization).values_list("academic_year", flat=True):
        start = str(label or "").split("/")[0].strip()
        if start.isdigit():
            years.add(int(start))
    return sorted(years)


def current_selection(organization, *, today=None) -> dict:
    """Bu günə düşən dövr → ``{"year": "2026", "semester": "fall"}`` (boş — dövr yoxdur)."""
    from .dashboard_data import current_period

    period = current_period(organization, today=today or timezone.localdate())
    if period is None:
        return {"year": "", "semester": ""}
    start = str(period.academic_year or "").split("/")[0].strip()
    return {"year": start if start.isdigit() else "", "semester": season_of(period)}


def offering_instructors(offering_ids) -> dict:
    """``{str(açılış_id): (str(müəllim_id), "Ad Soyad")}`` — müəllimsiz açılış daxil deyil. 1 sorğu."""
    CourseOffering = django_apps.get_model("registrar", "CourseOffering")
    ids = [value for value in offering_ids if value]
    if not ids:
        return {}
    rows = CourseOffering.objects.filter(pk__in=ids, instructor__isnull=False).values_list(
        "pk", "instructor_id", "instructor__first_name", "instructor__last_name", "instructor__username"
    )
    return {
        str(pk): (str(user_id), f"{first or ''} {last or ''}".strip() or (username or ""))
        for pk, user_id, first, last, username in rows
    }


__all__ = [
    "FORMAT_TO_FORM",
    "FORM_EXEMPT",
    "FORM_JOURNAL",
    "FORM_LABELS",
    "FORM_PRACTICAL",
    "FORM_TEST",
    "FORM_UNKNOWN",
    "FORM_WRITTEN",
    "SEMESTER_MONTHS",
    "academic_year_label",
    "current_selection",
    "form_label",
    "offering_instructors",
    "period_year_starts",
    "periods_for",
    "season_of",
]
