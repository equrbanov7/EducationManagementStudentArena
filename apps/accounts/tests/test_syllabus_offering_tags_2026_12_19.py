"""QA 2026-12-19 (H/B11): sillabus siyahısında eyni fənnin iki sətri (adi qrup / intensiv kurs) fərqlənir.

Sətir başlığında qrup adı və «İntensiv» işarəsi göstərilir — həm müəllimin siyahısında (yaradılmış və
«Sillabus yarat» sətirləri), həm də kafedra təsdiq növbəsində.
"""

from __future__ import annotations

from datetime import date

from django.contrib.auth import get_user_model
from django.template.loader import render_to_string
from django.utils import timezone

import pytest

from apps.accounts.views.syllabus.review_rows import build_queue_row
from apps.accounts.views.syllabus.rows import build_missing_row, build_row, offering_tags
from apps.registrar.models import CourseOffering
from apps.syllabus.models import Syllabus, SyllabusVersion
from apps.syllabus.tests.factories import activate_member, make_academic_stack, make_offering, make_org

User = get_user_model()

pytestmark = pytest.mark.django_db


@pytest.fixture()
def stack():
    org = make_org("syl-b11")
    stack = make_academic_stack(org, code="B11")
    teacher = User.objects.create_user("b11_teacher", "b11_teacher@x.test", "pw")
    activate_member(org, teacher, "teacher", permissions=["syllabus.view", "syllabus.edit", "grade.input"])
    regular = make_offering(org, stack, teacher)
    intensive = CourseOffering.objects.create(
        organization=org,
        subject=stack["subject"],
        period=stack["period"],
        group=None,
        instructor=teacher,
        lesson_hours=22,
        course_format="intensive",
        starts_on=date(2025, 10, 1),
        ends_on=date(2025, 11, 15),
    )
    return {"org": org, "stack": stack, "teacher": teacher, "regular": regular, "intensive": intensive}


def _syllabus(stack, offering, *, status="draft"):
    org = stack["org"]
    syllabus = Syllabus.objects.create(
        organization=org,
        subject=stack["stack"]["subject"],
        period=stack["stack"]["period"],
        offering=offering,
        author=stack["teacher"],
        chair_unit=stack["stack"]["chair"],
    )
    version = SyllabusVersion.objects.create(
        organization=org,
        syllabus=syllabus,
        major=1,
        status=status,
        submitted_at=timezone.now() if status == "submitted" else None,
        locked_at=timezone.now() if status == "submitted" else None,
    )
    syllabus.current_version = version
    syllabus.save(update_fields=["current_version", "updated_at"])
    return syllabus, version


def test_offering_tags_distinguish_group_and_intensive(stack):
    assert offering_tags(stack["regular"]) == {"group_name": "B11-qrup", "intensive_label": ""}
    assert offering_tags(stack["intensive"]) == {"group_name": "", "intensive_label": "İntensiv"}
    assert offering_tags(None) == {"group_name": "", "intensive_label": ""}


def test_missing_rows_of_the_same_subject_differ(stack):
    regular = build_missing_row(stack["regular"])
    intensive = build_missing_row(stack["intensive"])

    assert (regular["group_name"], regular["intensive_label"]) == ("B11-qrup", "")
    assert (intensive["group_name"], intensive["intensive_label"]) == ("", "İntensiv")
    html = render_to_string("accounts/profile/sections/syllabus/_attribution.html", {"row": intensive})
    assert "data-syllabus-intensive" in html and "İntensiv" in html
    html = render_to_string("accounts/profile/sections/syllabus/_attribution.html", {"row": regular})
    assert "B11-qrup" in html and "data-syllabus-intensive" not in html


def test_created_syllabus_rows_carry_the_tags(stack):
    regular, _v = _syllabus(stack, stack["regular"])
    intensive, _v = _syllabus(stack, stack["intensive"])

    assert build_row(regular)["group_name"] == "B11-qrup"
    row = build_row(intensive)
    assert row["intensive_label"] == "İntensiv" and row["group_name"] == ""


def test_review_queue_row_carries_the_tags(stack):
    _syl, version = _syllabus(stack, stack["intensive"], status="submitted")

    row = build_queue_row(version, now=timezone.now())

    assert row["intensive_label"] == "İntensiv"
    html = render_to_string("accounts/profile/sections/syllabus/_offering_tags.html", {"row": row})
    assert "data-syllabus-intensive" in html
