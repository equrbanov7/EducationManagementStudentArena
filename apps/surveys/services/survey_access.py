"""Ümumi (qurucu) sorğunun nəticəsini kim görür — sahib 2026-12-05 (FAIL-CLOSED).

Sahibin tələbi: «sorğu qurulanda nəticələri sorğunu quran şəxs və RİM rəhbəri görsün; digərləri yalnız öz
nəticəsini. Ayarlarda kimin görəcəyini seçmək olsun — seçilmiş şöbə və ya seçilmiş şəxs».

* **Tam baxıcı** (:func:`is_full_viewer`): sorğunu yaradan (``Survey.created_by``), RİM — rəhbər
  (``ikt_rehber``) və əməkdaş (``rim_staff``, sahib 2026-12-05), :func:`is_rim` —, superadmin və kimlik sahibi
  hesabı (``survey_seal.is_identity_owner``). Ayarlardakı siyahını yalnız onlar dəyişir; şəxsli sorğuda
  respondent adları (ekran / CSV) da yalnız onlara açılır.
* **İcazə verilmiş baxıcı** (:func:`is_granted_viewer`): ``Survey.results_viewers`` —
  ``users`` (seçilmiş şəxslər) və ``units`` (seçilmiş vahidlər): vahidin özündə və ALT vahidlərində
  əməkdaş / müəllim üzvlüyü olan hər kəs (tələbə üzvlüyü sayılmır). Onlar yalnız aqreqatı görür (faiz,
  k-həddi) — respondent adı, möhür, «gizlilik keçidi» açılmır.
  ``excluded`` — seçilmiş vahidin üzvü olsa da ayrıca çıxarılan şəxslər (imtahan seçicisindəki kimi:
  vahid üzvü işarəli gəlir, işarəni götürmək = istisna); ``users``-də olan istisna sayılmır.
* Qalan hər kəs (``survey.results.view`` / ``survey.manage`` daşısa da — kafedra müdiri, tədris şöbəsi,
  keyfiyyət, prorektor, rektor …) bu sorğunu heç yerdə görmür (sahib 2026-12-05 ikinci tələb: «mən
  seçmədiyim biri onu görməsin — sorğu qurucusu, nəticəsi, hər şeyində»): qurucu siyahısında yoxdur,
  redaktoru / iştirakı / əməliyyatları açılmır (:func:`can_see_in_builder`, :func:`can_manage_survey`).

Bitməmiş sorğu qaydası (sahib 2026-12-02 — canlı nəticə yalnız RİM rəhbərinə) ayrıca qalır:
``survey_results.visible_results_state``. Müəllim qiymətləndirməsi (kampaniya) bu modula aid deyil —
orada əhatə qaydası (müəllim / kafedra / təşkilat) işləyir.

Sorğu büdcəsi: tək sorğu üçün 0–2 sorğu (üzvlüklər middleware snapshot-undan, vahid yolları bir sorğu);
siyahı üçün :func:`viewable_surveys` hamısını bir dəfəyə həll edir.
"""

from __future__ import annotations

from django.apps import apps as django_apps

from ..constants import MAX_FILTER_ITEMS, PERM_REPORT_FULL
from .access import can_view_live_results
from .audience import FAMILY_STUDENTS, _uuid_list, family_of
from .survey_seal import is_identity_owner

#: Vahid icazəsində seçilə bilməyən növlər — akademik qrup / ixtisas / məktəb sinfi (tələbə vahidləri).
_STUDENT_UNIT_TYPES = ("group", "specialty", "class", "parallel", "grade_level")


#: İstisna siyahısının həddi — böyük vahiddən bir neçə yüz nəfəri çıxarmaq mümkün olsun.
MAX_EXCLUDED = 2000
#: Şəxs axtarışında kataloq üçün minimum hərf (imtahan seçicisi ilə eyni qayda).
MIN_QUERY = 2


def _int_list(values, cap) -> list:
    result = []
    for item in values or []:
        try:
            value = int(item)
        except (TypeError, ValueError):
            continue
        if value > 0 and value not in result:
            result.append(value)
    return result[:cap]


def normalize_viewers(raw) -> dict:
    """Etibarlı, təkrarsız siyahı: ``{"units": [uuid str], "users": [int], "excluded": [int]}``."""
    raw = raw if isinstance(raw, dict) else {}
    return {
        "units": _uuid_list(raw.get("units")),
        "users": _int_list(raw.get("users"), MAX_FILTER_ITEMS),
        "excluded": _int_list(raw.get("excluded"), MAX_EXCLUDED),
    }


