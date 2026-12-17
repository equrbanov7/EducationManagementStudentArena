"""«Tələbə dəstək mərkəzi» rolları — sahib 2026-12-18.

Sahibin sözü: «Tələbə dəstək mərkəzi» və «Tələbə Xidmətləri Mərkəzi» AYRI bölmələrdir. Dəstək mərkəzi tələbənin
klub, idman və bu kimi məsələlərinə baxır (müraciət şöbəsi ``destek``); transkript / arayış / rəsmi sənəd
Tələbə Xidmətləri Mərkəzinin (``student_services``, müraciət şöbəsi ``telebe``) işidir.

Əvvəl mərkəzin öz rolu YOX idi: rəhbərinə «Tələbə Xidmətləri Mərkəzi» (``student_services``) və sorğu idarəsi üçün
«Keyfiyyətə nəzarət şöbəsinin rəhbəri» (``quality_control_head``) verilmişdi — rol təyinatında mərkəz «yoxdur» kimi
görünürdü. İndi iki rol var:

* ``student_support_head``  — «Tələbə dəstək mərkəzinin rəhbəri» (səviyyə 70);
* ``student_support_staff`` — «Tələbə dəstək mərkəzinin əməkdaşı» (səviyyə 60).

AÇARLAR — sahib: «dəstək mərkəzinin sol menyusu dəyişməsin». Dəst rəhbərin əvvəlki iki rolunun prod-dakı BİRLƏŞMƏSİDİR
(2026-12-18 icazə redaktorundan oxunub) — rollar dəyişəndə gördüyü bölmələr eyni qalır. Artıq/az açarı rəhbər
icazə redaktorundan (``/accounts/permission-editor/``) idarə edə bilər. Əhatə ORGANIZATION-dır (əvvəlki iki rol da
təşkilat miqyaslı idi); üzvlükdəki ``scope_unit`` (mərkəzin öz vahidi) yalnız reyestrdə bölməni göstərir.
Səviyyə 80-dən AŞAĞIDIR (``core.roles`` ``level >= 80``-ə ``org_admin`` aliası verir).

Mövcud tenantlar: miqrasiya ``organizations/0099`` (spesifikasiya orada DONDURULUB).
"""

from __future__ import annotations

from core.constants import RoleScopeType

STUDENT_SUPPORT_HEAD_ROLE = "student_support_head"
STUDENT_SUPPORT_STAFF_ROLE = "student_support_staff"
STUDENT_SUPPORT_ROLE_NAMES = (STUDENT_SUPPORT_HEAD_ROLE, STUDENT_SUPPORT_STAFF_ROLE)

STUDENT_SUPPORT_PERMISSIONS = (
    # ── struktur / kataloq ──
    "unit.view",
    "catalog.view",
    "member.view",
    "group.view",
    "plan.view",
    "semester.view",
    "schedule.view",
    "syllabus.view",
    "subject_folder.view_unit",
    "course.view",
    "course.oversee",
    "workload.view",
    # ── tələbə / müəllim kataloqu ──
    "people.view_students",
    "people.view_teachers",
    "people.view_contacts",
    "people.view_demographics",
    "people.manage_academic",
    "student.records_view",
    "student.registry_view",
    "student.movement",
    "student.assign_group",
    "user.import",
    # ── jurnal / bal (oxu) ──
    "journal.view",
    "journal.lessons_unit",
    "grade.view",
    "analytics.view_all",
    # ── elan, bildiriş, sorğu ──
    "announcement.manage",
    "notification.publish",
    "survey.manage",
    "survey.results.view",
    # ── sənəd yoxlaması / transkript (əvvəlki menyu) ──
    "document_seal.manage",
    "transcript.issue",
    # ── müraciətlər (şöbə ``destek``) ──
    "application.create",
    "application.handle",
)

STUDENT_SUPPORT_ROLES = [
    {
        "name": STUDENT_SUPPORT_HEAD_ROLE,
        "display_name": "Tələbə dəstək mərkəzinin rəhbəri",
        "level": 70,
        "scope_type": RoleScopeType.ORGANIZATION,
        "permissions": list(STUDENT_SUPPORT_PERMISSIONS),
        "description": "Student support centre head — student clubs, sports and student-life applications",
    },
    {
        "name": STUDENT_SUPPORT_STAFF_ROLE,
        "display_name": "Tələbə dəstək mərkəzinin əməkdaşı",
        "level": 60,
        "scope_type": RoleScopeType.ORGANIZATION,
        "permissions": list(STUDENT_SUPPORT_PERMISSIONS),
        "description": "Student support centre staff — student clubs, sports and student-life applications",
    },
]


__all__ = [
    "STUDENT_SUPPORT_HEAD_ROLE",
    "STUDENT_SUPPORT_PERMISSIONS",
    "STUDENT_SUPPORT_ROLES",
    "STUDENT_SUPPORT_ROLE_NAMES",
    "STUDENT_SUPPORT_STAFF_ROLE",
]
