"""«Sistem tənzimləmələri» qruplarının KATEQORİYALARI (sahib 2026-12-25).

Sahib: menyu açılanda 25-dən çox bənd düz siyahı ilə gəlirdi — içəridə bir neçə açılan kateqoriya olsun.

Xəritə YALNIZ buradadır: sidebar (``_group_system_settings.html``), ümumi baxış kartları və qrup çipləri eyni
:func:`categorize` nəticəsini göstərir. Kateqoriya daxilində sıra ``groups``-dakı sıradır. Xəritədə olmayan yeni
qrup itmir — sonuncu «Digər» kateqoriyasına düşür. Modul bazaya getmir.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass

from django.utils.translation import pgettext_lazy

_CTX = "accounts.runtime_settings"


@dataclass(frozen=True)
class Category:
    code: str
    label: object
    #: YALNIZ ``static/vendor/lucide/ems-nav.svg``-də olan ad.
    icon: str
    groups: tuple[str, ...] = ()
    #: Tənzimləmə qrupu olmayan, amma eyni menyuda duran kabinet bölmələri (görünürlük — ``allowed_sections``).
    sections: tuple[str, ...] = ()


CATEGORIES = (
    Category(
        "teaching",
        pgettext_lazy(_CTX, "Tədris və jurnal"),
        "book-open",
        ("academic", "credits", "journal", "journal_backdate", "syllabus", "at_risk"),
        ("creative-work-subjects",),
    ),
    Category(
        "exams",
        pgettext_lazy(_CTX, "İmtahan və təkrar imtahan"),
        "clipboard-list",
        ("exam", "retake"),
    ),
    Category(
        "access",
        pgettext_lazy(_CTX, "Giriş və təhlükəsizlik"),
        "lock-keyhole",
        ("login", "otp", "outside_totp", "session", "profile"),
        ("remote-journal-access",),
    ),
    Category(
        "staff",
        pgettext_lazy(_CTX, "Heyət, dərs yükü və maliyyə"),
        "briefcase-business",
        ("workload", "hr_contracts", "accounting"),
    ),
    Category(
        "communication",
        pgettext_lazy(_CTX, "Müraciət, sorğu və bildirişlər"),
        "message-square-text",
        ("applications", "surveys", "notifications"),
    ),
    Category(
        "site",
        pgettext_lazy(_CTX, "Sayt və əlavə imkanlar"),
        "settings",
        ("site", "courses", "labs", "cabinet_film", "ai", "monitoring"),
    ),
)
#: Xəritədə olmayan qruplar üçün — boşdursa heç yerdə görünmür.
OTHER = Category("other", pgettext_lazy(_CTX, "Digər"), "folder-open")


def categorize(items: Iterable[dict], sections: Iterable[str] = ()) -> list[dict]:
    """``key``-li qrup lüğətlərini kateqoriyalara bölür; boş kateqoriya qayıtmır.

    ``sections`` — istifadəçiyə açıq kabinet bölmələri; yalnız onlardan kateqoriyaya aid olanlar nəticəyə düşür.
    """
    remaining = {item["key"]: item for item in items}
    allowed = set(sections)
    result = []
    for category in (*CATEGORIES, OTHER):
        if category is OTHER:
            members = list(remaining.values())
        else:
            members = [remaining.pop(key) for key in category.groups if key in remaining]
        extra = [code for code in category.sections if code in allowed]
        if members or extra:
            result.append(
                {
                    "code": category.code,
                    "label": str(category.label),
                    "icon": category.icon,
                    "items": members,
                    "sections": extra,
                }
            )
    return result


__all__ = ["CATEGORIES", "OTHER", "Category", "categorize"]
