"""Sorğu qurucusu və nəticələri — RİM əməkdaşına da (sahib 2026-12-05).

Sahib: «RİM də bütün sorğuların nəticələrini, hər şeyini görə bilsin, redaktə də edə bilsin». RİM rəhbəri (``*``)
artıq daşıyır; bu addım ``rim_staff`` roluna ``survey.manage`` + ``survey.results.view`` əlavə edir (şablon:
``default_roles_rim._RIM_STAFF_PERMISSIONS``). Ümumi sorğuda tam baxıcı qaydası ``surveys.services.survey_access``-dadır.
Açar, ``survey.*`` və ya ``*`` artıq varsa toxunulmur. İDEMPOTENT; geri dönüş yalnız bu açarları götürür.
"""

from django.db import migrations

_KEYS = ("survey.manage", "survey.results.view")
_ROLES = ("rim_staff",)


def _covered(permissions, key):
    return key in permissions or "survey.*" in permissions or "*" in permissions


def forward(apps, schema_editor):
    Role = apps.get_model("organizations", "Role")
    for role in Role.objects.filter(name__in=_ROLES).iterator():
        permissions = list(role.permissions or [])
        missing = [key for key in _KEYS if not _covered(permissions, key)]
        if missing:
            role.permissions = permissions + missing
            role.save(update_fields=["permissions"])


def backward(apps, schema_editor):
    Role = apps.get_model("organizations", "Role")
    for role in Role.objects.filter(name__in=_ROLES).iterator():
        permissions = list(role.permissions or [])
        if any(key in permissions for key in _KEYS):
            role.permissions = [entry for entry in permissions if entry not in _KEYS]
            role.save(update_fields=["permissions"])


class Migration(migrations.Migration):

    dependencies = [("organizations", "0094_course_oversee")]

    operations = [migrations.RunPython(forward, backward)]
