"""«Bildiriş göndər» → «Bir nəfərə» (sahib 2026-12-22: «tək tələbəyə xəbərdarlıq bildirişi göndərə bilmirəm»).

* şəxs axtarışı dözümlüdür və yalnız aktorun bildiriş göndərə bildiyi şəxsləri qaytarır (dekan — öz alt-ağacı);
* göndəriş yalnız seçilmiş şəxsə çatır, «Xəbərdarlıq» işarəsi və göndərən metadata-ya düşür, audit sətri yazılır;
* əhatədən kənar şəxs / seçilməmiş şəxs rədd edilir; endpoint bölmə icazəsi olmayana 404;
* bildiriş siyahısında xəbərdarlıq ikonu.
"""

from types import SimpleNamespace

from django.test import RequestFactory
from django.urls import reverse
from django.utils import timezone

from apps.accounts.services.notification_person import allowed_people, resolve_person, search_people
from apps.accounts.services.profile_actions import (
    PUBLISH_NOTIFICATION_NEED_PERSON,
    PUBLISH_NOTIFICATION_PERSON_DENIED,
    PUBLISH_NOTIFICATION_SENT,
    publish_system_notification,
)
from apps.accounts.views.profile._sections.notifications_ui import WARNING_UI, decorate
from apps.audit.models import AuditLog
from apps.notifications.models import InAppNotification

from .test_publish_notification_scopes import CAPS, _ScopesBase


class _PersonBase(_ScopesBase):
    def setUp(self):
        super().setUp()
        student = self.users["student"]
        student.first_name, student.last_name = "Nicat", "Babayev"
        student.save(update_fields=["first_name", "last_name"])

    def _publish(self, actor, data):
        payload = {"profile_form": "publish-notification", "notif_title": "Xəbərdarlıq", "notif_message": "Mətn"}
        payload.update(data)
        request = RequestFactory().post("/accounts/profile/", payload)
        request.user = self.users[actor]
        request.organization = self.org
        request.META["REMOTE_ADDR"] = "185.10.10.10"
        return publish_system_notification(request=request, capabilities=CAPS)


class PersonScopeTest(_PersonBase):
    def test_tolerant_search_finds_student_for_org_wide_actor(self):
        actor = self.users["teaching_office_head"]
        for query in ("nicat babayev", "Babayev Nicat", "nıcat", "BABAYEV"):
            with self.subTest(query=query):
                ids = [row["id"] for row in search_people(actor, CAPS, self.org, query)]
                self.assertEqual(ids, [str(self.users["student"].pk)])
        row = search_people(actor, CAPS, self.org, "babayev")[0]
        self.assertIn("Nicat Babayev", row["text"])
        self.assertEqual(search_people(actor, CAPS, self.org, ""), [])

    def test_dean_reaches_own_subtree_only(self):
        dean = self.users["dean"]
        people = set(allowed_people(dean, CAPS, self.org).values_list("pk", flat=True))
        self.assertIn(self.users["student"].pk, people)
        self.assertIn(self.users["teacher"].pk, people)
        self.assertNotIn(self.users["teaching_office_head"].pk, people)
        self.assertIsNone(resolve_person(dean, CAPS, self.org, self.users["teaching_office_head"].pk))

    def test_plain_teacher_and_missing_org_reach_nobody(self):
        self.assertIsNone(resolve_person(self.users["teacher"], CAPS, self.org, self.users["student"].pk))
        self.assertFalse(allowed_people(self.users["teaching_office_head"], CAPS, None).exists())
        self.assertIsNone(resolve_person(self.users["teaching_office_head"], CAPS, self.org, "abc"))


