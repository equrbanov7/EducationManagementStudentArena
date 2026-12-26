"""«Müəllimə müraciət» — əməkdaş konkret müəllimə birbaşa yazır (sahib 2026-12-26)."""

from __future__ import annotations

import importlib
import json

from django.apps import apps as django_apps
from django.test import Client
from django.urls import reverse

import pytest

from apps.applications.models import Application, ApplicationKind, ApplicationUnit
from apps.applications.public import pending_badge_count
from apps.applications.services import access, queries
from apps.applications.services.notify import handler_recipients
from apps.applications.services.teacher_unit import TEACHER_KIND_CODE, TEACHER_UNIT_CODE
from apps.applications.tests.factories import CREATE, MANAGE, add_member, make_user, make_world, unit_of

pytestmark = pytest.mark.django_db


@pytest.fixture()
def world():
    world = make_world("teach1226")
    org = world["organization"]
    # RİM rəhbəri dərs də deyir: ailəsi «teacher»-dir, yenə də yaza bilməlidir.
    world["rim"] = make_user("teach1226-rim-teacher")
    add_member(org, world["rim"], "ikt_rehber", permissions=MANAGE, level=120)
    add_member(org, world["rim"], "teacher", permissions=CREATE)
    world["other_teacher"] = make_user("teach1226-other", first="Aysel", last="Əliyeva")
    add_member(org, world["other_teacher"], "teacher", scope_unit=world["tree"]["chair"], permissions=CREATE)
    return world


def client_for(user, organization):
    client = Client()
    client.force_login(user)
    session = client.session
    session["active_organization"] = organization.slug
    session.save()
    return client


def body(response):
    return json.loads(response.content.decode())


def catalog(world, key):
    return body(client_for(world[key], world["organization"]).get(reverse("applications:catalog")))


def send(world, sender, recipient):
    return client_for(world[sender], world["organization"]).post(
        reverse("applications:create"),
        {
            "kind": TEACHER_KIND_CODE,
            "subject": "Jurnal balı ilə bağlı sual",
            "body": "Salam, zəhmət olmasa 11.12 tarixli balın düzgün olduğunu təsdiqləyin.",
            "recipient": recipient,
        },
    )


def fresh(user):
    return type(user).objects.get(pk=user.pk)


def test_kind_is_offered_to_unit_staff_only_and_list_is_lazy(world):
    item = next(kind for kind in catalog(world, "rim")["kinds"] if kind["code"] == TEACHER_KIND_CODE)
    assert item["recipients"] == []
    assert item["recipients_url"] == reverse("applications:teachers")
    assert item["destination"]["requires_recipient"] is True
    for key in ("teacher", "student"):
        payload = catalog(world, key)
        assert TEACHER_KIND_CODE not in {kind["code"] for kind in payload["kinds"]}
        assert TEACHER_UNIT_CODE not in {unit["code"] for unit in payload["units"]}


def test_teacher_list_endpoint(world):
    url = reverse("applications:teachers")
    rows = body(client_for(world["rim"], world["organization"]).get(url))["results"]
    ids = {row["id"] for row in rows}
    assert {str(world["teacher"].pk), str(world["other_teacher"].pk)} <= ids
    assert str(world["rim"].pk) not in ids and str(world["student"].pk) not in ids
    row = next(row for row in rows if row["id"] == str(world["other_teacher"].pk))
    assert row["name"].startswith("Əliyeva Aysel") and row["title"] == world["tree"]["chair"].name
    for key in ("teacher", "student"):
        assert body(client_for(world[key], world["organization"]).get(url))["results"] == []


