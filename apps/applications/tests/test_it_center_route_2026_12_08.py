"""«İnformasiya Texnologiyaları mərkəzi» yönləndirmə şöbəsi (sahib 2026-12-08, MR-1226).

Sahib: «11-ci otaqda kompüterlər işləmir» müraciəti heç yerə yönləndirilə bilmədi — siyahıda avadanlığa
baxan şöbə yox idi. Qayda: kompüter, proyektor, Wi-Fi/internet, printer, turniket/kart oxuyucu, lift,
işıq — hər cür avadanlıq nasazlığı İT mərkəzinə.

* ``it_merkezi`` şöbəsi kataloqdadır və HƏR yönləndirmə dialoqunda (tələbə müraciəti daxil) görünür;
* şöbəni rol adı yox, struktur vahidinin («structure_key» ``…:it_center``) ÜZVLƏRİ emal edir — prod-da
  mərkəzin müdiri ``admin_unit_head``, əməkdaşları ``member`` rolundadır; eyni rolda olan başqa şöbə
  işçisi emalçı DEYİL;
* üzvlər «Mənə gələnlər»də görür («sizdədir»), bildiriş alır, cavab verir;
* yönləndirmə dialoqunda qayda mətni görünür;
* 0017 miqrasiyası mövcud tenantın kataloquna şöbəni əlavə edir (idempotent, geri dönüşlü).
"""

from __future__ import annotations

import importlib
import json

from django.apps import apps as django_apps
from django.template.loader import render_to_string
from django.test import Client
from django.urls import reverse

import pytest

from apps.applications.constants import DEFAULT_UNIT_SEED, IT_CENTER_UNIT_CODE, ApplicationStatus
from apps.applications.models import ApplicationKind, ApplicationUnit
from apps.applications.services import access, notify, queries, submit, workflow
from apps.applications.tests.factories import add_member, kind_of, make_unit, make_user, make_world, unit_of
from apps.organizations.models import OrgUnit
from core.constants import OrgUnitType, RoleScopeType

pytestmark = pytest.mark.django_db

_HINT = (
    "Avadanlıq və texniki nasazlıq (kompüter, proyektor, internet, printer, kart oxuyucu və s.) — "
    "İnformasiya Texnologiyaları mərkəzi"
)
_NOTE = "11-ci otaqda kompüterlər işləmir — avadanlıq nasazlığıdır, İT mərkəzi baxsın."


@pytest.fixture()
def world():
    world = make_world("itc1208")
    organization = world["organization"]
    # Prod forması: apply_org_structure vahidə «<mənbə>:it_center» açarı yazıb.
    center = make_unit(organization, "İnformasiya Texnologiyaları mərkəzi", OrgUnitType.CENTER)
    OrgUnit.objects.filter(pk=center.pk).update(settings={"structure_key": "qku-structure-2026-09-27:it_center"})
    center.refresh_from_db()
    accounting = make_unit(organization, "Maliyyə və Mühasibat şöbəsi", OrgUnitType.DEPARTMENT)

    head = make_user("itc1208-it-head")
    add_member(organization, head, "admin_unit_head", scope_unit=center, permissions=["application.create"], level=65)
    staff = make_user("itc1208-it-staff")
    # Heyət siyahısının «member»i təşkilat miqyaslı roldur, amma üzvlük mərkəzə bağlıdır.
    add_member(
        organization,
        staff,
        "member",
        scope_unit=center,
        permissions=["application.create"],
        level=20,
        scope_type=RoleScopeType.ORGANIZATION,
    )
    other_head = make_user("itc1208-acc-head")
    add_member(
        organization, other_head, "admin_unit_head", scope_unit=accounting, permissions=["application.create"], level=65
    )
    world.update({"center": center, "it_head": head, "it_staff": staff, "other_head": other_head})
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


