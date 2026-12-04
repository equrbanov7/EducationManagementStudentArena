"""«Kafedra materialları» siyahısı defoltda yalnız cari qovluqları göstərir (MR-001175, 2026-12-04).

Laborant keçmiş illərin «Payız» / «Yaz» qovluqlarını cari olanlardan ayıra bilmirdi: semestr adında il yox idi və
siyahı bütün illəri qarışıq göstərirdi. İndi defolt = aktiv qovluq + bitməmiş semestr; «Hamısı (arxiv daxil)» köhnələri açır.
"""

from __future__ import annotations

from datetime import timedelta

from django.test import RequestFactory
from django.utils import timezone

import pytest

from apps.subject_folder import public
from apps.subject_folder.cabinet import unit
from apps.subject_folder.constants import FolderStatus
from apps.subject_folder.models import SubjectFolder
from apps.subject_folder.services import unit_view

from . import factories as f

pytestmark = pytest.mark.django_db


def _folder(world, period):
    subject = f.make_subject(world.org)
    f.make_offering(world.org, subject=subject, period=period, instructor=world.teacher)
    folder, _created, _summary = public.create_folder(
        organization=world.org,
        subject=subject,
        owner=world.teacher,
        by_user=world.teacher,
        period=period,
        auto_assign=False,
    )
    return folder


@pytest.fixture
def folders(world, monkeypatch):
    today = timezone.localdate()
    current = f.make_period(world.org, start=today - timedelta(days=60), end=today + timedelta(days=60))
    old = f.make_period(
        world.org, year="2024/2025", start=today - timedelta(days=700), end=today - timedelta(days=550), current=False
    )
    live = _folder(world, current)
    archived = _folder(world, current)
    past = _folder(world, old)
    SubjectFolder.objects.filter(pk__in=[live.pk, past.pk]).update(status=FolderStatus.ACTIVE)
    SubjectFolder.objects.filter(pk=archived.pk).update(status=FolderStatus.ARCHIVED)
    monkeypatch.setattr(unit_view, "visible_folders", lambda user, org: SubjectFolder.objects.filter(organization=org))
    return {"live": live, "archived": archived, "past": past, "old_period": old}


def _list(world, **params):
    request = RequestFactory().get("/accounts/profile/", {f"sf_{k}": v for k, v in params.items()})
    request.user = world.teacher
    return unit._list_state(request, world.org, world.teacher, "/accounts/profile/", {})


def _ids(state):
    return {row["folder"].pk for row in state["folders"]}


def test_default_shows_only_current_active_folders(world, folders):
    ids = _ids(_list(world))
    assert folders["live"].pk in ids
    assert folders["archived"].pk not in ids
    assert folders["past"].pk not in ids


def test_all_option_includes_archive(world, folders):
    state = _list(world, period=unit.PERIOD_ALL)
    assert {folders["live"].pk, folders["archived"].pk, folders["past"].pk} <= _ids(state)
    assert state["filter_fields"][0]["value"] == unit.PERIOD_ALL


def test_period_labels_carry_academic_year(world, folders):
    state = _list(world)
    labels = {opt["value"]: opt["label"] for opt in state["filter_fields"][0]["options"]}
    assert "2024/2025" in labels[str(folders["old_period"].pk)]
    assert _ids(_list(world, period=str(folders["old_period"].pk))) == {folders["past"].pk}
