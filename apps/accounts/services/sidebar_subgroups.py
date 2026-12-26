"""Sol menyunun UZUN akkordeon qruplarının kateqoriyaları (sahib 2026-12-25).

Sahib: «bu formada qruplaşma digər çox olanlarda da olsun, açılanda çox uzanır». «Sistem tənzimləmələri»
menyusundakı iç-içə ``<details>`` mexanizmi burada başqa qruplara tətbiq olunur (öz xəritəsi —
``system_settings_categories``).

Bu modul YALNIZ təqdimatdır: hansı bəndin göründüyünü qrup şablonları (``allowed_sections``) həll edir, buraya artıq
render olunmuş, istifadəçinin GÖRDÜYÜ bəndlər gəlir (``templatetags/sidebar_subgroups.py``).

* qrupda :data:`MIN_ITEMS`-dən az bənd görünürsə qrup düz qalır;
* bir bəndi qalan kateqoriya açılmır — bənd düz göstərilir; boş kateqoriya yaranmır;
* xəritədə olmayan bənd itmir — qrupun əvvəlində düz qalır.
"""

from __future__ import annotations

from dataclasses import dataclass

from django.utils.translation import pgettext_lazy

_CTX = "profile.sidebar"
MIN_ITEMS = 8


@dataclass(frozen=True)
class Subgroup:
    code: str
    label: object
    #: YALNIZ ``static/vendor/lucide/ems-nav.svg``-də olan ad.
    icon: str
    #: Bölmə açarı; ``data-section``-suz linklərdə URL-in yolu (məs. ``/jurnal/``).
    items: tuple[str, ...]


#: ``data-sidebar-group`` → kateqoriyalar. Real rolda 8 bəndə çatmayan qruplar burada yoxdur.
SUBGROUPS = {
    "lessons": (
        Subgroup(
            "timetable",
            pgettext_lazy(_CTX, "Cədvəl və təqvim"),
            "calendar-days",
            ("my-schedule", "schedule-manage", "academic-calendar"),
        ),
        Subgroup(
            "journal",
            pgettext_lazy(_CTX, "Jurnal və dərslər"),
            "notebook-text",
            ("/jurnal/", "lessons-log", "journal-close"),
        ),
        Subgroup(
            "subjects",
            pgettext_lazy(_CTX, "Fənn, yük və laboratoriya"),
            "book-open",
            ("subject-folders", "teaching-handover", "my-workload", "science-room"),
        ),
    ),
    "teaching-office": (
        Subgroup(
            "structure",
            pgettext_lazy(_CTX, "Struktur və ixtisaslar"),
            "building-2",
            ("org-structure-tree", "chair-profile", "programs-registry"),
        ),
        Subgroup(
            "plan",
            pgettext_lazy(_CTX, "Tədris planı və semestr"),
            "calendar-range",
            ("subject-catalog", "curriculum-editor", "semester-opening", "registrar-catalog"),
        ),
        Subgroup(
            "groups",
            pgettext_lazy(_CTX, "Qruplar və alt qruplar"),
            "users-round",
            ("groups-registry", "lab-groups", "/jurnal/seviyye/", "subgroup-placement", "subgroup-students"),
        ),
        Subgroup(
            "requests",
            pgettext_lazy(_CTX, "Tələbə müraciətləri və sənədlər"),
            "file-check",
            ("retake-desk", "credit-recognition", "/sened-yoxlamasi/"),
        ),
    ),
    "exam-center": (
        Subgroup(
            "scores",
            pgettext_lazy(_CTX, "Bal və nəticələr"),
            "square-pen",
            ("exam-score-entry", "exam-center-results", "legacy-grade-review"),
        ),
        Subgroup(
            "rooms",
            pgettext_lazy(_CTX, "Zal və PIN"),
            "monitor-check",
            ("/exams/center/rooms/", "exam-center-pins"),
        ),
        Subgroup(
            "windows",
            pgettext_lazy(_CTX, "Müddətlər və əlavə cəhd"),
            "calendar-clock",
            ("retake-windows", "kollokvium-windows", "exam-chance"),
        ),
    ),
    "statistics": (
        Subgroup(
            "study",
            pgettext_lazy(_CTX, "Tədris və imtahan"),
            "graduation-cap",
            ("statistics", "analytics", "exam-center-stats", "appeal-stats"),
        ),
        Subgroup(
            "people",
            pgettext_lazy(_CTX, "Heyət, sorğu və müraciət"),
            "users",
            ("evaluation-results", "hr-analytics", "application-stats"),
        ),
        Subgroup(
            "usage",
            pgettext_lazy(_CTX, "Sistemdən istifadə"),
            "activity",
            ("login-stats", "film-watch"),
        ),
    ),
    "management": (
        Subgroup(
            "roles",
            pgettext_lazy(_CTX, "Rol və icazələr"),
            "shield-user",
            ("role-assignment", "manage-roles", "permission-editor"),
        ),
        Subgroup(
            "staff",
            pgettext_lazy(_CTX, "Heyətin əlavəsi və idarəsi"),
            "user-cog",
            ("teacher-intake", "student-organization-management"),
        ),
        Subgroup(
            "oversight",
            pgettext_lazy(_CTX, "Jurnal və dəyişiklik nəzarəti"),
            "history",
            ("change-oversight", "journal-hygiene", "journal-removals"),
        ),
    ),
    "system": (
        Subgroup(
            "organizations",
            pgettext_lazy(_CTX, "Təşkilatlar və otaqlar"),
            "building",
            (
                "superadmin-organizations",
                "superadmin-org-inspector",
                "superadmin-org-features",
                "superadmin-exam-rooms",
            ),
        ),
        Subgroup(
            "users",
            pgettext_lazy(_CTX, "İstifadəçilər və süni intellekt"),
            "user-cog",
            ("superadmin-users", "superadmin-ai"),
        ),
        Subgroup(
            "security",
            pgettext_lazy(_CTX, "Monitorinq və təhlükəsizlik"),
            "shield-check",
            ("system-monitoring", "ip-blocks", "journal-watch", "esign-centre"),
        ),
    ),
}


def arrange(group: str, keys: list[str]) -> list[tuple[Subgroup | None, list[int]]]:
    """Görünən bəndlərin (``keys``) düzülüşü: ``(kateqoriya | None, bənd indeksləri)``; ``None`` — düz bənd."""
    flat = [(None, [index]) for index in range(len(keys))]
    subgroups = SUBGROUPS.get(group)
    if not subgroups or len(keys) < MIN_ITEMS:
        return flat
    owner = {key: subgroup.code for subgroup in subgroups for key in subgroup.items}
    result = [(None, [index]) for index, key in enumerate(keys) if key not in owner]
    for subgroup in subgroups:
        members = [index for index, key in enumerate(keys) if owner.get(key) == subgroup.code]
        if members:
            result.append((subgroup if len(members) > 1 else None, members))
    # Yalnız bir açılan alınırsa, o, heç nəyi qısaltmır.
    return result if sum(1 for subgroup, _members in result if subgroup) > 1 else flat


__all__ = ["MIN_ITEMS", "SUBGROUPS", "Subgroup", "arrange"]
