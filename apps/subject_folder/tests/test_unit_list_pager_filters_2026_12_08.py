"""Sahib 2026-12-08: «fənn qovluqlarında pagination yoxdu … filterlər olsun orda fakültəyə görə, müəllimə görə».

«Fənn qovluqları» (``unit-subject-folders``) siyahısı: 120-lik tavan əvəzinə səhifələmə (``sf_page``), fakültə /
kafedra / müəllim süzgəcləri (``sf_faculty`` · ``sf_chair`` · ``sf_teacher``). Əhatə dəyişmir — süzgəc yalnız daraldır.
"""

from __future__ import annotations

from django.urls import reverse

import pytest

from apps.accounts.tests import test_tutor_laborant_unit_view_2026_10_27 as base
from apps.organizations.models import Membership, OrgUnit
from apps.subject_folder.cabinet import unit as unit_cabinet
from apps.subject_folder.models import SubjectFolder
from apps.subject_folder.services import unit_filters
from core.constants import OrgUnitType
from core.rls import bypass_rls

pytestmark = pytest.mark.django_db

UNIT_SECTION = base.UNIT_SECTION
_client = base._client
#: Fikstur paylaşılır (tyutor / laborant «Kafedra materialları» dünyası).
world = base.world
_isolated_media = base._isolated_media


def _faculty_tutor(world):
    """Tyutorun əhatəsini fakültəyə genişləndir — hər iki kafedranın qovluqları görünür."""
    with bypass_rls():
        Membership.objects.filter(user=world["tutor"], organization=world["org"]).update(scope_unit=world["faculty"])
    return _client(world["tutor"], world["org"])


def _list(client, **params):
    response = client.get(reverse("accounts:profile"), {"section": UNIT_SECTION, **params})
    assert response.status_code == 200
    return response.content.decode()


def test_faculty_scope_lists_both_kafedras_and_offers_filters(world):
    body = _list(_faculty_tutor(world))
    assert world["folder"].title in body and world["other_folder"].title in body
    for name in ('name="sf_faculty"', 'name="sf_chair"', 'name="sf_teacher"'):
        assert name in body
    assert world["chair"].name in body and world["other_chair"].name in body
    assert "Bütün müəllimlər" in body


def test_chair_filter_matches_subject_kafedra(world):
    body = _list(_faculty_tutor(world), sf_chair=str(world["chair"].pk))
    assert world["folder"].title in body
    assert world["other_folder"].title not in body


def test_chair_filter_matches_owner_membership(world):
    """Fənnin kafedrası boşdursa, müəllimin üzvlük kafedrası ilə tapılır."""
    with bypass_rls():
        world["other_subject"].chair_unit = None
        world["other_subject"].save(update_fields=["chair_unit"])
    body = _list(_faculty_tutor(world), sf_chair=str(world["other_chair"].pk))
    assert world["other_folder"].title in body
    assert world["folder"].title not in body


def test_teacher_filter(world):
    body = _list(_faculty_tutor(world), sf_teacher=str(world["other_teacher"].pk))
    assert world["other_folder"].title in body
    assert world["folder"].title not in body


def test_faculty_filter_and_options(world):
    """Fakültə süzgəci kafedranın valideyninə görədir; seçimlər yalnız qovluğu olan fakültələrdir."""
    org = world["org"]
    with bypass_rls():
        second = OrgUnit.objects.create(
            organization=org, name="İkinci fakültə", slug="tl-f2", unit_type=OrgUnitType.FACULTY
        )
        OrgUnit.objects.create(organization=org, name="Boş fakültə", slug="tl-f3", unit_type=OrgUnitType.FACULTY)
        world["other_chair"].parent = second
        world["other_chair"].save(update_fields=["parent"])
    every = SubjectFolder.objects.filter(organization=org)
    first_ids = set(every.filter(unit_filters.faculty_q(org, world["faculty"].pk)).values_list("pk", flat=True))
    second_ids = set(every.filter(unit_filters.faculty_q(org, second.pk)).values_list("pk", flat=True))
    assert first_ids == {world["folder"].pk}
    assert second_ids == {world["other_folder"].pk}
    labels = [row["label"] for row in unit_filters.faculty_options(org, every)]
    assert labels == sorted([world["faculty"].name, "İkinci fakültə"])
    chairs = [row["label"] for row in unit_filters.chair_options(org, every, faculty_id=second.pk)]
    assert chairs == [world["other_chair"].name]


def test_bad_filter_values_are_ignored(world):
    body = _list(_faculty_tutor(world), sf_teacher="abc", sf_chair="not-a-uuid", sf_faculty="x")
    assert world["folder"].title in body and world["other_folder"].title in body


def test_pagination_splits_pages(world, monkeypatch):
    monkeypatch.setattr(unit_cabinet, "PAGE_SIZE", 1)
    client = _faculty_tutor(world)
    first = _list(client)
    second = _list(client, sf_page="2")
    assert "data-ems-pager" in first
    titles = {world["folder"].title, world["other_folder"].title}
    on_first = {title for title in titles if title in first}
    on_second = {title for title in titles if title in second}
    assert len(on_first) == 1 and len(on_second) == 1 and on_first != on_second
    assert "sf_page=2" in first


def test_pager_keeps_filters_in_links(world, monkeypatch):
    monkeypatch.setattr(unit_cabinet, "PAGE_SIZE", 1)
    with bypass_rls():
        world["other_subject"].chair_unit = world["chair"]
        world["other_subject"].save(update_fields=["chair_unit"])
    body = _list(_faculty_tutor(world), sf_chair=str(world["chair"].pk))
    assert f"sf_chair={world['chair'].pk}" in body


def test_material_filter_and_empty_kpi(world):
    """«Boş qovluqlar» yalnız dərc edilmiş materialı olmayanları göstərir; KPI-də boş qovluq sayı var."""
    client = _faculty_tutor(world)
    body = _list(client)
    assert "BOŞ QOVLUQ" in body and "MÜƏLLİM" in body
    empty = _list(client, sf_materials="empty")
    assert world["other_folder"].title not in empty  # başqa kafedranın dərc edilmiş materialı var
    assert world["folder"].title not in empty  # «Mühazirə slaydı» dərc edilib
    has = _list(client, sf_materials="has")
    assert world["folder"].title in has and world["other_folder"].title in has


def test_sort_by_material_count(world, monkeypatch):
    from django.core.files.uploadedfile import SimpleUploadedFile

    from apps.subject_folder import public as folders

    folders.create_material(
        world["other_folder"],
        by_user=world["other_teacher"],
        kind="file",
        title="Əlavə slayd",
        file=SimpleUploadedFile("e.pdf", base.PDF, content_type="application/pdf"),
        is_published=True,
    )
    monkeypatch.setattr(unit_cabinet, "PAGE_SIZE", 1)
    client = _faculty_tutor(world)
    most = _list(client, sf_sort="materials")
    few = _list(client, sf_sort="few")
    assert world["other_folder"].title in most and world["folder"].title not in most
    assert world["folder"].title in few and world["other_folder"].title not in few
    assert "sf_sort=materials" in most


def test_unknown_sort_and_material_values_fall_back(world):
    body = _list(_faculty_tutor(world), sf_sort="drop table", sf_materials="weird")
    assert world["folder"].title in body and world["other_folder"].title in body
