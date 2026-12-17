"""«Tələbə dəstək mərkəzi» ≠ «Tələbə Xidmətləri Mərkəzi» (sahib 2026-12-18).

Sahib: dəstək mərkəzinə transkript / arayış GƏLMƏSİN — tələbə onu klublar, idman və bu kimi məsələlər üçün seçir;
transkript, arayış və s. Tələbə Xidmətləri Mərkəzinin işidir.

* «Klublar, idman və tələbə həyatı» növü ``destek`` şöbəsinə gedir; emalçı — mərkəzin öz rolları;
* transkript / arayış / sənəd sorğusu ``telebe``-yə (``student_services``) gedir, dəstək mərkəzinə yox;
* məlumat düzəlişi RİM-də qalır;
* 0023 miqrasiyası mövcud tenantı (0016-dan sonrakı vəziyyət) eyni hala gətirir və idempotentdir.
"""

from __future__ import annotations

import importlib

from django.apps import apps as django_apps

import pytest

from apps.applications.constants import (
    STUDENT_LIFE_KIND_CODE,
    STUDENT_SERVICES_KIND_CODES,
    STUDENT_SUPPORT_UNIT_CODE,
    ApplicationStatus,
)
from apps.applications.models import Application, ApplicationKind, ApplicationUnit
from apps.applications.services import access, submit, workflow
from apps.applications.tests.factories import HANDLE, add_member, make_user, make_world, unit_of

pytestmark = pytest.mark.django_db

_BODY = "Futbol klubuna yazılmaq istəyirəm, məşq vaxtları ilə bağlı məlumat lazımdır, zəhmət olmasa."


@pytest.fixture()
def world():
    world = make_world("sup1218")
    support = make_user("sup1218-support-head")
    add_member(world["organization"], support, "student_support_head", permissions=HANDLE, level=70)
    services = make_user("sup1218-services-head")
    add_member(world["organization"], services, "student_services", permissions=HANDLE, level=60)
    world.update({"support": support, "services": services})
    return world


def kind_of(world, code):
    # Fabrikin ``world["kinds"]`` keşi miqrasiya testində köhnəlir — hər dəfə bazadan.
    return ApplicationKind.objects.select_related("target_unit").get(organization=world["organization"], code=code)


def _submit(world, code, subject="Futbol klubu məsələsi"):
    return submit.submit_application(
        organization=world["organization"],
        user=world["student"],
        kind=kind_of(world, code),
        subject=subject,
        body=_BODY,
    )


def test_catalog_has_two_separate_centres(world):
    destek = unit_of(world, STUDENT_SUPPORT_UNIT_CODE)
    telebe = unit_of(world, "telebe")
    assert destek.name == "Tələbə dəstək mərkəzi"
    assert destek.handler_role_names == ["student_support_head", "student_support_staff"]
    assert telebe.handler_role_names == ["student_services"]
    life = kind_of(world, STUDENT_LIFE_KIND_CODE)
    assert life.target_unit_id == destek.pk
    assert "idman" in life.label.lower()
    assert list(ApplicationKind.objects.filter(target_unit=destek).values_list("code", flat=True)) == [
        STUDENT_LIFE_KIND_CODE
    ]
    for code in STUDENT_SERVICES_KIND_CODES:
        assert kind_of(world, code).target_unit_id == telebe.pk, code
    assert kind_of(world, "melumat").target_unit.code == "rim"


def test_club_application_reaches_the_support_centre_only(world):
    application = _submit(world, STUDENT_LIFE_KIND_CODE)
    assert application.current_unit.code == STUDENT_SUPPORT_UNIT_CODE
    organization = world["organization"]
    assert access.handles_unit(world["support"], organization, application.current_unit, None)
    assert not access.handles_unit(world["services"], organization, application.current_unit, None)

    workflow.mark_seen(application=application, user=world["support"])
    workflow.resolve(
        application=application, user=world["support"], text="Məşq cədvəli göndərildi, uğurlar arzulayırıq."
    )
    application.refresh_from_db()
    assert application.status == ApplicationStatus.RESOLVED.value


