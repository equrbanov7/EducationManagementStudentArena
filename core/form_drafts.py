"""Brauzer qaralamasının (``static/js/core/form_draft.js``) «yadda saxlanıldı» işarəsi — server tərəfi.

Sahib 2026-12-23: qaralama YALNIZ server «bu göndəriş yazıldı» deyəndə silinir. Əvvəl JS bunu təxmin edirdi (forma
yoxdur / uğur bildirişi / xətasız yönləndirmə) və sessiya bitəndə (POST → giriş səhifəsi → geri) yazılmamış mətn itirdi.

Axın: forma göndəriləndə JS gizli ``ems_draft_id`` (bu məzmunun təsadüfi nömrəsi) əlavə edir → view yazını tamamlayanda
:func:`mark_saved` → sonrakı səhifələr (``templates/partials/_form_draft.html``) son nömrələri ``data-saved``-də verir →
JS həmin nömrəli qaralamanı silir. Nömrə bir dəfəlikdir, siyahı sessiyada qalır (cavabı itən səhifədən sonra da
təsdiq çatır). AJAX formaları bunun əvəzinə ``ems:draft-clear`` hadisəsini işlədir.
"""

from __future__ import annotations

import re

FIELD = "ems_draft_id"
#: ``_form_draft.html`` bu açarı birbaşa ``request.session``-dan oxuyur.
SESSION_KEY = "ems_drafts_saved"
_ID = re.compile(r"[A-Za-z0-9-]{8,64}")
_KEEP = 10


def mark_saved(request) -> None:
    """Göndərişin məzmunu TAM yazıldı — qaralaması silinə bilər. Bir hissəsi rədd olunubsa ÇAĞIRILMIR."""
    draft_id = str(request.POST.get(FIELD) or "")
    session = getattr(request, "session", None)
    if session is None or not _ID.fullmatch(draft_id):
        return
    saved = [value for value in session.get(SESSION_KEY) or [] if value != draft_id]
    session[SESSION_KEY] = [*saved, draft_id][-_KEEP:]


__all__ = ["FIELD", "SESSION_KEY", "mark_saved"]
