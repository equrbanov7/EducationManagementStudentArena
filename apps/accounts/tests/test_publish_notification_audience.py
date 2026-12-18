"""«Bildiriş göndər» — Auditoriya hədəfləri (sahib, 2026-12-18).

Sahib: «bildiriş göndərəndə ancaq tələbəyə, müəllimə, əməkdaşlara kimi hissə olsun».

* hədəf siyahısı: org-wide aktor yuxarıda «Auditoriya» bölməsini görür (bütün tələbələr /
  müəllimlər / əməkdaşlar); ilkin seçim Auditoriya deyil; «bütün üzvlər» eksklüzivdir;
* alıcı həlli hər auditoriya üçün ayrıca: tələbə ↔ müəllim ↔ əməkdaş (``member`` daxil,
  ``alumni`` xaric); UNIT əhatəli dekan və başqa təşkilatın hədəfi → ``None``;
* bir neçə hədəfə düşən istifadəçi bildirişi BİR dəfə alır.
"""

from django.contrib.auth import get_user_model
from django.test import RequestFactory

from apps.accounts.services.notification_scopes import audience_of
from apps.accounts.services.profile_actions import (
    PUBLISH_NOTIFICATION_SENT,
    publish_system_notification,
    resolve_notification_recipients,
)
from apps.notifications.models import InAppNotification
from apps.organizations.models import Membership, Organization, Role
from core.constants import RoleScopeType

from .test_publish_notification_scopes import CAPS, _ScopesBase

User = get_user_model()


def _role(org, name, level=30):
    role, _ = Role.objects.update_or_create(
        organization=org,
        name=name,
        defaults={
            "display_name": name.title(),
            "level": level,
            "scope_type": RoleScopeType.ORGANIZATION,
            "permissions": [],
            "is_system": True,
            "is_active": True,
        },
    )
    return role


