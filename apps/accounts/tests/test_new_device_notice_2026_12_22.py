"""Sahib 2026-12-22: «Hesabınıza yeni cihazdan giriş edildi» — sistem bildirişi (yalnız sistem daxilində).

Qaydalar: funksiyadan sonrakı ilk giriş «baza»dır (bildiriş yoxdur); tanış cihaz (kuki) — bildiriş yoxdur; yeni cihaz —
bildiriş (tarix, brauzer + ƏS, «kənar şəbəkə», maskalı IP, parolu dəyiş linki); kuki silinsə də eyni brauzer + şəbəkə
tanışdır; əvvəlki bildirişdən 1 dəqiqə keçməyibsə bildiriş yoxdur; view-as başlanğıcı giriş deyil; tələbə / heyət açarı
söndürüləndə bildiriş yoxdur; 180 gün görünməyən cihaz silinir.
"""

from __future__ import annotations

from datetime import timedelta

from django.contrib.auth import SESSION_KEY, get_user_model
from django.core.cache import cache
from django.test import Client, SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts import new_device_notice as notice
from apps.accounts.models import KnownLoginDevice, RuntimeSetting
from apps.accounts.services.view_as import VIEW_AS_SESSION_KEY
from apps.notifications.models import InAppNotification
from apps.organizations.models import Membership, Organization, Role
from core import runtime_settings as rs
from core import runtime_settings_login_guard as guard
from core.constants import OrganizationType, RoleScopeType
from core.rls import bypass_rls

User = get_user_model()

PASSWORD = "Device-Notice-2026!"
LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "new-device"}}
CHROME_WIN = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)
FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0"
EXT = "37.61.120.15"
EXT_OTHER = "94.20.5.6"
INT = "10.0.2.50"


class HelpersTest(SimpleTestCase):
    def test_masked_ip_and_prefix(self):
        self.assertEqual(notice.masked_ip("37.61.120.15"), "37.61.x.x")
        self.assertEqual(notice.masked_ip("2a02:4780:0:1::5"), "2a02:4780:…")
        self.assertEqual(notice.masked_ip("not-an-ip"), "")
        self.assertEqual(notice.network_prefix("37.61.120.15"), "37.61.0.0/16")
        self.assertEqual(notice.network_prefix("2a02:4780:0:1::5"), "2a02:4780::/48")

    def test_device_label_and_fingerprint(self):
        self.assertEqual(notice.device_label(CHROME_WIN), "Chrome · Windows")
        self.assertEqual(notice.device_label(FIREFOX_LINUX), "Firefox · Linux")
        self.assertEqual(notice.fingerprint(CHROME_WIN, EXT), notice.fingerprint(CHROME_WIN, "37.61.9.9"))
        self.assertNotEqual(notice.fingerprint(CHROME_WIN, EXT), notice.fingerprint(CHROME_WIN, EXT_OTHER))
        self.assertNotEqual(notice.fingerprint(CHROME_WIN, EXT), notice.fingerprint(FIREFOX_LINUX, EXT))


