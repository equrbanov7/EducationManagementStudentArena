"""«Tələbə Xidmətləri Mərkəzi» yalnız tələbə həyatı / klublar (sahib 2026-12-05).

Sahib: «tələbə klubları və s. problemlərini bura göndərə bilsin, o da başqa yerə yönləndirə bilsin;
akademik, transkript, arayış, bal məsələləri bura gəlməsin».

* tələbə «Tələbə həyatı və klublar» növü ilə ``telebe`` şöbəsinə yazır; mərkəzin rolu
  (``student_services``) onu görür, həll edir və başqa şöbəyə YÖNLƏNDİRİR;
* transkript / arayış / məlumat düzəlişi / sənəd sorğusu RİM-ə gedir, mərkəzə yox;
* qiymət, davamiyyət, tələbə hərəkəti, şikayət əvvəlki kimi dekanlığa gedir;
* kadr (``hr``) rolu daha ``telebe`` emalçısı deyil;
* 0016 miqrasiyası mövcud tenantın kataloqunu və köhnə müraciətləri eyni vəziyyətə gətirir.

2026-12-18 (sahib): marşrut yenidən dəyişdi — klub / idman «Tələbə dəstək mərkəzi»nə (``destek``), transkript / arayış /
sənəd «Tələbə Xidmətləri Mərkəzi»nə (``telebe``). Cari marşrutun testləri ``test_student_support_unit_2026_12_18``-dədir;
bu faylda yalnız 0016 miqrasiyasının öz davranışı (tarixi addım) qalır.
"""

from __future__ import annotations

import importlib

from django.apps import apps as django_apps

import pytest

from apps.applications.constants import DOCUMENT_KIND_CODES, STUDENT_LIFE_KIND_CODE
from apps.applications.models import Application, ApplicationKind, ApplicationUnit
from apps.applications.services import submit
from apps.applications.tests.factories import HANDLE, add_member, kind_of, make_user, make_world, unit_of

pytestmark = pytest.mark.django_db

_BODY = "Tələbə klubunun otağı ilə bağlı problem var — Tələbə Xidmətləri Mərkəzinin baxması üçün mətn."


@pytest.fixture()
def world():
    world = make_world("ssc1205")
    head = make_user("ssc1205-ssc-head")
    add_member(world["organization"], head, "student_services", permissions=HANDLE, level=60)
    world["ssc"] = head
    return world


def _submit(world, code, subject="Tələbə klubu məsələsi"):
    return submit.submit_application(
        organization=world["organization"],
        user=world["student"],
        kind=kind_of(world, code),
        subject=subject,
        body=_BODY,
    )


def _migration():
    return importlib.import_module("apps.applications.migrations.0016_student_services_unit_scope_20261205")


def test_migration_brings_an_old_catalog_and_its_applications_in_line(world):
    organization = world["organization"]
    telebe = unit_of(world, "telebe")
    rim = unit_of(world, "rim")
    # Köhnə (0015-ə qədərki) vəziyyət: hr fallback, köhnə qeyd, sənəd növləri telebe-də, yeni növ yoxdur.
    ApplicationUnit.objects.filter(pk=telebe.pk).update(
        handler_role_names=["student_services", "hr"], note="sənəd, arayış, transkript, qeydiyyat"
    )
    ApplicationKind.objects.filter(organization=organization, code__in=DOCUMENT_KIND_CODES).update(target_unit=telebe)
    ApplicationKind.objects.filter(organization=organization, code=STUDENT_LIFE_KIND_CODE).delete()
    kind_of(world, "transkript").refresh_from_db()
    old = _submit(world, "transkript", subject="Köhnə transkript sorğusu")
    assert old.current_unit_id == telebe.pk
    # Başqa növ telebe-yə yönləndirilibsə (RİM əl ilə göndərib) — ona toxunulmur.
    other = _submit(world, "texniki", subject="Texniki problem sorğusu")
    Application.objects.filter(pk=other.pk).update(current_unit=telebe)

    migration = _migration()
    migration.forward(django_apps, None)
    migration.forward(django_apps, None)  # idempotent

    telebe.refresh_from_db()
    assert telebe.handler_role_names == ["student_services"]
    assert telebe.note == "tələbə klubları, tələbə həyatı, sosial məsələlər"
    assert set(
        ApplicationKind.objects.filter(organization=organization, code__in=DOCUMENT_KIND_CODES).values_list(
            "target_unit_id", flat=True
        )
    ) == {rim.pk}
    life = ApplicationKind.objects.get(organization=organization, code=STUDENT_LIFE_KIND_CODE)
    assert life.target_unit_id == telebe.pk
    assert life.order < ApplicationKind.objects.get(organization=organization, code="diger").order
    old.refresh_from_db()
    assert old.current_unit_id == rim.pk
    assert old.current_scope_unit_id is None
    assert Application.objects.get(pk=other.pk).current_unit_id == telebe.pk


def test_migration_backward_restores_the_catalog(world):
    organization = world["organization"]
    telebe = unit_of(world, "telebe")
    migration = _migration()
    migration.backward(django_apps, None)
    telebe.refresh_from_db()
    assert "hr" in telebe.handler_role_names
    assert set(
        ApplicationKind.objects.filter(organization=organization, code__in=DOCUMENT_KIND_CODES).values_list(
            "target_unit_id", flat=True
        )
    ) == {telebe.pk}
    assert not ApplicationKind.objects.filter(organization=organization, code=STUDENT_LIFE_KIND_CODE).exists()
