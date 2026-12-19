"""QA 2026-12-19 (H/B15): qovluğun sillabus mənbəyi — adi və intensiv açılışların sillabusları qarışdırılmır.

Əvvəl ``approved_version_for_folder`` açılışları ``(-period__start_date, pk)`` sırası ilə gəzib İLK təsdiqli
versiyanı götürürdü — UUID pk sırası təsadüfidir, ona görə 60 saatlıq qrup açılışının qovluğuna intensiv
kursun (22 s, 6 həftə) mövzuları gələ bilirdi.
"""

from __future__ import annotations

import uuid
from datetime import date

import pytest

from apps.registrar.models import CourseOffering
from apps.subject_folder import public
from apps.subject_folder.services import syllabus_bridge

from . import factories as f

pytestmark = pytest.mark.django_db

REGULAR_TITLES = ["Adi 1", "Adi 2", "Adi 3", "Adi 4"]
INTENSIVE_TITLES = ["İntensiv 1", "İntensiv 2"]
LOW_PK = uuid.UUID("00000000-0000-4000-8000-000000000001")
HIGH_PK = uuid.UUID("ffffffff-ffff-4fff-bfff-fffffffffff1")


def _intensive(org, *, subject, period, instructor, pk=LOW_PK):
    return CourseOffering.objects.create(
        pk=pk,
        organization=org,
        subject=subject,
        period=period,
        group=None,
        instructor=instructor,
        lesson_hours=22,
        course_format="intensive",
        starts_on=date(2026, 10, 1),
        ends_on=date(2026, 11, 15),
    )


def _regular(org, *, subject, period, instructor, pk=HIGH_PK, group_name=None):
    return CourseOffering.objects.create(
        pk=pk,
        organization=org,
        subject=subject,
        period=period,
        group=f.make_group(org, name=group_name),
        instructor=instructor,
        lesson_hours=60,
    )


@pytest.fixture
def mixed():
    org = f.make_org()
    teacher = f.make_teacher(org)
    period = f.make_period(org)
    subject = f.make_subject(org)
    # İntensiv açılışın pk-sı QƏSDƏN kiçikdir: köhnə pk sırası onu seçərdi.
    intensive = _intensive(org, subject=subject, period=period, instructor=teacher)
    regular = _regular(org, subject=subject, period=period, instructor=teacher)
    _s, intensive_version = f.approve_syllabus(intensive, teacher, week_titles=INTENSIVE_TITLES)
    _s, regular_version = f.approve_syllabus(regular, teacher, week_titles=REGULAR_TITLES)
    return {
        "org": org,
        "teacher": teacher,
        "period": period,
        "subject": subject,
        "intensive": intensive,
        "regular": regular,
        "intensive_version": intensive_version,
        "regular_version": regular_version,
    }


def _folder(mixed, *, auto_assign=True):
    folder, _created, summary = public.create_folder(
        organization=mixed["org"],
        subject=mixed["subject"],
        owner=mixed["teacher"],
        by_user=mixed["teacher"],
        period=mixed["period"],
        auto_assign=auto_assign,
    )
    return folder, summary


def test_folder_spanning_regular_and_intensive_takes_the_regular_syllabus(mixed):
    folder, summary = _folder(mixed)

    assert summary["version_id"] == str(mixed["regular_version"].pk)
    assert [topic.title for topic in folder.topics.order_by("order")] == REGULAR_TITLES
    assert set(folder.assignments.filter(is_active=True).values_list("offering_id", flat=True)) == {
        mixed["intensive"].pk,
        mixed["regular"].pk,
    }
    assert syllabus_bridge.approved_version_for_folder(folder) == mixed["regular_version"]


def test_explicit_offering_wins(mixed):
    folder, _summary = _folder(mixed)

    assert (
        syllabus_bridge.approved_version_for_folder(folder, offering=mixed["intensive"]) == mixed["intensive_version"]
    )


def test_folder_assigned_only_to_the_intensive_course_takes_its_syllabus(mixed):
    folder, _summary = _folder(mixed, auto_assign=False)
    public.assign_folder(folder, [mixed["intensive"]], by_user=mixed["teacher"])

    assert syllabus_bridge.approved_version_for_folder(folder) == mixed["intensive_version"]
    summary = public.resync_folder(folder, by_user=mixed["teacher"])
    assert summary["version_id"] == str(mixed["intensive_version"].pk)


def test_two_regular_groups_with_different_syllabi_are_chosen_by_group_name_not_pk():
    org = f.make_org()
    teacher = f.make_teacher(org)
    period = f.make_period(org)
    subject = f.make_subject(org)
    later = _regular(org, subject=subject, period=period, instructor=teacher, pk=LOW_PK, group_name="Z-qrup")
    first = _regular(org, subject=subject, period=period, instructor=teacher, pk=HIGH_PK, group_name="A-qrup")
    f.approve_syllabus(later, teacher, week_titles=["Z mövzu"])
    _s, expected = f.approve_syllabus(first, teacher, week_titles=["A mövzu"])
    folder, _created, _summary = public.create_folder(
        organization=org, subject=subject, owner=teacher, by_user=teacher, period=period, auto_assign=False
    )

    assert syllabus_bridge.approved_version_for_folder(folder) == expected
