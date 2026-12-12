"""Sahib 2026-12-12: «müraciəti konkret kiməsə göndərmək mümkün olsun, ancaq həmin şəxs görsün».

Yönləndirmədə hədəf şöbənin bir əməkdaşı seçilə bilər — o şöbədə müraciəti YALNIZ o görür,
emal edir və bildiriş alır; şəxs seçilməyən növbəti yönləndirmədə şöbənin hamısı yenə görür.
"""

from __future__ import annotations

import json

from django.test import Client
from django.urls import reverse

import pytest

from apps.applications.services import access, queries, submit, workflow
from apps.applications.services.notify import handler_recipients
from apps.applications.state_machine import TransitionDenied
from apps.applications.tests.factories import HANDLE, add_member, kind_of, make_user, make_world, unit_of

pytestmark = pytest.mark.django_db


@pytest.fixture()
def world():
    world = make_world("personal")
    world["staff_b"] = make_user("personal-staff-b", first="Bəxtiyar", last="Babayev")
    add_member(world["organization"], world["staff_b"], "hr", permissions=HANDLE, level=65)
    return world


@pytest.fixture()
def application(world):
    return submit.submit_application(
        organization=world["organization"],
        user=world["teacher"],
        kind=kind_of(world, "diger"),
        subject="Əmək haqqı arayışı",
        body="Kadrlar şöbəsindən iş yeri haqqında arayış almaq istəyirəm, xahiş edirəm.",
    )


def _forward(world, application, unit_code, recipient=None):
    workflow.forward(
        application=application,
        user=world["rim"],
        target_unit=unit_of(world, unit_code),
        note="Bu müraciəti sizə yönləndirirəm, baxmağınızı xahiş edirəm.",
        keep_watching=False,
        recipient_id=recipient,
    )
    application.refresh_from_db()
    return application


def _inbox(world, user):
    return queries.handler_inbox_counts(organization=world["organization"], user=user)["inbox_open"]


def test_personal_forward_is_seen_and_handled_only_by_the_chosen_person(world, application):
    _forward(world, application, "kadrlar", recipient=world["staff_b"].pk)

    assert application.personal is True
    assert application.assigned_to_id == world["staff_b"].pk
    assert access.can_view(world["staff_b"], application)
    assert access.can_act(world["staff_b"], application)
    assert not access.can_view(world["staff"], application)
    assert not access.can_act(world["staff"], application)
    assert _inbox(world, world["staff_b"]) == 1
    assert _inbox(world, world["staff"]) == 0
    assert [user.pk for user in handler_recipients(application)] == [world["staff_b"].pk]
    # Sender and RİM keep seeing it.
    assert access.can_view(world["teacher"], application)
    assert access.can_view(world["rim"], application)


def test_forward_without_a_person_opens_it_to_the_whole_unit_again(world, application):
    _forward(world, application, "kadrlar", recipient=world["staff_b"].pk)
    _forward(world, application, "maliyye")

    assert application.personal is False
    assert application.assigned_to_id is None
    assert access.can_act(world["staff"], application)
    assert access.can_act(world["staff_b"], application)


def test_person_outside_the_target_unit_is_refused(world, application):
    for recipient in (world["teacher"].pk, world["student"].pk, "garbage"):
        with pytest.raises(TransitionDenied):
            _forward(world, application, "kadrlar", recipient=recipient)
    application.refresh_from_db()
    assert application.personal is False


def test_assign_inside_personal_application_moves_the_visibility(world, application):
    _forward(world, application, "kadrlar", recipient=world["staff_b"].pk)
    workflow.assign(application=application, user=world["staff_b"], assignee=world["staff"])
    application.refresh_from_db()

    assert access.can_act(world["staff"], application)
    assert not access.can_act(world["staff_b"], application)


def _client(user, organization):
    client = Client()
    client.force_login(user)
    session = client.session
    session["active_organization"] = organization.slug
    session.save()
    return client


def test_people_endpoint_lists_target_unit_handlers_for_actors_only(world, application):
    url = reverse("applications:forward_people", kwargs={"application_id": application.pk})

    payload = json.loads(_client(world["rim"], world["organization"]).get(url, {"unit": "kadrlar"}).content)
    ids = {row["id"] for row in payload["results"]}
    assert ids == {str(world["staff"].pk), str(world["staff_b"].pk)}

    # The sender cannot act on the application, so the list is empty (fail-closed).
    payload = json.loads(_client(world["teacher"], world["organization"]).get(url, {"unit": "kadrlar"}).content)
    assert payload["results"] == []


def test_detail_payload_marks_personal_application(world, application):
    _forward(world, application, "kadrlar", recipient=world["staff_b"].pk)
    url = reverse("applications:detail", kwargs={"application_id": application.pk})
    payload = json.loads(_client(world["staff_b"], world["organization"]).get(url).content)

    assert payload["application"]["personal"] is True
    assert payload["application"]["assigned_to"]["id"] == str(world["staff_b"].pk)
