"""«IP blokları» — filtrlər, «Riskli hesablar», bir nəfərə xəbərdarlıq (sahib 2026-12-22).

* filtrlər: mətn (IP / ad / istifadəçi adı), akademik qrup, dövr (24 saat / 7 gün / 30 gün), növ (əl ilə /
  avtomatik), «yalnız xəbərdarlıq göndərilənlər»;
* «Riskli hesablar»: hesab üzrə avtomatik blok cəmi + ünvanlar; ortaq ünvan və universitet şəbəkəsi sayılmır;
* giriş: superadmin və RİM rəhbəri; RİM rəhbəri başqa təşkilatın hesabını görmür; adi istifadəçi — 403;
* səhifələmə: server tərəfi, 20 sətir.
"""

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import Client, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.tests.test_publish_notification_scopes import _ScopesBase
from apps.audit.models import AuditLog
from apps.monitoring.ip_block_models import IpBlockRule
from apps.monitoring.models import SecurityEvent
from apps.monitoring.shield import manual
from apps.monitoring.shield.repeat_block import WARNING_RESOURCE
from apps.notifications.models import InAppNotification
from apps.organizations.models import Membership, Organization, Role
from core.constants import AuditAction

User = get_user_model()
LOCMEM_CACHE = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
STUDENT_IP = "185.200.1.10"
STUDENT_IP_2 = "185.200.1.11"
TEACHER_IP = "185.200.2.20"
SHARED_IP = "185.200.3.30"
CAMPUS_IP = "193.50.0.10"
ANON_IP = "185.200.4.40"


