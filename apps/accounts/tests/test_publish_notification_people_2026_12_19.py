"""«Bildiriş göndər»: neçə nəfərə gedəcək (sahib 2026-12-19: «burada da neçə nəfərə bildiriş gedəcəyini göstər»).

* say göndərişlə EYNİ həll yolundandır: bir neçə hədəfə düşən adam bir dəfə sayılır, icazəsiz hədəf 0;
* endpoint bölmə icazəsi olmayana 404, ekranda URL və mətn şablonu var.
"""

from django.test import RequestFactory
from django.urls import reverse

from apps.accounts.services.profile_actions import count_notification_recipients, resolve_notification_recipients

from .test_publish_notification_audience import _AudienceBase
from .test_publish_notification_scopes import CAPS


class RecipientCountTest(_AudienceBase):
    def _count(self, targets, actor="teaching_office_head"):
        request = RequestFactory().get("/")
        request.user = self.users[actor]
        request.organization = self.org
        return count_notification_recipients(request, CAPS, targets)

    def test_union_counts_each_person_once(self):
        teachers, staff = f"role_teachers_{self.org.id}", f"role_staff_{self.org.id}"
        expected = set()
        for target in (teachers, staff):
            expected |= set(
                resolve_notification_recipients(
                    self.users["teaching_office_head"], CAPS, target, organization=self.org
                ).values_list("pk", flat=True)
            )
        self.assertIn(self.dual.pk, expected)
        self.assertEqual(self._count([teachers, staff]), len(expected))
        self.assertEqual(self._count([teachers, teachers]), self._count([teachers]))

    def test_forbidden_or_empty_targets_count_zero(self):
        self.assertEqual(self._count([]), 0)
        self.assertEqual(self._count([f"role_staff_{self.org.id}"], actor="dean"), 0)
        self.assertEqual(self._count(["unit_not-a-uuid", "all"]), 0)


class RecipientCountEndpointTest(_AudienceBase):
    def _grant(self):
        role = self.roles["teaching_office_head"]
        role.permissions = [*role.permissions, "notification.publish"]
        role.save(update_fields=["permissions"])

    def test_endpoint_returns_count_and_section_carries_url(self):
        self._grant()
        client = self._client("teaching_office_head")
        url = reverse("accounts:publish_notification_recipient_count")
        response = client.get(url, {"t": [f"role_teachers_{self.org.id}", f"role_staff_{self.org.id}"]})
        self.assertEqual(response.status_code, 200)
        self.assertGreaterEqual(response.json()["count"], 3)
        html = client.get(reverse("accounts:profile") + "?section=publish-notification").content.decode()
        self.assertIn(f'data-people-url="{url}"', html)
        self.assertIn("data-i18n-people=", html)
        self.assertIn("publish_notification_people.js", html)

    def test_endpoint_hidden_without_section(self):
        response = self._client("student").get(reverse("accounts:publish_notification_recipient_count"), {"t": "all"})
        self.assertEqual(response.status_code, 404)