class PersonSendTest(_PersonBase):
    def test_only_the_chosen_person_receives_a_warning_and_send_is_audited(self):
        before = InAppNotification.objects.count()
        student = self.users["student"]
        ok, key = self._publish(
            "teaching_office_head",
            {
                "notif_mode": "person",
                "notif_person": str(student.pk),
                "notif_warning": "1",
                # Qrup hədəfi göndərilsə də «Bir nəfərə» rejimində nəzərə alınmır.
                "notif_targets": [f"unit_{self.faculty.id}"],
            },
        )
        self.assertTrue(ok, key)
        self.assertEqual(key, PUBLISH_NOTIFICATION_SENT)
        self.assertEqual(InAppNotification.objects.count(), before + 1)
        notification = InAppNotification.objects.get(title="Xəbərdarlıq")
        self.assertEqual(notification.recipient_id, student.pk)
        self.assertEqual(notification.metadata.get("severity"), "warning")
        self.assertTrue(notification.metadata.get("sender_label"))
        self.assertFalse(
            InAppNotification.objects.filter(recipient=self.users["teacher"], title="Xəbərdarlıq").exists()
        )

        audit = AuditLog.objects.get(resource_type="InAppNotification", resource_id=str(student.pk))
        self.assertEqual(audit.user_id, self.users["teaching_office_head"].pk)
        self.assertEqual(audit.new_values["mode"], "person")
        self.assertTrue(audit.new_values["warning"])
        self.assertEqual(audit.new_values["recipients"], 1)

    def test_out_of_scope_or_missing_person_is_refused(self):
        ok, key = self._publish(
            "dean", {"notif_mode": "person", "notif_person": str(self.users["teaching_office_head"].pk)}
        )
        self.assertEqual((ok, key), (False, PUBLISH_NOTIFICATION_PERSON_DENIED))
        ok, key = self._publish("teaching_office_head", {"notif_mode": "person"})
        self.assertEqual((ok, key), (False, PUBLISH_NOTIFICATION_NEED_PERSON))
        self.assertFalse(InAppNotification.objects.filter(title="Xəbərdarlıq").exists())
        self.assertFalse(AuditLog.objects.filter(resource_type="InAppNotification").exists())

    def test_group_send_is_audited_too(self):
        ok, _key = self._publish("teaching_office_head", {"notif_targets": [f"unit_{self.chair.id}"]})
        self.assertTrue(ok)
        audit = AuditLog.objects.get(resource_type="InAppNotification")
        self.assertEqual(audit.new_values["mode"], "targets")
        self.assertEqual(audit.new_values["targets"], [f"unit_{self.chair.id}"])
        self.assertFalse(audit.new_values["warning"])


class PersonEndpointTest(_PersonBase):
    def _grant(self):
        role = self.roles["teaching_office_head"]
        role.permissions = [*role.permissions, "notification.publish"]
        role.save(update_fields=["permissions"])

    def test_search_endpoint_and_section_markup(self):
        self._grant()
        client = self._client("teaching_office_head")
        url = reverse("accounts:publish_notification_person_search")
        response = client.get(url, {"q": "babayev"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.json()["results"]], [str(self.users["student"].pk)])
        html = client.get(reverse("accounts:profile") + "?section=publish-notification").content.decode()
        self.assertIn(f'data-live-search-url="{url}"', html)
        self.assertIn('name="notif_mode" value="person"', html)
        self.assertIn('name="notif_warning"', html)
        self.assertIn("publish_notification_person.js", html)

    def test_search_endpoint_hidden_without_section(self):
        response = self._client("student").get(reverse("accounts:publish_notification_person_search"), {"q": "a"})
        self.assertEqual(response.status_code, 404)


class WarningRowUiTest(_PersonBase):
    def test_warning_notification_gets_warning_icon(self):
        rows = decorate(
            [
                SimpleNamespace(
                    notification_type="system",
                    metadata={"severity": "warning"},
                    created_at=timezone.now(),
                    title="X",
                    message="",
                ),
                SimpleNamespace(
                    notification_type="system", metadata={}, created_at=timezone.now(), title="Y", message=""
                ),
            ]
        )
        self.assertEqual((rows[0].ui_icon, rows[0].ui_tone), WARNING_UI)
        self.assertNotEqual(rows[1].ui_icon, WARNING_UI[0])
