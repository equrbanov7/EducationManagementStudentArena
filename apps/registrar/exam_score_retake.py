"""«İmtahan balının daxil edilməsi» — 25 % TƏKRAR İMTAHAN xanaları: oxu və uyğunluq (sahib 2026-12-09).

Sahib (RİM rəhbəri): «25 % götürən tələbənin balını yazmaq üçün bir xana olsun; normalda hamıda bağlıdır. Yekun
nəticə olmadan o hissə aktiv ola bilməz. Kimə 25 % şansı verilsə — ondan sonra aktiv olur. Ora yazılan bal son
bal olur. Onun da öz apellyasiyası ola bilər, yanında yazılsın. TEST imtahanında bu hissə avtomatikdir.»

YENİ HƏQİQƏT MƏNBƏYİ YOXDUR. Qüvvədə olan 25 % balı ``ResitRecord.resit_score``-dadır (``retake_results`` yazır),
bölgüsü (bal / apellyasiya) ``exam_score_ledger.retake_for``-dan gəlir; yekun / hərf ``finals.compute_final_result``-un
mövcud qaydası ilə (tamamlanmış 25 % əsas imtahan balını ƏVƏZ edir — ``finals.effective_exam_score``).

Uyğunluq (:func:`states_for`, yazı modulu ``exam_score_retake_write`` EYNİ qaydanı tətbiq edir):

* **Yekun nəticə** — əsas final balı yazılıb (``FinalGrade.exam_score``; siyahı sətrinin ``has_score``-u);
* **Verilmiş şans** — həmin qeydiyyatın ƏN SON ``exam_granted`` / ``completed`` 25 % müraciəti (``retake_chance``
  «25 % müraciəti» səbəbi ilə şans verilib və ya nəticə yazılıb); ondan SONRA yaranmış, hələ şans verilməmiş müraciət
  varsa xana bağlıdır (yeni cəhd gözlənilir);
* **Test** — şans qeydinin ``exam_type == "test"``-dirsə bal onlayn cəhddən körpü ilə gəlir (``exam_bridge``) —
  xana yalnız RİM təqdimatı rejimində açılır (əsas imtahanın testdən gələn S-xanaları ilə eyni qayda);
* **Pəncərə** — ilk əl yazısını edən istifadəçi ``exam.score_edit_minutes`` ərzində sənədsiz dəyişir, sonra yalnız
  RİM təqdimatı və ya apellyasiya (``exam_score_assessment.ChangeRules`` — əsas imtahanla eyni);
* **Apellyasiya xanası** — yalnız nəticəsi yazılmış (tamamlanmış) müraciətdə və apellyasiya yazan rollara.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from django.utils import timezone
from django.utils.translation import pgettext

from core.media_urls import protected_media_url

from .exam_score_ledger import retake_for
from .models import (
    ExamChanceGrant,
    ExamChanceReason,
    RetakeApplication,
    RetakeApplicationEvent,
    RetakeEventAction,
    RetakeKind,
    RetakeStatus,
)
from .models.retake import ACTIVE_STATUSES

_CTX = "registrar.exam_score_retake"

#: POST açarları — imtahan xanasının ``score__<enr>`` / ``appeal__<enr>`` qardaşları.
SCORE_PREFIX = "retake__"
APPEAL_PREFIX = "retake_appeal__"
#: «Digər» — əl ilə yazılan müəllim adının uzunluq hədləri.
APPEAL_TEACHER_NAME_MIN, APPEAL_TEACHER_NAME_MAX = 3, 200

#: Xananın açıla biləcəyi statuslar: şans verilib (ilk yazı) və ya nəticə yazılıb (düzəliş / apellyasiya).
OPEN_STATUSES = frozenset({RetakeStatus.EXAM_GRANTED, RetakeStatus.COMPLETED})
#: Hələ şans verilməmiş aktiv müraciət — yeni cəhd gözlənilir.
PENDING_STATUSES = frozenset(set(ACTIVE_STATUSES) - {RetakeStatus.EXAM_GRANTED})
#: Hadisə metadata-sında əl yazısının növü (``retake_results.record_entry_result``).
ENTRY_KEY = "entry"


# ── Mesajlar (xananın «niyə bağlıdır» izahı və server xətası — EYNİ mətn) ─────


def no_final_message() -> str:
    return pgettext(_CTX, "Əvvəlcə yekun imtahanın nəticəsi yazılmalıdır — sonra 25% təkrar imtahan xanası açılır.")


def no_chance_message() -> str:
    return pgettext(_CTX, "Tələbəyə 25% təkrar imtahan şansı verilməyib — xana şans verildikdən sonra açılır.")


def pending_message() -> str:
    return pgettext(_CTX, "Tələbənin yeni 25% müraciətinə hələ imtahan şansı verilməyib.")


def auto_message() -> str:
    return pgettext(
        _CTX, "Test imtahanı — təkrar imtahanın balı onlayn cəhddən avtomatik gəlir (düzəliş yalnız RİM təqdimatı ilə)."
    )


def appeal_lock_message() -> str:
    return pgettext(
        _CTX, "Təkrar imtahanın apellyasiya balı var — dəyişikliyi «Təkrar imtahan apellyasiyası» xanasında edin."
    )


def final_lock_message() -> str:
    return pgettext(
        _CTX, "Təkrar imtahanın balı təsdiqlənib — dəyişiklik yalnız apellyasiya və ya RİM təqdimatı ilə mümkündür."
    )


def no_result_message() -> str:
    return pgettext(_CTX, "Əvvəlcə təkrar imtahanın balı yazılmalıdır — apellyasiya ondan sonra yazılır.")


def appeal_role_message() -> str:
    return pgettext(_CTX, "Təkrar imtahanın apellyasiya balını yalnız RİM rəhbəri və İmtahan Mərkəzi yazır.")


def appeal_note_message() -> str:
    return pgettext(_CTX, "Apellyasiya düzəlişi üçün səbəbi yazın.")


def appeal_teacher_message() -> str:
    return pgettext(_CTX, "Apellyasiya düzəlişini edən müəllimi seçin.")


def appeal_teacher_required_message() -> str:
    """Sahib 2026-12-15: finalda və 25 %-də müəllimin adı MƏCBURİDİR (siyahıdan və ya «Digər» ilə), səbəb yox."""
    return pgettext(_CTX, "Apellyasiya düzəlişini edən müəllimi seçin və ya siyahıda yoxdursa adını, soyadını yazın.")


def clean_teacher_name(raw) -> str:
    """Əl ilə yazılmış ad, soyad: boşluqlar yığılır; 3 simvoldan qısadırsa ad sayılmır."""
    name = " ".join(str(raw or "").split())[:APPEAL_TEACHER_NAME_MAX]
    return name if len(name) >= APPEAL_TEACHER_NAME_MIN else ""


# ── Apellyasiya düzəlişini edən müəllim (sahib 2026-12-13) ───────────────────


def appeal_teacher_choices(offering) -> list:
    """``[{"id", "name"}]`` — təkrar imtahanın apellyasiya düzəlişini edə bilən müəllimlər: açılışın müəllimi +
    aktiv jurnal paylaşımlarının müəllimləri (kağız apellyasiyasında da attribusiya ``offering.instructor``-adır —
    ``exam_score_appeals``). Modal bu siyahını göstərir; server yazıda eyni çoxluğa görə yoxlayır."""
    from .models import JournalShare

    seen: dict = {}

    def _add(user) -> None:
        if user is not None and getattr(user, "pk", None) and user.pk not in seen:
            seen[user.pk] = {"id": str(user.pk), "name": user.get_full_name() or user.username}

    _add(getattr(offering, "instructor", None))
    for share in JournalShare.objects.filter(offering=offering, is_active=True).select_related("teacher"):
        _add(share.teacher)
    # Sahib 2026-12-13 (ardı): modalda axtarış var — fənnin müəllimləri yuxarıda qalır, sonra təşkilatın digər
    # müəllimləri (yoxlayan seçicisi ilə eyni çoxluq, 2 sorğu). Siyahıda yoxdursa ad modalda əl ilə yazılır.
    from .exam_score_roster import teachers_for_organization

    choices = list(seen.values())
    known = {choice["id"] for choice in choices}
    for row in teachers_for_organization(organization=getattr(offering, "organization", None)):
        if row["id"] not in known:
            known.add(row["id"])
            choices.append(row)
    return choices


def appeal_teacher_names(offering) -> dict:
    """``{str(id): ad}`` — serverin yazıda ad həlli üçün (klientə etibar yoxdur)."""
    return {choice["id"]: choice["name"] for choice in appeal_teacher_choices(offering)}


# ── Vəziyyət ─────────────────────────────────────────────────────────────────


@dataclass
class RetakeState:
    """Bir qeydiyyatın 25 % vəziyyəti (sorğusuz istifadə olunur)."""

    application: RetakeApplication | None = None
    pending: bool = False
    exam_type: str = ""
    score: object = None  # qüvvədə olan bal apellyasiyadan ƏVVƏL (Decimal | None)
    appeal: object = None  # təkrar imtahanın apellyasiya balı (Decimal | None)
    concession: int = 0  # 25 % balına qüvvədə olan güzəşt (2026-12-24)
    initial: tuple | None = None  # (actor_id, created_at) — ilk ƏL yazısı (pəncərə üçün)
    events: list = field(default_factory=list)
    grant_document_url: str = ""  # verilmiş şansın icazə sənədi (bal ekranında açılır — sahib 2026-12-13)
    grant_document_name: str = ""
    receipt_url: str = ""  # verilmiş şansın ödəniş çeki (varsa; istəyə bağlı)

    @property
    def granted(self) -> bool:
        return self.application is not None and not self.pending

    @property
    def completed(self) -> bool:
        return self.granted and self.application.status == RetakeStatus.COMPLETED and self.score is not None

    @property
    def auto(self) -> bool:
        return self.exam_type in ("test", "mixed")  # yalnız onlayn verilən formatlar


def _key(value) -> str:
    return str(value)


def _current(applications) -> tuple:
    """``(qüvvədə olan müraciət, ondan sonra gözləyən var?)`` — ``applications`` köhnədən yeniyə."""
    current, pending = None, False
    for application in applications:
        if application.status in OPEN_STATUSES:
            current, pending = application, False
        elif application.status in PENDING_STATUSES:
            pending = True
    return current, pending


def states_for(enrollment_ids) -> dict:
    """``{str(enrollment_id): RetakeState}`` — BÜTÜN qeydiyyatlar üçün (müraciətsiz → boş vəziyyət); ≤ 5 sorğu."""
    ids = [value for value in enrollment_ids if value]
    states = {_key(value): RetakeState() for value in ids}
    if not ids:
        return states
    by_enrollment: dict = {}
    for application in RetakeApplication.objects.filter(enrollment_id__in=ids, kind=RetakeKind.RETAKE_25).order_by(
        "created_at"
    ):
        by_enrollment.setdefault(_key(application.enrollment_id), []).append(application)
    app_ids = [a.pk for apps in by_enrollment.values() for a in apps]
    exam_types: dict = {}
    grant_docs: dict = {}
    if app_ids:
        # Köhnədən yeniyə — hər müraciət üçün SON şans qeydi qalır (növ + sənəd / çek keçidləri bal ekranında).
        for grant in ExamChanceGrant.objects.filter(
            application_id__in=app_ids, reason=ExamChanceReason.RETAKE_25
        ).order_by("created_at"):
            exam_types[grant.application_id] = grant.exam_type or ""
            grant_docs[grant.application_id] = {
                "document_url": protected_media_url(grant.document) if grant.document else "",
                "document_name": grant.document_name or "",
                "receipt_url": protected_media_url(grant.payment_receipt) if grant.payment_receipt else "",
            }
    events = _events(app_ids)
    splits = retake_for(ids)
    for key, applications in by_enrollment.items():
        state = states[key]
        current, pending = _current(applications)
        state.application, state.pending = current, pending
        state.events = [row for a in applications for row in events.get(a.pk, [])]
        if current is None:
            continue
        state.exam_type = exam_types.get(current.pk, "")
        docs = grant_docs.get(current.pk) or {}
        state.grant_document_url = docs.get("document_url", "")
        state.grant_document_name = docs.get("document_name", "")
        state.receipt_url = docs.get("receipt_url", "")
        split = splits.get(key)
        if split is not None and split.taken and split.application_id in ("", str(current.pk)):
            state.score, state.appeal, state.concession = split.score, split.appeal, int(split.concession)
        state.initial = next(
            (
                (row["actor_id"], row["created_at"])
                for row in events.get(current.pk, [])
                if row["manual"] and not row["appeal"]
            ),
            None,
        )
    return states


def _events(app_ids) -> dict:
    """``{application_id: [hadisə lüğəti, …]}`` — nəticə hadisələri köhnədən yeniyə (tarixçə + pəncərə)."""
    if not app_ids:
        return {}
    grouped: dict = {}
    for event in RetakeApplicationEvent.objects.filter(
        application_id__in=app_ids, action=RetakeEventAction.RESULT_RECORDED
    ).order_by("created_at"):
        metadata = event.metadata if isinstance(event.metadata, dict) else {}
        appeal = metadata.get("appeal") is True or bool(metadata.get("appeal_id"))
        grouped.setdefault(event.application_id, []).append(
            {
                "actor_id": event.actor_id,
                "created_at": event.created_at,
                "date": timezone.localtime(event.created_at).strftime("%d.%m.%Y %H:%M"),
                "old": _int_text(metadata.get("previous_score")) or "—",
                "new": _int_text(metadata.get("score")) or "—",
                "appeal": appeal,
                "concession": f"{int(metadata['concession']):+d}" if metadata.get("concession") else "",
                "decided_by": str(metadata.get("decided_by_name") or ""),
                "manual": bool(metadata.get(ENTRY_KEY)) or metadata.get("appeal") is True,
                "online": bool(metadata.get("attempt_id")),
                "label": pgettext(_CTX, "Güzəşt") if metadata.get("concession") else history_label(appeal),
                "by": event.actor_name or "—",
                "appeal_teacher": str(metadata.get("appeal_teacher_name") or ""),
                "note": event.note,
                "document_url": protected_media_url(event.document) if event.document else "",
            }
        )
    return grouped


def history_label(appeal) -> str:
    return pgettext(_CTX, "Təkrar imtahan apellyasiyası") if appeal else pgettext(_CTX, "Təkrar imtahan (25%)")


def _int_text(value) -> str:
    if value in (None, ""):
        return ""
    try:
        return str(int(float(str(value))))
    except (TypeError, ValueError):
        return ""


def _effective(state):
    base = state.appeal if state.appeal is not None else state.score
    return None if base is None else base + state.concession


# ── Siyahı sətri ─────────────────────────────────────────────────────────────


def _score_gate(state, *, has_final) -> str:
    """Bal xanasının bağlı olma səbəbi (boş = açıq — rejim tələbi ayrıca, :func:`attach_rows`)."""
    if not has_final:
        return no_final_message()
    if state.application is None:
        return no_chance_message()
    if state.pending:
        return pending_message()
    if state.appeal is not None:
        return appeal_lock_message()
    return ""


def attach_rows(rows, *, user, can_appeal, correction_mode=False, window=None, now=None, locked=False) -> None:
    """Hər FİNAL siyahı sətrinə ``row["rt"]`` lüğəti (şablon + JS-in oxuduğu hər şey) — ≤ 5 sorğu.

    ``score_on`` / ``appeal_on`` — xana açıqdır (deyilsə ``*_why`` izahı tooltip-dir); ``needs_mode`` — açıqdır,
    amma yalnız «RİM təqdimatı» rejimində (test balı və ya pəncərə bitib; JS rejimə görə açır).
    ``locked`` — bitmiş dövr, düzəliş rejimi yoxdur: yazılmış bal dəyişmir, xana əvvəlcədən bağlıdır. Apellyasiya isə
    bitmiş dövrdə də açıqdır — təkrar imtahan semestrdən sonra keçirilir (sahib 2026-12-24).
    """
    from .exam_score_assessment import edit_window
    from .exam_score_concession import locked_message

    rows = list(rows or [])
    states = states_for([row["enrollment"].pk for row in rows])
    window = window or edit_window()
    now = now or timezone.now()
    user_id = getattr(user, "pk", None)
    for row in rows:
        state = states.get(_key(row["enrollment"].pk)) or RetakeState()
        has_final = bool(row.get("has_score"))
        why = _score_gate(state, has_final=has_final)
        deadline = None
        if state.completed and state.initial and state.initial[0] == user_id and user_id is not None:
            deadline = state.initial[1] + window
        open_window = deadline is not None and now <= deadline and not locked
        needs_mode = ""
        if not why and not correction_mode:
            if state.auto:
                needs_mode = "correction"
            elif state.completed and not open_window:
                needs_mode = "correction"
        appeal_why = ""
        if not has_final or not state.granted:
            appeal_why = why or no_chance_message()
        elif not state.completed:
            appeal_why = no_result_message()
        elif not can_appeal:
            appeal_why = appeal_role_message()
        if state.concession:
            why = appeal_why = locked_message()
            needs_mode = ""
        row["rt"] = {
            "application_id": str(state.application.pk) if state.application is not None else "",
            "score": _int_text(state.score),
            "appeal": _int_text(state.appeal),
            "score_on": not why,
            "score_why": why or (auto_message() if state.auto else final_lock_message() if needs_mode else ""),
            "needs_mode": needs_mode,
            "auto": state.auto,
            "edit_until": deadline.isoformat() if open_window else "",
            "appeal_on": not appeal_why,
            "appeal_why": appeal_why,
            "completed": state.completed,
            "effective": _int_text(_effective(state)),
            "concession": f"{state.concession:+d}" if state.concession else "",
            "concession_entry": (
                next((e for e in reversed(state.events) if e["concession"]), None) if state.concession else None
            ),
            "granted": state.granted,
            "status": state.application.status if state.application is not None else "",
            "grant_document_url": state.grant_document_url,
            "grant_document_name": state.grant_document_name,
            "receipt_url": state.receipt_url,
            "events": state.events,
        }


__all__ = [
    "APPEAL_PREFIX",
    "ENTRY_KEY",
    "OPEN_STATUSES",
    "RetakeState",
    "SCORE_PREFIX",
    "appeal_lock_message",
    "appeal_note_message",
    "appeal_role_message",
    "appeal_teacher_choices",
    "appeal_teacher_message",
    "appeal_teacher_names",
    "attach_rows",
    "auto_message",
    "final_lock_message",
    "history_label",
    "no_chance_message",
    "no_final_message",
    "no_result_message",
    "pending_message",
    "states_for",
]
