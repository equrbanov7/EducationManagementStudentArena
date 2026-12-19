"""Siyahı ekranının SƏTİR və KPI view-modelləri (dizayn təhvili §3.1).

Burada yalnız GÖSTƏRİŞ məntiqi var: domen sorğuları
:mod:`apps.syllabus.services`-dədir, mətnlər :mod:`.labels`-dədir. Bu fayl
ikisini birləşdirib şablonun birbaşa dövr edə biləcəyi sadə dict-lər qaytarır
(şablonda `{% if %}` zənciri qalmasın deyə).

⚠️ «Sillabussuz fənn» sətirləri: müəllimin açılışı (``CourseOffering``) var,
sillabusu YOXDUR. Onlar dizaynda ayrıca sətir kimi görünür (`v —`, 0 %,
«Sillabus yarat») və «Sillabussuz fənn» KPI-nin mənbəyidir. Bu sətirlərin `id`-si
sillabusun deyil, AÇILIŞIN id-sidir — ona görə `kind` sahəsi ilə ayrılır.
"""

from __future__ import annotations

from django.urls import reverse
from django.utils.translation import pgettext_lazy

from apps.syllabus.public import STATUS_NEXT_STEP, SyllabusStatus, approved_edits_enabled, reuse_approval_note

from .labels import NEXT_STEP_TONES, STATUS_TONES
from .list_attribution import DRAFT_PRESERVED, attribution, published_version

_CTX = "accounts.syllabus"

_DASH = "—"

_NOT_CREATED = pgettext_lazy(_CTX, "yaradılmayıb")
_QUEUED = pgettext_lazy(_CTX, "Növbədə")
_REVIEWING = pgettext_lazy(_CTX, "Baxır: %(who)s")
_REVISION_BY = pgettext_lazy(_CTX, "Düzəliş: %(who)s")
_REJECTED_BY = pgettext_lazy(_CTX, "Rədd: %(who)s")
_WAITING_DAYS = pgettext_lazy(_CTX, "%(days)s gündür gözləyir")
_ACTIVE_VERSION = pgettext_lazy(_CTX, "%(version)s aktivdir")
_MIGRATED_APPROVER = pgettext_lazy(_CTX, "Sistem / köçürmə")
_LINKED_TO = pgettext_lazy(_CTX, "Bağlıdır: %(group)s sillabusu")
_LINKED_BEHIND = pgettext_lazy(_CTX, "Mənbədə yeni təsdiqlənmiş versiya var")
_SOURCE_OF = pgettext_lazy(_CTX, "%(count)s qrup bu sillabusa bağlıdır")
_SOURCE_BEHIND = pgettext_lazy(_CTX, "%(count)s bağlı sillabus köhnə versiyadadır")
#: Sahib 2026-10-27: bir sillabus — bir neçə jurnal (``SyllabusShare``).
_SHARED_WITH = pgettext_lazy(_CTX, "Həmçinin bu qruplarda istifadə olunur: %(groups)s")
_SIBLINGS = pgettext_lazy(_CTX, "Bu fənnin bu semestr üçün artıq sillabusu var")
_SIBLINGS_NEXT = pgettext_lazy(
    _CTX, "Bu fənnin bu semestr üçün artıq sillabusu var — bağlaya və ya kopyalaya bilərsiniz"
)

