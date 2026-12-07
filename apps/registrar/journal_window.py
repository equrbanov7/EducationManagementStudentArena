"""Jurnal grid-inin DƏRS PƏNCƏRƏSİ (QA 2026-09-05 P1-8).

555 tələbə × 226 dərs olan açılışda bütün xanalar bir səhifəyə render olunurdu:
41.5 MB HTML, 6.3 s (düzəliş rejimində 17.8 s) — brauzer donurdu. Həll: qrid
eyni anda yalnız bir DƏRS PƏNCƏRƏSİ (sütun dilimi) göstərir.

VACİB: pəncərə YALNIZ göstərişə aiddir. Qayıb saatı, giriş balı, buraxılış
qərarı və q/b sayğacı `gradebook.get_offering_journal` içində HƏMİŞƏ bütün
dərslər üzrə hesablanır — əks halda pəncərə rəqəmləri təhrif edərdi.
"""

from __future__ import annotations

from django.utils.translation import pgettext

#: Bir səhifədə göstərilən dərs sütunlarının default sayı.
#: Sahib 2026-12-02: müəllimlər (eyni müəllim iki dəfə) «köhnə dərslər itib» zənn etdi — default 20 idi. İndi 30:
#: ≤ 30 dərsli jurnal (semestrin çoxu) BÜTÜNLÜKLƏ görünür, səhifələmə yoxdur; 30-dan çox olanda pəncərə 30-dur və
#: «Əvvəlki dərslər (N)» düyməsi gizlənən dərslərin sayı ilə qabarıq göstərilir. ``?lw=`` / ``?lw=0`` olduğu kimi.
DEFAULT_LESSON_WINDOW = 30

#: Sahib 2026-12-07: «neçə dərs varsa, sona qədər sürüşdürə bilməlisən» — pəncərə ilə 38 dərsli jurnalda grid 30-cu
#: sütunda dayanırdı, köhnə dərslər isə yuxarıdakı mövzu planında görünürdü. İndi ``?lw=`` verilməyəndə BÜTÜN dərslər
#: göstərilir; pəncərə yalnız xana sayı (tələbə × dərs) bu həddi keçəndə qayıdır (555×226 açılış — P1-8). Prod-da bir
#: xana ≈ 1.3 KB HTML-dir: 6 000 xana ≈ 8 MB-a qədər; adi qrup (25 × 60 = 1 500) və axın mühazirəsi (120 × 45) sığır.
CELL_BUDGET = 6000

#: İstifadəçiyə təklif olunan pəncərə ölçüləri («hamısı» üçün 0). 20 köhnə keçidlər (``?lw=20``) üçün qalır.
WINDOW_CHOICES = (10, 20, 30, 50, 0)


def resolve_window(total: int, *, limit, offset) -> tuple[int, int]:
    """(window_size, window_offset) — hədləri təhlükəsiz normallaşdırır."""
    window_offset = max(0, int(offset or 0))
    if not limit:
        return (total or 1), 0
    window_size = max(1, int(limit))
    if window_offset >= total:
        window_offset = max(0, total - window_size)
    return window_size, window_offset


def window_meta(*, total: int, shown: int, size: int, offset: int, newest_first: bool) -> dict:
    """Şablondakı naviqasiya zolağı üçün meta."""
    return {
        "enabled": total > shown,
        "size": size,
        "offset": offset,
        "total": total,
        "shown": shown,
        "has_prev": offset > 0,
        "has_next": offset + shown < total,
        # Pəncərədən kənarda qalan KÖHNƏ dərslərin sayı — «Əvvəlki dərslər (N)» (sahib 2026-12-02).
        "older_count": max(0, total - offset - shown) if newest_first else offset,
        "default_size": DEFAULT_LESSON_WINDOW,
        "prev_offset": max(0, offset - size),
        "next_offset": offset + size,
        # Göstərilən aralığın xronoloji nömrələri (köhnədən yeniyə sabit nömrələmə).
        # Sütun sırası tərs olsa da etiket ARTAN oxunur: «13–32 / 32 dərs».
        "first_seq": (total - offset - shown + 1) if newest_first else (offset + 1),
        "last_seq": (total - offset) if newest_first else (offset + shown),
        "choices": WINDOW_CHOICES,
    }


def lesson_summaries(lessons, enrollments, mark_map, total_students: int) -> dict:
    """Sütun başlığındakı gün özəti (i/e · q/b · üq · bal) — əlavə SORĞU YOX.

    Yalnız GÖRÜNƏN dərslər üçün hesablanır: əvvəl 226 dərs × 555 tələbə = 125 min
    iterasiya hər səhifə yükündə gedirdi (QA 2026-09-05 P1-8).
    """
    from apps.registrar.lab_groups import applies, is_split
    from apps.registrar.models.grading_choices import AttendanceStatus

    summary: dict = {}
    for lesson in lessons:
        ie = qb = uq = scored = 0
        # Qruplu lab / seminar alt qrupu dərsi (sahib 2026-11-06/07): məxrəc yalnız həmin qrupun tələbələridir.
        split = is_split(lesson)
        audience = [row for row in enrollments if applies(lesson, row)] if split else enrollments
        for enrollment in audience:
            mark = mark_map.get((enrollment.id, lesson.id))
            if mark is None:
                continue
            if mark.status == AttendanceStatus.ABSENT:
                qb += 1
            elif mark.status == AttendanceStatus.EXCUSED:
                uq += 1
            else:
                ie += 1
            if mark.score is not None:
                scored += 1
        summary[lesson.id] = {
            "ie": ie,
            "qb": qb,
            "uq": uq,
            "scored": scored,
            "total": len(audience) if split else total_students,
            "marked": ie + qb + uq,
        }
    return summary