def test_only_the_chosen_teacher_receives_and_answers(world):
    org = world["organization"]
    response = send(world, "rim", str(world["teacher"].pk))
    assert response.status_code == 200, response.content
    application = Application.objects.get(created_by=world["rim"])
    assert application.current_unit.code == TEACHER_UNIT_CODE
    assert application.assigned_to_id == world["teacher"].pk and application.recipient_restricted
    assert [user.pk for user in handler_recipients(application)] == [world["teacher"].pk]

    teacher, other = fresh(world["teacher"]), fresh(world["other_teacher"])
    assert access.is_handler_anywhere(teacher, org)
    assert pending_badge_count(teacher, org) == 1
    # Müraciət gəlməyən müəllimin ekranı dəyişmir.
    assert not access.is_handler_anywhere(other, org)
    assert not access.can_view(other, application) and not access.can_act(other, application)
    assert not queries.list_applications(organization=org, user=other, tab="inbox").exists()
    detail = reverse("applications:detail", kwargs={"application_id": application.pk})
    assert client_for(other, org).get(detail).status_code in (403, 404)

    action = reverse("applications:action", kwargs={"application_id": application.pk})
    answered = client_for(teacher, org).post(action, {"action": "resolve", "text": "Bəli, 11.12 üçün də yazılmalıdır."})
    assert answered.status_code == 200, answered.content
    application.refresh_from_db()
    assert application.status == "resolved"
    shown = json.dumps(body(client_for(world["rim"], org).get(detail)), ensure_ascii=False)
    assert "11.12 üçün də yazılmalıdır" in shown


def test_refused_without_teacher_for_self_and_for_plain_senders(world):
    for recipient in ("", str(world["student"].pk), str(world["rim"].pk)):
        assert body(send(world, "rim", recipient))["ok"] is False
    for key in ("teacher", "student"):
        assert body(send(world, key, str(world["other_teacher"].pk)))["ok"] is False
    assert not Application.objects.exists()


def test_teacher_with_mail_cannot_write_to_other_teachers(world):
    send(world, "rim", str(world["teacher"].pk))
    assert body(send(world, "teacher", str(world["other_teacher"].pk)))["ok"] is False
    assert TEACHER_KIND_CODE not in {kind["code"] for kind in catalog(world, "teacher")["kinds"]}


def test_application_can_be_forwarded_to_a_teacher(world):
    org = world["organization"]
    client_for(world["student"], org).post(
        reverse("applications:create"),
        {"kind": "diger", "subject": "Bal barədə", "body": "Balımın yoxlanmasını xahiş edirəm, sağ olun."},
    )
    application = Application.objects.get(created_by=world["student"])
    action = reverse("applications:action", kwargs={"application_id": application.pk})
    response = client_for(world["rim"], org).post(
        action,
        {
            "action": "forward",
            "target_unit": TEACHER_UNIT_CODE,
            "recipient": str(world["teacher"].pk),
            "text": "Zəhmət olmasa, fənn müəllimi kimi baxın.",
        },
    )
    assert response.status_code == 200, response.content
    application.refresh_from_db()
    assert application.current_unit_id == unit_of(world, TEACHER_UNIT_CODE).pk
    assert application.assigned_to_id == world["teacher"].pk
    assert access.can_act(fresh(world["teacher"]), application)


def test_migration_0024_adds_unit_and_kind_and_reverses(world):
    org = world["organization"]
    migration = importlib.import_module("apps.applications.migrations.0024_teacher_unit_and_kind_20261226")
    ApplicationKind.objects.filter(organization=org, code=TEACHER_KIND_CODE).delete()
    ApplicationUnit.objects.filter(organization=org, code=TEACHER_UNIT_CODE).delete()
    migration.forward(django_apps, None)
    migration.forward(django_apps, None)
    unit = ApplicationUnit.objects.get(organization=org, code=TEACHER_UNIT_CODE)
    kind = ApplicationKind.objects.get(organization=org, code=TEACHER_KIND_CODE)
    assert kind.target_unit_id == unit.pk and unit.requires_recipient and not unit.accepts_students
    assert kind.order < ApplicationKind.objects.get(organization=org, code="diger").order
    migration.backward(django_apps, None)
    assert not ApplicationUnit.objects.filter(organization=org, code=TEACHER_UNIT_CODE).exists()