#: Əməl açarı → (etiket, düymə növü). JS açara görə davranır (`data-action`).
ACTION_LABELS = {
    "edit": (pgettext_lazy(_CTX, "Redaktə et"), "primary"),
    "create": (pgettext_lazy(_CTX, "Sillabus yarat"), "primary"),
    "resume": (pgettext_lazy(_CTX, "Davam et"), "primary"),
    "fix": (pgettext_lazy(_CTX, "Düzəlişə davam et"), "primary"),
    "copy": (pgettext_lazy(_CTX, "Keçən ildən köçür"), "secondary"),
    "new_version": (pgettext_lazy(_CTX, "Yeni versiya yarat"), "primary"),
    "view": (pgettext_lazy(_CTX, "Bax"), "secondary"),
    "notes": (pgettext_lazy(_CTX, "Qeydlərə bax"), "secondary"),
    "reason": (pgettext_lazy(_CTX, "Səbəbə bax"), "secondary"),
    "submitted_view": (pgettext_lazy(_CTX, "Göndərilmiş variantı gör"), "secondary"),
    "withdraw": (pgettext_lazy(_CTX, "Geri çağır"), "secondary"),
    "pdf": (pgettext_lazy(_CTX, "PDF yüklə"), "secondary"),
    "history": (pgettext_lazy(_CTX, "Versiya tarixçəsi"), "secondary"),
    # Təkrar istifadə (2026-10-08) — davranış `syllabus_reuse.js`-dədir.
    "reuse": (pgettext_lazy(_CTX, "Mövcud sillabusdan istifadə et"), "primary"),
    "unlink": (pgettext_lazy(_CTX, "Ayır"), "secondary"),
    "sync": (pgettext_lazy(_CTX, "Mənbədən yenilə"), "primary"),
    "propagate": (pgettext_lazy(_CTX, "Bağlı sillabuslara tətbiq et"), "primary"),
}

#: Statusa görə əməl dəsti. ⚠️ TƏSDİQLƏNMİŞ sillabusda «redaktə» YOXDUR —
#: dizayn qaydası: yalnız bax / PDF / tarixçə / yeni versiya.
ACTIONS_BY_STATUS = {
    SyllabusStatus.DRAFT.value: ("resume", "copy"),
    SyllabusStatus.REVISION.value: ("notes", "fix"),
    SyllabusStatus.SUBMITTED.value: ("submitted_view", "withdraw"),
    SyllabusStatus.REVIEW.value: ("submitted_view", "withdraw"),
    SyllabusStatus.APPROVED.value: ("view", "pdf", "history", "new_version"),
    SyllabusStatus.REJECTED.value: ("reason", "new_version"),
    SyllabusStatus.ARCHIVED.value: ("view", "pdf"),
}


def _person(user) -> str:
    if user is None:
        return ""
    full = (user.get_full_name() or "").strip() if hasattr(user, "get_full_name") else ""
    return full or getattr(user, "username", "") or ""


def _days_since(moment, now) -> int:
    if moment is None or now is None:
        return 0
    return max((now - moment).days, 0)


def percent_tone(percent: int) -> str:
    """Tamamlanma zolağının tonu (dizayn: 100 % yaşıl, ≥50 % mavi, qalan sarı)."""
    if percent >= 100:
        return "success"
    if percent >= 50:
        return "primary"
    return "warning"


def approver_text(syllabus, version, *, now=None) -> str:
    """«Status və təsdiqləyən» sütununun ikinci sətri."""
    if version is None:
        return _DASH
    status = version.status
    note = reuse_approval_note(version) if status in _APPROVAL_STATUSES else ""
    if note:
        # Bağlı versiya: təsdiqləyən UYDURULMUR — mənbə qrup göstərilir.
        return f"{note}, {version.approved_at:%d.%m.%Y}" if version.approved_at else note
    if status == SyllabusStatus.APPROVED.value:
        who = _person(version.approved_by) or str(_MIGRATED_APPROVER)
        return f"{who}, {version.approved_at:%d.%m.%Y}" if version.approved_at else who
    if status == SyllabusStatus.ARCHIVED.value:
        who = _person(version.approved_by) or str(_MIGRATED_APPROVER)
        return who or _DASH
    if status == SyllabusStatus.REVISION.value:
        return str(_REVISION_BY) % {"who": _person(version.reviewer) or _DASH}
    if status == SyllabusStatus.REJECTED.value:
        return str(_REJECTED_BY) % {"who": _person(version.reviewer) or _DASH}
    if status == SyllabusStatus.REVIEW.value:
        waited = str(_WAITING_DAYS) % {"days": _days_since(version.submitted_at, now)}
        return f"{str(_REVIEWING) % {'who': _person(version.reviewer) or _DASH}} · {waited}"
    if status == SyllabusStatus.SUBMITTED.value:
        return f"{_QUEUED} · {str(_WAITING_DAYS) % {'days': _days_since(version.submitted_at, now)}}"
    approved = getattr(syllabus, "approved_version", None)
    if approved is not None:
        return str(_ACTIVE_VERSION) % {"version": approved.label}
    return _DASH


