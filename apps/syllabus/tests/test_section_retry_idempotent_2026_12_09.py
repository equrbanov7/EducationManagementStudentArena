"""Audit 2026-12-09 (LOW): cavabı itən sillabus autosave-inin təkrarı yalançı 409 (``section.conflict``) almamalıdır.

Sorğu serverə çatıb yazılır (revision +1), cavab itir; redaktor eyni gövdəni köhnə ``expected_revision`` ilə təkrar
göndərir. Məzmun artıq eynidirsə — uğur (yazı yoxdur, revision dəyişmir). Fərqli məzmun və ya iki addım geri qalmış
revision isə əvvəlki kimi ``SectionConflict``-dir (başqa vərəqin yazısı üzərinə yazılmır).
"""

from __future__ import annotations

import pytest

from apps.syllabus import services
from apps.syllabus.constants import SectionKey
from apps.syllabus.tests.test_workflow import draft as _draft_fixture
from apps.syllabus.tests.test_workflow import world as _world_fixture

draft = _draft_fixture
world = _world_fixture

pytestmark = pytest.mark.django_db
DESC = SectionKey.DESC.value


def _save(version, actor, data, expected):
    return services.save_section(version=version, section_id=DESC, data=data, actor=actor, expected_revision=expected)


def test_retry_after_lost_response_is_success(draft):
    _syllabus, version, actor = draft
    start = version.sections.get(section_id=DESC).revision
    body = {"description": "a", "goal": "b"}
    row, _ = _save(version, actor, body, start)  # yazıldı, cavab «itdi»
    assert row.revision == start + 1
    retry, _report = _save(version, actor, body, start)  # eyni gövdə, köhnə revision
    assert retry.revision == start + 1
    assert retry.data["description"] == "a"


def test_retry_with_different_content_still_conflicts(draft):
    _syllabus, version, actor = draft
    start = version.sections.get(section_id=DESC).revision
    _save(version, actor, {"description": "a", "goal": "b"}, start)
    with pytest.raises(services.SectionConflict):
        _save(version, actor, {"description": "c", "goal": "b"}, start)
    assert version.sections.get(section_id=DESC).data["description"] == "a"


def test_two_revisions_behind_still_conflicts_even_with_same_content(draft):
    _syllabus, version, actor = draft
    start = version.sections.get(section_id=DESC).revision
    _save(version, actor, {"description": "a", "goal": "b"}, start)
    _save(version, actor, {"description": "a", "goal": "b"}, start + 1)
    with pytest.raises(services.SectionConflict):
        _save(version, actor, {"description": "a", "goal": "b"}, start)
