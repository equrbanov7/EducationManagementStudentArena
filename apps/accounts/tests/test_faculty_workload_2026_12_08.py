"""Sahib 2026-12-08: «Tyutorlara da yük bölgüsü icazə ver, dekanlıqda olsun bu rol».

Nəyi qoruyur (DEFOLT rol şablonu ilə — signal təşkilat yaradılanda əkir):

1. Tyutor / proqram koordinatoru / dekan müavini / dekanlıq laborantında ``workload.view`` + ``workload.manage`` +
   ``workload.distribute`` var (şablon + idempotent tətbiq + miqrasiya 0097); dekanın özündə bölgü YOXDUR (təsdiqləyir).
2. Fakültəyə bağlı dekanlıq işçisi (müavin) öz fakültəsinin kafedralarını idarə edir, uzaq fakültəni yox.
3. İXTİSASA bağlı tyutor (scope_unit = ixtisas) əhatəsi ən yaxın fakültəyə genişlənir: «Yük bölgüsü» siyahısında
   öz fakültəsinin kafedraları var, uzaq fakültənin kafedrası yazı qapısında rədd olunur.
"""

from __future__ import annotations

import importlib

from django.contrib.auth import get_user_model
from django.test import Client
from django.urls import reverse

import pytest

from apps.organizations.default_roles_university import UNIVERSITY_ROLES
from apps.organizations.models import Membership, Organization, OrgUnit
from apps.organizations.permissions_faculty_workload import (
    FACULTY_WORKLOAD_GRANTS,
    FACULTY_WORKLOAD_KEYS,
    apply_faculty_workload_grants,
)
from apps.workload.services.scoping import can_distribute_chair, can_manage_chair, manageable_chairs, resolve_actor
from core.constants import OrganizationType, OrgUnitType
from core.rls import bypass_rls

pytestmark = pytest.mark.django_db

User = get_user_model()
MIGRATION = importlib.import_module("apps.organizations.migrations.0097_faculty_workload_distribution")
ROLE_NAMES = ("tutor", "program_coordinator", "vice_dean", "dean_office_assistant")


def test_template_grants_faculty_workload_keys():
    assert set(FACULTY_WORKLOAD_GRANTS) == set(ROLE_NAMES)
    assert MIGRATION.KEYS == list(FACULTY_WORKLOAD_KEYS)
    assert MIGRATION.ROLE_NAMES == list(ROLE_NAMES)
    for name in ROLE_NAMES:
        role = next(role for role in UNIVERSITY_ROLES if role["name"] == name)
        for key in FACULTY_WORKLOAD_KEYS:
            assert key in role["permissions"], (name, key)
    dean = next(role for role in UNIVERSITY_ROLES if role["name"] == "dean")
    assert "workload.distribute" not in dean["permissions"] and "workload.manage" not in dean["permissions"]
    before = {role["name"]: list(role["permissions"]) for role in UNIVERSITY_ROLES}
    apply_faculty_workload_grants(UNIVERSITY_ROLES)
    assert {role["name"]: list(role["permissions"]) for role in UNIVERSITY_ROLES} == before  # idempotent


