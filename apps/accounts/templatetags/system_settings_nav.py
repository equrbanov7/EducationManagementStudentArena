"""Sidebar «Sistem tənzimləmələri» başlığının alt bəndləri (sahib 2026-10-21; kateqoriyalar 2026-12-25).

``{% system_settings_nav as ssnav %}`` → ``{"categories": [...], "active": "<qrup>" | ""}``:

* ``categories`` — açılan alt menyular (code, label, icon, is_active, ``items`` — qruplar: key, label, icon, url;
  ``sections`` — ora aid, istifadəçiyə açıq əlavə bölmələr). Xəritə ``system_settings_categories``-dədir; yeni
  qrup/modul (``runtime_settings_extensions``) əlavə olunanda bənd ÖZÜ yaranır (xəritədə yoxdursa — «Digər»);
* ``is_active`` — cari səhifə bu kateqoriyadadır (yalnız o, açıq render olunur);
* ``active`` — ``?ss_group=`` dəyəri bilinən qrupdursa onun kodu, əks halda «» (ümumi baxış aktivdir).

Saf hesablamadır (DB-yə getmir). Görünürlük qapısı şablondadır: ``'system-settings' in allowed_sections``
(bölmənin özü ilə EYNİ — ``rbac_sections.py``: RİM rəhbəri / superadmin).
"""

from django import template

from apps.accounts.services import system_settings_pages as pages
from apps.accounts.services.system_settings_categories import categorize

register = template.Library()


@register.simple_tag(takes_context=True)
def system_settings_nav(context):
    groups = pages.nav_groups()
    request = context.get("request")
    raw = request.GET.get(pages.GROUP_PARAM) if request is not None and hasattr(request, "GET") else ""
    active = pages.resolve_group(raw, [group["key"] for group in groups])
    section = context.get("active_section")
    categories = categorize(groups, context.get("allowed_sections") or ())
    for category in categories:
        if section == pages.SECTION:
            category["is_active"] = any(item["key"] == active for item in category["items"])
        else:
            category["is_active"] = section in category["sections"]
    return {"categories": categories, "active": active}