_APPROVAL_STATUSES = (SyllabusStatus.APPROVED.value, SyllabusStatus.ARCHIVED.value)


def _reuse_keys(keys, status, reuse, *, own: bool = True) -> tuple:
    """Bağ vəziyyətinə görə əməl dəsti + sətir altı izah (``(keys, note)``).

    ``own=False`` (rəhbər başqasının sətrinə baxır): izah QALIR, bağ əməlləri yox —
    hamısı müəllif əməlidir (servis `author_only`).
    """
    if not reuse:
        return keys, ""
    if not own:
        keys = [key for key in keys if key not in ("new_version", "copy")] if reuse.get("linked") else keys
        if reuse.get("linked"):
            return keys, str(_LINKED_TO) % {"group": reuse.get("source_group") or "—"}
        if reuse.get("linked_count"):
            return keys, str(_SOURCE_OF) % {"count": reuse["linked_count"]}
        return keys, ""
    if reuse.get("linked"):
        # Bağlı dosyenin məzmunu mənbədən gəlir: «Yeni versiya» yox, «Ayır» var.
        keys = [key for key in keys if key not in ("new_version", "copy")] + ["unlink"]
        if reuse.get("behind"):
            keys = ["sync"] + keys
        note = str(_LINKED_TO) % {"group": reuse.get("source_group") or "—"}
        return keys, f"{note} · {_LINKED_BEHIND}" if reuse.get("behind") else note
    if reuse.get("linked_count"):
        if reuse.get("behind_count"):
            keys = ["propagate"] + keys
            return keys, str(_SOURCE_BEHIND) % {"count": reuse["behind_count"]}
        return keys, str(_SOURCE_OF) % {"count": reuse["linked_count"]}
    if reuse.get("siblings") and status == SyllabusStatus.DRAFT.value:
        return ["reuse"] + keys, str(_SIBLINGS)
    return keys, ""


def _actions(keys, *, demote=()):
    rows = []
    for key in keys:
        label, kind = ACTION_LABELS[key]
        rows.append({"key": key, "label": label, "kind": "secondary" if key in demote else kind})
    return rows


#: Sətirdən AYRICA TAM SƏHİFƏYƏ («Detallı bax», `target="_blank"`) keçid.
DETAIL_LABEL = pgettext_lazy(_CTX, "Detallı bax")


def detail_urls(syllabus_id) -> dict:
    """``{"detail", "pdf"}`` — sənəd səhifəsi və onun PDF nüsxəsi.

    Sətir view-modelində saxlanılır ki, şablonda hər dövr üçün ``{% url %}``
    çağırışı olmasın və eyni keçid həm cədvəldə, həm kartda, həm də təsdiq
    növbəsində EYNİ yerdən gəlsin.
    """
    kwargs = {"syllabus_id": str(syllabus_id)}
    return {
        "detail": reverse("accounts:syllabus_detail", kwargs=kwargs),
        "pdf": reverse("accounts:syllabus_detail_pdf", kwargs=kwargs),
    }