def _student_application(world):
    return submit.submit_application(
        organization=world["organization"],
        user=world["student"],
        kind=kind_of(world, "diger"),
        subject="11-ci otaqda kompüterlər",
        body="11-ci otaqda kompüterlərin heç biri işləmir, dərs keçmək mümkün olmur.",
    )


def _forward_to_it(world, application):
    workflow.mark_seen(application=application, user=world["coordinator"])
    return workflow.forward(
        application=application,
        user=world["coordinator"],
        target_unit=unit_of(world, IT_CENTER_UNIT_CODE),
        note=_NOTE,
    )


def test_catalog_has_the_it_centre_with_the_equipment_note(world):
    unit = unit_of(world, IT_CENTER_UNIT_CODE)
    assert unit.name == "İnformasiya Texnologiyaları mərkəzi"
    assert unit.is_active and unit.accepts_students and not unit.requires_recipient and not unit.requires_scope
    for word in ("kompüter", "proyektor", "internet", "printer", "kart oxuyucu", "lift", "işıq"):
        assert word in unit.note, word
    assert unit.role_names == []
    assert "texniki nasazlıq" not in unit_of(world, "rim").note
    assert any(spec["code"] == IT_CENTER_UNIT_CODE for spec in DEFAULT_UNIT_SEED)


def test_forward_dialog_offers_the_it_centre_to_every_handler(world):
    organization = world["organization"]
    for user in (world["coordinator"], world["rim"], world["dean"]):
        payload = _json(_client(user, organization).get(reverse("applications:catalog")))
        units = {unit["code"]: unit for unit in payload["units"]}
        assert IT_CENTER_UNIT_CODE in units, user.username
        assert "kompüter" in units[IT_CENTER_UNIT_CODE]["note"]
    # Tələbə ailəsi üçün süzgəc (``accepts_students``) onu gizlətmir.
    student = _json(_client(world["student"], organization).get(reverse("applications:catalog")))
    assert IT_CENTER_UNIT_CODE in {unit["code"] for unit in student["units"]}


def test_student_application_is_forwarded_and_the_it_members_handle_it(world):
    organization = world["organization"]
    application = _forward_to_it(world, _student_application(world))
    application.refresh_from_db()
    assert application.current_unit.code == IT_CENTER_UNIT_CODE
    assert application.status == ApplicationStatus.FORWARDED.value
    assert application.current_scope_unit_id is None

    for user in (world["it_head"], world["it_staff"]):
        assert access.handles_unit(user, organization, application.current_unit, None), user.username
        assert access.can_act(user, application)
        assert application.current_unit_id in access.handled_unit_ids(user, organization)
        assert access.is_handler_anywhere(user, organization)
        inbox = queries.list_applications(organization=organization, user=user, tab="inbox", stat="open")
        assert [row.pk for row in inbox] == [application.pk]
    # Eyni rol, başqa şöbə — emalçı deyil; köhnə koordinator yalnız izləyir.
    for user in (world["other_head"], world["outsider"]):
        assert not access.handles_unit(user, organization, application.current_unit, None), user.username
        assert not access.can_act(user, application)
        assert not access.is_handler_anywhere(user, organization)
        assert not queries.list_applications(organization=organization, user=user, tab="inbox", stat="open").exists()
    assert queries.list_applications(organization=organization, user=world["coordinator"], tab="watching").exists()

    recipients = {user.pk for user in notify.handler_recipients(application)}
    assert recipients == {world["it_head"].pk, world["it_staff"].pk}


