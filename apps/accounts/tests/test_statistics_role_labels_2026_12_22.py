"""«Statistika» → «Üzvlər rol üzrə»: AZ rol etiketləri, xam İngiliscə seed adı yox (2026-12-22).

Əvvəl blok ``role__display_name`` üzrə qruplaşırdı və seed-in «Student», «Teacher» adları görünürdü.
İndi rol AÇARI üzrə qruplaşır, etiket ``core.roles.role_key_label``-dəndir; eyni etiketə düşən rollar
birləşir və say DƏQİQ qalır (bir şəxs iki dəfə sayılmır).
"""

from __future__ import annotations

import pytest

from apps.accounts.services.statistics_metrics._shared import Window
from apps.accounts.services.statistics_metrics.org import org_metrics
from apps.applications.tests.factories import add_member, make_org, make_user
from apps.organizations.models import Role

pytestmark = pytest.mark.django_db


def _member(organization, username, role_name, display_name):
    user = make_user(username)
    add_member(organization, user, role_name)
    Role.objects.filter(organization=organization, name=role_name).update(display_name=display_name)
    return user


def test_members_by_role_shows_azerbaijani_labels_with_exact_counts():
    organization = make_org("statroles")
    for index in range(3):
        _member(organization, f"statroles-st{index}", "student", "Student")
    for index in range(2):
        _member(organization, f"statroles-t{index}", "teacher", "Teacher")
    _member(organization, "statroles-ec", "exam_center_staff", "Exam Center Staff")
    _member(organization, "statroles-mon", "monitoring_head", "Monitoring Head")
    # İki fərqli açar, admin eyni AZ adı yazıb; bir şəxs hər ikisindədir — birləşmiş say 2, 3 deyil.
    shared = _member(organization, "statroles-d1", "vice_dean", "Dekanlıq")
    _member(organization, "statroles-d2", "dean_office_assistant", "Dekanlıq")
    add_member(organization, shared, "dean_office_assistant")

    metrics = org_metrics(organization=organization, window=Window(date_from=None, date_to=None))
    by_role = {row["label"]: row["count"] for row in metrics["members"]["by_role"]}

    assert by_role["Tələbə"] == 3
    assert by_role["Müəllim"] == 2
    assert by_role["İmtahan mərkəzi işçisi"] == 1
    assert by_role["Monitorinq şöbəsinin müdiri"] == 1
    assert by_role["Dekanlıq"] == 2
    for english in ("Student", "Teacher", "Exam Center Staff", "Monitoring Head"):
        assert english not in by_role
    assert all("_" not in label for label in by_role)
    assert list(by_role)[0] == "Tələbə"  # ən böyük pay birinci
