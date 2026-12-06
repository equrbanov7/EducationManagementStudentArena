"""``fix_twin_journal_syllabus_20261207`` — dosye boş əkiz jurnaldan əsl jurnala, boş əkiz ləğv; yoxlamalar + geri."""

from __future__ import annotations

from collections import Counter

from django.contrib.auth import get_user_model

import pytest

from apps.registrar.models import CourseOffering, Enrollment, Lesson
from apps.syllabus.models import Syllabus
from apps.syllabus.services import twin_journal_syllabus_fix_2026_12_07 as fixer
from apps.syllabus.services.offerings import syllabus_for_offering_obj
from apps.syllabus.tests.factories import activate_member
from apps.syllabus.tests.reuse_fixtures import build_world

pytestmark = pytest.mark.django_db
User = get_user_model()


@pytest.fixture()
def world():
    data = build_world("twinsyl")
    org, teacher = data["org"], data["teacher"]
    student = User.objects.create_user("twinsyl_student", "twinsyl_student@x.test", "pw")
    activate_member(org, student, "student", permissions=[])
    actor = User.objects.create_superuser("twinsyl_admin", "twinsyl_admin@x.test", "pw")

    # Prod: boş əkiz köhnə alias qrupdadır («233KE»), əsl jurnal «233 KE az»-da — fənn, dövr, müəllim eyni.
    empty, real = data["offerings"]["o2"], data["offerings"]["o1"]
    Enrollment.objects.create(organization=org, offering=real, student=student)
    Lesson.objects.create(organization=org, offering=real, date="2025-10-01", kind="lecture")
    syllabus = Syllabus.objects.create(
        organization=org,
        subject=data["subject"],
        period=data["period"],
        offering=empty,
        author=teacher,
        chair_unit=data["chair"],
    )
    pin = fixer.Pin(empty=str(empty.pk), real=str(real.pk))
    return {"org": org, "actor": actor, "empty": empty, "real": real, "syllabus": syllabus, "pin": pin}


def _run(world):
    return fixer.run(organization=world["org"], actor=world["actor"], counts=Counter(), pin=world["pin"])


def test_moves_syllabus_and_cancels_empty_twin_then_undo_restores(world):
    batch = _run(world)
    world["syllabus"].refresh_from_db()
    assert world["syllabus"].offering_id == world["real"].pk
    assert CourseOffering.objects.get(pk=world["empty"].pk).is_active is False
    real = CourseOffering.objects.get(pk=world["real"].pk)
    assert syllabus_for_offering_obj(real) == world["syllabus"]

    counts = Counter()
    fixer.undo(organization=world["org"], actor=world["actor"], counts=counts, batch=batch)
    world["syllabus"].refresh_from_db()
    assert world["syllabus"].offering_id == world["empty"].pk
    assert CourseOffering.objects.get(pk=world["empty"].pk).is_active is True
    assert counts == Counter(syllabi_restored=1, journals_restored=1)
    with pytest.raises(fixer.Refused) as caught:
        fixer.undo(organization=world["org"], actor=world["actor"], counts=Counter(), batch=batch)
    assert caught.value.code == "batch_already_undone"


def test_refuses_when_empty_twin_has_a_lesson(world):
    Lesson.objects.create(organization=world["org"], offering=world["empty"], date="2025-10-02", kind="lecture")
    with pytest.raises(fixer.Refused) as caught:
        _run(world)
    assert caught.value.code == "empty_has_data"
    world["syllabus"].refresh_from_db()
    assert world["syllabus"].offering_id == world["empty"].pk


def test_refuses_when_teacher_differs(world):
    CourseOffering.objects.filter(pk=world["empty"].pk).update(instructor=None)
    with pytest.raises(fixer.Refused) as caught:
        _run(world)
    assert caught.value.code == "journals_differ"


def test_refuses_when_real_journal_has_its_own_syllabus(world):
    Syllabus.objects.filter(pk=world["syllabus"].pk).update(offering=world["real"])
    other = Syllabus.objects.get(pk=world["syllabus"].pk)
    assert other.offering_id == world["real"].pk
    with pytest.raises(fixer.Refused) as caught:
        _run(world)
    assert caught.value.code == "real_has_own_syllabus"
