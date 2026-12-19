"""QA 2026-12-19 (agent H): H/B13 təsdiqlənmiş sillabus qaydanı pozan hala salına bilmir; H/B16 «abc» revision → 409."""

from django.test import override_settings

import pytest

from apps.syllabus import services
from apps.syllabus.services.drafts import SectionConflict
from apps.syllabus.state_machine import TransitionDenied
from apps.syllabus.tests.test_workflow import _fill
from apps.syllabus.tests.test_workflow import draft as _draft_fixture
from apps.syllabus.tests.test_workflow import world as _world_fixture

draft = _draft_fixture
world = _world_fixture

pytestmark = pytest.mark.django_db


@override_settings(SYLLABUS_APPROVAL_REQUIRED=False)
def test_approved_syllabus_cannot_be_edited_into_an_incomplete_section(draft):
    _, version, actor = draft
    _fill(version, actor)
    version = services.submit(version=version, actor=actor)
    row = version.sections.get(section_id="desc")
    before = dict(row.data)
    with pytest.raises(TransitionDenied, match="approved_edit.incomplete"):
        services.save_section(
            version=version,
            section_id="desc",
            data={"description": "qısa"},
            actor=actor,
            expected_revision=row.revision,
        )
    row.refresh_from_db()
    version.refresh_from_db()
    assert row.data == before
    assert version.completion_percent == 100
    # Qaydaya uyğun qalan düzəliş isə keçir.
    services.save_section(
        version=version,
        section_id="desc",
        data={"description": "Y" * 140},
        actor=actor,
        expected_revision=row.revision,
    )
    row.refresh_from_db()
    assert row.data["description"] == "Y" * 140


def test_non_numeric_revision_is_a_conflict_not_a_crash(draft):
    _, version, actor = draft
    with pytest.raises(SectionConflict):
        services.save_section(version=version, section_id="info", data={}, actor=actor, expected_revision="abc")
