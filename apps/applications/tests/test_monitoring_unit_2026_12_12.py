"""«Monitorinq sektoruna müraciət» — müəllim/əməkdaş sənədli müraciəti sektora göndərir (sahib 2026-12-12).

* növ müəllim və əməkdaşa açıqdır, tələbəyə yox;
* müraciət birbaşa ``monitorinq`` şöbəsinə düşür, sektor rəhbəri «Mənə gələnlər»də görür və əməl edə bilir;
* başqa şöbələrin emalçıları görmür;
* 0021 miqrasiyası mövcud kataloqa şöbə + növ əlavə edir (idempotent, geri dönüşlü).
"""

from __future__ import annotations

import importlib
import json

from django.apps import apps as django_apps
from django.test import Client
from django.urls import reverse

import pytest

from apps.applications.constants import MONITORING_KIND_CODE, MONITORING_UNIT_CODE
from apps.applications.models import ApplicationKind, ApplicationUnit
from apps.applications.services import access, queries, submit
from apps.applications.tests.factories import add_member, kind_of, make_user, make_world, unit_of

pytestmark = pytest.mark.django_db


@pytest.fixture()
def world():
    world = make_world("mon1212")
    head = make_user("mon1212-head")
    add_member(world["organization"], head, "monitoring_head", permissions=["application.create"], level=65)
    world["monitoring_head"] = head
    return world


def _client(user, organization):
    client = Client()
    client.force_login(user)
    session = client.session
    session["active_organization"] = organization.slug
    session.save()
    return client


def _codes(world, key):
    response = _client(world[key], world["organization"]).get(reverse("applications:catalog"))
    return {item["code"] for item in json.loads(response.content.decode())["kinds"]}


def test_kind_is_offered_to_teachers_and_staff_only(world):
    assert MONITORING_KIND_CODE in _codes(world, "teacher")
    assert MONITORING_KIND_CODE in _codes(world, "staff")
    assert MONITORING_KIND_CODE not in _codes(world, "student")


def test_submission_lands_in_the_monitoring_inbox(world):
    organization = world["organization"]
    application = submit.submit_application(
        organization=organization,
        user=world["teacher"],
        kind=kind_of(world, MONITORING_KIND_CODE),
        subject="Monitorinq təqdimatı üzrə iştirakçı siyahısı",
        body="Təqdimatda adı çəkilməyən iştirakçıların siyahısını göndərməyinizi xahiş edirik.",
    )
    assert application.current_unit_id == unit_of(world, MONITORING_UNIT_CODE).pk
    head = world["monitoring_head"]
    listing = json.loads(
        _client(head, organization).get(reverse("applications:list"), {"tab": "inbox", "stat": "open"}).content
    )
    assert listing["total"] == 1
    assert access.can_act(head, application)
    for key in ("coordinator", "dean", "staff"):
        assert not queries.list_applications(organization=organization, user=world[key], tab="inbox").exists(), key


def test_migration_0021_adds_unit_and_kind_and_reverses(world):
    organization = world["organization"]
    migration = importlib.import_module("apps.applications.migrations.0021_monitoring_unit_and_kind_20261212")
    ApplicationKind.objects.filter(organization=organization, code=MONITORING_KIND_CODE).delete()
    ApplicationUnit.objects.filter(organization=organization, code=MONITORING_UNIT_CODE).delete()

    migration.forward(django_apps, None)
    migration.forward(django_apps, None)
    unit = ApplicationUnit.objects.get(organization=organization, code=MONITORING_UNIT_CODE)
    kind = ApplicationKind.objects.get(organization=organization, code=MONITORING_KIND_CODE)
    assert kind.target_unit_id == unit.pk
    assert sorted(kind.allowed_sender_families) == ["staff", "teacher"]
    assert sorted(unit.handler_role_names) == ["monitoring_head", "monitoring_staff"]
    assert not unit.accepts_students
    diger = ApplicationKind.objects.get(organization=organization, code="diger")
    assert kind.order < diger.order

    migration.backward(django_apps, None)
    assert not ApplicationKind.objects.filter(organization=organization, code=MONITORING_KIND_CODE).exists()
    assert not ApplicationUnit.objects.filter(organization=organization, code=MONITORING_UNIT_CODE).exists()