def has_grants(survey) -> bool:
    viewers = normalize_viewers(getattr(survey, "results_viewers", None))
    return bool(viewers["units"] or viewers["users"])


def _authenticated(user) -> bool:
    return bool(user is not None and getattr(user, "is_authenticated", False) and getattr(user, "is_active", True))


def is_rim(user, organization, request=None) -> bool:
    """RİM (rəhbər ``ikt_rehber`` və ya əməkdaş ``rim_staff``) / superadmin — sahib 2026-12-05: «RİM də bütün
    sorğuların nəticələrini, hər şeyini görə bilsin, redaktə də edə bilsin». Rol aktiv təşkilatdadır."""
    return can_view_live_results(user, organization, request=request)


def is_full_viewer(survey, user, request=None) -> bool:
    """Yaradan / RİM (rəhbər və əməkdaş) / superadmin / kimlik sahibi — tam nəticə, redaktə və icazə siyahısı."""
    if survey is None or not _authenticated(user):
        return False
    if survey.created_by_id and survey.created_by_id == user.pk:
        return True
    if is_rim(user, survey.organization, request=request):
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
    if not viewers["units"] or user.pk in viewers["excluded"]:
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


def can_download_full_report(survey, user, request=None) -> bool:
    """«Tam hesabat» / «Yekun ətraflı hesabat» XLSX-i (``mode=full``) — sahib 2026-12-18.

    RİM / superadmin (``can_view_live_results``) həmişə; əlavə olaraq ``survey.report_full`` açarı verilən şəxs —
    YALNIZ nəticəsini onsuz da gördüyü sorğuda (açar yeni sorğu açmır, yalnız Excel-in tam variantını verir).
    """
    from apps.organizations.public import has_active_membership_permission

    if survey is None or not _authenticated(user):
        return False
    if can_view_live_results(user, survey.organization, request=request):
        return True
    return has_active_membership_permission(user, survey.organization, PERM_REPORT_FULL) and can_view_survey_results(
        survey, user, request=request
    )


def can_see_in_builder(survey, user, request=None) -> bool:
    """Qurucuda sorğunu (siyahıda, redaktorda) görmək. Müəllim qiymətləndirməsi — idarəçinin işidir (açıq);
    ümumi sorğu — yalnız tam baxıcı və ya ayarlarda seçilmiş (icazəli) baxıcı. Çağıran ``survey.manage``-i
    ayrıca yoxlayır."""
    if survey is None:
        return False
    if survey.is_teacher_evaluation:
        return True
    return can_view_survey_results(survey, user, request=request)


def can_manage_survey(survey, user, request=None) -> bool:
    """Sorğunu dəyişmək (ayarlar, suallar, dərc / bağla / sil …). Ümumi sorğuda YALNIZ tam baxıcı (yaradan,
    RİM rəhbəri) — icazəli baxıcı nəticəni yalnız oxuyur."""
    if survey is None:
        return False
    if survey.is_teacher_evaluation:
        return True
    return is_full_viewer(survey, user, request=request)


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


def _member_condition(organization_id, unit_ids):
    """Seçilmiş vahidlərin özündə və alt-ağacında olan üzvlük şərti (``None`` — vahid yoxdur)."""
    from django.db.models import Q

    paths = _unit_paths(organization_id, unit_ids)
    if not paths:
        return None
    condition = Q(scope_unit_id__in=list(paths))
    for path in paths.values():
        if path:
            condition |= Q(scope_unit__path__startswith=f"{path}/")
    return condition


def unit_member_ids(organization_id, unit_ids) -> set:
    """Seçilmiş vahidlərin (alt bölmələri ilə) aktiv əməkdaş / müəllim üzvləri — :func:`is_granted_viewer` ilə eyni."""
    condition = _member_condition(organization_id, unit_ids)
    if condition is None:
        return set()
    return set(_staff_memberships(organization_id).filter(condition).values_list("user_id", flat=True))


def viewer_count(organization_id, raw) -> int:
    """Ayarlardakı siyahıya görə nəticəni görəcək şəxs sayı (yaradan və RİM rəhbəri xaric)."""
    viewers = normalize_viewers(raw)
    members = unit_member_ids(organization_id, viewers["units"]) - set(viewers["excluded"])
    users = (
        set(_staff_memberships(organization_id).filter(user_id__in=viewers["users"]).values_list("user_id", flat=True))
        if viewers["users"]
        else set()
    )
    return len(members | users)


