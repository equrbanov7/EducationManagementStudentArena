"""Cədvəl idarəetməsi və fənn təhvili — laborant və dekanlıq işçiləri (sahib 2026-12-20).

Sahibin sözü: «fənn təhvilini laborant bunu edə bilməlidir, kafedra müdiri də, dekanlıq işçiləri də» və «cədvəl
idarəetməsini hələlik kafedra müdiri və laborantlarda da açaq, təcili düzəltmək lazımdırsa, oradan mümkün olsun».

* YENİ açar YOXDUR: ``schedule.view`` / ``schedule.manage`` (cədvəl) və ``journal.reassign`` (təhvil). Kafedra
  müdirində və dekanda hər üçü əvvəldən var; dekan müavini və dekanlıq laborantında yalnız təhvil çatmırdı.
* Əhatə dəyişmir: laborant öz kafedrasının, dekanlıq öz fakültəsinin alt-ağacı (``registrar.schedule_manage`` və
  ``registrar.handover`` hər yazıda fail-closed yenidən yoxlayır; ``scope_unit``-siz üzv boş siyahı görür).

Mövcud tenantlar: miqrasiya ``organizations/0103``. «Hələlik» qərarıdır — geri götürmək üçün miqrasiyanın geri
addımı yalnız özünün verdiyi açarları silir.
"""

from __future__ import annotations

#: Rol adı → verilən açarlar (QƏSDƏN dondurulub; miqrasiya 0103 eyni dəsti işlədir).
CHAIR_DESK_GRANTS: dict[str, tuple[str, ...]] = {
    "lab_assistant": ("schedule.view", "schedule.manage", "journal.reassign"),
    "vice_dean": ("journal.reassign",),
    "dean_office_assistant": ("journal.reassign",),
}


def _covered(permissions, key) -> bool:
    return key in permissions or f"{key.split('.', 1)[0]}.*" in permissions or "*" in permissions


def apply_chair_desk_grants(roles):
    """Şablonlara idempotent əlavə (``*`` / ``<prefiks>.*`` daşıyana toxunmur)."""
    for role in roles:
        keys = CHAIR_DESK_GRANTS.get(role.get("name"), ())
        if not keys:
            continue
        permissions = role.setdefault("permissions", [])
        for key in keys:
            if not _covered(permissions, key):
                permissions.append(key)
    return roles


__all__ = ["CHAIR_DESK_GRANTS", "apply_chair_desk_grants"]
