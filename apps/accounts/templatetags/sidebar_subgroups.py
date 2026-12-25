"""Uzun sidebar qrupunu açılan kateqoriyalara bölən blok teqi (sahib 2026-12-25).

``{% sidebar_subgroups "teaching-office" %} … <li class="sidebar-menu-item"> … {% endsidebar_subgroups %}``

İçindəki bəndlər ƏVVƏLKİ şərtlərlə render olunur; teq onların markup-ına TOXUNMUR, yalnız istifadəçinin həqiqətən
gördüyü ``<li>``-ləri sayıb ``services/sidebar_subgroups.arrange`` düzülüşü ilə iç-içə ``<details>``-ə yığır. Beləcə
icazə, URL və ``data-section`` dəyişə bilməz. Gözlənilməz markup olarsa məzmun olduğu kimi qayıdır (düz siyahı).
"""

from __future__ import annotations

import re
from html import unescape
from urllib.parse import parse_qs, urlsplit

from django import template
from django.template.loader import render_to_string
from django.utils.safestring import mark_safe

from apps.accounts.services.sidebar_subgroups import arrange

register = template.Library()

_ITEM_RE = re.compile(r'<li class="sidebar-menu-item">.*?</li>', re.S)
_SECTION_RE = re.compile(r'\sdata-section="([^"]+)"')
_HREF_RE = re.compile(r'\shref="([^"]+)"')
_ACTIVE_RE = re.compile(r'\sclass="sidebar-menu-link(?:\s[^"]*)?\sactive[\s"]')


def item_key(html: str) -> str:
    """Bəndin açarı: ``data-section``; yoxdursa linkin ``?section=``-ı, o da yoxdursa URL yolu."""
    section = _SECTION_RE.search(html)
    if section:
        return section.group(1)
    href = _HREF_RE.search(html)
    if not href:
        return ""
    parts = urlsplit(unescape(href.group(1)))
    return (parse_qs(parts.query).get("section") or [parts.path])[0]


@register.simple_block_tag
def sidebar_subgroups(content, group):
    items = _ITEM_RE.findall(content)
    if _ITEM_RE.sub("", content).strip():
        return mark_safe(content)  # nosec B308 — artıq escape olunmuş şablon çıxışı
    result = []
    for subgroup, members in arrange(group, [item_key(item) for item in items]):
        chunk = [items[index] for index in members]
        if subgroup is None:
            result.extend(chunk)
            continue
        category = {
            "code": subgroup.code,
            "label": subgroup.label,
            "icon": subgroup.icon,
            "is_active": any(_ACTIVE_RE.search(item) for item in chunk),
        }
        result.append(
            render_to_string(
                "accounts/profile/sidebar/_subgroup.html",
                {"category": category, "items_html": mark_safe("\n".join(chunk))},  # nosec B308 — yuxarıdakı çıxış
            )
        )
    return mark_safe("\n".join(result))  # nosec B308 — yuxarıdakı çıxış