def offering_tags(offering) -> dict:
    """QA 2026-12-19 (H/B11): eyni fənnin sətirlərini ayıran qrup adı və «İntensiv» işarəsi (sətir başlığı).

    Adi açılışın qrupu var; intensiv kurs qrupsuzdur (``course_format = intensive``) — etiketi modelin öz
    seçim mətnindən gəlir (``registrar.course_format`` «İntensiv»).  Açılışsız (semestr) dosye üçün boşdur.
    """
    if offering is None:
        return {"group_name": "", "intensive_label": ""}
    group = offering.group if offering.group_id else None
    intensive = bool(getattr(offering, "is_intensive", False))
    return {
        "group_name": getattr(group, "name", "") or "",
        "intensive_label": str(offering.get_course_format_display()) if intensive else "",
    }


def _period_labels(period):
    if period is None:
        return "", ""
    return period.year_display, period.name


#: Yalnız MÜƏLLİFİN edə bildiyi əməllər (servis `author_only` qapısı) — rəhbər
#: başqasının sətrində bunları görmür, əvəzində oxu paneli («Bax») açılır.
AUTHOR_ONLY_ACTIONS = frozenset({"resume", "fix", "withdraw", "copy", "edit"})
#: `syllabus.edit` açarı tələb edən əməllər (əhatə yoxlamasını servis edir).
EDIT_ACTIONS = frozenset({"copy", "new_version", "edit"})


def _is_own(syllabus, viewer) -> bool:
    """``is_author`` ilə eyni qayda — müəllif və ya açılışın müəllimi (əlavə sorğu yox)."""
    user_id = (viewer or {}).get("user_id")
    if user_id is None:
        return True
    if syllabus.author_id == user_id:
        return True
    offering = syllabus.offering if syllabus.offering_id else None
    if offering is not None and syllabus.offering_id in (viewer.get("shared_offering_ids") or ()):
        return True  # bölünmüş jurnalın pay sahibi (sahib 2026-11-15)
    return bool(offering is not None and offering.instructor_id == user_id)


def _viewer_keys(keys, syllabus, viewer) -> tuple:
    """Rəhbərin siyahısında BAŞQASININ sətri: yalnız icra edə biləcəyi əməllər (sahib 2026-10-08)."""
    if viewer is None:
        return list(keys), True
    own = _is_own(syllabus, viewer)
    if not viewer.get("can_edit"):
        keys = [key for key in keys if key not in EDIT_ACTIONS]
    if own:
        return list(keys), True
    trimmed = [key for key in keys if key not in AUTHOR_ONLY_ACTIONS]
    if len(trimmed) != len(keys) and "view" not in trimmed and not set(trimmed) & {"notes", "submitted_view"}:
        trimmed = ["view"] + trimmed
    return trimmed, False


