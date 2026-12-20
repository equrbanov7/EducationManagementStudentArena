"""Sahib 2026-12-20 (MR-001995): «həm cavab yazıb, həm də başqa şöbəyə yönləndirmək olur?»

Cavab müraciət sahibinə, müraciət isə hədəf şöbəyə bir əməliyyatda gedir; yönləndirmə alınmasa cavab da yazılmır.
"""

from __future__ import annotations

import json

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client
from django.urls import reverse

import pytest

from apps.applications.models import ApplicationAttachment
from apps.applications.services import submit, workflow
from apps.applications.tests.factories import kind_of, make_world

pytestmark = pytest.mark.django_db

NOTE = "Salam. Zəhmət olmasa, müraciətə baxaraq müvafiq tədbir görəsiniz."
REPLY = "Salam. Müraciətiniz Kadrlar şöbəsinə yönləndirilir."


@pytest.fixture()
def world():
    return make_world("fwdreply")


@pytest.fixture()
def application(world):
    application = submit.submit_application(
        organization=world["organization"],
        user=world["teacher"],
        kind=kind_of(world, "diger"),
        subject="Əmək haqqı arayışı",
        body="Kadrlar şöbəsindən iş yeri haqqında arayış almaq istəyirəm, xahiş edirəm.",
    )
    # Panel müraciəti açanda baxışa götürür — yönləndirmə həmişə bundan sonradır.
    workflow.mark_seen(application=application, user=world["rim"])
    return application


def _post(world, application, **fields):
    client = Client()
    client.force_login(world["rim"])
    session = client.session
    session["active_organization_id"] = str(world["organization"].pk)
    session.save()
    response = client.post(
        reverse("applications:action", kwargs={"application_id": application.pk}),
        {"action": "forward", "target_unit": "kadrlar", "text": NOTE, **fields},
    )
    application.refresh_from_db()
    return response.status_code, json.loads(response.content)


def _events(application):
    return list(application.events.order_by("created_at", "pk").values_list("kind", "text", "is_internal"))


def test_reply_and_forward_are_written_together(world, application):
    upload = SimpleUploadedFile("cavab.pdf", b"%PDF-1.4 test", content_type="application/pdf")
    status, _payload = _post(world, application, reply=REPLY, files=upload)
    assert status == 200
    assert application.current_unit.code == "kadrlar"
    assert _events(application)[-2:] == [("comment", REPLY, False), ("forwarded", NOTE, False)]
    attachment = ApplicationAttachment.objects.get(application=application)
    assert attachment.event.text == REPLY


def test_failed_forward_does_not_leave_the_reply_behind(world, application):
    before, unit = _events(application), application.current_unit
    status, payload = _post(world, application, reply=REPLY, target_unit=unit.code)
    assert status == 400 and payload["errors"]
    assert application.current_unit == unit
    assert _events(application) == before


def test_forward_without_a_reply_writes_only_the_forward(world, application):
    before = len(_events(application))
    status, _payload = _post(world, application, reply="   ")
    assert status == 200
    added = _events(application)[before:]
    assert [kind for kind, _text, _internal in added] == ["forwarded"]
