"""«Yekun bal vərəqi» — jurnalın yekun ballarının RƏSMİ forması (sahib 2026-12-07, rəsmi forma 2026-12-08).

Forma: «Tələbələrin biliyinin çoxballı sistemlə qiymətləndirilməsi cədvəli» — başlıq (təşkilat, müəllim, fənn, qrup,
imza), № · ad · Davamiyyət · [Midterm] · fənnə görə fəaliyyət sütunu · Giriş balı · İmtahan · apellyasiya · Güzəşt ·
Yekun bal · Təkrar imtahan (25%) + apellyasiyası · Təkrar imtahandan sonra yekun · Qiymət · Qeyd; altlıqda dərs saatı,
laboratoriya, vərəqin kodu və çap edən şəxs. Sütun / sətir qaydası :mod:`apps.registrar.final_sheet_rows`-da, xlsx
görünüşü :mod:`apps.registrar.final_sheet_xlsx`-də; burada giriş qapısı, ekranla ortaq köməkçilər və yığım.

Giriş jurnal səhifəsi ilə eynidir (``journal_access.can_open_journal``): müəllim, RİM, dekanlıq (dekan, dekan müavini,
dekanlıq laborantı, tyutor, proqram koordinatoru — ``journal.roster`` əhatəsində) və ``journal.view`` müşahidəçisi;
üstəlik İMTAHAN MƏRKƏZİ (rəhbər/işçi, aktiv təşkilat = jurnalın təşkilatı) — jurnalı açmadan, «Yekun imtahan
nəticələri» cədvəlindən yükləyir (sahib 2026-12-07, ``can_download``).
"""

from __future__ import annotations

from django.utils import timezone
from django.utils.translation import pgettext

from apps.registrar.journal_names import journal_student_name

#: 1 q/b = 2 saatlıq dərs (``gradebook.DEFAULT_LESSON_HOURS``) — dövrə düşməmək üçün sabit burada təkrarlanır.
_QB_HOURS = 2


def can_download(request, offering) -> bool:
    """Jurnalı aça bilən hər kəs + imtahan mərkəzi üzvü (öz aktiv təşkilatında; superadmin bayrağı sayılmır).

    ``exams.access_policy.is_exam_center_member`` ilə eyni yoxlama — registrar ``apps.exams``-ı import etmir
    (module_deps)."""
    from apps.registrar import journal_access

    if journal_access.can_open_journal(request, offering):
        return True
    user = request.user
    active = getattr(user, "active_organization", None)
    return bool(
        getattr(user, "is_authenticated", False)
        and getattr(user, "is_exam_center", False)
        and active is not None
        and active.pk == offering.organization_id
    )


def annotate_limits(result: dict, offering) -> dict:
    """``limit_qb`` (başlıq) və hər sətrə ``limit_qb`` (tələbənin ÖZ həddi) — q/b SAYI ilə (sahib 2026-12-07).

    Səviyyə dil fənnində limit sabit SAYDIR (10 q/b), qalanlarında icazəli saat ÷ 2 — qridin «limit N q/b»-si ilə eyni
    qayda (``language_level_grading.journal_limit_qb``). Sorğu yoxdur."""
    from apps.registrar import language_level_grading as levels

    count_policy = levels.uses_qb_count_limit(offering)
    result["limit_qb"] = levels.journal_limit_qb(count_policy, result.get("allowed_absence"), _QB_HOURS)
    for row in result.get("rows", ()):
        row["limit_qb"] = levels.journal_limit_qb(count_policy, row.get("allowed_absence"), _QB_HOURS)
    return result


def activity_label(breakdown: dict) -> str:
    """Aktivlik sütununun adı — şablondakı ``act_label`` ilə eyni seçim (sahib 2026-12-05: «Aktivlik» yox)."""
    if breakdown.get("creative"):
        return pgettext("registrar.creative_work", "Fərdi yaradıcılıq işi")
    if breakdown.get("practical") or breakdown.get("level"):
        return pgettext("registrar.activity_label", "Praktiki məşğələ")
    label = breakdown.get("activity_label")
    if label == "both":
        return pgettext("registrar.activity_label", "Seminar / Laboratoriya")
    if label == "lab":
        return pgettext("registrar.activity_label", "Laboratoriya")
    return pgettext("registrar.activity_label", "Seminar")