def test_it_member_sees_it_as_theirs_and_resolves_it_over_http(world):
    organization = world["organization"]
    application = _forward_to_it(world, _student_application(world))
    client = _client(world["it_staff"], organization)

    listing = _json(client.get(reverse("applications:list"), {"tab": "inbox", "stat": "open"}))
    assert listing["total"] == 1
    assert listing["results"][0]["owner_label"] == "sizdədir"

    url = reverse("applications:action", kwargs={"application_id": application.pk})
    detail = _json(client.get(reverse("applications:detail", kwargs={"application_id": application.pk})))
    assert detail["application"]["viewer"]["is_handler"] is True
    payload = _json(client.post(url, {"action": "resolve", "text": "Kompüterlər yoxlanıldı, şəbəkə kabeli dəyişdi."}))
    assert payload["application"]["status"]["key"] == ApplicationStatus.RESOLVED

    # Başqa şöbənin «admin_unit_head»i müraciəti görmür.
    other = _client(world["other_head"], organization)
    assert _json(other.get(reverse("applications:list"), {"tab": "inbox"}))["total"] == 0


def test_student_membership_in_the_centre_does_not_make_a_handler(world):
    organization = world["organization"]
    application = _forward_to_it(world, _student_application(world))
    student = make_user("itc1208-student-in-centre")
    add_member(organization, student, "student", scope_unit=world["center"], permissions=["application.create"])
    assert not access.handles_unit(student, organization, application.current_unit, None)
    assert student.pk not in {user.pk for user in notify.handler_recipients(application)}


def test_inactive_or_unkeyed_centre_has_no_member_handlers(world):
    organization = world["organization"]
    application = _forward_to_it(world, _student_application(world))
    OrgUnit.objects.filter(pk=world["center"].pk).update(settings={})
    head = world["it_head"]
    for attribute in ("_applications_memberships", "_applications_responder"):
        if hasattr(head, attribute):
            delattr(head, attribute)
    assert not access.handles_unit(head, organization, application.current_unit, None)
    assert notify.handler_recipients(application) == []
    # RİM (hər müraciəti cavablandıran) yenə əməl edə bilir — müraciət itmir.
    assert access.can_act(world["rim"], application)


def test_forward_dialog_renders_the_equipment_rule():
    html = render_to_string("accounts/profile/sections/_applications_dialogs.html", {})
    assert "data-apx-it-hint" in html
    assert _HINT in html


def _migration():
    return importlib.import_module("apps.applications.migrations.0017_it_center_unit_20261208")


def test_migration_adds_the_unit_to_an_existing_catalog(world):
    organization = world["organization"]
    # 0018-dən əvvəlki vəziyyət: «Avadanlıq nasazlığı» növü (it_merkezi-yə PROTECT) hələ yoxdur.
    ApplicationKind.objects.filter(organization=organization, target_unit__code=IT_CENTER_UNIT_CODE).delete()
    ApplicationUnit.objects.filter(organization=organization, code=IT_CENTER_UNIT_CODE).delete()
    ApplicationUnit.objects.filter(organization=organization, code="rim").update(note="sistem girişi, texniki nasazlıq")
    migration = _migration()
    migration.forward(django_apps, None)
    migration.forward(django_apps, None)  # idempotent

    units = ApplicationUnit.objects.filter(organization=organization)
    created = units.get(code=IT_CENTER_UNIT_CODE)
    assert units.filter(code=IT_CENTER_UNIT_CODE).count() == 1
    assert created.handler_role_names == [] and created.is_active
    assert created.order == max(unit.order for unit in units)
    assert units.get(code="rim").note == "sistem girişi, hesab, elektron sistem problemləri"

    migration.backward(django_apps, None)
    assert not units.filter(code=IT_CENTER_UNIT_CODE).exists()
    assert units.get(code="rim").note == "sistem girişi, texniki nasazlıq"


def test_migration_keeps_a_tenant_edited_rim_note_and_a_used_unit(world):
    organization = world["organization"]
    ApplicationUnit.objects.filter(organization=organization, code="rim").update(note="tenantın öz qeydi")
    application = _forward_to_it(world, _student_application(world))
    migration = _migration()
    migration.forward(django_apps, None)
    assert ApplicationUnit.objects.get(organization=organization, code="rim").note == "tenantın öz qeydi"
    migration.backward(django_apps, None)
    assert ApplicationUnit.objects.filter(pk=application.current_unit_id).exists()
