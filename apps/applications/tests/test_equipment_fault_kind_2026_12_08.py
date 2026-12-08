"""«Avadanlıq nasazlığı» müraciət növü — birbaşa İT mərkəzinə (sahib 2026-12-08).

* tələbə, müəllim və əməkdaş növü seçə bilir; göndərilən kimi ``it_merkezi``-yə düşür (RİM addımı yoxdur);
* İT mərkəzinin müdiri onu «Mənə gələnlər»də «sizdədir» kimi görür;
* RİM nəzarətdə («Bütün müraciətlər») digər şöbələrdəki kimi görür;
* «Texniki problem» RİM-də qalır;
* qeyd nümunələri sadalayır, yaratma dialoqunda qayda mətni görünür;
* 0018 miqrasiyası mövcud kataloqa növü əlavə edir (idempotent, geri dönüşlü).
"""

from __future__ import annotations

import importlib
import json

from django.apps import apps as django_apps
from django.template.loader import render_to_string
from django.test import Client
from django.urls import reverse

import pytest

from apps.applications.constants import EQUIPMENT_KIND_CODE, IT_CENTER_UNIT_CODE, RESPONDER_UNIT_CODE
from apps.applications.models import ApplicationKind
from apps.applications.services import access, queries, submit
from apps.applications.tests.factories import add_member, kind_of, make_unit, make_user, make_world, unit_of
from apps.organizations.models import OrgUnit
from core.constants import OrgUnitType

pytestmark = pytest.mark.django_db

_HINT = (
    "Kompüter, proyektor, Wi-Fi/internet, printer, turniket/kart oxuyucu, lift və ya işıq xarabdırsa, "
    "«Avadanlıq nasazlığı» növünü seçin və otağı, korpusu mətndə yazın. Müraciət birbaşa İnformasiya "
    "Texnologiyaları mərkəzinə gedəcək."
)


@pytest.fixture()
def world():
    world = make_world("eqk1208")
    organization = world["organization"]
    center = make_unit(organization, "İnformasiya Texnologiyaları mərkəzi", OrgUnitType.CENTER)
    OrgUnit.objects.filter(pk=center.pk).update(settings={"structure_key": "qku-structure-2026-09-27:it_center"})
    head = make_user("eqk1208-it-head")
    add_member(organization, head, "admin_unit_head", scope_unit=center, permissions=["application.create"], level=65)
    world["it_head"] = head
    return world


def _client(user, organization):
    client = Client()
    client.force_login(user)
    session = client.session
    session["active_organization"] = organization.slug
    session.save()
    return client


def _json(response):
    return json.loads(response.content.decode())


def test_kind_is_in_the_catalog_for_every_family_and_points_at_the_it_centre(world):
    kind = kind_of(world, EQUIPMENT_KIND_CODE)
    assert kind.label == "Avadanlıq nasazlığı"
    assert kind.target_unit.code == IT_CENTER_UNIT_CODE
    assert kind.route_overrides == {}
    assert sorted(kind.families) == ["staff", "student", "teacher"]
    for word in ("Kompüter", "proyektor", "Wi-Fi/internet", "printer", "turniket/kart oxuyucu", "lift", "işıq"):
        assert word in kind.note, word
    assert "otağı və korpusu" in kind.note
    # «Texniki problem» proqram/sistem məsələsidir — RİM-də qalır.
    assert kind_of(world, "texniki").target_unit.code == RESPONDER_UNIT_CODE


def test_catalog_offers_the_kind_to_students_teachers_and_staff(world):
    organization = world["organization"]
    for key in ("student", "teacher", "staff"):
        payload = _json(_client(world[key], organization).get(reverse("applications:catalog")))
        kinds = {kind["code"]: kind for kind in payload["kinds"]}
        assert EQUIPMENT_KIND_CODE in kinds, key
        assert kinds[EQUIPMENT_KIND_CODE]["destination"]["code"] == IT_CENTER_UNIT_CODE
        assert "İnformasiya Texnologiyaları mərkəzi" in kinds[EQUIPMENT_KIND_CODE]["routing_hint"]
        assert kinds[EQUIPMENT_KIND_CODE]["note"] == kind_of(world, EQUIPMENT_KIND_CODE).note


def test_student_submission_goes_straight_to_the_it_centre(world):
    organization = world["organization"]
    application = submit.submit_application(
        organization=organization,
        user=world["student"],
        kind=kind_of(world, EQUIPMENT_KIND_CODE),
        subject="11-ci otaqda kompüterlər",
        body="Əsas korpus, 11-ci otaq: kompüterlərin heç biri işə düşmür, proyektor da yanmır.",
    )
    assert application.current_unit_id == unit_of(world, IT_CENTER_UNIT_CODE).pk
    assert application.current_scope_unit_id is None
    assert not application.events.filter(kind="forwarded").exists()

    # İT mərkəzinin müdiri: «Mənə gələnlər», «sizdədir».
    client = _client(world["it_head"], organization)
    listing = _json(client.get(reverse("applications:list"), {"tab": "inbox", "stat": "open"}))
    assert listing["total"] == 1
    assert listing["results"][0]["number"] == application.number
    assert listing["results"][0]["owner_label"] == "sizdədir"
    assert access.can_act(world["it_head"], application)

    # RİM nəzarətdə görür (başqa şöbələrdəki kimi), inbox-unda deyil.
    rim = _client(world["rim"], organization)
    assert _json(rim.get(reverse("applications:list"), {"tab": "all", "stat": "open"}))["total"] == 1
    assert _json(rim.get(reverse("applications:list"), {"tab": "inbox", "stat": "open"}))["total"] == 0
    assert access.can_view(world["rim"], application)

    # Başqa şöbə emalçıları (koordinator, dekan) görmür.
    for key in ("coordinator", "dean", "staff"):
        assert not queries.list_applications(organization=organization, user=world[key], tab="inbox").exists(), key


def test_create_dialog_renders_the_equipment_hint():
    html = render_to_string("accounts/profile/sections/_applications_dialogs.html", {})
    assert "data-apx-equipment-hint" in html
    assert _HINT in html


def _migration():
    return importlib.import_module("apps.applications.migrations.0018_equipment_fault_kind_20261208")


def test_migration_adds_the_kind_before_other_and_is_reversible(world):
    organization = world["organization"]
    kinds = ApplicationKind.objects.filter(organization=organization)
    kinds.filter(code=EQUIPMENT_KIND_CODE).delete()
    migration = _migration()
    migration.forward(django_apps, None)
    migration.forward(django_apps, None)  # idempotent

    created = kinds.get(code=EQUIPMENT_KIND_CODE)
    assert kinds.filter(code=EQUIPMENT_KIND_CODE).count() == 1
    assert created.target_unit.code == IT_CENTER_UNIT_CODE
    assert created.order < kinds.get(code="diger").order
    assert sorted(created.allowed_sender_families) == ["staff", "student", "teacher"]

    migration.backward(django_apps, None)
    assert not kinds.filter(code=EQUIPMENT_KIND_CODE).exists()


def test_migration_backward_keeps_a_used_kind(world):
    application = submit.submit_application(
        organization=world["organization"],
        user=world["teacher"],
        kind=kind_of(world, EQUIPMENT_KIND_CODE),
        subject="Printer işləmir",
        body="İkinci korpus, 204-cü otaq: printer kağızı tutur və heç nə çap etmir.",
    )
    _migration().backward(django_apps, None)
    assert ApplicationKind.objects.filter(pk=application.kind_id).exists()