class _AudienceBase(_ScopesBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.extra = {}
        for username, role_name in (
            ("pn_aud_professor", "professor"),
            ("pn_aud_accountant", "member"),
            ("pn_aud_alumnus", "alumni"),
        ):
            user = User.objects.create_user(username, f"{username}@qku.edu.az", "x-Pass-12345")
            Membership.objects.create(user=user, organization=cls.org, role=_role(cls.org, role_name), is_active=True)
            cls.extra[role_name] = user
        # Müəllim + kafedra müdiri — iki auditoriyaya düşür (dedup yoxlaması).
        cls.dual = User.objects.create_user("pn_aud_dual", "pn_aud_dual@qku.edu.az", "x-Pass-12345")
        Membership.objects.create(user=cls.dual, organization=cls.org, role=cls.roles["teacher"], is_active=True)
        Membership.objects.create(
            user=cls.dual, organization=cls.org, role=cls.roles["chair_head"], scope_unit=cls.chair, is_active=True
        )
        # Ləğv olunmuş üzvlük heç bir auditoriyaya düşmür.
        cls.former = User.objects.create_user("pn_aud_former", "pn_aud_former@qku.edu.az", "x-Pass-12345")
        Membership.objects.create(user=cls.former, organization=cls.org, role=cls.roles["teacher"], is_active=False)

    def _ids(self, audience, actor="teaching_office_head", organization=None):
        recipients = resolve_notification_recipients(
            self.users[actor], CAPS, f"role_{audience}_{self.org.id}", organization=organization or self.org
        )
        return None if recipients is None else set(recipients.values_list("pk", flat=True))


class AudienceTargetListTest(_AudienceBase):
    def test_org_wide_actor_sees_audience_section_first(self):
        targets = self._targets("teaching_office_head")
        audience = [t for t in targets if t["category"] == "audience"]
        self.assertEqual(
            [t["value"] for t in audience],
            [f"role_{key}_{self.org.id}" for key in ("students", "teachers", "staff")],
        )
        self.assertEqual(targets[: len(audience)], audience)
        self.assertEqual({str(t["category_label"]) for t in audience}, {"Auditoriya"})
        # Auditoriya «Şöbələr və heyət»-də təkrarlanmır.
        role_values = [t["value"] for t in targets if t["category"] == "roles"]
        self.assertNotIn(f"role_students_{self.org.id}", role_values)
        self.assertNotIn(f"role_teachers_{self.org.id}", role_values)

    def test_default_selection_is_not_an_audience(self):
        targets = self._targets("teaching_office_head")
        defaults = [t for t in targets if t.get("is_default")]
        self.assertEqual(len(defaults), 1)
        self.assertNotEqual(defaults[0]["category"], "audience")

    def test_whole_org_target_is_exclusive_for_org_admin(self):
        caps = dict(CAPS, is_org_admin=True)
        from apps.accounts.views.profile.context_builder._helpers import _get_publish_notification_targets

        targets = _get_publish_notification_targets(self.users["teaching_office_head"], caps, organization=self.org)
        org_target = next(t for t in targets if t["value"] == f"org_{self.org.id}")
        self.assertTrue(org_target["is_exclusive"])
        self.assertTrue(org_target.get("is_default"))
        self.assertFalse(any(t["is_exclusive"] for t in targets if t["category"] == "audience"))

    def test_unit_scoped_dean_sees_no_audience(self):
        self.assertFalse(any(t["category"] == "audience" for t in self._targets("dean")))


class AudienceResolutionTest(_AudienceBase):
    def test_students_audience(self):
        self.assertEqual(self._ids("students"), {self.users["student"].pk})

    def test_teachers_audience(self):
        ids = self._ids("teachers")
        self.assertEqual(ids, {self.users["teacher"].pk, self.extra["professor"].pk, self.dual.pk})
        self.assertNotIn(self.former.pk, ids)

    def test_staff_audience(self):
        ids = self._ids("staff")
        for name in ("teaching_office_head", "chair_head", "dean"):
            self.assertIn(self.users[name].pk, ids, name)
        self.assertIn(self.extra["member"].pk, ids)  # ofis işçisi (B7: member → əməkdaş)
        self.assertIn(self.dual.pk, ids)  # kafedra müdiri rolu ilə
        for user in (self.users["teacher"], self.users["student"], self.extra["professor"], self.extra["alumni"]):
            self.assertNotIn(user.pk, ids)

    def test_audience_rule(self):
        self.assertEqual(audience_of("lead_student"), "students")
        self.assertEqual(audience_of("assistant_teacher"), "teachers")
        self.assertEqual(audience_of("rim_staff"), "staff")
        self.assertIsNone(audience_of("alumni"))

    def test_unauthorised_or_foreign_org_gets_none(self):
        self.assertIsNone(self._ids("staff", actor="dean"))
        self.assertIsNone(self._ids("students", actor="teacher"))
        other = Organization.objects.create(name="Başqa universitet", slug="pn-aud-other", owner=self.users["dean"])
        self.assertIsNone(self._ids("teachers", organization=other))


class AudiencePublishTest(_AudienceBase):
    def test_overlapping_audiences_notify_once(self):
        request = RequestFactory().post(
            "/accounts/profile/",
            {
                "profile_form": "publish-notification",
                "notif_title": "Iclas",
                "notif_targets": [f"role_teachers_{self.org.id}", f"role_staff_{self.org.id}"],
            },
        )
        request.user = self.users["teaching_office_head"]
        request.organization = self.org
        ok, key = publish_system_notification(request=request, capabilities=CAPS)
        self.assertTrue(ok, key)
        self.assertEqual(key, PUBLISH_NOTIFICATION_SENT)
        self.assertEqual(InAppNotification.objects.filter(recipient=self.dual, title="Iclas").count(), 1)
        self.assertTrue(InAppNotification.objects.filter(recipient=self.users["teacher"], title="Iclas").exists())
        self.assertTrue(InAppNotification.objects.filter(recipient=self.users["dean"], title="Iclas").exists())
        self.assertFalse(InAppNotification.objects.filter(recipient=self.users["student"], title="Iclas").exists())


class AudienceRenderTest(_AudienceBase):
    def test_section_renders_audience_on_top_without_preselecting_it(self):
        from django.urls import reverse

        role = self.roles["teaching_office_head"]
        role.permissions = [*role.permissions, "notification.publish"]
        role.save(update_fields=["permissions"])
        url = reverse("accounts:profile") + "?section=publish-notification"
        response = self._client("teaching_office_head").get(url)
        self.assertEqual(response.status_code, 200)
        self.assertIn("publish-notification", response.context["allowed_sections"])
        html = response.content.decode()
        self.assertIn('data-pn-cat="audience"', html)
        self.assertLess(html.index('data-pn-cat="audience"'), html.index('data-pn-cat="roles"'))
        self.assertIn(f'value="role_staff_{self.org.id}"', html)
        audience_inputs = html[html.index('data-pn-cat="audience"') : html.index('data-pn-cat="roles"')]
        self.assertNotIn("checked", audience_inputs)