def build_row(syllabus, *, now=None, can_copy: bool = False, reuse=None, viewer=None) -> dict:
    """Mövcud sillabus dosyesindən cədvəl sətri.

    ``reuse`` — ``reuse_context.page_flags``; ``viewer`` — ``{"user_id", "can_edit"}``:
    verilibsə sətrin əməlləri baxanın ÖZ dosyesi olub-olmamasına görə daraldılır.
    """
    current = syllabus.current_version
    version = current
    status = version.status if version is not None else SyllabusStatus.DRAFT.value
    percent = version.completion_percent if version is not None else 0
    year, semester = _period_labels(syllabus.period)
    keys = list(ACTIONS_BY_STATUS.get(status, ()))
    if approved_edits_enabled(version) and not (reuse or {}).get("linked"):
        keys = ["edit"] + [key for key in keys if key != "new_version"]
    if reuse is not None:
        # «Keçən ildən köçür» yalnız BAŞQA semestrdə kopyalana bilən mənbə olanda (page_flags).
        can_copy = bool(reuse.get("previous"))
    if status == SyllabusStatus.DRAFT.value and not can_copy:
        keys = [key for key in keys if key != "copy"]
    keys, own = _viewer_keys(keys, syllabus, viewer)
    keys, reuse_note = _reuse_keys(keys, status, reuse, own=own)
    shared = (reuse or {}).get("shared_groups") or []
    if shared:
        shared_note = str(_SHARED_WITH) % {"groups": ", ".join(shared)}
        reuse_note = f"{reuse_note} · {shared_note}" if reuse_note else shared_note
    urls = detail_urls(syllabus.pk)
    display = published_version(syllabus)
    preserved = display is not None and current is not None and display.pk != current.pk
    if preserved:
        status = display.status
        percent = display.completion_percent
        if "view" not in keys:
            keys = ["view"] + keys
    return {
        **attribution(syllabus=syllabus),
        **offering_tags(syllabus.offering if syllabus.offering_id else None),
        "draft_note": DRAFT_PRESERVED if preserved else "",
        "read_version_id": str(display.pk) if display is not None else "",
        "kind": "syllabus",
        "id": str(syllabus.pk),
        "detail_url": urls["detail"],
        "pdf_url": urls["pdf"],
        "detail_label": DETAIL_LABEL,
        "version_id": str(version.pk) if version is not None else "",
        "code": syllabus.subject.code,
        "name": syllabus.subject.name,
        "program": syllabus.program.display_label if syllabus.program_id else "",
        "year": year,
        "semester": semester,
        "version_label": display.label if display is not None else _DASH,
        "percent": percent,
        "percent_tone": percent_tone(percent),
        "status_key": status,
        "status_label": SyllabusStatus(status).label,
        "status_tone": STATUS_TONES.get(status, "neutral"),
        "approver": approver_text(syllabus, display, now=now),
        "next_step": (
            pgettext_lazy(_CTX, "Düzəlişlər avtomatik təsdiqlənir")
            if "edit" in keys
            else STATUS_NEXT_STEP.get(status, "")
        ),
        "next_tone": NEXT_STEP_TONES.get(status, "default"),
        "touched": version.updated_at if version is not None else syllabus.updated_at,
        "reuse_note": reuse_note,
        "actions": _actions(keys),
    }


def build_missing_row(offering, *, can_copy: bool = False, siblings: int = 0) -> dict:
    """Sillabusu OLMAYAN açılış — «Sillabus yarat» sətri (0 %, versiya yoxdur).

    ``siblings`` > 0: eyni fənnin bu semestr üçün başqa qrupda sillabusu var —
    birinci əməl «Mövcud sillabusdan istifadə et» (bağla / kopyala dialoqu) olur.
    """
    year, semester = _period_labels(offering.period)
    if siblings:
        keys = ["reuse"] + (["copy"] if can_copy else []) + ["create"]
    else:
        keys = ["create"] + (["copy"] if can_copy else [])
    return {
        **attribution(offering=offering),
        **offering_tags(offering),
        "draft_note": "",
        "kind": "missing",
        "id": str(offering.pk),
        # Sillabus dosyesi hələ yoxdur → detal səhifəsi də yoxdur (link gizlənir).
        "detail_url": "",
        "pdf_url": "",
        "detail_label": DETAIL_LABEL,
        "version_id": "",
        "code": offering.subject.code,
        "name": offering.subject.name,
        "program": "",
        "year": year,
        "semester": semester,
        "version_label": _DASH,
        "percent": 0,
        "percent_tone": "warning",
        "status_key": "missing",
        "status_label": pgettext_lazy(_CTX, "Sillabus yoxdur"),
        "status_tone": "danger",
        "approver": _DASH,
        "next_step": (
            _SIBLINGS_NEXT if siblings else pgettext_lazy(_CTX, "Semestr başlayana qədər sillabus yaradılmalıdır")
        ),
        "next_tone": "warning",
        "touched": None,
        "touched_text": _NOT_CREATED,
        "reuse_note": "",
        "actions": _actions(keys, demote=("create",) if siblings else ()),
    }


__all__ = [
    "ACTIONS_BY_STATUS",
    "ACTION_LABELS",
    "AUTHOR_ONLY_ACTIONS",
    "EDIT_ACTIONS",
    "DETAIL_LABEL",
    "detail_urls",
    "approver_text",
    "build_missing_row",
    "build_row",
    "offering_tags",
    "percent_tone",
]
