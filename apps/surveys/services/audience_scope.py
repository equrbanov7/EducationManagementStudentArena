"""Sorğu auditoriyasına düşən TƏLƏBƏ kim sayılır (sahib 2026-12-06: «auditoriya filtrini təmizlə, test hesablarını çıxar»).

Prod-da «Tələbə məmnuniyyəti sorğusu»nun 6776 nəfərlik hədəfinin ~1650-si real tələbə deyildi (hamısında 0 cavab):
aktiv akademik qeydi olmayan köhnə hesablar (~1378, demək olar hamısı sistemə heç girməyib), qrupsuz qeydlər,
köhnə sistemdə işləyən bölmənin qrupları (217) və müvəqqəti quiz test hesabları (50). Qayda:

* tələbə ailəsindən yalnız **aktiv akademik qeydi QRUPLA** olan hesab auditoriyadadır;
* qrupu köhnə sistemdə işləyən bölmənin alt-ağacındadırsa (əcdad bölmə adında marker və ya legacy
  ``kollec_or_uni`` işarəsi — ``registrar.journal_group_reach.college_groups`` ilə eyni qayda) — düşür;
* müvəqqəti quiz test hesabları (işarə e-poçt domeni, ``core.quiz_account_domains``) — HƏDƏFDƏN (iştirak
  faizinin məxrəci, bildiriş) düşür.

Müəllim / heyət ailəsinə toxunulmur. Qrup / köhnə sistem qaydası həm iştirak faizində
(:func:`audience.audience_user_ids`), həm qapı / inbox yoxlamasında (:func:`audience.user_in_audience`) işləyir —
hədəfdən çıxan tələbəyə sorğu da göstərilmir.

Test hesabları istisnadır (sahib 2026-12-10: «testuserlərin sorğu yazmasını aktivləşdir»): tək istifadəçi
yoxlamasında (``include_test=True``) onlar sorğunu görür və doldurur, amma statistikaya düşmür — hədəfdə
sayılmır, qəbzləri gündəlik iştirakda / iştirakçı siyahısında görünmür, cavabın məzmunu isə ümumiyyətlə yazılmır
(``survey_respond.submit``).

Tədris dili (bölmə) — qrupun ``language_sector`` / ``sector`` ayarı, yoxdursa adındakı açıq dil işarəsi
(``233KEing``, ``… rus``), heç biri yoxdursa ``az`` (universitetdə işarəsiz qrup Azərbaycan bölməsidir).
"""

from __future__ import annotations

from django.apps import apps as django_apps
from django.db.models import Q
from django.utils.translation import pgettext

from core.constants import OrgUnitType
from core.group_language_identity import evidence
from core.quiz_account_domains import QUIZ_TEST_EMAIL_DOMAINS

from .anonymity import test_answers_counted

CTX = "surveys.breakdown"
_COLLEGE_RE = r"(kollec|kolec|college)"
LANGUAGES = ("az", "en", "ru")


def group_language(settings, name) -> str:
    """``az`` | ``en`` | ``ru`` (başqa yazılış olduğu kimi qaytarılır)."""
    found = evidence(name, settings if isinstance(settings, dict) else {})
    return found["structured"] or found["explicit_name_tag"] or "az"


def language_label(code) -> str:
    return {
        "az": pgettext(CTX, "Azərbaycan bölməsi"),
        "en": pgettext(CTX, "İngilis bölməsi"),
        "ru": pgettext(CTX, "Rus bölməsi"),
    }.get(str(code or ""), str(code or "") or pgettext(CTX, "Bölmə təyin olunmayıb"))


def _college_query(organization) -> Q:
    OrgUnit = django_apps.get_model("organizations", "OrgUnit")
    roots = (
        OrgUnit.objects.filter(organization=organization, name__iregex=_COLLEGE_RE)
        .exclude(unit_type=OrgUnitType.GROUP)
        .values_list("path", flat=True)
    )
    query = Q(settings__legacy__kollec_or_uni__iregex=rf"^\s*{_COLLEGE_RE}\s*$")
    for path in roots:
        if path:
            query |= Q(path__startswith=f"{path}/")
    return query


def college_group_ids(organization, group_ids=None) -> set:
    """Köhnə sistemdə işləyən bölmənin qrupları (2 sorğu); ``group_ids`` — yalnız bunlar arasında."""
    OrgUnit = django_apps.get_model("organizations", "OrgUnit")
    groups = OrgUnit.objects.filter(organization=organization, unit_type=OrgUnitType.GROUP)
    if group_ids is not None:
        wanted = [pk for pk in group_ids if pk]
        if not wanted:
            return set()
        groups = groups.filter(pk__in=wanted)
    return set(groups.filter(_college_query(organization)).values_list("pk", flat=True))


def test_account_q(prefix="") -> Q:
    """``User`` (və ya ``prefix="user__"`` ilə ona bağlı sətir) üçün «test hesabıdır» şərti."""
    query = Q(pk__in=[])
    for domain in QUIZ_TEST_EMAIL_DOMAINS:
        query |= Q(**{f"{prefix}email__iendswith": f"@{domain}"})
    return query


def test_account_ids(user_ids=None) -> set:
    """Müvəqqəti quiz test hesabları (1 sorğu)."""
    from django.contrib.auth import get_user_model

    users = get_user_model().objects.filter(test_account_q())
    if user_ids is not None:
        users = users.filter(pk__in=list(user_ids))
    return set(users.values_list("pk", flat=True))


def is_test_account(user) -> bool:
    """Sıfır sorğu — istifadəçi obyektinin e-poçtu ilə."""
    email = str(getattr(user, "email", "") or "").lower()
    return any(email.endswith(f"@{domain}") for domain in QUIZ_TEST_EMAIL_DOMAINS)


def eligible_student_rows(organization, student_ids=None, *, include_test=False) -> list:
    """``registrar_bridge.active_student_rows`` — yalnız qrupu olan, köhnə sistem bölməsinə aid olmayan,
    test hesabı olmayan qeydlər (təşkilat üzrə 3–4 sorğu, tək istifadəçi üçün 2–4).

    ``include_test=True`` — test hesabları da qalır (qapı / inbox: test hesabı sorğunu doldura bilsin)."""
    from .. import registrar_bridge as bridge

    rows = [row for row in bridge.active_student_rows(organization, student_ids) if row["group_id"]]
    if not rows:
        return []
    college = college_group_ids(organization, {row["group_id"] for row in rows} if student_ids is not None else None)
    if include_test or test_answers_counted():
        tests = set()
    else:
        tests = test_account_ids({row["student_id"] for row in rows} if student_ids is not None else None)
    return [row for row in rows if row["group_id"] not in college and row["student_id"] not in tests]
