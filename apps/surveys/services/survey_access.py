"""Ümumi (qurucu) sorğunun nəticəsini kim görür — sahib 2026-12-05 (FAIL-CLOSED).

Sahibin tələbi: «sorğu qurulanda nəticələri sorğunu quran şəxs və RİM rəhbəri görsün; digərləri yalnız öz
nəticəsini. Ayarlarda kimin görəcəyini seçmək olsun — seçilmiş şöbə və ya seçilmiş şəxs».

* **Tam baxıcı** (:func:`is_full_viewer`): sorğunu yaradan (``Survey.created_by``), RİM rəhbəri
  (``ikt_rehber`` rolu — ``access.can_view_live_results`` ilə eyni qapı), superadmin və kimlik sahibi
  hesabı (``survey_seal.is_identity_owner``). Ayarlardakı siyahını yalnız onlar dəyişir; şəxsli sorğuda
  respondent adları (ekran / CSV) da yalnız onlara açılır.
* **İcazə verilmiş baxıcı** (:func:`is_granted_viewer`): ``Survey.results_viewers`` —
  ``users`` (seçilmiş şəxslər) və ``units`` (seçilmiş vahidlər): vahidin özündə və ALT vahidlərində
  əməkdaş / müəllim üzvlüyü olan hər kəs (tələbə üzvlüyü sayılmır). Onlar yalnız aqreqatı görür (faiz,
  k-həddi) — respondent adı, möhür, «gizlilik keçidi» açılmır.
* Qalan hər kəs (``survey.results.view`` / ``survey.manage`` daşısa da — kafedra müdiri, tədris şöbəsi,
  keyfiyyət, prorektor, rektor …) bu sorğunun nəticəsini görmür; qurucuda idarəçi yalnız iştirakı görür.

Bitməmiş sorğu qaydası (sahib 2026-12-02 — canlı nəticə yalnız RİM rəhbərinə) ayrıca qalır:
``survey_results.visible_results_state``. Müəllim qiymətləndirməsi (kampaniya) bu modula aid deyil —
orada əhatə qaydası (müəllim / kafedra / təşkilat) işləyir.

Sorğu büdcəsi: tək sorğu üçün 0–2 sorğu (üzvlüklər middleware snapshot-undan, vahid yolları bir sorğu);
siyahı üçün :func:`viewable_surveys` hamısını bir dəfəyə həll edir.
"""

from __future__ import annotations

from django.apps import apps as django_apps

from ..constants import MAX_FILTER_ITEMS
from .access import can_view_live_results
from .audience import FAMILY_STUDENTS, _uuid_list, family_of
from .survey_seal import is_identity_owner

#: Vahid icazəsində seçilə bilməyən növlər — akademik qrup / ixtisas / məktəb sinfi (tələbə vahidləri).
_STUDENT_UNIT_TYPES = ("group", "specialty", "class", "parallel", "grade_level")


def normalize_viewers(raw) -> dict:
    """Etibarlı, təkrarsız siyahı: ``{"units": [uuid str], "users": [int]}``."""
    raw = raw if isinstance(raw, dict) else {}
    users = []
    for item in raw.get("users") or []:
        try:
            value = int(item)
        except (TypeError, ValueError):
            continue
        if value > 0 and value not in users:
            users.append(value)
    return {"units": _uuid_list(raw.get("units")), "users": users[:MAX_FILTER_ITEMS]}


def has_grants(survey) -> bool:
    viewers = normalize_viewers(getattr(survey, "results_viewers", None))
    return bool(viewers["units"] or viewers["users"])


def _authenticated(user) -> bool:
    return bool(user is not None and getattr(user, "is_authenticated", False) and getattr(user, "is_active", True))


def is_full_viewer(survey, user, request=None) -> bool:
    """Yaradan / RİM rəhbəri / superadmin / kimlik sahibi — tam nəticə və icazə siyahısının idarəsi."""
    if survey is None or not _authenticated(user):
        return False
    if survey.created_by_id and survey.created_by_id == user.pk:
        return True
    if can_view_live_results(user, survey.organization, request=request):
        return True
    return is_identity_owner(user, request)


def can_edit_viewers(survey, user, request=None) -> bool:
    return not survey.is_teacher_evaluation and is_full_viewer(survey, user, request=request)


