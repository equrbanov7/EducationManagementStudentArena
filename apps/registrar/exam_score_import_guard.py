"""Excel idxalı: ön baxış = tətbiq (QA 2026-12-26).

* Ön baxışdan sonra balı dəyişən tələbənin sətri yazılmır: klient ön baxışda gördüyü balı (``seen``) tətbiqlə geri
  göndərir, fərqlidirsə sətir xəta olur (əvvəl ön baxışdan sonra əl ilə yazılmış bal fayldakı ilə əvəz olunurdu).
* Yazılmış balı dəyişən sətir yazıcının rədd edəcəyi haldadırsa (vaxtı keçib, apellyasiya / güzəşt var) bunu ön baxış
  deyir. RİM rəhbəri əl ilə girişdəki kimi təqdimat düzəlişi (``kind=correction``) ilə yazır; başqasına yeni hüquq yoxdur.
"""

from __future__ import annotations

import json
import uuid

from django.utils.translation import pgettext

from . import exam_score_appeal, exam_score_concession
from .exam_score_assessment import ChangeRules, window_closed_error
from .models import ExamScoreEntryKind

_CTX = "registrar.exam_score_import"

#: Tətbiq sorğusunda ön baxışın gördüyü ballar: JSON ``{enrollment_id: seen}``.
SEEN_FIELD = "preview_seen"


def seen_token(current, questions) -> str:
    """Sətrin bazadakı halı: «bal|S1,S2…» — klient onu olduğu kimi geri göndərir."""
    return f"{current or ''}|{','.join(str(int(value)) for value in questions or ())}"


def changed_since_preview_message() -> str:
    return pgettext(_CTX, "Fayl yoxlanandan sonra bu tələbənin balı dəyişib — faylı yenidən yoxlayın.")


def _refuse(item, message) -> None:
    item["status"], item["message"] = "error", message


def _writes(plan, *statuses) -> list:
    return [item for item in plan if item["status"] in statuses]


def refuse_changed(plan, raw) -> list:
    """``raw`` — :data:`SEEN_FIELD` (yoxdursa yoxlama yoxdur); pozuq məlumat = heç nə görünməyib (fail-closed)."""
    if raw is None:
        return plan
    try:
        seen = json.loads(raw)
    except (TypeError, ValueError):
        seen = None
    seen = seen if isinstance(seen, dict) else {}
    for item in _writes(plan, "new", "change"):
        if seen.get(item["enrollment_id"]) != item["seen"]:
            _refuse(item, changed_since_preview_message())
    return plan


def apply_change_rules(plan, *, roster, offering, user, policy, assessment) -> list:
    """Dəyişiklik sətirlərinə yazıcının qaydası: ya ``kind`` qoyulur, ya da sətir öz səbəbi ilə xəta olur."""
    changes = _writes(plan, "change")
    if not changes:
        return plan
    ids = [item["enrollment_id"] for item in changes]
    appeals = exam_score_appeal.latest_appeals(ids, assessment)
    _kept, blocked = exam_score_concession.guard_rows(
        [{"enrollment_id": item["enrollment_id"], "score": item["score"]} for item in changes], assessment
    )
    blocked = {**{key: exam_score_appeal.appeal_locked_message() for key in appeals}, **blocked}
    # Müəllimin jurnalda yazdığı midterm balı — kağız nəticənin İLK köçürülməsidir, pəncərəsi yoxdur.
    free = {str(row["enrollment"].pk) for row in roster["rows"] if row.get("teacher_written")}
    rules = None
    if not policy.locked:  # bitmiş dövrün qaydası ayrıcadır (``exam_score_period_lock``)
        rules = ChangeRules.build(
            user=user, organization=offering.organization, enrollment_ids=ids, assessment=assessment
        )
    for item in changes:
        key = item["enrollment_id"]
        if key in blocked:
            _refuse(item, blocked[key])
        elif rules is None or key in free or rules.window_open(uuid.UUID(key)):
            continue
        elif rules.can_rim_correct:
            item["kind"] = ExamScoreEntryKind.CORRECTION.value
        else:
            _refuse(item, " ".join(window_closed_error(rules.window).messages))
    return plan


__all__ = ["SEEN_FIELD", "apply_change_rules", "changed_since_preview_message", "refuse_changed", "seen_token"]