def default_size(offering) -> int:
    """``?lw=`` verilməyəndə pəncərə ölçüsü: 0 (bütün dərslər) və ya böyük jurnalda ``DEFAULT_LESSON_WINDOW``.

    Sahib 2026-12-07: grid həmişə sonuncu (ən köhnə) dərsə qədər sürüşməlidir — yalnız xana sayı ``CELL_BUDGET``-i
    keçən nəhəng açılışda (axın × yüzlərlə dərs) brauzer donmasın deyə pəncərə saxlanılır. İki ucuz ``COUNT``."""
    if offering is None:
        return DEFAULT_LESSON_WINDOW
    from apps.registrar.models import Enrollment

    lessons = offering.lessons.count()
    if lessons <= DEFAULT_LESSON_WINDOW:
        return 0
    students = offering.enrollments.filter(
        status=Enrollment.Status.ENROLLED, organization_id=offering.organization_id
    ).count()
    return 0 if lessons * max(students, 1) <= CELL_BUDGET else DEFAULT_LESSON_WINDOW


def resolve_request_window(request, offering=None):
    """`?lw=` (pəncərə ölçüsü) və `?lo=` (başlanğıc) — təhlükəsiz oxunuş.

    `?lw=` yoxdursa və ya naməlumdursa ölçü :func:`default_size`-dır (adətən «hamısı»); `?lw=0` = «hamısını göstər»,
    zibil dəyər istisna vermir. View-dan ayrıdır ki, jurnal görünüşü modul büdcəsini aşmasın (QA 2026-09-05 P1-8).
    """
    try:
        size = int(request.GET["lw"])
    except (KeyError, TypeError, ValueError):
        size = None
    if size is None or (size and size not in WINDOW_CHOICES):
        size = default_size(offering)
    try:
        offset = int(request.GET.get("lo", 0))
    except (TypeError, ValueError):
        offset = 0
    return size, offset


def resolve_request_kind(request, offering) -> str:
    """`?kind=` — jurnalın içindəki dərs tipi süzgəci (sahib tələbi 2026-09-06).

    Siyahıdakı «Mühazirə / Seminar / Laboratoriya» pilləsi jurnala da keçir.
    Hələ yazılmamış, amma yükdə/cədvəldə planlaşdırılmış növ də saxlanır.
    """
    from apps.registrar.journal_planned_kinds import available_kinds
    from apps.registrar.models import SlotKind

    kind = (request.GET.get("kind") or "").strip()
    if kind not in dict(SlotKind.choices):
        return ""
    if kind not in available_kinds(offering):
        return ""
    return kind


def nav_query(request, *, drop=()) -> str:
    """Cari query-dən `drop` açarlarını çıxarıb urlencode edir (sonda `&` YOX).

    `?lw=…` kimi yalnız-sorğu keçidləri bütün query-ni əvəz edir; şablon bu
    qalığı əvvələ qoyaraq seçilmiş tipi/tabı saxlayır.
    """
    if request is None:
        return ""
    params = request.GET.copy()
    for key in drop:
        params.pop(key, None)
    return params.urlencode()


def grid_nav_context(request, offering, *, selected_kind: str, active_tab: str) -> dict:
    """Grid naviqasiyasının şablon açarları (tip pillələri + qorunan query).

    View-da ayrı-ayrı sətirlər kimi yazılmır — jurnal görünüşü modul büdcəsinə
    (600 sətir) sığmalıdır, bax P1-8 şərhi.
    """
    return {
        "journal_kind": selected_kind,
        # Sahib 2026-11-08: jurnalın içində «Hamısı / Mühazirə / Seminar / Laboratoriya» düymələri YOXDUR — növ
        # (və lab qrupu) siyahıdan seçilir, ``?kind=`` süzgəci işləməyə davam edir.
        "journal_kind_tabs": [],
        "journal_nav_query": nav_query(request, drop=("lw", "lo", "page")),
        "journal_kind_query": nav_query(request, drop=("kind", "lo", "page")),
    }


def kind_tabs(offering, selected_kind: str) -> list:
    """Jurnal başlığındakı tip pillələri — mövcud və planlaşdırılmış növlər."""
    from apps.registrar.journal_planned_kinds import available_kinds
    from apps.registrar.models import SlotKind
    from apps.registrar.practical_label import kind_choices

    labels = dict(kind_choices(offering, dict(SlotKind.choices)))  # «praktiki» açılış: seminar → «Praktiki məşğələ»
    present = available_kinds(offering)
    tabs = [{"value": "", "label": pgettext("registrar.journal", "Hamısı"), "active": not selected_kind}]
    for value, _label in SlotKind.choices:
        if value in present:
            tabs.append({"value": value, "label": str(labels[value]), "active": selected_kind == value})
    # Tək tip varsa seçim mənasızdır — pillələr gizlədilir.
    return tabs if len(tabs) > 2 else []


__all__ = [
    "CELL_BUDGET",
    "DEFAULT_LESSON_WINDOW",
    "WINDOW_CHOICES",
    "default_size",
    "grid_nav_context",
    "kind_tabs",
    "lesson_summaries",
    "nav_query",
    "resolve_request_kind",
    "resolve_request_window",
    "resolve_window",
    "window_meta",
]