@pytest.mark.parametrize("code", STUDENT_SERVICES_KIND_CODES)
def test_documents_go_to_student_services_not_to_support(world, code):
    application = _submit(world, code, subject="Rəsmi sənəd sorğusu")
    organization = world["organization"]
    assert application.current_unit.code == "telebe"
    assert access.handles_unit(world["services"], organization, application.current_unit, None)
    assert not access.handles_unit(world["support"], organization, application.current_unit, None)
    assert application.current_unit_id not in access.handled_unit_ids(world["support"], organization)


def _migration():
    return importlib.import_module("apps.applications.migrations.0023_student_support_unit_20261218")


def test_migration_brings_the_0016_catalog_in_line(world):
    organization = world["organization"]
    telebe = unit_of(world, "telebe")
    rim = unit_of(world, "rim")
    destek = unit_of(world, STUDENT_SUPPORT_UNIT_CODE)
    # 0016-dan sonrakı vəziyyət: destek yoxdur, klub növü telebe-də, sənəd növləri RİM-də.
    life = kind_of(world, STUDENT_LIFE_KIND_CODE)
    ApplicationKind.objects.filter(pk=life.pk).update(
        target_unit=telebe,
        label="Tələbə həyatı və klublar",
        note="Tələbə klubları, tədbirlər, tələbə həyatı və sosial problemlər — Tələbə Xidmətləri Mərkəzinə",
    )
    ApplicationKind.objects.filter(organization=organization, code__in=STUDENT_SERVICES_KIND_CODES).update(
        target_unit=rim
    )
    ApplicationUnit.objects.filter(pk=telebe.pk).update(note="tələbə klubları, tələbə həyatı, sosial məsələlər")
    club = _submit(world, STUDENT_LIFE_KIND_CODE)
    Application.objects.filter(pk=club.pk).update(current_unit=telebe)
    transcript = _submit(world, "transkript", subject="Köhnə transkript sorğusu")
    assert transcript.current_unit_id == rim.pk
    ApplicationKind.objects.filter(organization=organization, target_unit=destek).update(target_unit=telebe)
    ApplicationUnit.objects.filter(pk=destek.pk).delete()

    migration = _migration()
    migration.forward(django_apps, None)
    migration.forward(django_apps, None)  # idempotent

    destek = ApplicationUnit.objects.get(organization=organization, code=STUDENT_SUPPORT_UNIT_CODE)
    assert ApplicationUnit.objects.filter(organization=organization, code=STUDENT_SUPPORT_UNIT_CODE).count() == 1
    life = ApplicationKind.objects.get(organization=organization, code=STUDENT_LIFE_KIND_CODE)
    assert life.target_unit_id == destek.pk
    assert life.label == "Klublar, idman və tələbə həyatı"
    assert set(
        ApplicationKind.objects.filter(organization=organization, code__in=STUDENT_SERVICES_KIND_CODES).values_list(
            "target_unit_id", flat=True
        )
    ) == {telebe.pk}
    assert ApplicationKind.objects.get(organization=organization, code="melumat").target_unit_id == rim.pk
    telebe.refresh_from_db()
    assert telebe.note == "transkript, arayış, rəsmi tələbə sənədləri"
    assert Application.objects.get(pk=club.pk).current_unit_id == destek.pk
    # Köhnə transkript müraciəti köçmür — RİM onu əl ilə yönləndirir.
    assert Application.objects.get(pk=transcript.pk).current_unit_id == rim.pk


def test_migration_backward_restores_the_routes(world):
    organization = world["organization"]
    telebe = unit_of(world, "telebe")
    rim = unit_of(world, "rim")
    club = _submit(world, STUDENT_LIFE_KIND_CODE)
    _migration().backward(django_apps, None)
    assert kind_of(world, STUDENT_LIFE_KIND_CODE).target_unit_id == telebe.pk
    assert Application.objects.get(pk=club.pk).current_unit_id == telebe.pk
    assert set(
        ApplicationKind.objects.filter(organization=organization, code__in=STUDENT_SERVICES_KIND_CODES).values_list(
            "target_unit_id", flat=True
        )
    ) == {rim.pk}
