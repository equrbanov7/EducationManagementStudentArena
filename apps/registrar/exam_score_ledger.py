"""İmtahan balının BÖLGÜSÜ — imtahan / apellyasiya / güzəşt + 25 % təkrar imtahan (sahib 2026-12-08).

YENİ HƏQİQƏT MƏNBƏYİ YOXDUR. Effektiv bal əvvəlki kimi tək yerdədir (final → ``FinalGrade.exam_score``, midterm →
jurnalın «Midterm» ``ComponentScore``-u, 25 % → ``ResitRecord.resit_score``). Bu modul yalnız append-only jurnalları
(``ExamScoreEntry`` / ``RetakeApplicationEvent``) oxuyub effektiv balın NƏDƏN ibarət olduğunu deyir — bal vərəqi
(«İmtahan», «İmtahan apellyasiyası», «Güzəşt», «Təkrar imtahan (25%)», «Təkrar imtahan apellyasiyası»), nəticələr
cədvəli və bal daxiletmə ekranı EYNİ qaydanı buradan alır.

Qeydiyyat × imtahan (``final`` / ``midterm``) sətirləri ƏN YENİDƏN KÖHNƏYƏ oxunur (:func:`split_history`):

* **Güzəşt** (``kind="concession"``) — sonuncu QEYRİ-güzəşt sətrindən SONRAKI bütün güzəşt sətirlərinin
  ``new_score − old_score`` deltalarının CƏMİ. Ləğv = mənfi deltalı yeni güzəşt sətri (append-only), ona görə
  «verildi + ləğv edildi» cəmi ``0``-dır. Güzəştdən sonra adi düzəliş / apellyasiya yazılıbsa, həmin sətir balı
  yenidən təyin edib — köhnə güzəşt artıq qüvvədə DEYİL (``0``). ``concession_entry_id`` — qüvvədə olan güzəşt
  varsa (cəm ≠ 0) ƏN SON güzəşt sətrinin id-si, yoxdursa ``""``.
* **Apellyasiya** — güzəşt quyruğu atıldıqdan sonra ən son sətir ``kind="appeal"``-dırsa onun ``new_score``-u,
  yoxdursa ``None`` (``exam_score_appeal.split_entries`` ilə eyni qayda: apellyasiyadan SONRA adi düzəliş gəlibsə,
  apellyasiya artıq qüvvədə deyil).
* **İmtahan** — apellyasiya / güzəştdən ƏVVƏL daxil edilmiş bal: ən son nə apellyasiya, nə güzəşt OLMAYAN sətrin
  ``new_score``-u. Belə sətir yoxdursa (onlayn imtahan → bal ``FinalGrade``-dədir, jurnalda yalnız apellyasiya /
  güzəşt var) — ən köhnə sətrin ``old_score``-u. Sətir ümumiyyətlə yoxdursa lüğətdə açar da YOXDUR — çağıran
  ``FinalGrade`` / ``ComponentScore``-dan oxuyur.

Beləliklə ``ScoreSplit.base + concession`` = effektiv bal (``base`` = apellyasiya varsa o, yoxdursa imtahan).

25 % (:func:`retake_for`): ``ResitRecord`` (bir qeydiyyata bir sətir, qüvvədə olan bal) + onu yazan ən son 25 %
müraciətinin ``RESULT_RECORDED`` hadisələri. Hadisə ``metadata.appeal is True`` və ya ``metadata.appeal_id``
daşıyırsa — təkrar imtahanın APELLYASİYASIDIR. Ən son nəticə hadisəsi apellyasiyadırsa ``appeal`` = qüvvədə olan
bal, ``score`` = ondan əvvəlki ən son QEYRİ-apellyasiya hadisəsinin ``metadata.score``-u (yoxdursa ilk
apellyasiya hadisəsinin ``previous_score``-u). Müraciətsiz köhnə ``ResitRecord`` (``finals.set_resit_score``)
və müraciətin balı ``ResitRecord``-dan sonra başqa yolla dəyişibsə → ``score`` = ``resit_score``, apellyasiya yox.
2026-12-24 (sahib): 25 % balına da güzəşt verilir — ``metadata.concession`` daşıyan hadisə; ``score`` / ``appeal``
güzəştdən əvvəlki dəyərlərdir, ``(appeal və ya score) + concession`` = qüvvədə olan bal.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation

from django.db.models import Exists, F, OuterRef, Subquery

from .models import (
    ExamScoreEntry,
    ExamScoreEntryKind,
    ResitRecord,
    ResitStatus,
    RetakeApplication,
    RetakeApplicationEvent,
    RetakeEventAction,
    RetakeKind,
)

APPEAL = ExamScoreEntryKind.APPEAL.value
CONCESSION = ExamScoreEntryKind.CONCESSION.value
#: 25 % nəticə hadisəsinin ``metadata`` açarı: güzəştin deltası (mətn, «2» / «-2»).
RETAKE_CONCESSION_KEY = "concession"
_ZERO = Decimal(0)


@dataclass(frozen=True)
class ScoreSplit:
    """Bir qeydiyyat × imtahan balının bölgüsü (bax modulun sənədi)."""

    exam: Decimal | None
    appeal: Decimal | None
    concession: Decimal = _ZERO
    concession_entry_id: str = ""

    @property
    def base(self) -> Decimal | None:
        """Güzəştdən ƏVVƏLKİ bal — apellyasiya varsa o, yoxdursa imtahan balı."""
        return self.appeal if self.appeal is not None else self.exam

    @property
    def appeal_delta(self) -> Decimal | None:
        """Apellyasiyanın dəyişdirdiyi bal (``appeal − exam``); hər ikisi olmadıqda ``None``."""
        if self.appeal is None or self.exam is None:
            return None
        return self.appeal - self.exam


@dataclass(frozen=True)
class RetakeSplit:
    """Bir qeydiyyatın 25 % təkrar imtahanı: verilibmi, bal (apellyasiyadan əvvəl), apellyasiya balı."""

    taken: bool
    score: Decimal | None
    appeal: Decimal | None
    application_id: str = ""
    concession: Decimal = _ZERO  # 25 % balına güzəşt (2026-12-24); ``score`` / ``appeal`` güzəştdən ƏVVƏLKİdir


# ── köməkçilər ──────────────────────────────────────────────────────────────


def _decimal(raw) -> Decimal | None:
    if raw is None or isinstance(raw, Decimal):
        return raw
    text = str(raw).strip()
    if not text or text == "—":
        return None
    try:
        value = Decimal(text.replace(",", "."))
    except (InvalidOperation, ValueError):
        return None
    return value if value.is_finite() else None


def _field(entry, *names):
    """Model sətri və ya lüğət (``old_score`` / ``old`` kimi alternativ açarlar) — ilk tapılan dəyər."""
    for name in names:
        if isinstance(entry, dict):
            if name in entry:
                return entry[name]
        elif hasattr(entry, name):
            return getattr(entry, name)
    return None


def _kind(entry) -> str:
    return str(_field(entry, "kind") or "")


def _old(entry):
    return _decimal(_field(entry, "old_score", "old"))


def _new(entry):
    return _decimal(_field(entry, "new_score", "new"))


def _uuids(values) -> list:
    result = []
    for raw in values or ():
        try:
            result.append(raw if isinstance(raw, uuid.UUID) else uuid.UUID(str(raw)))
        except (TypeError, ValueError, AttributeError):
            continue
    return result


# ── imtahan / apellyasiya / güzəşt ──────────────────────────────────────────


def _broken(row, below) -> bool:
    """Sətirlə ondan əvvəlki arasında bal jurnaldan KƏNAR dəyişib (onlayn cəhd ``FinalGrade``-i yazıb, 2026-12-24)."""
    old, new = _old(row), _new(below)
    return old is not None and new is not None and old != new


def _exam_before(rows) -> Decimal | None:
    """Apellyasiya / güzəştdən ƏVVƏLKİ imtahan balı: zəncir qırılıbsa — qırılan sətrin ``old_score``-u."""
    for index, row in enumerate(rows):
        if _kind(row) not in (APPEAL, CONCESSION):
            return _new(row)
        if index + 1 < len(rows) and _broken(row, rows[index + 1]):
            return _old(row)
    return _old(rows[-1])


def reconcile(split, effective) -> ScoreSplit:
    """Bölgü qüvvədə olan bala (``FinalGrade``) uyğun gəlmirsə — balı sonradan onlayn cəhd yazıb: bütöv bal imtahandır."""
    effective = _decimal(effective)
    if split is None or effective is None:
        return split or ScoreSplit(exam=effective, appeal=None)
    if split.base is not None and split.base + split.concession == effective:
        return split
    return ScoreSplit(exam=effective, appeal=None)


def split_history(entries) -> ScoreSplit:
    """Bir qeydiyyat × imtahanın sətirləri (ƏN YENİDƏN KÖHNƏYƏ) → :class:`ScoreSplit`.

    ``entries`` — ``ExamScoreEntry`` sətirləri və ya ``kind`` / ``old_score`` / ``new_score`` (və ya ``old`` /
    ``new``) / ``id`` açarlı lüğətlər. Boş siyahı → ``ScoreSplit(None, None)``. Sorğu YOXDUR.
    """
    rows = list(entries or ())
    if not rows:
        return ScoreSplit(exam=None, appeal=None)
    concession, concession_id, index = _ZERO, "", 0
    while index < len(rows) and _kind(rows[index]) == CONCESSION:
        row = rows[index]
        if index and _broken(rows[index - 1], row):
            break
        concession += (_new(row) or _ZERO) - (_old(row) or _ZERO)
        if not concession_id:
            concession_id = str(_field(row, "id", "pk") or "")
        index += 1
    rest = rows[index:]
    if index and rest and _broken(rows[index - 1], rest[0]):
        exam, appeal = _old(rows[index - 1]), None  # güzəşt onlayn cəhdin yazdığı bala verilib
    else:
        appeal = _new(rest[0]) if rest and _kind(rest[0]) == APPEAL else None
        exam = _exam_before(rows)
    if concession == _ZERO:
        concession_id = ""
    return ScoreSplit(exam=exam, appeal=appeal, concession=concession, concession_entry_id=concession_id)


def ledger_for(enrollment_ids, *, assessments=("final", "midterm"), only_changed=False) -> dict:
    """``{(str(enrollment_id), assessment): ScoreSplit}`` — BİR sorğu.

    Jurnal sətri olmayan qeydiyyat × imtahan lüğətdə YOXDUR (çağıran ``.get`` + ``FinalGrade`` /
    ``ComponentScore``). ``only_changed=True`` — yalnız apellyasiya və ya güzəşt sətri olan cütlər (SQL-də
    ``EXISTS`` ilə süzülür; nəticədə yalnız ``appeal`` / ``concession`` dolu olanlar qalır).
    """
    ids = _uuids(enrollment_ids)
    kinds = [str(value) for value in assessments or ()]
    if not ids or not kinds:
        return {}
    rows = ExamScoreEntry.objects.filter(enrollment_id__in=ids, assessment__in=kinds)
    if only_changed:
        rows = rows.filter(
            Exists(
                ExamScoreEntry.objects.filter(
                    enrollment_id=OuterRef("enrollment_id"),
                    assessment=OuterRef("assessment"),
                    kind__in=(APPEAL, CONCESSION),
                )
            )
        )
    grouped: dict = {}
    values = rows.order_by("enrollment_id", "assessment", "-created_at").values(
        "id", "enrollment_id", "assessment", "kind", "old_score", "new_score"
    )
    for row in values:
        grouped.setdefault((str(row["enrollment_id"]), row["assessment"]), []).append(row)
    result = {}
    for key, history in grouped.items():
        split = split_history(history)
        if only_changed and split.appeal is None and split.concession == _ZERO:
            continue
        result[key] = split
    return result


# ── 25 % təkrar imtahan ─────────────────────────────────────────────────────


def _is_appeal_event(metadata) -> bool:
    metadata = metadata if isinstance(metadata, dict) else {}
    return metadata.get("appeal") is True or bool(metadata.get("appeal_id"))


def _retake_split(score, events) -> tuple:
    """``(score, appeal)`` — ``events`` KÖHNƏDƏN YENİYƏ ``metadata`` lüğətləri; qüvvədə olan bal ``score``-dur."""
    if not events or not _is_appeal_event(events[-1]):
        return score, None
    for metadata in reversed(events):
        if not _is_appeal_event(metadata):
            return _decimal(metadata.get("score")), score
    first = next(metadata for metadata in events if _is_appeal_event(metadata))
    return _decimal(first.get("previous_score")), score


def retake_concession(score, events) -> tuple:
    """``(güzəştin cəmi, güzəştdən əvvəlki bal, qalan hadisələr)`` — sondakı güzəşt hadisələri (ləğv = mənfi delta).

    Güzəştdən SONRA başqa nəticə yazılıbsa (onlayn yoxlama) həmin yazı balı yenidən təyin edib — güzəşt qüvvədə deyil.
    """
    rest, total = list(events), _ZERO
    while rest and rest[-1].get(RETAKE_CONCESSION_KEY) is not None:
        total += _decimal(rest.pop().get(RETAKE_CONCESSION_KEY)) or _ZERO
    return total, score - total, rest


def retake_for(enrollment_ids) -> dict:
    """``{str(enrollment_id): RetakeSplit}`` — ən çoxu İKİ sorğu (``ResitRecord`` + nəticə hadisələri).

    Hər ``ResitRecord`` üçün açar var; ``taken`` = tamamlanıb və bal yazılıb (yoxdursa ``score`` / ``appeal``
    ``None``). ``ResitRecord`` yoxdursa açar da yoxdur.
    """
    ids = _uuids(enrollment_ids)
    if not ids:
        return {}
    latest = RetakeApplication.objects.filter(
        resit_record_id=OuterRef("pk"), kind=RetakeKind.RETAKE_25, result_score__isnull=False
    ).order_by(F("result_recorded_at").desc(nulls_last=True), "-created_at")
    resits = list(
        ResitRecord.objects.filter(enrollment_id__in=ids)
        .annotate(
            application_pk=Subquery(latest.values("pk")[:1]),
            application_score=Subquery(latest.values("result_score")[:1]),
        )
        .values("enrollment_id", "status", "resit_score", "application_pk", "application_score")
    )
    application_ids = [row["application_pk"] for row in resits if row["application_pk"]]
    events: dict = {}
    if application_ids:
        for application_id, metadata in (
            RetakeApplicationEvent.objects.filter(
                application_id__in=application_ids, action=RetakeEventAction.RESULT_RECORDED
            )
            .order_by("application_id", "created_at")
            .values_list("application_id", "metadata")
        ):
            events.setdefault(application_id, []).append(metadata if isinstance(metadata, dict) else {})
    result = {}
    for row in resits:
        score = row["resit_score"]
        taken = row["status"] == ResitStatus.COMPLETED and score is not None
        application_id = row["application_pk"]
        if not taken:
            result[str(row["enrollment_id"])] = RetakeSplit(False, None, None, str(application_id or ""))
            continue
        concession = _ZERO
        if application_id and row["application_score"] == score:
            concession, before, rest = retake_concession(score, events.get(application_id, []))
            base, appeal = _retake_split(before, rest)
        else:
            base, appeal = score, None  # köhnə ResitRecord və ya bal müraciətdən kənar dəyişib
        result[str(row["enrollment_id"])] = RetakeSplit(True, base, appeal, str(application_id or ""), concession)
    return result


__all__ = ["RetakeSplit", "ScoreSplit", "ledger_for", "reconcile", "retake_for", "split_history"]
