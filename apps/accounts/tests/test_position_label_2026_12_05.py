"""Kabinet nişanı ƏSAS üzvlüyü göstərir, ən yüksək səviyyəli ƏLAVƏ rolu yox (sahib 2026-12-05).

Tələbə dəstək mərkəzinin rəhbərinə sorğu yaratmaq üçün ``quality_control_head`` (70) əlavə verilmişdi; «Ana
səhifə» və «Müraciətlər» nişanı onu «Keyfiyyətə nəzarət şöbəsinin rəhbəri» kimi göstərirdi, halbuki əsas
üzvlüyü ``student_services`` (60) idi. İndi: əsas üzvlük → ``Membership.title`` → ``staff_position`` → rol adı.
"""

from __future__ import annotations

import pytest

from apps.accounts.models import UserProfile
from apps.accounts.views.profile._sections import applications as applications_section
from apps.accounts.views.profile._sections import dashboard as dashboard_section
from apps.accounts.views.profile._sections.position_label import primary_position_label
from apps.applications.tests.factories import add_member, make_org, make_user
from apps.organizations.models import Membership, Role

pytestmark = pytest.mark.django_db

_QC = "Keyfiyyətə nəzarət şöbəsinin rəhbəri"
_SSC = "Tələbə Xidmətləri Mərkəzi"


@pytest.fixture()
def samir():
    organization = make_org("poslabel1205")
    user = make_user("poslabel1205-ssc")
    primary = add_member(organization, user, "student_services", permissions=["application.handle"], level=60)
    extra = add_member(organization, user, "quality_control_head", permissions=["survey.manage"], level=70)
    Role.objects.filter(pk=primary.role_id).update(display_name=_SSC)
    Role.objects.filter(pk=extra.role_id).update(display_name=_QC)
    Membership.objects.filter(pk=primary.pk).update(is_primary=True)
    Membership.objects.filter(pk=extra.pk).update(is_primary=False)
    return user, organization, primary


def _fresh(user):
    from django.contrib.auth import get_user_model

    return get_user_model().objects.get(pk=user.pk)


def test_primary_membership_wins_over_a_higher_extra_role(samir):
    user, organization, _primary = samir
    label = primary_position_label(_fresh(user), organization)
    assert label == _SSC
    assert dashboard_section._role_label(_fresh(user), organization) == _SSC
    assert applications_section._role_label(_fresh(user), organization) == _SSC


def test_staff_position_and_membership_title_are_preferred(samir):
    user, organization, primary = samir
    profile, _created = UserProfile.objects.get_or_create(user=user)
    profile.staff_position = "Tələbə dəstək mərkəzinin rəhbəri"
    profile.save(update_fields=["staff_position"])
    assert primary_position_label(_fresh(user), organization) == "Tələbə dəstək mərkəzinin rəhbəri"

    Membership.objects.filter(pk=primary.pk).update(title="Mərkəz rəhbəri")
    assert primary_position_label(_fresh(user), organization) == "Mərkəz rəhbəri"


def test_without_a_primary_flag_the_highest_role_is_used(samir):
    user, organization, _primary = samir
    Membership.objects.filter(user=user).update(is_primary=False)
    assert primary_position_label(_fresh(user), organization) == _QC


def test_no_organization_or_membership_gives_an_empty_label(samir):
    user, organization, _primary = samir
    assert primary_position_label(_fresh(user), None) == ""
    Membership.objects.filter(user=user).update(is_active=False)
    assert primary_position_label(_fresh(user), organization) == ""
