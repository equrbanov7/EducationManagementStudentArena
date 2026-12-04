"""Laboratoriya otağı — tam pəncərəli səhifə (2026-12-04, sahib: «yeni tabda açılsın ki, pəncərə geniş olsun»).

Kabinet bölməsi (``?section=science-room``) ilə EYNİ paneli (``labs/science_room/panel.html``) render edir,
amma yan menyusuz, nazik üst zolaqla — səhnə bütün pəncərəni tutur. Görünürlük qaydası bölmə ilə eynidir
(``science_room_saves.profile_section_allowed``): bölməsi olmayan istifadəçi 403 alır. View-as bayrağını panel
özü ``request.is_view_as``-dan oxuyur (saxlama API-si də yazını orada bağlayır).

Dərin keçid: ``/accounts/profile/lab/?room=<fənn>&open=<təcrübə>`` — dəyərləri panelin ``science_deep_link``
şablon teqi yoxlayır (naməlum otaq / təcrübə nəzərə alınmır).
"""

from __future__ import annotations

from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.shortcuts import render
from django.urls import reverse
from django.utils.translation import pgettext
from django.views.decorators.http import require_GET

from . import science_room_saves


@login_required
@require_GET
def science_room_page(request):
    # Modul atributu ilə çağırılır ki, testlər API ilə eyni yerdən (``science_room_saves``) yamaqlaya bilsin.
    if not science_room_saves.profile_section_allowed(request.user):
        raise PermissionDenied(pgettext("labs.science_room", "Laboratoriya otağı sizin üçün açıq deyil."))
    return render(
        request,
        "accounts/profile/science_room_page.html",
        {
            "allowed_sections": {"science-room"},
            "active_section": "science-room",
            "science_standalone": True,
            "science_cabinet_url": f"{reverse('accounts:profile')}?section=science-room",
        },
    )
