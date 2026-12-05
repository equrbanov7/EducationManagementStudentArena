"""MR-001175: geniş baxışda «Sillabuslar» defolt CARİ tədris ilidir; keçən illər «Bütün illər» (``year=all``) ilə."""

from django.template.loader import render_to_string
from django.test import RequestFactory

import pytest

from apps.accounts.views.syllabus.section import YEAR_ALL, build_syllabus_list_section
from apps.organizations.models import AcademicPeriod
from apps.syllabus.models import Syllabus
from apps.syllabus.tests.reuse_fixtures import approved_syllabus, build_world
from core.constants import AcademicPeriodType

pytestmark = pytest.mark.django_db


@pytest.fixture
def world(settings):
    settings.ACADEMIC_SELFWORK_ENABLED = True
    data = build_world("syllabus-current-year")
    current, _approved = approved_syllabus(data)
    older = AcademicPeriod.objects.create(
        organization=data["org"],
        name="Payız",
        period_type=AcademicPeriodType.SEMESTER,
        academic_year="2024/2025",
        start_date="2024-09-01",
        end_date="2025-01-31",
    )
    old = Syllabus.objects.create(
        organization=data["org"],
        chair_unit=data["chair"],
        author=data["teacher"],
        subject=data["subject"],
        period=older,
    )
    data.update(current=current, old=old)
    return data


def section(world, user="head", **params):
    request = RequestFactory().get("/accounts/profile/", params)
    request.user = world[user]
    return build_syllabus_list_section(request, organization=world["org"])["syllabus_list_section"]


def _ids(result) -> set:
    return {row["id"] for row in result["rows"]}


def test_broad_viewer_defaults_to_current_year(world):
    result = section(world)
    assert result["filters"]["year"] == world["period"].academic_year
    assert str(world["current"].pk) in _ids(result)
    assert str(world["old"].pk) not in _ids(result)


def test_all_years_choice_shows_past_years_and_stays_selected(world):
    result = section(world, year=YEAR_ALL)
    assert result["filters"]["year"] == YEAR_ALL
    assert {str(world["current"].pk), str(world["old"].pk)} <= _ids(result)
    html = render_to_string(
        "accounts/profile/sections/_syllabus_list.html",
        {
            "allowed_sections": ["syllabus-list"],
            "active_section": "syllabus-list",
            "syllabus_list_section": result,
            "profile_base_url": "/accounts/profile/",
        },
    )
    assert '<option value="all" selected>' in html


def test_explicit_past_year_lists_only_that_year(world):
    result = section(world, year="2024/2025")
    assert _ids(result) == {str(world["old"].pk)}


def test_teacher_view_unchanged_current_year_only(world):
    assert str(world["old"].pk) not in _ids(section(world, user="teacher"))
    assert str(world["old"].pk) not in _ids(section(world, user="teacher", year=YEAR_ALL))
