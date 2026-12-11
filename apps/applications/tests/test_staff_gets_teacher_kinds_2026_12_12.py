"""Müəllim olmayan işçilər müəllimin göndərə bildiyi hər növü göndərir (sahib 2026-12-12).

* kataloqda əməkdaşa müəllimin bütün növləri təklif olunur;
* yalnız tələbə növləri (transkript, arayış və s.) əməkdaşa açılmır;
* 0020 miqrasiyası mövcud kataloqda ``teacher`` növlərinə ``staff`` əlavə edir (idempotent),
  tələbə növlərinə toxunmur.
"""

from __future__ import annotations

import importlib
import json

from django.apps import apps as django_apps
from django.test import Client
from django.urls import reverse

import pytest

from apps.applications.models import ApplicationKind
from apps.applications.tests.factories import make_world

pytestmark = pytest.mark.django_db


def _codes(user, organization):
    client = Client()
    client.force_login(user)
    session = client.session
    session["active_organization"] = organization.slug
    session.save()
    payload = json.loads(client.get(reverse("applications:catalog")).content.decode())
    return {item["code"] for item in payload["kinds"]}


def test_staff_catalog_covers_every_teacher_kind():
    world = make_world("stk1212")
    organization = world["organization"]
    teacher_codes = _codes(world["teacher"], organization)
    staff_codes = _codes(world["staff"], organization)
    assert teacher_codes
    assert teacher_codes <= staff_codes
    for code in ("prorektor", "sikayet", "teqdimat", "cedvel", "imtahan"):
        assert code in staff_codes, code
    # Tələbəyə məxsus sənəd növləri əməkdaşa açılmır.
    assert not staff_codes & {"transkript", "arayis", "hereket", "odenis"}


def test_migration_0020_adds_staff_to_teacher_kinds_only():
    world = make_world("stk1212m")
    organization = world["organization"]
    migration = importlib.import_module("apps.applications.migrations.0020_staff_gets_teacher_kinds_20261212")
    # Köhnə (prod) vəziyyət.
    kinds = ApplicationKind.objects.filter(organization=organization)
    kinds.filter(code="teqdimat").update(allowed_sender_families=["teacher"])
    kinds.filter(code="sikayet").update(allowed_sender_families=["student", "teacher"])
    assert "teqdimat" not in _codes(world["staff"], organization)

    migration.forward(django_apps, None)
    migration.forward(django_apps, None)

    families = {kind.code: kind.allowed_sender_families for kind in kinds}
    assert families["teqdimat"] == ["teacher", "staff"]
    assert families["sikayet"] == ["student", "teacher", "staff"]
    assert families["transkript"] == ["student"]
    assert "teqdimat" in _codes(world["staff"], organization)
