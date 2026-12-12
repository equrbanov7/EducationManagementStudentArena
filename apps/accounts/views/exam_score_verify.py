"""«İmtahan balının daxil edilməsi» — yadda saxlamadan sonrakı yoxlamanın nəticəsi (sahib 2026-12-12).

POST (``exam_score_entry._handle_save``) yazıdan sonra bazadan yoxlayır (``registrar.exam_score_verify``) və
nəticəni SESSİYAYA bir dəfəlik qoyur — redirect-dən sonrakı render (eyni açılış × imtahan) onu götürüb siyahının
üstündəki xəbərdarlıq zolağına verir (``_verify_banner.html``):

* ``unsaved`` — bazada olmayan göndərişlər (``[{"id", "name", "value"}]``) — zolaqda ad-ad göstərilir;
* ``refused`` — yazıcının öz mesajı ilə rədd etdiyi qeydiyyatlar — brauzer yoxlaması
  (``exam_score_entry_verify.js``) onları ikinci dəfə «yadda saxlanmadı» kimi saymır (mesajları artıq var).
"""

from __future__ import annotations

SESSION_KEY = "ese_save_verify"


def _slot(offering_id, assessment) -> str:
    return f"{offering_id}:{assessment or 'final'}"


def remember(request, *, offering_id, assessment, unsaved, refused) -> None:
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
    }
    session[SESSION_KEY] = store


def pop(request, *, offering_id, assessment) -> dict:
    """Bir dəfəlik nəticə (yoxdursa boş): ``{"unsaved": [...], "refused": "id,id", "checked": bool}``."""
    session = getattr(request, "session", None)
    empty = {"unsaved": [], "refused": "", "checked": False}
    if session is None or not session.get(SESSION_KEY):
        return empty
    store = dict(session.get(SESSION_KEY) or {})
    result = store.pop(_slot(offering_id, assessment), None)
    if result is None:
        return empty
    if store:
        session[SESSION_KEY] = store
    else:
        session.pop(SESSION_KEY, None)
    return {
        "unsaved": list(result.get("unsaved") or []),
        "refused": ",".join(result.get("refused") or []),
        "checked": True,
    }


__all__ = ["SESSION_KEY", "pop", "remember"]
