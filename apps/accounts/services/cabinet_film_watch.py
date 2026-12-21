"""«Video izləmə» — məcburi kabinet videosuna kim baxıb, kim baxmayıb (sahib 2026-12-21).

Siyahı qapının özü ilə EYNİ siyasətdən qurulur (``apps.accounts.cabinet_film.film_for_roles``): burada yalnız
qapının həqiqətən dayandıra biləcəyi hesablar var — azad rollar, test hesabları və ilk-giriş axınındakılar yoxdur.

Sorğu sayı istifadəçi sayından asılı deyil: üzvlüklər + tələbə qrupları + baxış qeydləri + bölmələr (2).
Qruplaşdırma və süzgəc yaddaşdadır (bir neçə min sətir) — səhifəni yalnız RİM rəhbəri açır.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass

from django.apps import apps as django_apps
from django.utils.translation import pgettext, pgettext_lazy

from core import runtime_settings_cabinet_film as config
from core.constants import OrgUnitType
from core.search_text import tolerant_matcher

from .. import cabinet_film as policy
from ..profile_completion import exempt_users_q

CTX = "accounts.cabinet_film_watch"
PREFIX = "vw_"
PAGE_SIZE = 50

DONE, WATCHING, WAITING, BLOCKED, ABSENT, EXEMPT = "done", "watching", "waiting", "blocked", "absent", "exempt"
STATUS_LABELS = {
    DONE: pgettext_lazy(CTX, "Baxıb"),
    WATCHING: pgettext_lazy(CTX, "Yarımçıq baxıb"),
    WAITING: pgettext_lazy(CTX, "Hələ başlamayıb"),
    BLOCKED: pgettext_lazy(CTX, "Kabineti bağlıdır"),
    ABSENT: pgettext_lazy(CTX, "Kabinetə girməyib"),
    EXEMPT: pgettext_lazy(CTX, "Azad edilib"),
}
STATUS_TONES = {
    DONE: "success",
    WATCHING: "info",
    WAITING: "warning",
    BLOCKED: "danger",
    ABSENT: "neutral",
    EXEMPT: "muted",
}
_NO_UNIT = "-"


@dataclass(frozen=True)
class Filters:
    status: str = ""
    role: str = ""
    faculty: str = ""
    q: str = ""
    page: int = 1

    @property
    def is_filtered(self) -> bool:
        return bool(self.status or self.role or self.faculty or self.q)

    def as_params(self, *, page: int | None = None) -> dict:
        page = self.page if page is None else page
        values = {"status": self.status, "role": self.role, "faculty": self.faculty, "q": self.q}
        params = {f"{PREFIX}{key}": value for key, value in values.items() if value}
        if page > 1:
            params[f"{PREFIX}page"] = page
        return params


def parse_filters(data) -> Filters:
    def text(name, limit=80):
        return str(data.get(f"{PREFIX}{name}") or "").strip()[:limit]

    status, role, page = text("status"), text("role"), text("page")
    return Filters(
        status=status if status in STATUS_LABELS else "",
        role=role if role in config.ROLE_LABELS else "",
        faculty=text("faculty"),
        q=text("q"),
        page=int(page) if page.isdigit() and page != "0" else 1,
    )


def _people(organization) -> list[dict]:
    """Videoya baxmalı olan hesablar (rol, film, bölmə)."""
    Membership = django_apps.get_model("organizations", "Membership")
    fields = (
        "user_id", "is_primary", "role__level", "role__name", "scope_unit_id",
        "user__first_name", "user__last_name", "user__username",
    )  # fmt: skip
    rows = (
        Membership.objects.filter(organization=organization, is_active=True, role__is_active=True)
        .exclude(exempt_users_q("user__"))
        .values_list(*fields)
    )
    by_user = defaultdict(list)
    for row in rows:
        by_user[row[0]].append(row)
    people = []
    for user_id, items in by_user.items():
        names = policy.film_order((not primary, -(level or 0), name) for _pk, primary, level, name, *_rest in items)
        film = policy.film_for_roles(names)
        if not film:
            continue
        role = next(name for name in names if policy.FILM_KEYS.get(name, name) == film)
        first, last, username = items[0][5:]
        ordered = sorted(items, key=lambda item: (policy.ROLE_ALIASES.get(item[3], item[3]) != role, not item[1]))
        people.append(
            {
                "user_id": user_id,
                "username": username,
                "name": f"{last} {first}".strip() or username,
                "role": role,
                "film": film,
                "unit": next((item[4] for item in ordered if item[4]), None),
            }
        )
    return people


def _student_groups(organization) -> dict:
    Record = django_apps.get_model("registrar", "StudentAcademicRecord")
    rows = Record.objects.filter(organization=organization, is_active=True, group__isnull=False)
    return dict(rows.order_by("admission_year", "pk").values_list("student_id", "group_id"))


def _units(organization, unit_ids) -> dict:
    """``{bölmə: (ad, fakültə id-si və ya "", fakültənin adı)}`` — bölmələr və onların yolundakı fakültələr."""
    OrgUnit = django_apps.get_model("organizations", "OrgUnit")
    units = OrgUnit.objects.filter(organization=organization)
    faculties = {
        str(pk): name for pk, name in units.filter(unit_type=OrgUnitType.FACULTY).values_list("pk", "name")
    }
    result = {}
    for pk, name, path in units.filter(pk__in=unit_ids).values_list("pk", "name", "path"):
        faculty = next((part for part in reversed((path or str(pk)).strip("/").split("/")) if part in faculties), "")
        result[pk] = (name, faculty, faculties.get(faculty, ""))
    return result


def _status(row, state) -> str:
    if row is None:
        return ABSENT
    if row.completed_at is not None:
        return DONE
    if row.exempted_at is not None:
        return EXEMPT
    if state.blocked:
        return BLOCKED
    return WATCHING if row.position >= 1 else WAITING


def dataset(organization) -> list[dict]:
    """Bütün siyahı (süzgəcsiz): hər sətirdə vəziyyət, faiz, qalan gün, fakültə və bölmə."""
    from ..models import CabinetFilmProgress

    people = _people(organization)
    groups = _student_groups(organization) if any(person["role"] == "student" for person in people) else {}
    for person in people:
        if person["role"] == "student":
            person["unit"] = groups.get(person["user_id"]) or person["unit"]
    units = _units(organization, {person["unit"] for person in people if person["unit"]})
    progress = {
        row.user_id: row
        for row in CabinetFilmProgress.objects.filter(organization=organization).select_related("exempted_by")
    }
    limit = config.days()
    for person in people:
        row = progress.get(person["user_id"])
        unit_label, faculty, faculty_label = units.get(person["unit"], ("", "", ""))
        state = policy.state_of(row, person["film"]) if row else None
        status = _status(row, state)
        duration = policy.film_duration(person["film"])
        position = row.position if row and row.film == person["film"] else 0
        person.update(
            status=status,
            percent=100 if status == DONE else min(99, int(100 * position / duration)),
            days_left=state.days_left if state else limit,
            started_on=row.started_on if row else None,
            finished_at=(row.completed_at or row.exempted_at) if row else None,
            reason=row.exempt_reason if row and status == EXEMPT else "",
            exempted_by=_person_name(row.exempted_by) if row and status == EXEMPT else "",
            unit_label=unit_label,
            faculty=faculty,
            faculty_label=faculty_label,
            role_label=config.ROLE_LABELS[person["role"]],
            status_label=STATUS_LABELS[status],
            status_tone=STATUS_TONES[status],
        )
    people.sort(key=lambda person: (person["name"].casefold(), person["user_id"]))
    return people


def _person_name(user) -> str:
    return (user.get_full_name() or user.username) if user else ""


def apply(rows: list[dict], filters: Filters) -> list[dict]:
    matches = tolerant_matcher(filters.q) if filters.q else None
    return [
        row
        for row in rows
        if (not filters.status or row["status"] == filters.status)
        and (not filters.role or row["role"] == filters.role)
        and (not filters.faculty or (row["faculty"] or _NO_UNIT) == filters.faculty)
        and (matches is None or matches(row["name"], row["username"]))
    ]


def counts(rows: list[dict]) -> dict:
    result = dict.fromkeys(STATUS_LABELS, 0)
    for row in rows:
        result[row["status"]] += 1
    result["total"] = len(rows)
    finished = result[DONE] + result[EXEMPT]
    result["share"] = round(100 * finished / len(rows)) if rows else 0
    return result


def breakdown(rows: list[dict], key: str, label: str, missing: str = "") -> list[dict]:
    """Bölgü: hər qrupda neçə nəfər baxıb (``count`` = baxan / cəmi, ``share`` = faiz)."""
    groups: dict = {}
    for row in rows:
        group = groups.setdefault(row[key], {"label": row[label] or missing, "done": 0, "total": 0})
        group["total"] += 1
        group["done"] += row["status"] in (DONE, EXEMPT)
    items = sorted(groups.values(), key=lambda item: -item["total"])
    return [
        {"label": item["label"], "count": f"{item['done']} / {item['total']}", "share": 100 * item["done"] // item["total"]}
        for item in items
    ]  # fmt: skip


def faculty_options(rows: list[dict]) -> list[dict]:
    names = {row["faculty"] or _NO_UNIT: row["faculty_label"] or missing_unit() for row in rows}
    return [{"value": key, "label": label} for key, label in sorted(names.items(), key=lambda item: item[1])]


def role_options(rows: list[dict]) -> list[dict]:
    present = {row["role"] for row in rows}
    return [{"value": role, "label": label} for role, label in config.ROLES if role in present]


def status_options() -> list[dict]:
    return [{"value": key, "label": label} for key, label in STATUS_LABELS.items()]


def missing_unit() -> str:
    return pgettext(CTX, "Fakültə göstərilməyib")


def person(organization, user_id) -> dict | None:
    """Siyahıdakı bir nəfər (azad etmə əməli yalnız videoya baxmalı olan hesaba aiddir)."""
    return next((row for row in _people(organization) if str(row["user_id"]) == str(user_id)), None)
