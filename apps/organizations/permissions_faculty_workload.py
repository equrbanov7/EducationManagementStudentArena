"""Tyutor / proqram koordinatoru + dekanlıq — öz fakültəsinin «Yük bölgüsü» (sahib 2026-12-08).

Sahibin sözü: «Tyutorlara da yük bölgüsü icazə ver, dekanlıqda olsun bu rol» (2026-11-29 tələbə hərəkətindəki kimi:
«dekanlıq işçisində də bu rol olsun»).

* YENİ açar YOXDUR — kafedra müdirinin / laborantın mövcud ``workload.view`` + ``workload.manage`` (sətir redaktəsi)
  + ``workload.distribute`` (müəllimə bölgü) açarları verilir (``permissions_lab_workload`` naxışı).
* Rollar: ``tutor`` + ``program_coordinator`` (paritet qrupu — eyni dəst) və dekanlıq: ``dean``, ``vice_dean``,
  ``dean_office_assistant``. Dekan həm də TƏSDİQLƏYİR (``workload.approve``) — sahib 2026-12-08 açıq qərarı
  («dekana da yük bölgüsü ver»); göndərmə (``workload.submit``) yenə Tədris şöbəsindədir, ona görə zənciri bir nəfər
  təkbaşına keçirə bilmir.
* Əhatə: dekanlıq rolları fakültəyə bağlıdır (``scope_unit`` = fakültə → onun kafedraları). Tyutor / koordinator
  ixtisasa / qrupa bağlıdır — dərs yükündə onların əhatəsi ƏN YAXIN FAKÜLTƏYƏ genişlənir
  (``apps.workload.services.scoping`` → ``organizations.scoping.faculty_watcher_paths``, jurnaldakı MR-000380
  qaydası). Hər yazı əməli kafedra üzrə fail-closed yenidən yoxlanılır.
* Zəncirin digər halqaları (``workload.submit`` / ``review`` / ``approve``) bu modulla DƏYİŞMİR.

Mövcud tenantlar: miqrasiya ``organizations/0097``.
"""

from __future__ import annotations

FACULTY_WORKLOAD_KEYS: tuple[str, ...] = ("workload.view", "workload.manage", "workload.distribute")

#: Rol adı → verilən açarlar (QƏSDƏN dondurulub; miqrasiya 0097 eyni dəsti işlədir).
FACULTY_WORKLOAD_GRANTS: dict[str, tuple[str, ...]] = {
    name: FACULTY_WORKLOAD_KEYS
    for name in ("tutor", "program_coordinator", "dean", "vice_dean", "dean_office_assistant")
}


def _covered(permissions, key) -> bool:
    return key in permissions or f"{key.split('.', 1)[0]}.*" in permissions or "*" in permissions


def apply_faculty_workload_grants(roles):
    """Şablonlara idempotent əlavə (``*`` / ``workload.*`` daşıyana toxunmur)."""
    for role in roles:
        keys = FACULTY_WORKLOAD_GRANTS.get(role.get("name"), ())
        if not keys:
            continue
        permissions = role.setdefault("permissions", [])
        for key in keys:
            if not _covered(permissions, key):
                permissions.append(key)
    return roles


__all__ = ["FACULTY_WORKLOAD_GRANTS", "FACULTY_WORKLOAD_KEYS", "apply_faculty_workload_grants"]