def qb_text(row: dict) -> str:
    """«3/6» — üzrsüz q/b sayı / tələbənin limiti."""
    count = row.get("qb_count") or 0
    count = int(count) if float(count).is_integer() else float(count)
    return f"{count}/{row.get('limit_qb', 0)}"


def note_text(row: dict) -> str:
    if row.get("barred"):
        return pgettext("registrar.journal", "Qayıb limiti keçib — imtahana buraxılmır")
    if row.get("warning"):
        return f"{pgettext('registrar.journal', 'Qayıb limitinə yaxın')} ({qb_text(row)} q/b)"
    return ""


def exempt_note(row: dict) -> str:
    """«Fəndən azad — yekun bal: 85 (B) · səbəb» — yekun yazılmayıbsa yalnız səbəb (sahib 2026-12-08)."""
    from apps.registrar.exempt_final import status_label

    head = status_label()
    if row.get("score") is not None:
        head = (
            f"{head}: {row['score_display']} ({row['letter']})"
            if row.get("letter")
            else f"{head}: {row['score_display']}"
        )
    return " · ".join(part for part in (head, row.get("reason") or "") if part)


def build_sheet(*, offering, breakdown: dict, finals: dict | None = None, printer: str = "") -> tuple[bytes, str]:
    """«Yekun bal vərəqi» → ``(xlsx bytes, vərəqin kodu)`` — rəsmi forma (sahib 2026-12-08).

    ``finals`` — ``finals.get_offering_results`` (bölünmüş jurnalda ``journal_share_guard.restrict_export``-dan
    keçmiş); verilməsə burada oxunur. Sütun / sətir qaydası :mod:`apps.registrar.final_sheet_rows`-da, görünüş
    :mod:`apps.registrar.final_sheet_xlsx`-də."""
    from apps.registrar import final_sheet_rows as sheet_rows
    from apps.registrar import final_sheet_xlsx as sheet_xlsx
    from core.person_names import person_label

    if finals is None:
        from apps.registrar import finals as finals_module

        finals = finals_module.get_offering_results(offering=offering)
    rows = sheet_rows.sheet_rows(breakdown=breakdown, finals=finals)
    code = sheet_rows.sheet_code(offering, rows)
    header = sheet_xlsx.Header(
        organization=getattr(offering.organization, "name", "") or "",
        teacher=person_label(getattr(offering, "instructor", None)),
        subject=offering.subject.name,
        group=getattr(getattr(offering, "group", None), "name", "") or "",
        period=getattr(getattr(offering, "period", None), "name", "") or "",
    )
    footer = sheet_xlsx.Footer(
        hours=breakdown.get("lesson_hours"),
        has_lab=bool(breakdown.get("has_lab")),
        code=code,
        printer=printer,
        date=timezone.localdate().strftime("%d.%m.%Y"),
    )
    exempt = [(journal_student_name(row["student"]), exempt_note(row)) for row in breakdown.get("exempt_rows") or ()]
    payload = sheet_xlsx.render(
        title=pgettext("registrar.final_sheet", "Yekun bal vərəqi"),
        header=header,
        columns=sheet_rows.columns(breakdown),
        rows=rows,
        exempt_rows=exempt,
        footer=footer,
    )
    return payload, code


def build_workbook(*, offering, breakdown: dict, finals: dict | None = None, printer: str = "") -> bytes:
    """Geriyə uyğun ad — yalnız xlsx bytes (bax :func:`build_sheet`)."""
    return build_sheet(offering=offering, breakdown=breakdown, finals=finals, printer=printer)[0]


__all__ = [
    "activity_label",
    "annotate_limits",
    "build_sheet",
    "build_workbook",
    "can_download",
    "exempt_note",
    "note_text",
    "qb_text",
]