def _people(organization_id, user_ids):
    from django.contrib.auth import get_user_model

    User = get_user_model()
    allowed = set(_staff_memberships(organization_id).filter(user_id__in=user_ids).values_list("user_id", flat=True))
    return {user.pk: user for user in User.objects.filter(pk__in=allowed).select_related("profile")}


def viewer_people(organization_id, user_ids) -> list:
    """Seçilmiş şəxslərin etiketləri ``[{"id", "text"}]`` (aktiv əməkdaş / müəllim üzvlər)."""
    if not user_ids:
        return []
    users = _people(organization_id, user_ids)
    return [{"id": str(pk), "text": person_label(users[pk])} for pk in user_ids if pk in users]


def person_label(user) -> str:
    """«Soyad Ad Ata adı · istifadəçi adı» — eyni adlı əməkdaşlar ata adı və hesabla ayrılır (``profile``
    ``select_related`` olunmalıdır)."""
    from core.person_names import person_label as full_name

    name = full_name(user)
    username = getattr(user, user.USERNAME_FIELD, "") or ""
    return f"{name} · {username}" if name and name != username else str(username)


def _unit_names(organization_id, user_ids) -> dict:
    names: dict = {}
    rows = (
        _staff_memberships(organization_id)
        .filter(user_id__in=user_ids, scope_unit__isnull=False)
        .order_by("user_id", "scope_unit__level", "scope_unit__name")
        .values_list("user_id", "scope_unit__name")
    )
    for user_id, name in rows:
        names.setdefault(user_id, name)
    return names


def viewer_candidates(organization_id, query: str, *, offset: int, limit: int, unit_ids=()) -> dict:
    """Sağ siyahı (imtahan seçicisinin məntiqi): seçilmiş vahidlərin üzvləri ``member`` ilə əvvəldə; qısa / boş
    sorğuda yalnız onlar, ≥ :data:`MIN_QUERY` hərfdə bütün aktiv əməkdaş / müəllimlər arasında dözümlü axtarış
    (ad, soyad, ata adı, istifadəçi adı)."""
    from django.contrib.auth import get_user_model
    from django.db.models import Case, Exists, IntegerField, OuterRef, Value, When

    from core.search_text import tolerant_q

    User = get_user_model()
    members = unit_member_ids(organization_id, list(unit_ids)) if unit_ids else set()
    users = User.objects.filter(is_active=True).filter(
        Exists(_staff_memberships(organization_id).filter(user_id=OuterRef("pk")))
    )
    query = (query or "").strip()
    if len(query) < MIN_QUERY:
        if not members:
            return {"results": [], "has_more": False, "min_query": MIN_QUERY}
        users = users.filter(pk__in=members)
    else:
        condition = tolerant_q(query, ("first_name", "last_name", "profile__patronymic", User.USERNAME_FIELD))
        if condition is not None:
            users = users.filter(condition)
    order = ("last_name", "first_name", "pk")
    if members:
        rank = Case(When(pk__in=members, then=Value(0)), default=Value(1), output_field=IntegerField())
        users = users.annotate(member_rank=rank)
        order = ("member_rank",) + order
    page = list(users.select_related("profile").order_by(*order)[offset : offset + limit + 1])
    has_more = len(page) > limit
    page = page[:limit]
    units = _unit_names(organization_id, [user.pk for user in page])
    rows = [
        {"id": str(user.pk), "text": person_label(user), "unit": units.get(user.pk, ""), "member": user.pk in members}
        for user in page
    ]
    return {"results": rows, "has_more": has_more, "min_query": MIN_QUERY}


def clean_viewers(organization_id, raw) -> dict:
    """Formadan gələn siyahını təşkilata görə süzür: mövcud (tələbə olmayan) vahidlər, aktiv əməkdaş üzvlər;
    istisna yalnız seçilmiş vahidlərin üzvləri üçün saxlanır (vahid götürülüb­sə istisnası da düşür)."""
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
    excluded = []
    if viewers["excluded"] and units:
        members = unit_member_ids(organization_id, units)
        excluded = [pk for pk in viewers["excluded"] if pk in members and pk not in users]
    return {"units": units, "users": users, "excluded": excluded}


def viewers_summary(organization_id, raw) -> dict:
    """Audit / yalnız-oxu görünüş üçün adlar."""
    viewers = normalize_viewers(raw)
    from .audience import unit_labels

    labels = unit_labels(organization_id, viewers["units"])
    return {
        "units": [labels[key] for key in viewers["units"] if key in labels],
        "users": [item["text"] for item in viewer_people(organization_id, viewers["users"])],
        "excluded": [item["text"] for item in viewer_people(organization_id, viewers["excluded"])],
    }
