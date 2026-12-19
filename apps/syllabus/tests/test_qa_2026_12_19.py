"""Sillabus — QA 2026-12-19 (agent H): qərarı verən göstərilir, tarixçə mətni + yerli saat."""

from __future__ import annotations

import datetime as dt

from django.utils import timezone

import pytest

from apps.accounts.views.syllabus import preview, review_panel
from apps.syllabus import services
from apps.syllabus.constants import SyllabusStatus

from .test_audit_2026_09_28_integrity import _actor, _submitted, world  # noqa: F401 — fikstur

pytestmark = pytest.mark.django_db


def test_reviewer_is_the_one_who_decides_not_who_opened(world):  # noqa: F811
    version = _submitted(world, "teacher")
    chair = _actor(world["chair_head"], world["org"])
    opened = services.start_review(version=version, actor=chair)
    assert opened.reviewer_id == world["chair_head"].pk
    rejected = services.reject(
        version=opened, actor=_actor(world["rim"], world["org"]), reason="Siyasətə uyğun deyil, rədd."
    )
    assert rejected.status == SyllabusStatus.REJECTED.value
    assert rejected.reviewer_id == world["rim"].pk


def test_history_text_names_the_decision():
    assert preview._event_text({"kind": "review", "decision": "submitted", "reason": ""}) == "Təsdiqə göndərildi"
    assert preview._event_text({"kind": "review", "decision": "rejected", "reason": "Səbəb"}) == "Rədd edildi: Səbəb"


def test_review_stamp_uses_local_time():
    moment = dt.datetime(2026, 12, 19, 11, 44, tzinfo=dt.timezone.utc)
    assert review_panel._stamp(moment) == timezone.localtime(moment).strftime("%d.%m.%Y, %H:%M")
    assert review_panel._stamp(moment) != "19.12.2026, 11:44" or timezone.get_current_timezone_name() == "UTC"