def _staff_units(user, organization_id, request=None) -> list:
    """İstifadəçinin bu təşkilatdakı əməkdaş / müəllim üzvlüklərinin vahidləri ``[(id, path)]``."""
    memberships = None
    if request is not None:
        from apps.organizations.public import request_active_memberships

        memberships = request_active_memberships(user, getattr(request, "organization", None))
        if memberships is not None and getattr(getattr(request, "organization", None), "pk", None) != organization_id:
            memberships = None
    if memberships is None:
        Membership = django_apps.get_model("organizations", "Membership")
        memberships = list(
            Membership.objects.filter(organization_id=organization_id, user_id=user.pk, is_active=True).select_related(
                "role", "scope_unit"
            )
        )
    units = []
    for membership in memberships:
        role = getattr(membership, "role", None)
        unit = getattr(membership, "scope_unit", None)
        if role is None or unit is None or family_of(role.name) == FAMILY_STUDENTS:
            continue
        units.append((str(unit.pk), unit.path or ""))
    return units


def _unit_paths(organization_id, unit_ids) -> dict:
    if not unit_ids:
        return {}
    OrgUnit = django_apps.get_model("organizations", "OrgUnit")
    return {
        str(pk): path or ""
        for pk, path in OrgUnit.objects.filter(organization_id=organization_id, pk__in=unit_ids).values_list(
            "pk", "path"
        )
    }


def _in_roots(units, roots: dict) -> bool:
    """İstifadəçi vahidlərindən biri seçilmiş vahidin özü və ya alt-ağacıdırmı."""
    for unit_id, path in units:
        if unit_id in roots:
            return True
        if any(root and path.startswith(f"{root}/") for root in roots.values()):
            return True
    return False


def is_granted_viewer(survey, user, request=None, *, _units=None, _paths=None) -> bool:
    if survey is None or survey.is_teacher_evaluation or not _authenticated(user):
        return False
    viewers = normalize_viewers(survey.results_viewers)
    if user.pk in viewers["users"]:
        return True
    if not viewers["units"]:
        return False
    units = _units if _units is not None else _staff_units(user, survey.organization_id, request)
    if not units:
        return False
    roots = (
        {key: _paths[key] for key in viewers["units"] if key in _paths}
        if _paths is not None
        else _unit_paths(survey.organization_id, viewers["units"])
    )
    return _in_roots(units, roots)


def can_view_survey_results(survey, user, request=None) -> bool:
    """Ümumi sorğunun nəticəsinə (ekran, filtr, bölgü, CSV / XLSX) baxmaq hüququ."""
    if survey is None or survey.is_teacher_evaluation:
        return False
    return is_full_viewer(survey, user, request=request) or is_granted_viewer(survey, user, request=request)


def may_view_any(user, request=None) -> bool:
    """Sıfır sorğulu ön süzgəc: yalnız-tələbə hesabı heç bir ümumi sorğunun nəticəsini görə bilməz
    (yaradan idarəçidir, icazə yalnız əməkdaş / müəllimə verilir) — inbox-da əlavə sorğu getmir."""
    if not _authenticated(user):
        return False
    if getattr(user, "is_superuser", False) or getattr(user, "is_superadmin", False):
        return True
    memberships = None
    if request is not None:
        from apps.organizations.public import request_active_memberships

        memberships = request_active_memberships(user, getattr(request, "organization", None))
    if memberships is None:
        return True  # snapshot yoxdur — tam yoxlama sonra edilir
    return any(getattr(m, "role", None) is not None and family_of(m.role.name) != FAMILY_STUDENTS for m in memberships)


def viewable_surveys(surveys, user, request=None) -> list:
    """Siyahıdan istifadəçinin nəticəsini görə bildiyi sorğular (vahid yolları bir sorğu ilə)."""
    surveys = [survey for survey in surveys if not survey.is_teacher_evaluation]
    if not surveys or not _authenticated(user):
        return []
    result, pending = [], []
    for survey in surveys:
        if is_full_viewer(survey, user, request=request):
            result.append(survey)
        elif has_grants(survey):
            pending.append(survey)
    if pending:
        organization_id = pending[0].organization_id
        unit_ids = sorted({key for survey in pending for key in normalize_viewers(survey.results_viewers)["units"]})
        units = _staff_units(user, organization_id, request) if unit_ids else []
        paths = _unit_paths(organization_id, unit_ids) if units else {}
        granted = {
            survey.pk
            for survey in pending
            if is_granted_viewer(survey, user, request=request, _units=units, _paths=paths)
        }
        result = [survey for survey in surveys if survey in result or survey.pk in granted]
    return result


