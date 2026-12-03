"""«Yeni qovluq» seçicisi yalnız bitməmiş semestrlərin fənlərini göstərir (MR-001116, 2026-12-03)."""

from __future__ import annotations

from datetime import timedelta

from django.utils import timezone

import pytest

from apps.subject_folder.cabinet.teacher import teachable_pairs

from . import factories as f

pytestmark = pytest.mark.django_db


def test_ended_semester_offerings_are_not_offered(world):
    today = timezone.localdate()
    old_period = f.make_period(
        world.org,
        year="2024/2025",
        start=today - timedelta(days=700),
        end=today - timedelta(days=550),
        current=False,
    )
    old_subject = f.make_subject(world.org)
    f.make_offering(world.org, subject=old_subject, period=old_period, instructor=world.teacher)
    upcoming = f.make_period(
        world.org, start=today + timedelta(days=30), end=today + timedelta(days=150), current=False
    )
    next_subject = f.make_subject(world.org)
    f.make_offering(world.org, subject=next_subject, period=upcoming, instructor=world.teacher)

    values = [pair["value"] for pair in teachable_pairs(world.org, world.teacher)]

    assert f"{old_subject.pk}|{old_period.pk}" not in values
    assert f"{next_subject.pk}|{upcoming.pk}" in values
    assert f"{world.subject.pk}|{world.period.pk}" in values
