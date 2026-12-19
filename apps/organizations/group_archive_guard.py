"""Qrup arxivi qapısı: tələbəsi olan qrup arxivlənmir.

Ana qrup = alt qruplarının cəmi (sahib 2026-11-08): bölünmüş qrupun tələbələri alt qruplardadır, jurnalları isə ana
qrupdadır — alt qrupun aktiv tələbəsi varsa ana qrup da arxivlənmir (QA 2026-12-19: əvvəl yalnız qrupun öz
tələbələri yoxlanırdı və bölünmüş ana qrup arxivlənə bilirdi).
"""

from __future__ import annotations

from django.apps import apps as django_apps
from django.db.models import Q

from core.constants import OrgUnitType

from .models import OrgUnit


def has_active_students(organization, unit) -> bool:
    StudentAcademicRecord = django_apps.get_model("registrar", "StudentAcademicRecord")
    child_ids = OrgUnit.objects.filter(
        organization=organization, unit_type=OrgUnitType.GROUP, settings__parent_group=str(unit.pk)
    ).values("pk")
    return (
        StudentAcademicRecord.objects.filter(organization=organization, is_active=True)
        .filter(Q(group=unit) | Q(group__in=child_ids))
        .exists()
    )