# ── Ayarlar ekranı ──────────────────────────────────────────────────────────


def viewer_unit_choices(organization) -> list:
    """«Nəticələri görə bilənlər» vahid siyahısı — struktur ağacı, tələbə vahidləri (qrup, ixtisas) xaric."""
    OrgUnit = django_apps.get_model("organizations", "OrgUnit")
    rows = (
        OrgUnit.objects.filter(organization=organization)
        .exclude(unit_type__in=_STUDENT_UNIT_TYPES)
        .order_by("path")
        .values_list("pk", "name", "level")[:800]
    )
    return [{"id": str(pk), "label": name, "level": level or 0} for pk, name, level in rows]


def _staff_memberships(organization_id):
    from .audience import _NON_STAFF_DB_NAMES, _TEACHER_DB_NAMES

    Membership = django_apps.get_model("organizations", "Membership")
    student_like = set(_NON_STAFF_DB_NAMES) - set(_TEACHER_DB_NAMES)
    return Membership.objects.filter(
        organization_id=organization_id, is_active=True, user__is_active=True, role__isnull=False
    ).exclude(role__name__in=sorted(student_like - {""}))


def viewer_people(organization_id, user_ids) -> list:
    """Seçilmiş şəxslərin çip etiketləri ``[{"id", "text"}]`` (aktiv əməkdaş / müəllim üzvlər)."""
    if not user_ids:
        return []
    from django.contrib.auth import get_user_model

    User = get_user_model()
    allowed = set(_staff_memberships(organization_id).filter(user_id__in=user_ids).values_list("user_id", flat=True))
    users = {user.pk: user for user in User.objects.filter(pk__in=allowed)}
    return [{"id": str(pk), "text": person_label(users[pk])} for pk in user_ids if pk in users]


def person_label(user) -> str:
    name = f"{user.last_name or ''} {user.first_name or ''}".strip()
    username = getattr(user, user.USERNAME_FIELD, "") or ""
    return f"{name} ({username})" if name else str(username)


def viewer_candidates(organization_id, query: str, *, offset: int, limit: int) -> tuple[list, bool]:
    """Şəxs seçicisi: aktiv əməkdaş / müəllim üzvlər, dözümlü ad axtarışı (``core.search_text``)."""
    from django.contrib.auth import get_user_model
    from django.db.models import Exists, OuterRef

    from core.search_text import tolerant_q

    User = get_user_model()
    users = User.objects.filter(is_active=True).filter(
        Exists(_staff_memberships(organization_id).filter(user_id=OuterRef("pk")))
    )
    condition = tolerant_q(query or "", ("first_name", "last_name", User.USERNAME_FIELD))
    if condition is not None:
        users = users.filter(condition)
    page = list(users.order_by("last_name", "first_name", "pk")[offset : offset + limit + 1])
    has_more = len(page) > limit
    return [{"id": str(user.pk), "text": person_label(user)} for user in page[:limit]], has_more


def clean_viewers(organization_id, raw) -> dict:
    """Formadan gələn siyahını təşkilata görə süzür: mövcud (tələbə olmayan) vahidlər, aktiv əməkdaş üzvlər."""
    viewers = normalize_viewers(raw)
    units = []
    if viewers["units"]:
        OrgUnit = django_apps.get_model("organizations", "OrgUnit")
        valid = {
            str(pk)
            for pk in OrgUnit.objects.filter(organization_id=organization_id, pk__in=viewers["units"])
            .exclude(unit_type__in=_STUDENT_UNIT_TYPES)
            .values_list("pk", flat=True)
        }
        units = [key for key in viewers["units"] if key in valid]
    users = []
    if viewers["users"]:
        valid_users = set(
            _staff_memberships(organization_id).filter(user_id__in=viewers["users"]).values_list("user_id", flat=True)
        )
        users = [pk for pk in viewers["users"] if pk in valid_users]
    return {"units": units, "users": users}


def viewers_summary(organization_id, raw) -> dict:
    """Audit / yalnız-oxu görünüş üçün adlar."""
    viewers = normalize_viewers(raw)
    from .audience import unit_labels

    labels = unit_labels(organization_id, viewers["units"])
    return {
        "units": [labels[key] for key in viewers["units"] if key in labels],
        "users": [item["text"] for item in viewer_people(organization_id, viewers["users"])],
    }
