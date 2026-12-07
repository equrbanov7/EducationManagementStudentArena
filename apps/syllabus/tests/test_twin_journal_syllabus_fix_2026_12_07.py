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


def _slot(world, offering, *, weekday=5, start="15:15", end="16:45", kind="lecture", room="23", week_type="all"):
    from apps.registrar.models import ScheduleSlot

    return ScheduleSlot.objects.create(
        organization=world["org"],
        offering=offering,
        weekday=weekday,
        start_time=start,
        end_time=end,
        kind=kind,
        room=room,
        week_type=week_type,
    )


def test_moves_empty_twin_slots_to_real_journal_and_undo_puts_them_back(world):
    from apps.registrar.models import ScheduleSlot

    lecture = _slot(world, world["empty"])
    seminar = _slot(world, world["empty"], start="16:55", end="18:25", kind="seminar", room="28")
    counts = Counter()
    batch = fixer.run(organization=world["org"], actor=world["actor"], counts=counts, pin=world["pin"])
    assert counts["slots_moved"] == 2
    assert not ScheduleSlot.objects.filter(offering=world["empty"]).exists()
    copies = ScheduleSlot.objects.filter(offering=world["real"]).order_by("start_time")
    assert [(s.weekday, str(s.start_time)[:5], s.kind, s.room) for s in copies] == [
        (5, "15:15", "lecture", "23"),
        (5, "16:55", "seminar", "28"),
    ]

    undone = Counter()
    fixer.undo(organization=world["org"], actor=world["actor"], counts=undone, batch=batch)
    assert undone["slot_copies_removed"] == 2 and undone["slots_restored"] == 2
    assert set(ScheduleSlot.objects.filter(offering=world["empty"]).values_list("pk", flat=True)) == {
        lecture.pk,
        seminar.pk,
    }
    assert not ScheduleSlot.objects.filter(offering=world["real"]).exists()


def test_refuses_slot_move_when_real_group_is_busy_at_that_time(world):
    from apps.registrar.models import CourseOffering as Offering
    from apps.registrar.models import Subject

    _slot(world, world["empty"])
    other_subject = Subject.objects.create(organization=world["org"], code="TWX-1", name="Başqa fənn")
    busy = Offering.objects.create(
        organization=world["org"], subject=other_subject, period=world["real"].period, group=world["real"].group
    )
    _slot(world, busy, start="16:00", end="17:30", week_type="odd")
    with pytest.raises(fixer.Refused) as caught:
        _run(world)
    assert caught.value.code == "real_group_slot_clash"
    world["syllabus"].refresh_from_db()
    assert world["syllabus"].offering_id == world["empty"].pk


def test_real_with_inactive_own_syllabus_gets_a_share_and_undo_removes_it(world):
    from apps.syllabus.models import SyllabusShare

    stale = Syllabus.objects.create(
        organization=world["org"],
        subject=world["syllabus"].subject,
        period=world["syllabus"].period,
        offering=world["real"],
        author=world["syllabus"].author,
        chair_unit=world["syllabus"].chair_unit,
        is_active=False,
    )
    counts = Counter()
    batch = fixer.run(organization=world["org"], actor=world["actor"], counts=counts, pin=world["pin"])
    assert counts["syllabi_shared"] == 1 and not counts["syllabi_moved"]
    world["syllabus"].refresh_from_db()
    assert world["syllabus"].offering_id == world["empty"].pk  # dosye yerində
    assert SyllabusShare.objects.filter(syllabus=world["syllabus"], offering=world["real"]).exists()
    real = CourseOffering.objects.get(pk=world["real"].pk)
    assert syllabus_for_offering_obj(real) == world["syllabus"]
    stale.refresh_from_db()
    assert stale.offering_id == world["real"].pk and stale.is_active is False

    undone = Counter()
    fixer.undo(organization=world["org"], actor=world["actor"], counts=undone, batch=batch)
    assert undone["shares_removed"] == 1
    assert not SyllabusShare.objects.filter(offering=world["real"]).exists()
    assert CourseOffering.objects.get(pk=world["empty"].pk).is_active is True


def test_refuses_when_real_has_an_active_own_syllabus(world):
    Syllabus.objects.create(
        organization=world["org"],
        subject=world["syllabus"].subject,
        period=world["syllabus"].period,
        offering=world["real"],
        author=world["syllabus"].author,
        chair_unit=world["syllabus"].chair_unit,
    )
    with pytest.raises(fixer.Refused) as caught:
        _run(world)
    assert caught.value.code == "real_has_own_syllabus"


def test_real_with_active_other_subject_syllabus_gets_a_share(world):
    from apps.registrar.models import Subject
    from apps.syllabus.models import SyllabusShare

    other = Subject.objects.create(organization=world["org"], code="TWS-9", name="Köhnə fənn")
    Syllabus.objects.create(
        organization=world["org"],
        subject=other,
        period=world["syllabus"].period,
        offering=world["real"],
        author=world["syllabus"].author,
        chair_unit=world["syllabus"].chair_unit,
    )
    counts = Counter()
    fixer.run(organization=world["org"], actor=world["actor"], counts=counts, pin=world["pin"])
    assert counts["syllabi_shared"] == 1
    assert SyllabusShare.objects.filter(syllabus=world["syllabus"], offering=world["real"]).exists()
    assert syllabus_for_offering_obj(CourseOffering.objects.get(pk=world["real"].pk)) == world["syllabus"]
