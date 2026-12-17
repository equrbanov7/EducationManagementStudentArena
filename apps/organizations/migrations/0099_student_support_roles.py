"""«Tələbə dəstək mərkəzi» rolları MÖVCUD universitetlərə — sahib 2026-12-18.

Sahib: «Tələbə dəstək mərkəzi» və «Tələbə Xidmətləri Mərkəzi» ayrı bölmələrdir; dəstək mərkəzinin rol təyinatında
öz vəzifəsi yox idi. Yeni təşkilatlar eyni dəsti ``default_roles_student_support`` şablonundan alır; bu miqrasiya köhnə
tenantlara iki rolu yaradır (0085 naxışı): rol yoxdursa yaradılır, varsa yalnız çatışmayan açar əlavə olunur
(``*`` toxunulmur). Spesifikasiya QƏSDƏN burada DONDURULUB — paritet testi:
``organizations/tests/test_student_support_roles_2026_12_18``.

Üzvlüklər KÖÇÜRÜLMÜR: mərkəzin işçisinə rol «Rol təyinatı»ndan verilir (prod-da bir nəfər, audit ilə).
Geri dönüş: heç nə (rol sətirləri yerində qalır — üzvlükləri ola bilər).
"""

from django.db import migrations

_PERMISSIONS = [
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
    "journal.view",
    "journal.lessons_unit",
    "grade.view",
    "analytics.view_all",
    "announcement.manage",
    "notification.publish",
    "survey.manage",
    "survey.results.view",
    "document_seal.manage",
    "transcript.issue",
    "application.create",
    "application.handle",
]

ROLE_SPECS = [
    {
        "name": "student_support_head",
        "display_name": "Tələbə dəstək mərkəzinin rəhbəri",
        "level": 70,
        "scope_type": "organization",
        "permissions": list(_PERMISSIONS),
        "description": "Student support centre head — student clubs, sports and student-life applications",
    },
    {
        "name": "student_support_staff",
        "display_name": "Tələbə dəstək mərkəzinin əməkdaşı",
        "level": 60,
        "scope_type": "organization",
        "permissions": list(_PERMISSIONS),
        "description": "Student support centre staff — student clubs, sports and student-life applications",
    },
]


def _bypass(schema_editor):
    if schema_editor is not None and schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SELECT set_config('app.bypass_rls', 'on', true)")


def forward(apps, schema_editor):
    _bypass(schema_editor)
    Organization = apps.get_model("organizations", "Organization")
    Role = apps.get_model("organizations", "Role")
    for organization in Organization.objects.filter(org_type="university").iterator():
        for spec in ROLE_SPECS:
            role = Role.objects.filter(organization=organization, name=spec["name"]).first()
            if role is None:
                Role.objects.create(
                    organization=organization,
                    name=spec["name"],
                    display_name=spec["display_name"],
                    description=spec["description"],
                    level=spec["level"],
                    scope_type=spec["scope_type"],
                    permissions=list(spec["permissions"]),
                    is_system=True,
                    is_active=True,
                )
                continue
            permissions = list(role.permissions or [])
            missing = [key for key in spec["permissions"] if key not in permissions]
            if missing and "*" not in permissions:
                role.permissions = permissions + missing
                role.save(update_fields=["permissions"])


class Migration(migrations.Migration):
    dependencies = [("organizations", "0098_oversight_view")]
    operations = [migrations.RunPython(forward, migrations.RunPython.noop)]
