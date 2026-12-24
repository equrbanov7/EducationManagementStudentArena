"""25 % təkrar imtahanın balına güzəşt (sahib 2026-12-24: «açıq olsun»).

Tamamlanmış 25 % balı əsas imtahanı ƏVƏZ edir — əsas bala verilən güzəşt yekunu dəyişmir, ona görə orada rədd olunur.
Güzəşt 25 % balının ÖZÜNƏ yazılır: ``ResitRecord`` + müraciətin nəticə hadisəsi (``metadata.concession``), əsas imtahan
balına toxunulmur. İcazə, tavan (komponent maksimumu və yekun ≤ 100), qərar verən, səbəb və sənəd qaydaları əsas güzəştlə
EYNİDİR. Fərq: bitmiş dövrdə də açıqdır — təkrar imtahan adətən semestr bitəndən sonra keçirilir.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from . import exam_score_concession as main
from . import exam_score_concession_input as fields
from . import finals, retake_results
from .models import RetakeApplication

#: Formanın ``con_target`` dəyəri.
TARGET = "retake"


@dataclass(frozen=True)
class RetakeConcession:
    """Görünüş üçün nəticə — əsas güzəştin ``ExamScoreEntry``-si ilə eyni iki sahə."""

    old_score: Decimal
    new_score: Decimal


def _application(enrollment, by_user):
    from .exam_score_retake import states_for

    if not main.can_grant(by_user, enrollment.organization):
        raise PermissionDenied(
            pgettext(main._CTX, "Güzəşti yalnız İmtahan Mərkəzinin rəhbəri / əməkdaşı və RİM rəhbəri verə bilər.")
        )
    state = states_for([enrollment.pk])[str(enrollment.pk)]
    if not state.completed:
        raise ValidationError(
            pgettext("registrar.retake", "Güzəşt yalnız nəticəsi yazılmış 25% təkrar imtahanına verilir.")
        )
    return state.application


def _limit(application: RetakeApplication) -> int:
    result = finals.compute_final_result(enrollment=application.enrollment)
    if not main.retake_in_force(result):
        raise ValidationError(
            pgettext("registrar.retake", "Güzəşt yalnız nəticəsi yazılmış 25% təkrar imtahanına verilir.")
        )
    current = application.result_score
    return main.max_amount(
        current=current,
        cap=retake_results.score_cap(application),
        raw_total=main.raw_total({**result, "exam_score": current}),
    )


@transaction.atomic
def record(*, enrollment, amount, evidence, by_user, decided_by_id="", granter_name="", note="", request=None):
    application = _application(enrollment, by_user)
    amount = main.clean_amount(amount)
    options = main.candidates(enrollment.organization, current_user=by_user)
    decider = fields.clean_granter(granter_name, decided_by_id, options)
    note = fields.clean_reason(note)
    fields.clean_document(evidence)
    old, new = retake_results.record_concession(
        actor=by_user,
        organization=enrollment.organization,
        application_id=application.pk,
        amount=amount,
        decider=decider,
        note=note,
        document=evidence or None,
        request=request,
        limit=_limit,
    )
    return RetakeConcession(old, new)


@transaction.atomic
def revoke(*, enrollment, note, by_user, request=None):
    application = _application(enrollment, by_user)
    if not (note or "").strip():
        raise ValidationError(pgettext(main._CTX, "Güzəştin ləğvi üçün qeyd (səbəb) yazılmalıdır."))
    old, new = retake_results.record_concession(
        actor=by_user,
        organization=enrollment.organization,
        application_id=application.pk,
        amount=None,
        decider={"pk": by_user.pk, "name": by_user.get_full_name() or by_user.username},
        note=note.strip(),
        request=request,
    )
    return RetakeConcession(old, new)


def preview(row) -> dict:
    """Dialoqun önbaxışı (sorğusuz) — ``row["rt"]`` qurulandan sonra."""
    rt = row["rt"]
    current = Decimal(rt["effective"])
    cap = int(row["exam_score_max"])
    total = main.raw_total({**row, "exam_score": current})
    return {
        "current": int(current),
        "cap": cap,
        "raw_total": f"{total.normalize():f}",
        "max": main.max_amount(current=current, cap=cap, raw_total=total),
    }


__all__ = ["RetakeConcession", "TARGET", "preview", "record", "revoke"]
