"""Tələbə kabinetində «Prorektora müraciət» yenidən açıqdır (sahib 2026-12-09).

0008 (2026-10-28) növü yalnız müəllimə seed edib, ``tedris`` şöbəsini ``accepts_students=False`` edirdi —
tələbə yaratma dialoqunda növü görmürdü. İndi:

* tələbənin kataloqunda növ var, alıcı siyahısında prorektorlar (ad + vəzifə) gəlir;
* tələbə konkret prorektora göndərir — müraciət YALNIZ ona düşür (digər prorektor görmür, bildiriş almır);
* müəllim üçün heç nə dəyişmir; tələbəyə müəllim növləri (``teqdimat``) yenə bağlıdır;
* 0019 miqrasiyası mövcud kataloqu açır (idempotent, geri dönüşlü).
"""

from __future__ import annotations

import importlib
import json

from django.apps import apps as django_apps
from django.test import Client
from django.urls import reverse

import pytest

from apps.applications.models import Application, ApplicationKind, ApplicationUnit
from apps.applications.services import access, queries
from apps.applications.services.notify import handler_recipients
from apps.applications.tests.factories import MANAGE, add_member, make_user, make_world

pytestmark = pytest.mark.django_db


@pytest.fixture()
def world():
    world = make_world("student-prorector")
    for key in ("vice_a", "vice_b"):
        world[key] = make_user(key)
        add_member(world["organization"], world[key], "vice_rector", permissions=MANAGE)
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


def _prorector_item(world, user):
    payload = body(client_for(user, world["organization"]).get(reverse("applications:catalog")))
    return next((kind for kind in payload["kinds"] if kind["code"] == "prorektor"), None), payload


def test_student_catalog_offers_the_vice_rector_kind_with_named_recipients(world):
    item, payload = _prorector_item(world, world["student"])
    assert payload["family"] == "student"
    assert item is not None
    assert item["destination"]["code"] == "tedris"
    assert item["destination"]["requires_recipient"] is True
    assert {row["id"] for row in item["recipients"]} == {str(world["vice_a"].pk), str(world["vice_b"].pk)}
    # Müəllim növləri tələbəyə yenə bağlıdır.
    assert "teqdimat" not in {kind["code"] for kind in payload["kinds"]}
    teacher_item, _payload = _prorector_item(world, world["teacher"])
    assert teacher_item is not None


def test_student_submits_to_the_chosen_vice_rector_only(world):
    client = client_for(world["student"], world["organization"])
    response = client.post(
        reverse("applications:create"),
        {
            "kind": "prorektor",
            "subject": "Təqaüd məsələsi",
            "body": "Təqaüdümün hesablanması ilə bağlı köməyinizi xahiş edirəm.",
            "recipient": str(world["vice_a"].pk),
        },
    )
    assert response.status_code == 200, response.content
    assert body(response)["ok"] is True
    application = Application.objects.get(created_by=world["student"], kind__code="prorektor")
    assert application.current_unit.code == "tedris"
    assert application.assigned_to_id == world["vice_a"].pk
    assert application.recipient_restricted is True
    assert application.sender_family == "student"
    assert access.is_current_handler(world["vice_a"], application)
    assert not access.is_current_handler(world["vice_b"], application)
    assert [user.pk for user in handler_recipients(application)] == [world["vice_a"].pk]
    org = world["organization"]
    assert queries.handler_inbox_counts(organization=org, user=world["vice_a"])["inbox_open"] == 1
    assert queries.handler_inbox_counts(organization=org, user=world["vice_b"])["inbox_open"] == 0
    mine = body(client.get(reverse("applications:list"), {"tab": "mine"}))
    assert mine["total"] == 1


def test_student_submission_without_vice_rector_is_refused(world):
    client = client_for(world["student"], world["organization"])
    for recipient in ("", str(world["teacher"].pk)):
        response = client.post(
            reverse("applications:create"),
            {
                "kind": "prorektor",
                "subject": "Təqaüd məsələsi",
                "body": "Təqaüdümün hesablanması ilə bağlı köməyinizi xahiş edirəm.",
                "recipient": recipient,
            },
        )
        assert body(response)["ok"] is False
    assert not Application.objects.filter(created_by=world["student"]).exists()


def test_migration_0019_reopens_existing_catalog_and_reverses(world):
    migration = importlib.import_module("apps.applications.migrations.0019_prorector_open_to_students_20261209")
    kind = world["kinds"]["prorektor"]
    unit = kind.target_unit
    # 0008-in qoyduğu vəziyyət (prod).
    ApplicationKind.objects.filter(pk=kind.pk).update(allowed_sender_families=["teacher"])
    ApplicationUnit.objects.filter(pk=unit.pk).update(accepts_students=False)
    assert _prorector_item(world, world["student"])[0] is None

    migration.forward(django_apps, None)
    migration.forward(django_apps, None)
    kind.refresh_from_db()
    unit.refresh_from_db()
    assert sorted(kind.allowed_sender_families) == ["student", "teacher"]
    assert unit.accepts_students and unit.requires_recipient
    assert _prorector_item(world, world["student"])[0] is not None

    migration.backward(django_apps, None)
    kind.refresh_from_db()
    unit.refresh_from_db()
    assert kind.allowed_sender_families == ["teacher"]
    assert not unit.accepts_students
