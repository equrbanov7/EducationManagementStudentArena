"""«İmtahan balının daxil edilməsi» — yadda saxlamadan sonrakı yoxlamanın nəticəsi (sahib 2026-12-12).

POST (``exam_score_entry._handle_save``) yazıdan sonra bazadan yoxlayır (``registrar.exam_score_verify``) və
nəticəni SESSİYAYA bir dəfəlik qoyur — redirect-dən sonrakı render (eyni açılış × imtahan) onu götürüb siyahının
üstündəki xəbərdarlıq zolağına verir (``_verify_banner.html``):

* ``unsaved`` — bazada olmayan göndərişlər (``[{"id", "name", "value"}]``) — zolaqda ad-ad göstərilir;
* ``refused`` — yazıcının öz mesajı ilə rədd etdiyi qeydiyyatlar — brauzer yoxlaması
  (``exam_score_entry_verify.js``) onları ikinci dəfə «yadda saxlanmadı» kimi saymır (mesajları artıq var);
* ``problems`` — həmin rəddlər ad + yazılan bal + səbəb ilə (QA 2026-12-19, agent E/B3): əvvəl yalnız 3 saniyəlik toast
  idi, səhifə bazadakı balı göstərirdi — yazılan bal izsiz itirdi. İndi zolaqda qalıcı görünür.
"""

from __future__ import annotations

import time

SESSION_KEY = "ese_save_verify"
PROBLEMS_TTL = 30 * 60  # yazılmayan sətirlərin siyahısı növbəti yazıya qədər, ən çox 30 dəq qalır (J/B5)


def _slot(offering_id, assessment) -> str:
    return f"{offering_id}:{assessment or 'final'}"


MAX_PROBLEMS = 200


def remember(request, *, offering_id, assessment, unsaved, refused, problems=()) -> None:
    """Növbəti render üçün yoxlama nəticəsi (yalnız bu açılış × imtahan; köhnə nəticə əvəz olunur)."""
    session = getattr(request, "session", None)
    if session is None:
        return
    store = dict(session.get(SESSION_KEY) or {})
    store[_slot(offering_id, assessment)] = {
        "unsaved": [
            {"id": str(item["id"]), "name": str(item["name"]), "value": str(item.get("value", ""))} for item in unsaved
        ],
        "refused": sorted({str(key) for key in refused}),
        "problems": [
            {"name": str(item["name"]), "value": str(item.get("value", "")), "message": str(item["message"])}
            for item in list(problems)[:MAX_PROBLEMS]
        ],
    }
    session[SESSION_KEY] = store


def pop(request, *, offering_id, assessment) -> dict:
    """Bir dəfəlik nəticə (yoxdursa boş): ``{"unsaved": [...], "refused": "id,id", "checked": bool}``."""
    session = getattr(request, "session", None)
    empty = {"unsaved": [], "refused": "", "problems": [], "checked": False}
    if session is None or not session.get(SESSION_KEY):
        return empty
    store = dict(session.get(SESSION_KEY) or {})
    slot = _slot(offering_id, assessment)
    result = store.pop(slot, None)
    if result is None:
        return empty
    problems = list(result.get("problems") or [])
    sticky = bool(result.get("sticky"))
    now = int(time.time())
    if problems and (not sticky or now - int(result.get("at") or 0) < PROBLEMS_TTL):
        # QA 2026-12-19 (J/B5): yazılmayan sətirlərin siyahısı (ad + yazılan dəyər + səbəb) BİR yeniləmədən sonra
        # itirdi — banner özü «yeniləyin» deyir, yeniləyəndə isə dəyər heç yerdə qalmırdı. Siyahı növbəti yazıya
        # (``remember`` üzərinə yazır) və ya PROBLEMS_TTL bitənə qədər qalır; yoxlama nəticəsi isə bir dəfəlikdir.
        store[slot] = {"problems": problems, "sticky": True, "at": int(result.get("at") or now) if sticky else now}
    if store:
        session[SESSION_KEY] = store
    else:
        session.pop(SESSION_KEY, None)
    if sticky:
        return {**empty, "problems": problems if slot in store else []}
    return {
        "unsaved": list(result.get("unsaved") or []),
        "refused": ",".join(result.get("refused") or []),
        "problems": problems,
        "checked": True,
    }


__all__ = ["SESSION_KEY", "pop", "remember"]
