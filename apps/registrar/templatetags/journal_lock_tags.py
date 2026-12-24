"""Grid-in canlı kilid mətni üçün dərs anları (sahib 2026-12-07, :mod:`apps.registrar.journal_cell_locks`).

``{{ lesson|jd_end_ts }}`` — dərsin bitmə anı (epoch saniyə; bal kilidinin «Dərs … bitib» hissəsi);
``{{ lesson|jd_open_ts }}`` — dərs bitəndən SONRA açılıbsa açılış anı, yoxsa «» («—» müddətinin başlanğıcı).
``{% jd_lock_templates as tpl %}`` — kod → canlı cümlə şablonu; ``{% jd_now_ts %}`` — serverin indiki anı (saat fərqi).
"""

from django import template
from django.utils import timezone

from apps.registrar.journal_cell_locks import empty_anchor, lesson_end, message_templates
from apps.registrar.journal_edit_windows import mark_edit_window

register = template.Library()


@register.filter
def jd_end_ts(lesson) -> str:
    return str(int(lesson_end(lesson).timestamp()))


@register.filter
def jd_open_ts(lesson) -> str:
    anchor, opened = empty_anchor(lesson)
    return str(int(anchor.timestamp())) if opened else ""


@register.simple_tag
def jd_lock_templates() -> dict:
    return message_templates()


@register.simple_tag
def jd_now_ts() -> int:
    return int(timezone.now().timestamp())


@register.simple_tag
def jd_mark_minutes() -> int:
    """q/b və balın pəncərəsi (dəqiqə): internetsiz yazılan xananın son anını səhifə özü hesablayır (2026-12-24)."""
    return int(mark_edit_window().total_seconds() // 60)


@register.simple_tag
def jd_tz() -> str:
    """Təşkilatın saat qurşağı (``settings.TIME_ZONE``, Bakı) — canlı mətnin ``gg.aa.iiii ss:dd``-si üçün."""
    return str(timezone.get_current_timezone())
