"""Tyutor / proqram koordinatoru — tələbə hərəkəti (sahib 2026-11-29).

Sahibin sözü: «tyutorlara qrupa tələbə əlavə etmək, tələbəni çıxarmaq, dondurmaq, uzaqlaşdırmaq, məzun etmək
rollarını verək, edə bilsinlər. Dekanlıq işçisində də bu rol olsun, dekanlıq laborantında da. Proqram
koordinatoruna da aiddir».

Beş əməl → açar:

* qrupa tələbə əlavə etmək / qrupdan çıxarmaq — ``unit.group_manage`` (tyutorda / koordinatorda ARTIQ var,
  ``permissions_tutor_circle``; köçürmə rəsmi ``transfer_student_group`` xidməti ilə);
* dondurmaq (akademik məzuniyyət), uzaqlaşdırmaq (xaric), məzun etmək (tək tələbə və «Qrupu məzun et») —
  hərəkət əmri, İKİQAT qapı: ``student.movement`` (bu modul verir) + ``people.manage_academic`` (ARTIQ var).
  Hər iki açar EYNİ rolda olmalıdır — bərpa əmrinin DB funksiyası (``accounts/0021``, ``0039``) ``?&`` ilə yoxlayır.

Dekan / dekan müavini / «Dekanlıq laborantı» bu açarları ARTIQ daşıyır (``default_roles_dean_office``, 0091).

ƏHATƏ DƏYİŞMİR: rollar UNIT-dir; yazı əhatəsi ``Membership.scope_unit`` alt-ağacıdır (``get_permission_scope``,
fakültəyə genişlənmir) — ``unit.group_manage`` / ``people.manage_academic`` ilə EYNİ. ``scope_unit``-siz UNIT
üzvlüyü heç nə vermir (fail-closed). Mövcud tenantlar: miqrasiya ``organizations/0093``.
"""

from __future__ import annotations

PERM_STUDENT_MOVEMENT = "student.movement"

#: Rol adı → verilən açarlar (QƏSDƏN dondurulub; miqrasiya 0093 eyni dəsti işlədir).
TUTOR_MOVEMENT_GRANTS: dict[str, tuple[str, ...]] = {
    "tutor": (PERM_STUDENT_MOVEMENT,),
    "program_coordinator": (PERM_STUDENT_MOVEMENT,),
}


def _covered(permissions, key) -> bool:
    return key in permissions or f"{key.split('.', 1)[0]}.*" in permissions or "*" in permissions


def apply_tutor_movement_grants(roles):
    """Şablonlara idempotent əlavə (``*`` / ``<prefiks>.*`` daşıyana toxunmur)."""
    for role in roles:
        permissions = role.setdefault("permissions", [])
        for key in TUTOR_MOVEMENT_GRANTS.get(role.get("name"), ()):
            if not _covered(permissions, key):
                permissions.append(key)
    return roles


__all__ = ["PERM_STUDENT_MOVEMENT", "TUTOR_MOVEMENT_GRANTS", "apply_tutor_movement_grants"]
