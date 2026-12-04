"""Ümumi sorğu cavabının struktur snapshot-u (sahib 2026-12-03).

Göndəriş anında respondentin:

* növü — ``student`` (aktiv akademik qeydi var və ya yalnız tələbə rolu) / ``staff`` (müəllim və
  inzibati heyət BİR səbətdə — «Əməkdaş»);
* tələbə üçün ixtisası (``program``), kursu (``course_year``) və fakültəsi (``faculty``) — aktiv
  ``StudentAcademicRecord``-dan, müəllim qiymətləndirməsinin ümumi bölməsi ilə EYNİ mənbə
  (``registrar_bridge.student_snapshot``).

Sahib 2026-12-03: tələbənin akademik QRUPU da yazılır (qrup üzrə filtr / bölgü — k-həddi ilə) və
məxfi sorğuda respondent möhürü (``sealed`` — şifrəli, yalnız sahib hesabı açır, ``survey_seal``).
Şəxs, vaxt YAZILMIR. Anonim sorğuda snapshot bufer sətrinin ``payload["profile"]``-ına düşür
və ≥ k partiya ilə köçür (``survey_buffer``); şəxsli sorğuda birbaşa ``SurveySubmission``-a yazılır.
"""

from __future__ import annotations

import uuid

from .. import registrar_bridge as bridge
from ..constants import RespondentKind
from .audience import FAMILY_STUDENTS, user_families

#: ``SurveySubmission`` sahələri (``**profile`` ilə ötürülür).
PROFILE_FIELDS = ("respondent_kind", "program_id", "course_year", "faculty_id", "group_id", "sealed")
EMPTY_PROFILE = {
    "respondent_kind": "",
    "program_id": None,
    "course_year": None,
    "faculty_id": None,
    "group_id": None,
    "sealed": "",
}


def respondent_profile(organization_id, user) -> dict:
    """Respondentin snapshot-u — ``PROFILE_FIELDS`` açarları ilə (1–3 sorğu)."""
    if user is None or not getattr(user, "pk", None):
        return dict(EMPTY_PROFILE)
    record = bridge.student_snapshot(organization_id, user)
    if record:
        return {
            "respondent_kind": RespondentKind.STUDENT.value,
            "program_id": record.get("program_id"),
            "course_year": record.get("course_year"),
            "faculty_id": record.get("faculty_id"),
            "group_id": record.get("group_id"),
            "sealed": "",
        }
    families = user_families(organization_id, [user.pk]).get(user.pk, set())
    if families - {FAMILY_STUDENTS}:
        kind = RespondentKind.STAFF.value
    elif families:
        kind = RespondentKind.STUDENT.value  # akademik qeydi olmayan tələbə — ixtisas/kurs bilinmir
    else:
        kind = ""
    return {**EMPTY_PROFILE, "respondent_kind": kind}


def _uuid_or_none(raw):
    try:
        return uuid.UUID(str(raw)) if raw else None
    except (TypeError, ValueError, AttributeError):
        return None


def _year_or_none(raw):
    try:
        value = int(raw)
    except (TypeError, ValueError):
        return None
    return value if 1 <= value <= 10 else None


def to_payload(profile) -> dict:
    """Bufer üçün JSON-a yarayan forma (UUID → mətn)."""
    profile = profile or {}
    return {
        "kind": profile.get("respondent_kind") or "",
        "program": str(profile["program_id"]) if profile.get("program_id") else None,
        "course_year": profile.get("course_year"),
        "faculty": str(profile["faculty_id"]) if profile.get("faculty_id") else None,
        "group": str(profile["group_id"]) if profile.get("group_id") else None,
        "seal": profile.get("sealed") or "",
    }


def from_payload(raw) -> dict:
    """Bufer sətrindən snapshot — köhnə sətirdə (``profile`` yoxdur) boş snapshot."""
    if not isinstance(raw, dict):
        return dict(EMPTY_PROFILE)
    kind = raw.get("kind") if raw.get("kind") in RespondentKind.values else ""
    return {
        "respondent_kind": kind,
        "program_id": _uuid_or_none(raw.get("program")),
        "course_year": _year_or_none(raw.get("course_year")),
        "faculty_id": _uuid_or_none(raw.get("faculty")),
        "group_id": _uuid_or_none(raw.get("group")),
        "sealed": raw.get("seal") if isinstance(raw.get("seal"), str) else "",
    }
