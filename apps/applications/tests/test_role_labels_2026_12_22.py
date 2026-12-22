"""Müraciət yazışmasında rol sətri AZ etiketdir, xam açar deyil (2026-12-22).

Əvvəl: ``ApplicationEvent.actor_role_name`` (``exam_center_staff``, ``monitoring_head``…) payload-a olduğu kimi
gedirdi və cavab yazanın adının altında «exam_center_staff» görünürdü. İndi tərcümə GÖSTƏRMƏ anındadır
(``payloads.actor_role_label``) — artıq saxlanmış köhnə hadisələr də düzgün görünür, data dəyişmir.
"""

from __future__ import annotations

import pytest

from apps.applications.models import ApplicationEvent
from apps.applications.payloads import actor_role_label, detail_payload
from apps.applications.services import submit, workflow
from apps.applications.tests.factories import add_member, kind_of, make_user, make_world
from apps.organizations.models import Role

STAFF_PERMS = ["application.create", "application.handle"]


@pytest.mark.parametrize(
    "stored, expected",
    [
        ("exam_center_staff", "İmtahan mərkəzi işçisi"),
        ("exam_center_head", "İmtahan mərkəzi rəhbəri"),
        ("monitoring_head", "Monitorinq şöbəsinin müdiri"),
        ("monitoring_staff", "Monitorinq şöbəsinin əməkdaşı"),
        ("rim_staff", "RİM əməkdaşı"),
        ("student", "Tələbə"),
        ("teacher", "Müəllim"),
        ("staff", "Əməkdaş"),
        ("system", ""),
        ("member", ""),
        ("", ""),
        ("totally_unknown_key", ""),
        ("Rəqəmsal İnkişaf Mərkəzi (RİM) rəhbəri", "Rəqəmsal İnkişaf Mərkəzi (RİM) rəhbəri"),
    ],
)
def test_actor_role_label_without_org_roles(stored, expected):
    assert actor_role_label(stored) == expected


def test_seeded_english_display_name_is_translated_and_admin_label_kept():
    assert actor_role_label("exam_center_staff", "Exam Center Staff") == "İmtahan mərkəzi işçisi"
    assert actor_role_label("teacher", "Teacher") == "Müəllim"
    assert actor_role_label("monitoring_head", "Monitoring Head") == "Monitorinq şöbəsinin müdiri"
    assert actor_role_label("hr", "Kadrlar şöbəsi") == "Kadrlar şöbəsi"


@pytest.mark.django_db
def test_stored_event_with_raw_key_renders_azerbaijani_label():
    world = make_world("rolelabel")
    organization = world["organization"]
    exam_staff = make_user("rolelabel-exam")
    add_member(organization, exam_staff, "exam_center_staff", permissions=STAFF_PERMS, level=60)
    Role.objects.filter(organization=organization, name="exam_center_staff").update(display_name="Exam Center Staff")
    application = submit.submit_application(
        organization=organization,
        user=world["student"],
        kind=kind_of(world, "imtahan"),
        subject="İmtahan nəticəsi ilə bağlı sual",
        body="İmtahan nəticəsi ilə bağlı sual — rol etiketinin AZ göstərilməsi testi üçün kifayət qədər uzun mətn.",
    )
    workflow.resolve(application=application, user=exam_staff, text="Protokol yoxlanıldı, nəticə düzgündür.")
    # Köhnə (artıq saxlanmış) hadisə — data dəyişmir, göstərmə anında tərcümə olunur.
    ApplicationEvent.objects.create(
        organization=organization,
        application=application,
        kind="comment",
        actor=exam_staff,
        actor_name="İmtahan İşçisi",
        actor_role_name="exam_center_staff",
        text="Əlavə izahat.",
    )
    application.refresh_from_db()

    timeline = detail_payload(application, user=world["student"])["events"]
    roles = {item["kind"]: item["actor_role"] for item in timeline}
    assert roles["submitted"] == "Tələbə"
    assert roles["resolved"] == "İmtahan mərkəzi işçisi"
    assert roles["comment"] == "İmtahan mərkəzi işçisi"
    assert all("_" not in item["actor_role"] for item in timeline)
    stored = set(application.events.values_list("actor_role_name", flat=True))
    assert "exam_center_staff" in stored  # saxlanan data toxunulmayıb
