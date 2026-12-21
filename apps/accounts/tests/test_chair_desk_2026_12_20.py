"""Sahib 2026-12-20: «fənn təhvilini laborant edə bilməlidir, dekanlıq işçiləri də … cədvəl idarəetməsini hələlik
laborantlarda da açaq, təcili düzəltmək lazımdırsa, oradan mümkün olsun».

Nəyi qoruyur (DEFOLT rol şablonu ilə — signal təşkilat yaradılanda əkir):

1. Laborantda cədvəl (``schedule.manage``) + təhvil (``journal.reassign``), dekan müavini və dekanlıq laborantında təhvil.
2. Hər iki bölmə laborantda AÇILIR və yazı hüququ yalnız öz kafedrasının fənnindədir; başqa kafedranın açılışı yox.
3. Kafedraya bağlanmamış laborant heç nəyi idarə edə bilmir.
4. Miqrasiya 0103 idempotentdir, tenantın öz açarlarını saxlayır, geri addımı yalnız özü verdiyini götürür.
"""

from __future__ import annotations

import datetime
import importlib

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.test import Client
from django.urls import reverse

import pytest

from apps.organizations.default_roles_university import UNIVERSITY_ROLES
from apps.organizations.models import AcademicPeriod, Membership, Organization, OrgUnit
from apps.organizations.permissions_chair_desk import CHAIR_DESK_GRANTS, apply_chair_desk_grants
from apps.registrar import handover, schedule_manage
from apps.registrar.models import CourseOffering, Subject
from core.constants import AcademicPeriodType, OrganizationType, OrgUnitType
from core.rls import bypass_rls

pytestmark = pytest.mark.django_db

User = get_user_model()
MIGRATION = importlib.import_module("apps.organizations.migrations.0103_chair_desk_schedule_handover")


def test_template_matches_migration_and_is_idempotent():
    assert {name: list(keys) for name, keys in CHAIR_DESK_GRANTS.items()} == MIGRATION.GRANTS
    templates = {role["name"]: role for role in UNIVERSITY_ROLES}
    for name, keys in CHAIR_DESK_GRANTS.items():
        assert set(keys) <= set(templates[name]["permissions"]), name
    for name in ("chair_head", "dean"):  # sahibin siyahısındakı qalan rollarda əvvəldən var
        assert {"schedule.manage", "journal.reassign"} <= set(templates[name]["permissions"]), name
    for name in ("teacher", "student"):
        assert not {"schedule.manage", "journal.reassign"} & set(templates[name]["permissions"]), name
    before = {name: list(role["permissions"]) for name, role in templates.items()}
    apply_chair_desk_grants(UNIVERSITY_ROLES)
    assert {role["name"]: list(role["permissions"]) for role in UNIVERSITY_ROLES} == before


@pytest.fixture
def world():
    owner = User.objects.create_user("cd_owner", "cd_owner@x.test", "pw")
    laborant = User.objects.create_user("cd_lab", "cd_lab@x.test", "pw")
    with bypass_rls():
        org = Organization.objects.create(
            name="CD Univ", slug="cd-univ", org_type=OrganizationType.UNIVERSITY, owner=owner, status="active"
        )

        def unit(name, kind, parent=None):
            return OrgUnit.objects.create(
                organization=org, name=name, slug=f"cd-{name.lower()}", unit_type=kind, parent=parent
            )

        faculty = unit("Fakulte", OrgUnitType.FACULTY)
        period = AcademicPeriod.objects.create(
            organization=org, name="Payız", period_type=AcademicPeriodType.SEMESTER, academic_year="2026/2027",
            start_date=datetime.date.today() - datetime.timedelta(days=10),
            end_date=datetime.date.today() + datetime.timedelta(days=100), is_current=True,
        )  # fmt: skip
        chairs, offerings = [], []
        for n in (1, 2):
            chair = unit(f"Kafedra{n}", OrgUnitType.CHAIR, faculty)
            group = unit(f"Qrup{n}", OrgUnitType.GROUP, unit(f"Ixtisas{n}", OrgUnitType.SPECIALTY, chair))
            subject = Subject.objects.create(organization=org, code=f"CD{n}", name=f"Fənn {n}", chair_unit=chair)
            chairs.append(chair)
            offerings.append(
                CourseOffering.objects.create(organization=org, subject=subject, group=group, period=period)
            )
        membership = Membership.objects.create(
            user=laborant, organization=org, role=org.roles.get(name="lab_assistant"), scope_unit=chairs[0],
            is_primary=True, is_active=True,
        )  # fmt: skip
    profile = laborant.profile
    profile.role = "lab_assistant"
    profile.save(update_fields=["role"])
    return {"org": org, "laborant": laborant, "offerings": offerings, "membership": membership}


def test_laborant_edits_only_own_chair(world):
    user, org, (own, foreign) = world["laborant"], world["org"], world["offerings"]
    with bypass_rls():
        assert schedule_manage.can_manage_offering(user, org, own)
        assert not schedule_manage.can_manage_offering(user, org, foreign)
        assert handover.can_reassign(user, org)
        assert list(handover.scoped_offerings(user, org)) == [own]


def test_laborant_without_chair_manages_nothing(world):
    with bypass_rls():
        Membership.objects.filter(pk=world["membership"].pk).update(scope_unit=None)
        assert not schedule_manage.can_manage_offering(world["laborant"], world["org"], world["offerings"][0])
        assert not handover.scoped_offerings(world["laborant"], world["org"]).exists()


@pytest.mark.parametrize("section", ["schedule-manage", "teaching-handover"])
def test_laborant_opens_sections(world, section):
    client = Client()
    client.force_login(world["laborant"])
    response = client.get(reverse("accounts:profile"), {"section": section})
    assert response.status_code == 200
    assert response.context["active_section"] == section


def test_migration_grants_once_and_rolls_back_only_its_own(world):
    with bypass_rls():
        role = world["org"].roles.get(name="lab_assistant")
        role.permissions = ["workload.view", "schedule.view", "custom.keep"]
        role.save(update_fields=["permissions"])
        for _ in range(2):
            MIGRATION.forward(django_apps, None)
            role.refresh_from_db()
            assert role.permissions == [
                "workload.view",
                "schedule.view",
                "custom.keep",
                "schedule.manage",
                "journal.reassign",
            ]
        MIGRATION.backward(django_apps, None)
        role.refresh_from_db()
        assert role.permissions == ["workload.view", "schedule.view", "custom.keep"]
