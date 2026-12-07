"""«Müraciəti bağla» — səbəb məcburidir, yazışmada görünür (sahib 2026-12-08)."""

from __future__ import annotations

import json

from django.test import Client
from django.urls import reverse

import pytest

from apps.applications.constants import MAX_CLOSE_REASON_LENGTH, ApplicationStatus, EventKind
from apps.applications.payloads import detail_payload, rules_payload
from apps.applications.services import submit, workflow
from apps.applications.state_machine import Action, available_actions
from apps.applications.tests.factories import kind_of, make_world

pytestmark = pytest.mark.django_db

REASON = "Problem öz-özünə həll olundu, artıq köməyə ehtiyac yoxdur."


@pytest.fixture()
def world():
    return make_world("close-reason")


@pytest.fixture()
def application(world):
    return submit.submit_application(
        organization=world["organization"],
        user=world["student"],
        kind=kind_of(world, "diger"),
        subject="Kabinetə giriş problemi",
        body="Kabinetə daxil olanda səhifə açılmır, zəhmət olmasa yoxlayın.",
    )


def client_for(user, organization):
    client = Client()
    client.force_login(user)
    session = client.session
    session["active_organization"] = organization.slug
    session.save()
    return client


def action_url(application):
    return reverse("applications:action", kwargs={"application_id": application.pk})


def detail(client, application):
    return json.loads(client.get(reverse("applications:detail", kwargs={"application_id": application.pk})).content)


def test_rule_is_offered_to_sender_and_handler_only_while_open():
    for status in (ApplicationStatus.SUBMITTED, ApplicationStatus.FORWARDED, ApplicationStatus.WAITING_INFO):
        assert Action.CLOSE_WITH_REASON in available_actions(status=status, is_handler=False, is_sender=True)
        assert Action.CLOSE_WITH_REASON in available_actions(status=status, is_handler=True, is_sender=False)
        assert Action.CLOSE_WITH_REASON not in available_actions(status=status, is_handler=False, is_sender=False)
    for status in (ApplicationStatus.RESOLVED, ApplicationStatus.CLOSED, ApplicationStatus.CANCELLED):
        assert Action.CLOSE_WITH_REASON not in available_actions(status=status, is_handler=True, is_sender=True)
    assert rules_payload()["max_close_reason_length"] == MAX_CLOSE_REASON_LENGTH


def test_author_closes_with_reason_and_reason_is_in_the_thread(world, application):
    client = client_for(world["student"], world["organization"])
    assert Action.CLOSE_WITH_REASON in detail(client, application)["application"]["allowed_actions"]

    response = client.post(action_url(application), {"action": Action.CLOSE_WITH_REASON, "text": f"  {REASON}  "})
    assert response.status_code == 200
    payload = json.loads(response.content)["application"]
    assert payload["status"]["key"] == ApplicationStatus.CLOSED
    assert Action.CLOSE_WITH_REASON not in payload["allowed_actions"]

    application.refresh_from_db()
    assert application.status == ApplicationStatus.CLOSED
    assert application.closed_at is not None
    event = application.events.get(kind=EventKind.CLOSED)
    assert event.text == REASON and event.actor == world["student"] and not event.is_internal
    assert event.old_status == ApplicationStatus.SUBMITTED

    # Emalçı da səbəbi müəllif və vaxtla görür.
    handler_view = detail_payload(application, user=world["coordinator"])
    closed = [item for item in handler_view["events"] if item["kind"] == EventKind.CLOSED]
    assert len(closed) == 1 and closed[0]["text"] == REASON and closed[0]["created_at"]


def test_handler_can_close_with_reason_too(world, application):
    workflow.mark_seen(application=application, user=world["coordinator"])
    client = client_for(world["coordinator"], world["organization"])
    assert Action.CLOSE_WITH_REASON in detail(client, application)["application"]["allowed_actions"]
    response = client.post(action_url(application), {"action": Action.CLOSE_WITH_REASON, "text": REASON})
    assert response.status_code == 200
    application.refresh_from_db()
    assert application.status == ApplicationStatus.CLOSED
    assert application.events.get(kind=EventKind.CLOSED).actor == world["coordinator"]
    sender_view = detail_payload(application, user=world["student"])
    assert [item["text"] for item in sender_view["events"] if item["kind"] == EventKind.CLOSED] == [REASON]


@pytest.mark.parametrize(
    "text, code",
    [
        ("", "transition.reason_required"),
        ("    ", "transition.reason_required"),
        ("qısa", "transition.text_too_short"),
        ("x" * (MAX_CLOSE_REASON_LENGTH + 1), "transition.text_too_long"),
    ],
)
def test_reason_is_mandatory_and_bounded(world, application, text, code):
    client = client_for(world["student"], world["organization"])
    response = client.post(action_url(application), {"action": Action.CLOSE_WITH_REASON, "text": text})
    assert response.status_code == 400
    assert json.loads(response.content)["errors"]["code"] == [code]
    application.refresh_from_db()
    assert application.status == ApplicationStatus.SUBMITTED
    assert not application.events.filter(kind=EventKind.CLOSED).exists()


def test_stranger_is_refused(world, application):
    response = client_for(world["outsider"], world["organization"]).post(
        action_url(application), {"action": Action.CLOSE_WITH_REASON, "text": REASON}
    )
    assert response.status_code == 404
    application.refresh_from_db()
    assert application.status == ApplicationStatus.SUBMITTED


def test_watching_unit_sees_no_button_and_is_refused(world, application):
    workflow.mark_seen(application=application, user=world["coordinator"])
    workflow.forward(
        application=application,
        user=world["coordinator"],
        target_unit=world["units"]["kadrlar"],
        note="Kadrlar şöbəsi bu məsələyə baxmalıdır.",
        keep_watching=True,
    )
    client = client_for(world["coordinator"], world["organization"])
    assert Action.CLOSE_WITH_REASON not in detail(client, application)["application"]["allowed_actions"]
    response = client.post(action_url(application), {"action": Action.CLOSE_WITH_REASON, "text": REASON})
    assert response.status_code == 403
    application.refresh_from_db()
    assert application.status == ApplicationStatus.FORWARDED


def test_already_closed_has_no_button_and_is_refused(world, application):
    client = client_for(world["student"], world["organization"])
    assert client.post(action_url(application), {"action": Action.CLOSE_WITH_REASON, "text": REASON}).status_code == 200
    assert Action.CLOSE_WITH_REASON not in detail(client, application)["application"]["allowed_actions"]
    response = client.post(action_url(application), {"action": Action.CLOSE_WITH_REASON, "text": REASON})
    assert response.status_code == 400
    assert json.loads(response.content)["errors"]["code"] == ["transition.invalid_source"]
    application.refresh_from_db()
    assert application.events.filter(kind=EventKind.CLOSED).count() == 1