@pytest.fixture
def world():
    owner = User.objects.create_user("fw_owner", "fw_owner@x.test", "pw")
    users = {name: User.objects.create_user(f"fw_{name}", f"fw_{name}@x.test", "pw") for name in ("tutor", "vice_dean")}
    with bypass_rls():
        org = Organization.objects.create(
            name="FW Univ", slug="fw-univ", org_type=OrganizationType.UNIVERSITY, owner=owner, status="active"
        )
        faculty = OrgUnit.objects.create(organization=org, name="Fakültə", slug="fw-f", unit_type=OrgUnitType.FACULTY)
        far = OrgUnit.objects.create(organization=org, name="Uzaq", slug="fw-far", unit_type=OrgUnitType.FACULTY)
        chair = OrgUnit.objects.create(
            organization=org, name="Marketinq", slug="fw-c1", unit_type=OrgUnitType.CHAIR, parent=faculty
        )
        chair2 = OrgUnit.objects.create(
            organization=org, name="Turizm", slug="fw-c2", unit_type=OrgUnitType.CHAIR, parent=faculty
        )
        far_chair = OrgUnit.objects.create(
            organization=org, name="Riyaziyyat", slug="fw-c3", unit_type=OrgUnitType.CHAIR, parent=far
        )
        specialty = OrgUnit.objects.create(
            organization=org, name="Marketinq ixtisası", slug="fw-s1", unit_type=OrgUnitType.SPECIALTY, parent=faculty
        )
        Membership.objects.create(
            user=users["tutor"],
            organization=org,
            role=org.roles.get(name="tutor"),
            scope_unit=specialty,
            is_primary=True,
            is_active=True,
        )
        Membership.objects.create(
            user=users["vice_dean"],
            organization=org,
            role=org.roles.get(name="vice_dean"),
            scope_unit=faculty,
            is_primary=True,
            is_active=True,
        )
    for name, user in users.items():
        profile = user.profile
        profile.role = name
        profile.save(update_fields=["role"])
    return {"org": org, "chairs": (chair, chair2), "far_chair": far_chair, **users}


@pytest.mark.parametrize("who", ["tutor", "vice_dean"])
def test_faculty_roles_manage_own_faculty_chairs_only(world, who):
    actor = resolve_actor(world[who], world["org"])
    for chair in world["chairs"]:
        assert can_manage_chair(actor, chair.pk)
        assert can_distribute_chair(actor, chair.pk)
    assert not can_manage_chair(actor, world["far_chair"].pk)
    assert not can_distribute_chair(actor, world["far_chair"].pk)
    assert {unit.pk for unit in manageable_chairs(actor)} == {chair.pk for chair in world["chairs"]}


@pytest.mark.parametrize("who", ["tutor", "vice_dean"])
def test_distribution_section_lists_faculty_chairs(world, who):
    client = Client()
    client.force_login(world[who])
    response = client.get(reverse("accounts:profile"), {"section": "workload-distribution"})
    assert response.status_code == 200
    section = response.context["workload_distribution_section"]
    assert section["has_access"] is True
    assert {str(chair["id"]) for chair in section["chairs"]} == {str(chair.pk) for chair in world["chairs"]}


def test_tutor_far_faculty_write_is_denied(world):
    client = Client()
    client.force_login(world["tutor"])
    response = client.post(
        reverse("workload:action"),
        {"action": "create_task", "chair": str(world["far_chair"].pk), "academic_year": "2027/2028"},
    )
    assert response.status_code == 403


def test_tutor_without_scope_unit_gets_nothing(world):
    with bypass_rls():
        Membership.objects.filter(user=world["tutor"], organization=world["org"]).update(scope_unit=None)
    actor = resolve_actor(world["tutor"], world["org"])
    assert not can_manage_chair(actor, world["chairs"][0].pk)
    assert not manageable_chairs(actor).exists()


def test_migration_grants_once_and_reverts_only_its_keys(world):
    from django.apps import apps

    with bypass_rls():
        role = world["org"].roles.get(name="tutor")
        role.permissions = ["workload.view", "custom.keep"]
        role.save(update_fields=["permissions"])
        star = world["org"].roles.get(name="vice_dean")
        star.permissions = ["workload.*"]
        star.save(update_fields=["permissions"])
        MIGRATION.forward(apps, None)
        role.refresh_from_db()
        once = list(role.permissions)
        assert {"workload.manage", "workload.distribute", "custom.keep"} <= set(once)
        MIGRATION.forward(apps, None)
        role.refresh_from_db()
        assert role.permissions == once
        star.refresh_from_db()
        assert star.permissions == ["workload.*"]
        MIGRATION.backward(apps, None)
        role.refresh_from_db()
        assert role.permissions == ["workload.view", "custom.keep"]
