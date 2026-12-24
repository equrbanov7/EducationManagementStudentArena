"""RİM rəhbərinin cavabında «RİM əməkdaşı» yox, «RİM rəhbəri» yazılır (sahib 2026-12-25).

Hesabda həm rəhbər, həm əməkdaş, həm də müəllim rolu ola bilər; əvvəl ən aşağı rol saxlanırdı.
"""

from __future__ import annotations

import datetime as dt

import pytest

from apps.applications.models import ApplicationEvent
from apps.applications.payloads import detail_payload
from apps.applications.services import access, submit, workflow
from apps.applications.tests.factories import HANDLE, add_member, kind_of, make_user, make_world
from apps.organizations.models import Membership

pytestmark = pytest.mark.django_db

BODY = "Vəzifə yazısının düzgün göstərilməsini yoxlayan kifayət qədər uzun müraciət mətni."


@pytest.fixture
def world():
    data = make_world("rimtitle")
    add_member(data["organization"], data["rim"], "rim_staff", permissions=HANDLE, level=60)
    teaching = add_member(data["organization"], data["rim"], "teacher", scope_unit=data["tree"]["chair"], level=50)
    Membership.objects.filter(pk=teaching.pk).update(is_primary=True)
    return data


def _apply(world):
    return submit.submit_application(
        organization=world["organization"],
        user=world["student"],
        kind=kind_of(world, "imtahan"),
        subject="Vəzifə yazısı haqqında",
        body=BODY,
    )


def _event(application, actor, role):
    return ApplicationEvent.objects.create(
        organization=application.organization,
        application=application,
        kind="comment",
        actor=actor,
        actor_name="Ad Soyad",
        actor_role_name=role,
        text="Köhnə cavab.",
    )


def _roles(application, user):
    return {row["id"]: row["actor_role"] for row in detail_payload(application, user=user)["events"]}


def test_new_reply_is_signed_by_the_highest_rim_role(world):
    application = _apply(world)
    workflow.add_comment(application=application, user=world["rim"], text="Baxırıq, cavab yazacağıq.")
    event = application.events.get(kind="comment")
    assert event.actor_role_name == "ikt_rehber"
    rim_unit = access.responder_unit(world["organization"])
    assert access.handler_role_for(world["rim"], world["organization"], rim_unit) == "ikt_rehber"


def test_plain_staff_and_teacher_keep_their_title(world):
    organization = world["organization"]
    staff = make_user("rimtitle-staff-only")
    add_member(organization, staff, "rim_staff", permissions=HANDLE, level=60)
    unit = access.responder_unit(organization)
    assert access.handler_role_for(staff, organization, unit) == "rim_staff"
    assert access.handler_role_for(world["teacher"], organization, unit) == "teacher"
    application = _apply(world)
    event = _event(application, staff, "rim_staff")
    assert "rəhbəri" not in _roles(application, world["student"])[str(event.pk)]


def test_old_replies_show_the_head_title_but_data_is_untouched(world):
    application = _apply(world)
    events = [_event(application, world["rim"], role) for role in ("rim_staff", "teacher")]
    other = _event(application, world["rim"], "chair_head")
    shown = _roles(application, world["student"])
    for event in events:
        assert "RİM" in shown[str(event.pk)] and "rəhbər" in shown[str(event.pk)]
    assert "Kafedra" in shown[str(other.pk)]
    events[0].refresh_from_db()
    assert events[0].actor_role_name == "rim_staff"


def test_reply_written_before_becoming_head_keeps_the_old_title(world):
    application = _apply(world)
    event = _event(application, world["rim"], "rim_staff")
    later = event.created_at + dt.timedelta(days=1)
    Membership.objects.filter(user=world["rim"], role__name="ikt_rehber").update(created_at=later)
    assert "rəhbər" not in _roles(application, world["student"])[str(event.pk)]
