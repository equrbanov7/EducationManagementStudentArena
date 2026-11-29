"""`ems_pagination` — saytın VAHİD səhifələmə komponentinin Django tərəfi (sahib 2026-11-29).

`templates/partials/_pagination.html` bu teqlə səhifə sırasını qurur. Django şablonu
`Paginator.get_elided_page_range(number, ...)` metodunu arqumentlə çağıra bilmir, ona görə
sıra burada hazırlanır. Kitabxana `apps.accounts`-dadır, çünki `core` INSTALLED_APPS-da
deyil (bax `ems_ui.py`).

Element: ``{"number": 5, "current": bool, "gap": bool, "edge": bool}``.
``edge`` — ilk/son səhifə və cari səhifə; dar ekranda yalnız onlar görünür.
"""

from __future__ import annotations

from django import template

register = template.Library()

ON_EACH_SIDE = 1
ON_ENDS = 1


def page_items(page_obj, on_each_side=ON_EACH_SIDE, on_ends=ON_ENDS):
    paginator = getattr(page_obj, "paginator", None)
    if paginator is None:
        return []
    current = page_obj.number
    last = paginator.num_pages
    items = []
    for number in paginator.get_elided_page_range(current, on_each_side=on_each_side, on_ends=on_ends):
        if number == paginator.ELLIPSIS:
            items.append({"number": None, "current": False, "gap": True, "edge": False})
            continue
        items.append(
            {
                "number": number,
                "current": number == current,
                "gap": False,
                "edge": number in (1, last, current),
            }
        )
    return items


@register.simple_tag
def ems_page_items(page_obj, on_each_side=ON_EACH_SIDE, on_ends=ON_ENDS):
    """``{% ems_page_items page_obj as items %}`` — elided səhifə sırası."""
    return page_items(page_obj, on_each_side=on_each_side, on_ends=on_ends)