@override_settings(CACHES=LOCMEM_CACHE, ATTACK_SHIELD_ENABLED=True, INTERNAL_NETWORKS=["193.50.0.0/24"])
class IpBlockFilterTests(_ScopesBase):
    def setUp(self):
        super().setUp()
        cache.clear()
        manual.invalidate()
        self.student = self.users["student"]
        self.student.first_name, self.student.last_name = "Nicat", "Babayev"
        self.student.save(update_fields=["first_name", "last_name"])
        self.teacher = self.users["teacher"]
        self.admin = User.objects.create_superuser("ipf_admin", "ipf_admin@test.az", "Pass123!x")
        self.client = Client(REMOTE_ADDR="185.1.1.1")
        self.client.force_login(self.admin)

    # ── köməkçilər ────────────────────────────────────────────────────────────────────────────────────
    def _login(self, user, ip):
        AuditLog.objects.create(user=user, action=AuditAction.LOGIN, ip_address=ip)

    def _block(self, ip, *, count=1, days_ago=0, message="skan"):
        event = SecurityEvent.objects.create(
            event_type="ip_blocked", severity="high", ip_address=ip, message=message, count=count
        )
        if days_ago:
            SecurityEvent.objects.filter(pk=event.pk).update(last_seen_at=timezone.now() - timedelta(days=days_ago))
        return event

    def _search(self, client=None, **params):
        response = (client or self.client).get(reverse("monitoring:ip_block_search"), params)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["data"]

    def _ips(self, data):
        return [row["ip"] for row in data["blocks"]["items"]]

    def _standard(self):
        self._login(self.student, STUDENT_IP)
        self._login(self.student, STUDENT_IP_2)
        self._login(self.teacher, TEACHER_IP)
        self._login(self.student, SHARED_IP)
        self._login(self.teacher, SHARED_IP)
        self._login(self.student, CAMPUS_IP)
        self._block(STUDENT_IP, count=3)
        self._block(STUDENT_IP_2, count=2)
        self._block(TEACHER_IP, count=1)
        self._block(SHARED_IP, count=9)
        self._block(CAMPUS_IP, count=9)
        self._block(ANON_IP, count=4)

    # ── filtrlər ──────────────────────────────────────────────────────────────────────────────────────
    def test_rows_are_linked_only_to_a_single_account(self):
        self._standard()
        rows = {row["ip"]: row for row in self._search()["blocks"]["items"]}
        self.assertEqual(rows[STUDENT_IP]["person"]["username"], self.student.username)
        self.assertEqual(rows[STUDENT_IP]["person"]["place"].split(" · ")[-1], self.group.name)
        self.assertEqual(rows[TEACHER_IP]["person"]["username"], self.teacher.username)
        for ip in (SHARED_IP, CAMPUS_IP, ANON_IP):
            self.assertIsNone(rows[ip]["person"], ip)
        self.assertTrue(rows[CAMPUS_IP]["internal"])

    def test_text_filter_by_ip_name_and_username(self):
        self._standard()
        self.assertEqual(self._ips(self._search(q="185.200.2")), [TEACHER_IP])
        # Dözümlü ad axtarışı: kiçik hərf, «i» ↔ «ı».
        self.assertEqual(sorted(self._ips(self._search(q="nıcat babayev"))), [STUDENT_IP, STUDENT_IP_2])
        self.assertEqual(self._ips(self._search(q=self.teacher.username)), [TEACHER_IP])
        self.assertEqual(self._ips(self._search(q="heç-kim-yoxdur")), [])

    def test_group_filter_uses_linked_student_group(self):
        self._standard()
        data = self._search(group=str(self.group.pk))
        self.assertEqual(sorted(self._ips(data)), [STUDENT_IP, STUDENT_IP_2])
        self.assertEqual([row["username"] for row in data["risky"]["items"]], [self.student.username])
        self.assertEqual(self._ips(self._search(group="yanlış")), [])

    def test_period_filter(self):
        self._login(self.student, STUDENT_IP)
        self._block(STUDENT_IP, days_ago=3)
        self._block(TEACHER_IP, days_ago=20)
        self.assertEqual(self._ips(self._search(period="24h")), [])
        self.assertEqual(self._ips(self._search(period="7d")), [STUDENT_IP])
        self.assertEqual(self._ips(self._search(period="30d")), [STUDENT_IP, TEACHER_IP])
        self.assertEqual(self._ips(self._search(period="yanlış")), [STUDENT_IP])  # defolt — 7 gün

    def test_login_link_window_is_never_shorter_than_warning_window(self):
        from apps.monitoring.ip_block_search import Filters, _link_since

        now = timezone.now()
        since = Filters(period="24h").since(now)
        self.assertEqual(_link_since(since, now), now - timedelta(days=7))
        since = Filters(period="30d").since(now)
        self.assertEqual(_link_since(since, now), since)

    def test_kind_filter_and_manual_rows(self):
        self._standard()
        rule = IpBlockRule.objects.create(network=TEACHER_IP, reason="əl ilə skan", created_by=self.admin)
        IpBlockRule.objects.create(network="203.0.113.0/24", reason="şəbəkə", created_by=self.admin)
        manual_rows = self._search(kind="manual")["blocks"]["items"]
        self.assertEqual({row["kind"] for row in manual_rows}, {"manual"})
        by_ip = {row["ip"]: row for row in manual_rows}
        self.assertEqual(by_ip[TEACHER_IP]["id"], rule.pk)
        self.assertTrue(by_ip[TEACHER_IP]["active"])
        self.assertEqual(by_ip[TEACHER_IP]["person"]["username"], self.teacher.username)
        self.assertIsNone(by_ip["203.0.113.0/24"]["person"])
        self.assertEqual({row["kind"] for row in self._search(kind="auto")["blocks"]["items"]}, {"auto"})
        self.assertEqual(len(self._search(kind="all")["blocks"]["items"]), 8)

    def test_old_revoked_manual_rule_falls_out_of_period(self):
        rule = IpBlockRule.objects.create(network=TEACHER_IP, reason="köhnə", created_by=self.admin)
        old = timezone.now() - timedelta(days=20)
        IpBlockRule.objects.filter(pk=rule.pk).update(created_at=old, revoked_at=old)
        self.assertEqual(self._ips(self._search(kind="manual")), [])
        self.assertEqual(self._ips(self._search(kind="manual", period="30d")), [TEACHER_IP])

    def test_warned_filter(self):
        self._standard()
        AuditLog.objects.create(
            action=AuditAction.CREATE, resource_type=WARNING_RESOURCE, resource_id=str(self.student.pk)
        )
        data = self._search(warned="1")
        self.assertEqual(sorted(self._ips(data)), [STUDENT_IP, STUDENT_IP_2])
        self.assertTrue(data["blocks"]["items"][0]["person"]["warned"]["auto"])
        self.assertEqual([row["username"] for row in data["risky"]["items"]], [self.student.username])

    # ── «Riskli hesablar» ────────────────────────────────────────────────────────────────────────────
    def test_risky_accounts_aggregate_and_exclude_shared_and_internal(self):
        self._standard()
        risky = self._search()["risky"]
        self.assertEqual([row["username"] for row in risky["items"]], [self.student.username, self.teacher.username])
        top = risky["items"][0]
        self.assertEqual(top["blocks"], 5)  # 3 + 2; ortaq (9) və universitet (9) ünvanları sayılmır
        self.assertEqual(top["ips"], [STUDENT_IP, STUDENT_IP_2])
        self.assertEqual(top["ip_count"], 2)
        self.assertEqual(top["status"], "active")
        self.assertIsNone(top["warned"])
        self.assertIn("Nicat Babayev", top["warning_text"])
        self.assertTrue(risky["warning_title"])

    def test_risky_status_blocked_account(self):
        self._standard()
        self.teacher.is_active = False
        self.teacher.save(update_fields=["is_active"])
        rows = {row["username"]: row for row in self._search()["risky"]["items"]}
        self.assertEqual(rows[self.teacher.username]["status"], "blocked")

    # ── səhifələmə ───────────────────────────────────────────────────────────────────────────────────
    def test_pagination(self):
        for index in range(25):
            self._block(f"185.201.0.{index + 1}")
        first = self._search()["blocks"]
        self.assertEqual((first["page"], first["pages"], first["total"], len(first["items"])), (1, 2, 25, 20))
        second = self._search(page="2")["blocks"]
        self.assertEqual((second["page"], len(second["items"]), second["first"], second["last"]), (2, 5, 21, 25))
        self.assertFalse(set(row["ip"] for row in first["items"]) & set(row["ip"] for row in second["items"]))
        self.assertEqual(self._search(page="99")["blocks"]["page"], 2)

    def test_risky_pagination(self):
        for index in range(23):
            user = User.objects.create_user(f"ipf_u{index}", f"ipf_u{index}@test.az", "Pass123!x")
            ip = f"185.202.0.{index + 1}"
            self._login(user, ip)
            self._block(ip, count=index + 1)
        risky = self._search(risky_page="2")["risky"]
        self.assertEqual((risky["page"], risky["pages"], risky["total"], len(risky["items"])), (2, 2, 23, 3))
        self.assertEqual([row["blocks"] for row in risky["items"]], [3, 2, 1])

    # ── giriş ────────────────────────────────────────────────────────────────────────────────────────
    def test_plain_user_is_refused(self):
        client = Client()
        client.force_login(self.users["teacher"])
        self.assertEqual(client.get(reverse("monitoring:ip_block_search")).status_code, 403)
        self.assertEqual(client.get(reverse("monitoring:ip_block_groups"), {"q": "KE"}).status_code, 403)
        response = client.post(
            reverse("monitoring:ip_block_warn"), {"user": self.student.pk, "title": "x", "message": "y"}
        )
        self.assertEqual(response.status_code, 403)
        self.assertFalse(InAppNotification.objects.filter(recipient=self.student).exists())

    def _rim_head(self, organization):
        role, _ = Role.objects.get_or_create(
            organization=organization, name="ikt_rehber", defaults={"display_name": "RİM rəhbəri", "level": 90}
        )
        user = User.objects.create_user(f"ipf_rim_{organization.slug}", f"rim_{organization.slug}@test.az", "Pass1!x")
        Membership.objects.create(user=user, organization=organization, role=role, is_active=True, is_primary=True)
        client = Client(REMOTE_ADDR="185.1.1.1")
        client.force_login(user)
        session = client.session
        session["active_organization"] = organization.slug
        session.save()
        return client

    def test_rim_head_sees_only_own_organization_people(self):
        self._standard()
        outsider = User.objects.create_user("ipf_outsider", "ipf_outsider@test.az", "Pass123!x")
        self._login(outsider, ANON_IP)
        rows = {row["ip"]: row for row in self._search(self._rim_head(self.org))["blocks"]["items"]}
        self.assertEqual(rows[STUDENT_IP]["person"]["username"], self.student.username)
        self.assertIsNone(rows[ANON_IP]["person"])  # başqa təşkilatın / təşkilatsız hesabı — adsız
        other = Organization.objects.create(name="IPF other", slug="ipf-other", org_type="university", owner=self.admin)
        data = self._search(self._rim_head(other))
        self.assertTrue(all(row["person"] is None for row in data["blocks"]["items"]))
        self.assertEqual(data["risky"]["items"], [])

    def test_groups_lookup(self):
        response = self.client.get(reverse("monitoring:ip_block_groups"), {"q": "ke-24"})
        self.assertEqual(response.status_code, 200)
        self.assertIn({"id": str(self.group.pk), "text": self.group.name}, response.json()["results"])

    # ── «Xəbərdarlıq göndər» ─────────────────────────────────────────────────────────────────────────
    def test_warn_sends_single_person_warning_and_marks_row(self):
        self._standard()
        data = self._search()
        self.assertTrue(data["actions"]["can_warn"])
        url = reverse("monitoring:ip_block_warn")
        self.assertEqual(self.client.post(url, {"user": self.student.pk, "title": "X", "message": ""}).status_code, 400)
        response = self.client.post(url, {"user": self.student.pk, "title": "Xəbərdarlıq", "message": "Mətn"})
        self.assertEqual(response.status_code, 200, response.content)
        notification = InAppNotification.objects.get(recipient=self.student)
        self.assertEqual(notification.metadata["severity"], "warning")
        self.assertEqual(notification.metadata["sender_label"], self.admin.get_username())
        audit = AuditLog.objects.get(resource_type="InAppNotification", resource_id=str(self.student.pk))
        self.assertEqual(audit.user, self.admin)
        self.assertTrue(audit.new_values["warning"])
        top = self._search()["risky"]["items"][0]
        self.assertFalse(top["warned"]["auto"])
        self.assertEqual(sorted(self._ips(self._search(warned="1"))), [STUDENT_IP, STUDENT_IP_2])

    def test_page_renders_filters_with_select_component(self):
        html = self.client.get(reverse("accounts:profile") + "?section=ip-blocks").content.decode()
        self.assertIn('id="ipb-filters"', html)
        self.assertIn('id="ipb-group"', html)
        self.assertIn("bootstrap-single-select__native", html)
        self.assertIn("ip_blocks_filters.js", html)
        self.assertIn('id="ipb-warn"', html)