@override_settings(CACHES=LOCMEM, INTERNAL_NETWORKS=["10.0.0.0/8", "127.0.0.0/8"])
class NewDeviceNoticeTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user("nd_owner", "nd_owner@qku.edu.az", PASSWORD)
        cls.org = Organization.objects.create(
            name="ND Univ", slug="nd-univ", org_type=OrganizationType.UNIVERSITY, owner=cls.owner, status="active"
        )
        cls.teacher = cls._member("nd_teacher", "teacher", 50)
        cls.student = cls._member("nd_student", "student", 10)

    @classmethod
    def _member(cls, username, role_name, level):
        role, _ = Role.objects.update_or_create(
            organization=cls.org,
            name=role_name,
            defaults={"display_name": role_name, "level": level, "scope_type": RoleScopeType.ORGANIZATION},
        )
        user = User.objects.create_user(username, f"{username}@qku.edu.az", PASSWORD)
        Membership.objects.create(user=user, organization=cls.org, role=role, is_primary=True, is_active=True)
        return user

    def setUp(self):
        cache.clear()
        rs.invalidate()

    def tearDown(self):
        rs.invalidate()

    # ── köməkçilər ─────────────────────────────────────────────────────────

    def _login(self, user, *, client=None, ip=EXT, agent=CHROME_WIN, portal="accounts:staff_login"):
        client = client or Client()
        response = client.post(
            reverse(portal),
            {"username": user.username, "password": PASSWORD},
            REMOTE_ADDR=ip,
            HTTP_USER_AGENT=agent,
        )
        self.assertEqual(response.status_code, 302, getattr(response, "context", None) and response.context["form"])
        self.assertEqual(str(client.session[SESSION_KEY]), str(user.pk))
        return client

    def _relogin(self, client, user, **kwargs):
        client.post(reverse("accounts:logout"))
        return self._login(user, client=client, **kwargs)

    def _notices(self, user):
        with bypass_rls():
            return list(
                InAppNotification.objects.filter(recipient=user, metadata__kind="new_device_login").order_by("id")
            )

    def _devices(self, user):
        with bypass_rls():
            return KnownLoginDevice.objects.filter(user=user)

    def _age_notices(self, user, minutes=5):
        with bypass_rls():
            self._devices(user).filter(notified_at__isnull=False).update(
                notified_at=timezone.now() - timedelta(minutes=minutes)
            )

    def _set(self, key, value):
        with bypass_rls():
            RuntimeSetting.objects.update_or_create(key=key, defaults={"value": value})
        rs.invalidate()

    # ── qaydalar ───────────────────────────────────────────────────────────

    def test_first_login_is_baseline_without_notice(self):
        self._login(self.teacher)
        self.assertEqual(self._devices(self.teacher).count(), 1)
        device = self._devices(self.teacher).get()
        self.assertEqual(device.label, "Chrome · Windows")
        self.assertIsNone(device.notified_at)
        self.assertEqual(len(device.device_hash), 64, "kuki dəyəri yox, heşi saxlanır")
        self.assertEqual(self._notices(self.teacher), [])

    def test_same_device_again_no_notice(self):
        client = self._login(self.teacher)
        self._relogin(client, self.teacher)
        self._relogin(client, self.teacher, ip=EXT_OTHER)  # eyni kuki, başqa şəbəkə — yenə tanış cihaz
        self.assertEqual(self._devices(self.teacher).count(), 1)
        self.assertEqual(self._notices(self.teacher), [])

    def test_new_device_gets_notice_with_details(self):
        self._login(self.teacher)  # baza
        self._login(self.teacher, ip=EXT_OTHER, agent=FIREFOX_LINUX)  # yeni brauzer (kukisiz), yeni şəbəkə
        notices = self._notices(self.teacher)
        self.assertEqual(len(notices), 1)
        item = notices[0]
        self.assertEqual(item.title, "Hesabınıza yeni cihazdan giriş edildi")
        self.assertIn("Firefox · Linux", item.message)
        self.assertIn("kənar şəbəkə", item.message)
        self.assertIn("94.20.x.x", item.message)
        self.assertNotIn(EXT_OTHER, item.message, "tam IP göstərilmir")
        self.assertIn("Rəqəmsal İnkişaf Mərkəzinə müraciət edin", item.message)
        self.assertTrue(item.link.endswith("?section=change-password"), item.link)
        self.assertEqual(self._devices(self.teacher).count(), 2)

    def test_internal_network_is_named(self):
        self._login(self.teacher)
        self._login(self.teacher, ip=INT, agent=FIREFOX_LINUX)
        self.assertIn("universitet şəbəkəsi", self._notices(self.teacher)[0].message)

    def test_cleared_cookie_same_browser_and_network_is_known(self):
        self._login(self.teacher)
        self._login(self.teacher, ip="37.61.7.7")  # yeni kuki, amma eyni brauzer + ƏS + şəbəkə
        self.assertEqual(self._notices(self.teacher), [])
        self.assertEqual(self._devices(self.teacher).count(), 2, "yeni kuki səssizcə yadda saxlanır")

    def test_no_second_notice_within_one_minute(self):
        self._login(self.teacher)
        self._login(self.teacher, ip=EXT_OTHER, agent=FIREFOX_LINUX)
        self._login(self.teacher, ip="5.191.1.1", agent=FIREFOX_LINUX)
        self.assertEqual(len(self._notices(self.teacher)), 1)
        self._age_notices(self.teacher)
        self._login(self.teacher, ip="185.1.1.1", agent=FIREFOX_LINUX)
        self.assertEqual(len(self._notices(self.teacher)), 2)

    def test_view_as_start_sends_no_notice(self):
        superadmin = User.objects.create_superuser("nd_root", "nd_root@qku.edu.az", PASSWORD)
        self._login(self.teacher)
        client = Client()
        client.force_login(superadmin)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        client.post(
            reverse("accounts:view_as_start"), {"user_id": self.teacher.pk, "org": self.org.pk}, REMOTE_ADDR=INT
        )
        self.assertIn(VIEW_AS_SESSION_KEY, client.session, "view-as başladı")
        client.get(reverse("accounts:profile"), REMOTE_ADDR=INT, HTTP_USER_AGENT=FIREFOX_LINUX)
        self.assertEqual(self._notices(self.teacher), [])
        self.assertEqual(self._devices(self.teacher).count(), 1)

    def test_view_as_request_is_skipped(self):
        request = type("R", (), {"is_view_as": True, "META": {}})()
        self.assertEqual(notice.on_login(request, self.teacher, device_id="a" * 48), notice.OUTCOME_SKIPPED)

    @override_settings(RUNTIME_SETTINGS_ENABLED=True)
    def test_switch_off_for_students_only(self):
        self._set(guard.KEY_NOTICE_STUDENTS, False)
        self._login(self.student, portal="accounts:student_login")
        self._login(self.student, portal="accounts:student_login", ip=EXT_OTHER, agent=FIREFOX_LINUX)
        self.assertEqual(self._notices(self.student), [])
        self.assertEqual(self._devices(self.student).count(), 2, "söndürüləndə də cihaz yadda saxlanır")
        self._login(self.teacher)
        self._login(self.teacher, ip=EXT_OTHER, agent=FIREFOX_LINUX)
        self.assertEqual(len(self._notices(self.teacher)), 1, "heyət açarı açıqdır")

    @override_settings(RUNTIME_SETTINGS_ENABLED=True)
    def test_switch_off_for_staff(self):
        self._set(guard.KEY_NOTICE_STAFF, False)
        self._login(self.teacher)
        self._login(self.teacher, ip=EXT_OTHER, agent=FIREFOX_LINUX)
        self.assertEqual(self._notices(self.teacher), [])
        self._login(self.student, portal="accounts:student_login")
        self._login(self.student, portal="accounts:student_login", ip=EXT_OTHER, agent=FIREFOX_LINUX)
        self.assertEqual(len(self._notices(self.student)), 1)

    def test_failed_login_records_nothing(self):
        Client().post(
            reverse("accounts:staff_login"), {"username": self.teacher.username, "password": "wrong"}, REMOTE_ADDR=EXT
        )
        self.assertEqual(self._devices(self.teacher).count(), 0)

    def test_retention_forgets_old_devices(self):
        self._login(self.teacher)
        self._login(self.teacher, ip=EXT_OTHER, agent=FIREFOX_LINUX)
        with bypass_rls():
            old = self._devices(self.teacher).order_by("id").first()
            KnownLoginDevice.objects.filter(pk=old.pk).update(last_seen_at=timezone.now() - timedelta(days=181))
            deleted = notice.purge_stale_devices()
        self.assertEqual(deleted, 1)
        self.assertEqual(self._devices(self.teacher).count(), 1)

    def test_device_cap_trims_oldest(self):
        self._login(self.teacher)
        with bypass_rls():
            base = self._devices(self.teacher).get()
            KnownLoginDevice.objects.bulk_create(
                [
                    KnownLoginDevice(
                        user=self.teacher,
                        device_hash=f"{index:064x}",
                        fingerprint=f"fp{index}",
                        last_seen_at=timezone.now() - timedelta(days=1, minutes=index),
                    )
                    for index in range(notice.MAX_DEVICES - 1)
                ]
            )
            KnownLoginDevice.objects.filter(pk=base.pk).update(last_seen_at=timezone.now() - timedelta(days=30))
        self._login(self.teacher, ip=EXT_OTHER, agent=FIREFOX_LINUX)
        self.assertEqual(self._devices(self.teacher).count(), notice.MAX_DEVICES)
        self.assertFalse(self._devices(self.teacher).filter(pk=base.pk).exists())
