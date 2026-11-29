"""Sətirləri özü kəsən (``queryset[start:end]``) bölmələr üçün DB-siz Django ``Page``.

Saytın vahid səhifələmə komponenti (``templates/partials/_pagination.html``, sahib 2026-11-29)
Django ``Page`` gözləyir: səhifə sırası ``paginator.get_elided_page_range`` ilə qurulur. Bəzi
bölmələr (jurnaldan çıxarılmalar, alt qrup tələbələri, laboratoriya qrupları) say + dilimi özü
hesablayır və yalnız ``page`` / ``total`` qaytarır. ``count_page`` eyni ədədlərdən ``range``
üzərində ``Page`` qurur — əlavə sorğu yoxdur, ``range`` dilimi tənbəldir.
"""

from __future__ import annotations

from django.core.paginator import Page, Paginator


def count_page(total: int, per_page: int, number) -> Page:
    """``total`` sətir, ``per_page`` ölçü üçün ``number``-cı səhifə (həddi aşsa — sonuncu)."""
    paginator = Paginator(range(max(0, int(total or 0))), per_page)
    return paginator.get_page(number)


__all__ = ["count_page"]
