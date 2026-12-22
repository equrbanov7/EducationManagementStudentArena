"""«Bildiriş göndər» — BİR nəfərə bildiriş (sahib 2026-12-22: «tək tələbəyə xəbərdarlıq bildirişi göndərə bilmirəm»).

Əvvəl bildiriş yalnız geniş auditoriyaya (təşkilat, şöbə, fakültə, kafedra, qrup) gedirdi. İndi aktor
dözümlü şəxs axtarışı ilə (``core.search_text`` — «Ad Soyad», ı↔i, ə↔e…) konkret bir tələbəni və ya əməkdaşı
seçə bilir.

KİMƏ GÖNDƏRMƏK OLAR (göndərişin mövcud qaydası ilə eyni — yeni hüquq yaranmır):

* superadmin — istənilən aktiv istifadəçi (``all`` hədəfi kimi);
* aktiv təşkilatda ORG-WIDE aktor (RİM, tədris şöbəsi, prorektor, org admini…) — həmin təşkilatın aktiv
  üzvləri və aktiv tələbə qeydləri (``role_students`` + ``org_`` hədəflərinin birləşməsi);
* UNIT əhatəli aktor (dekan, kafedra müdiri, kurator) — yalnız ona görünən bölmələrin alt-ağacındakı
  şəxslər (``unit_`` hədəfləri ilə eyni həll yolu);
* müəllim — həm də öz imtahan qruplarının tələbələri (``group_`` hədəfi).

Seçilmiş şəxs əhatədən kənardırsa göndəriş rədd edilir (``None``) — axtarış da onu göstərmir.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.db.models import Q

from core.search_text import tolerant_q

SEARCH_LIMIT = 20
_SEARCH_FIELDS = ("first_name", "last_name", "username", "email")

#: Bildiriş sətrində göstərilən «xəbərdarlıq» işarəsi (``metadata.severity``) — ``notifications_ui`` oxuyur.
SEVERITY_WARNING = "warning"


def _org_population(organization):
    from django.apps import apps as django_apps

    from apps.organizations.models import Membership

    StudentAcademicRecord = django_apps.get_model("registrar", "StudentAcademicRecord")

    members = Membership.objects.filter(organization=organization, is_active=True).values("user_id")
    students = StudentAcademicRecord.objects.filter(organization=organization, is_active=True).values("student_id")
    return Q(pk__in=members) | Q(pk__in=students)


def _top_units(unit_ids):
    """Görünən bölmələrdən yalnız ən yuxarıdakılar — alt-ağac onsuz da həllə daxildir (sorğu kiçik qalsın)."""
    from apps.organizations.models import OrgUnit

    units = sorted(OrgUnit.objects.filter(pk__in=unit_ids).only("pk", "path"), key=lambda unit: len(unit.path or ""))
    kept = []
    for unit in units:
        if not any(unit.path == top.path or unit.path.startswith(f"{top.path}/") for top in kept):
            kept.append(unit)
    return kept


def allowed_people(user, capabilities, organization):
    """Aktorun TƏK-TƏK bildiriş göndərə biləcəyi aktiv istifadəçilər (queryset; heç kim yoxdursa boş)."""
    from .notification_scopes import _access, organization_targets, resolve_unit_target

    User = get_user_model()
    active = User.objects.filter(is_active=True)
    if capabilities.get("is_superadmin"):
        return active
    if organization is None:
        return active.none()
    access = _access(user, capabilities, organization)
    if access.org_wide and access.is_member:
        return active.filter(_org_population(organization))

    combined = Q(pk__in=[])
    if capabilities.get("is_teacher"):
        combined |= Q(student_groups_as_student__teacher=user)
    unit_ids = [
        t["value"][5:] for t in organization_targets(user, capabilities, organization) if t["value"].startswith("unit_")
    ]
    for unit in _top_units(unit_ids):
        recipients = resolve_unit_target(user, capabilities, f"unit_{unit.pk}", active_organization=organization)
        if recipients is not None:
            combined |= Q(pk__in=recipients.values("pk"))
    return active.filter(combined).distinct()


def person_label(person) -> str:
    full_name = f"{person.first_name or ''} {person.last_name or ''}".strip()
    return f"{full_name} · {person.username}" if full_name else person.username


def search_people(user, capabilities, organization, query: str) -> list[dict]:
    """Dözümlü ad axtarışı — yalnız aktorun əhatəsindəki şəxslər; ``[{id, text}]`` (seçim komponenti formatı)."""
    condition = tolerant_q(query, _SEARCH_FIELDS)
    if condition is None:
        return []
    people = (
        allowed_people(user, capabilities, organization)
        .filter(condition)
        .order_by("last_name", "first_name", "username")
        .only("pk", "first_name", "last_name", "username")[:SEARCH_LIMIT]
    )
    return [{"id": str(person.pk), "text": person_label(person)} for person in people]


def resolve_person(user, capabilities, organization, raw_id):
    """Seçilmiş şəxs → istifadəçi və ya ``None`` (etibarsız id / əhatədən kənar)."""
    try:
        person_id = int(str(raw_id or "").strip())
    except (TypeError, ValueError):
        return None
    return allowed_people(user, capabilities, organization).filter(pk=person_id).first()


__all__ = ["SEVERITY_WARNING", "allowed_people", "person_label", "resolve_person", "search_people"]
