"""İmtahan Mərkəzinin işçisi öz mərkəzinə gələn müraciətə cavab verir (sahib 2026-12-03).

Əvvəl: `exam_center_staff` rolunda `application.handle` vardı (bölmə açılırdı), amma «İmtahan Mərkəzi»
şöbəsinin (`imtahan`) ``handler_role_names``-i yalnız `exam_center` + `exam_center_head` idi —
``access.handles_unit`` işçini emalçı saymırdı: «Mənə gələnlər» boş, detal 404, cavab ``TransitionDenied``.

İndi: işçi `imtahan`-a ünvanlanmış / yönləndirilmiş müraciəti görür, cavab yazır, həll edir.
Başqa şöbələrin müraciətləri ona AÇILMIR.
"""

from __future__ import annotations

import importlib
import json

from django.apps import apps as django_apps
from django.test import Client
from django.urls import reverse

import pytest

from apps.applications.constants import DEFAULT_UNIT_SEED, ApplicationStatus
from apps.applications.models import Application, ApplicationUnit
from apps.applications.services import access, queries, submit, workflow
from apps.applications.state_machine import TransitionDenied
from apps.applications.tests.factories import add_member, kind_of, make_user, make_world, unit_of

pytestmark = pytest.mark.django_db

STAFF_PERMS = ["application.create", "application.handle"]


def client_for(user, organization):
    client = Client()
    client.force_login(user)
    session = client.session
    session["active_organization"] = organization.slug
    session.save()
    return client


@pytest.fixture()
def world():
    world = make_world("examstaff")
    exam_staff = make_user("examstaff-worker")
    add_member(world["organization"], exam_staff, "exam_center_staff", permissions=STAFF_PERMS, level=60)
    world["exam_staff"] = exam_staff
    return world


def _submit(world, kind_code, subject):
    return submit.submit_application(
        organization=world["organization"],
        user=world["student"],
        kind=kind_of(world, kind_code),
        subject=subject,
        body=f"{subject} — İmtahan Mərkəzi işçisinin cavab hüququ testi üçün kifayət qədər uzun mətn.",
    )


@pytest.fixture()
def exam_application(world):
    application = _submit(world, "imtahan", "İmtahan nəticəsi ilə bağlı sual")
    assert application.current_unit.code == "imtahan"
    return application


@pytest.fixture()
def dean_application(world):
    application = _submit(world, "sikayet", "Dərs prosesi ilə bağlı şikayət")
    assert application.current_unit.code != "imtahan"
    return application


def _fresh(application):
    return Application.objects.select_related("organization", "current_unit", "current_scope_unit").get(
        pk=application.pk
    )


# ── Kataloq ──────────────────────────────────────────────────────────────────
def test_exam_unit_seed_lists_the_staff_role(world):
    seed = next(spec for spec in DEFAULT_UNIT_SEED if spec["code"] == "imtahan")
    assert "exam_center_staff" in seed["handler_role_names"]
    assert "exam_center_staff" in unit_of(world, "imtahan").role_names


def test_staff_role_handles_only_the_exam_unit(world):
    handled = access.handled_unit_ids(world["exam_staff"], world["organization"])
    assert handled == {unit_of(world, "imtahan").pk}


# ── Öz mərkəzinə gələn müraciət ──────────────────────────────────────────────
def test_staff_sees_exam_application_in_inbox_and_can_act(world, exam_application):
    staff = world["exam_staff"]
    inbox = queries.base_queryset(world["organization"]).filter(access.inbox_q(staff, world["organization"]))
    assert list(inbox.values_list("pk", flat=True)) == [exam_application.pk]
    assert access.can_view(staff, exam_application)
    assert access.can_act(staff, exam_application)
    assert access.is_current_handler(staff, exam_application)


def test_staff_replies_and_resolves_via_endpoint(world, exam_application):
    client = client_for(world["exam_staff"], world["organization"])
    detail_url = reverse("applications:detail", kwargs={"application_id": exam_application.pk})
    response = client.get(detail_url)
    assert response.status_code == 200, response.content
    detail = json.loads(response.content.decode())["application"]
    assert {"resolve", "add_comment"} <= set(detail["allowed_actions"])
    assert detail["viewer"]["is_handler"] is True

    action_url = reverse("applications:action", kwargs={"application_id": exam_application.pk})
    response = client.post(
        action_url, {"action": "add_comment", "text": "Nəticəniz yoxlanılır, tezliklə məlumat veriləcək."}
    )
    assert response.status_code == 200, response.content
    response = client.post(action_url, {"action": "resolve", "text": "Nəticə protokolla tutuşdurulub, düzgündür."})
    assert response.status_code == 200, response.content
    exam_application.refresh_from_db()
    assert exam_application.status == ApplicationStatus.RESOLVED.value


def test_application_forwarded_to_exam_center_reaches_staff(world, dean_application):
    workflow.forward(
        application=dean_application,
        user=world["rim"],
        target_unit=unit_of(world, "imtahan"),
        note="İmtahan nəticəsinə aiddir — İmtahan Mərkəzinə yönləndirilir.",
    )
    application = _fresh(dean_application)
    staff = world["exam_staff"]
    assert access.can_act(staff, application)
    workflow.resolve(application=application, user=staff, text="Protokol yoxlanıldı, nəticə düzgündür.")
    application.refresh_from_db()
    assert application.status == ApplicationStatus.RESOLVED.value


# ── Başqa şöbənin müraciəti açılmır ──────────────────────────────────────────
def test_staff_has_no_access_to_other_units_application(world, dean_application):
    staff = world["exam_staff"]
    organization = world["organization"]
    assert not access.can_view(staff, dean_application)
    assert not access.can_act(staff, dean_application)
    visible = queries.base_queryset(organization).filter(access.visible_q(staff, organization))
    assert not visible.filter(pk=dean_application.pk).exists()
    with pytest.raises(TransitionDenied):
        workflow.resolve(application=dean_application, user=staff, text="Səlahiyyətsiz cavab cəhdi, yoxlama.")

    client = client_for(staff, organization)
    response = client.get(reverse("applications:detail", kwargs={"application_id": dean_application.pk}))
    assert response.status_code in {403, 404}


def test_right_follows_the_catalog(world, exam_application):
    """Tenant işçini şöbə siyahısından çıxarsa, cavab hüququ da gedir."""
    unit = unit_of(world, "imtahan")
    ApplicationUnit.objects.filter(pk=unit.pk).update(handler_role_names=["exam_center", "exam_center_head"])
    staff = make_user("examstaff-worker-2")
    add_member(world["organization"], staff, "exam_center_staff", permissions=STAFF_PERMS, level=60)
    world["organization"].refresh_from_db()  # şöbə keşi təşkilat obyektindədir
    assert not access.can_act(staff, _fresh(exam_application))


# ── Miqrasiya: mövcud tenant sətri ───────────────────────────────────────────
def test_migration_adds_staff_role_idempotently(world):
    migration = importlib.import_module("apps.applications.migrations.0015_exam_center_staff_handles_exam_unit")
    unit = unit_of(world, "imtahan")
    ApplicationUnit.objects.filter(pk=unit.pk).update(handler_role_names=["exam_center", "exam_center_head"])

    migration.forward(django_apps, None)
    migration.forward(django_apps, None)
    unit.refresh_from_db()
    assert unit.handler_role_names == ["exam_center", "exam_center_head", "exam_center_staff"]

    migration.backward(django_apps, None)
    unit.refresh_from_db()
    assert unit.handler_role_names == ["exam_center", "exam_center_head"]
