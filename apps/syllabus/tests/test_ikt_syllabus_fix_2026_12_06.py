"""İrina «Müasir İKT» sillabusları (2026-12-06): jurnal yeni fənnə keçib, dosye köhnə fəndə qalıb → dosye köçür."""

from __future__ import annotations

from collections import Counter

from django.contrib.auth import get_user_model

import pytest

from apps.registrar.models import CourseOffering, Subject
from apps.syllabus import services
from apps.syllabus.constants import SyllabusStatus
from apps.syllabus.models import Syllabus
from apps.syllabus.services import ikt_syllabus_fix_2026_12_06 as fixer
from apps.syllabus.tests.factories import (
    PLAN_HOURS,
    activate_member,
    complete_section_data,
    make_academic_stack,
    make_offering,
    make_org,
)

User = get_user_model()
pytestmark = pytest.mark.django_db
TEACHER_PERMS = ["syllabus.view", "syllabus.edit", "syllabus.submit", "grade.input"]


@pytest.fixture()
def world():
    org = make_org("iktsyl")
    admin = User.objects.create_superuser("iktsyl_admin", "iktsyl_admin@x.test", "pw")
    teacher = User.objects.create_user("iktsyl_teacher", "iktsyl_teacher@x.test", "pw")
    activate_member(org, teacher, "teacher", permissions=TEACHER_PERMS)
    stack = make_academic_stack(org, code="IKTS1")
    offering = make_offering(org, stack, teacher)
    actor = services.resolve_actor(teacher, org)
    syllabus, version = services.create_draft(
        organization=org,
        subject=stack["subject"],
        period=stack["period"],
        actor=actor,
        offering=offering,
        program=stack["program"],
        chair_unit=stack["chair"],
        plan_hours=PLAN_HOURS,
    )
    for section_id, data in complete_section_data().items():
        if section_id not in {"prev", "send"}:
            services.save_section(version=version, section_id=section_id, data=data, actor=actor)
    version.refresh_from_db()
    services.submit(version=version, actor=actor)
    new = Subject.objects.create(organization=org, code="IKTS575", name="Rəsmi ad")
    CourseOffering.objects.filter(pk=offering.pk).update(subject=new)
    offering.refresh_from_db()
    pin = fixer.Pin(
        old_subject=str(stack["subject"].pk),
        new_subject=str(new.pk),
        author=teacher.pk,
        journals=(str(offering.pk),),
        extra_groups=(),
    )
    return {"org": org, "admin": admin, "offering": offering, "syllabus": syllabus, "new": new, "pin": pin}


def _lookup(world):
    offering = world["offering"]
    return services.syllabus_for_offering(
        organization=world["org"],
        offering_id=offering.pk,
        subject_id=offering.subject_id,
        period_id=offering.period_id,
        instructor_id=offering.instructor_id,
    )


def test_syllabus_follows_journal_subject_and_is_approved(world):
    assert _lookup(world) is None  # «Sillabus yarat» vəziyyəti
    counts = Counter()
    batch = fixer.run(organization=world["org"], actor=world["admin"], counts=counts, pin=world["pin"])
    world["syllabus"].refresh_from_db()
    assert world["syllabus"].subject_id == world["new"].pk
    assert _lookup(world) == world["syllabus"]
    assert world["syllabus"].approved_version.status == SyllabusStatus.APPROVED.value
    assert counts["syllabi_moved"] == 1
    assert counts["journals_with_approved"] == 1
    assert batch.startswith("iktsyl-")


def test_undo_restores_subject(world):
    batch = fixer.run(organization=world["org"], actor=world["admin"], counts=Counter(), pin=world["pin"])
    fixer.undo(organization=world["org"], actor=world["admin"], counts=Counter(), batch=batch)
    world["syllabus"].refresh_from_db()
    assert str(world["syllabus"].subject_id) == world["pin"].old_subject


def test_second_run_has_nothing_to_move(world):
    fixer.run(organization=world["org"], actor=world["admin"], counts=Counter(), pin=world["pin"])
    with pytest.raises(fixer.Refused) as caught:
        fixer.run(organization=world["org"], actor=world["admin"], counts=Counter(), pin=world["pin"])
    assert caught.value.code == "nothing_to_move"


def test_journal_still_on_old_subject_refuses(world):
    CourseOffering.objects.filter(pk=world["offering"].pk).update(subject_id=world["pin"].old_subject)
    with pytest.raises(fixer.Refused) as caught:
        fixer.run(organization=world["org"], actor=world["admin"], counts=Counter(), pin=world["pin"])
    assert caught.value.code == "journal_not_on_new_subject"
    assert Syllabus.objects.filter(subject_id=world["pin"].old_subject).count() == 1


def test_share_sibling_gives_empty_journal_the_approved_syllabus(world):
    fixer.run(organization=world["org"], actor=world["admin"], counts=Counter(), pin=world["pin"])
    offering = world["offering"]
    from apps.organizations.models import OrgUnit
    from core.constants import OrgUnitType

    group2 = OrgUnit.objects.create(
        organization=world["org"], name="IKTS-2", slug="iktsyl-g2", unit_type=OrgUnitType.GROUP
    )
    sibling = CourseOffering.objects.create(
        organization=world["org"],
        subject=world["new"],
        period=offering.period,
        group=group2,
        instructor=offering.instructor,
        lesson_hours=offering.lesson_hours,
    )
    counts = Counter()
    batch = fixer.share_sibling(
        organization=world["org"], actor=world["admin"], counts=counts, pair=(str(offering.pk), str(sibling.pk))
    )
    assert counts["share_linked"] == 1
    assert counts["target_has_approved"] == 1
    fixer.undo(organization=world["org"], actor=world["admin"], counts=(undone := Counter()), batch=batch)
    assert undone["shares_removed"] == 1
