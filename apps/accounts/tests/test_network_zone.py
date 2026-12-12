"""Şəbəkə zonası qapısı (sahib 2026-09-21): tələbə kənardan ✓, müəllim kənardan ✓
amma /jurnal/ ✗, inzibati kənardan ✗ (çıxış açıq), daxildən hamı ✓; başlığa yalnız
NETWORK_ZONE_TRUST_HEADER ilə inanılır; enforce söndürüləndə heç nə dəyişmir."""

from django.test import RequestFactory, override_settings
from django.urls import reverse

from apps.accounts.network_zone import account_kind, zone_for_ip

from .test_view_as import PASSWORD, User, ViewAsTestBase, _add_member, _make_role

ZONE = {"NETWORK_ZONE_ENFORCED": True, "INTERNAL_NETWORKS": ["10.0.0.0/8", "127.0.0.0/8"]}


class ZoneHelpersTest(ViewAsTestBase):
    @override_settings(**ZONE)
    def test_zone_for_ip_and_account_kind(self):
        self.assertEqual(zone_for_ip("10.0.2.120"), "internal")
        self.assertEqual(zone_for_ip("127.0.0.1"), "internal")
        self.assertEqual(zone_for_ip("85.132.1.1"), "external")
        self.assertEqual(zone_for_ip("zibil"), "external")
        rf = RequestFactory()

        def kind(user):
            request = rf.get("/")
            request.user = user
            request.organization = self.org
            request.org_memberships = list(user.memberships.filter(is_active=True).select_related("role"))
            return account_kind(request)

        self.assertEqual(kind(self.student), "student")
        self.assertEqual(kind(self.teacher), "teacher")
        self.assertEqual(kind(self.admin), "staff")
        self.assertEqual(kind(self.tutor), "staff")
        self.assertEqual(kind(self.superadmin), "staff")
        # müəllim + kafedra müdiri = inzibati (sərt qayda üstündür)
        chair = _make_role(self.org, "chair_head", 70)
        both = User.objects.create_user("both1", "both@example.com", PASSWORD)
        _add_member(both, self.org, self.teacher_role)
        from apps.organizations.models import Membership

        Membership.objects.create(user=both, organization=self.org, role=chair, is_active=True, is_primary=False)
        self.assertEqual(kind(both), "staff")


class ZoneMiddlewareTest(ViewAsTestBase):
    EXT = "85.132.1.1"
    INT = "10.0.2.50"

    def _get(self, user, path, ip):
        self._login(user)
        return self.client.get(path, REMOTE_ADDR=ip, HTTP_HOST="testserver")

    @override_settings(**ZONE)
    def test_student_and_teacher_work_from_outside_but_journal_is_internal(self):
        profile = reverse("accounts:profile")
        self.assertEqual(self._get(self.student, profile, self.EXT).status_code, 200)
        self.assertEqual(self._get(self.teacher, profile, self.EXT).status_code, 200)
        response = self._get(self.teacher, "/jurnal/", self.EXT)
        self.assertEqual(response.status_code, 403)
        self.assertTemplateUsed(response, "errors/network_zone.html")
        self.assertIn("Elektron jurnal yalnız universitet", response.content.decode())
        self.assertNotEqual(self._get(self.teacher, "/jurnal/", self.INT).status_code, 403)

    @override_settings(**ZONE)
    def test_own_schedule_calendar_transcript_stay_open_outside(self):
        for path in (
            "/jurnal/cedvel/",
            "/jurnal/transkript.pdf",
            # Sahib 2026-10-26: kabinetdəki «Sillabus (təsdiqlənmiş)» kənardan da açılır (view icazəni yoxlayır).
            "/jurnal/00000000-0000-0000-0000-000000000001/sillabus.pdf",
            "/jurnal/00000000-0000-0000-0000-000000000001/sillabus.json",
        ):
            response = self._get(self.student, path, self.EXT)
            self.assertNotEqual(response.status_code, 403, path)
        for path in (
            "/jurnal/cedvel/slot/00000000-0000-0000-0000-000000000001/sil/",
            "/jurnal/00000000-0000-0000-0000-000000000001/",
            "/jurnal/cedvel/../",
            "/jurnal/analitika/",
            # URL auditi A11 (2026-10-10): silinmiş yollar allow-list-dən də çıxdı.
            "/jurnal/teqvim/",
            "/jurnal/cedvel/export.ics",
            "/jurnal/00000000-0000-0000-0000-000000000001/sillabus.pdf/x",
            "/jurnal/00000000-0000-0000-0000-000000000001/export.xlsx",
        ):
            self.assertEqual(self._get(self.teacher, path, self.EXT).status_code, 403, path)

    @override_settings(**ZONE)
    def test_staff_signs_in_from_outside_but_journal_stays_internal(self):
        """Sahib 2026-09-29: defolt — inzibati hesab kənardan işləyir, /jurnal/ isə hər kəsə bağlıdır."""
        profile = reverse("accounts:profile")
        self.assertEqual(self._get(self.admin, profile, self.EXT).status_code, 200)
        self.assertEqual(self._get(self.admin, "/jurnal/", self.EXT).status_code, 403)
        self.assertEqual(self._get(self.teacher, "/jurnal/", self.EXT).status_code, 403)

    @override_settings(**ZONE, NETWORK_ZONE_STAFF_INTERNAL_ONLY=True)
    def test_staff_is_blocked_outside_except_logout_and_allowed_inside(self):
        profile = reverse("accounts:profile")
        response = self._get(self.admin, profile, self.EXT)
        self.assertEqual(response.status_code, 403)
        self.assertIn("yalnız universitet şəbəkəsindən", response.content.decode())
        self.assertEqual(self._get(self.admin, profile, self.INT).status_code, 200)
        self.assertNotEqual(self._get(self.admin, reverse("accounts:logout"), self.EXT).status_code, 403)
        response = self.client.get(profile, REMOTE_ADDR=self.EXT, HTTP_X_REQUESTED_WITH="XMLHttpRequest")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["reason"], "staff_internal_only")

    @override_settings(**ZONE, NETWORK_ZONE_TRUST_HEADER=False, NETWORK_ZONE_STAFF_INTERNAL_ONLY=True)
    def test_client_zone_header_is_ignored_unless_trusted(self):
        profile = reverse("accounts:profile")
        self._login(self.admin)
        response = self.client.get(profile, REMOTE_ADDR=self.EXT, HTTP_X_EMS_ZONE="internal")
        self.assertEqual(response.status_code, 403)
        with override_settings(NETWORK_ZONE_TRUST_HEADER=True):
            response = self.client.get(profile, REMOTE_ADDR=self.EXT, HTTP_X_EMS_ZONE="internal")
            self.assertEqual(response.status_code, 200)

    @override_settings(NETWORK_ZONE_ENFORCED=False, INTERNAL_NETWORKS=["10.0.0.0/8"])
    def test_disabled_gate_changes_nothing(self):
        self.assertEqual(self._get(self.admin, reverse("accounts:profile"), self.EXT).status_code, 200)
        self.assertNotEqual(self._get(self.teacher, "/jurnal/", self.EXT).status_code, 403)


class SuperadminInternalOnlyTest(ViewAsTestBase):
    """Sahib 2026-10-05: superadmin yalnız universitet şəbəkəsindən — inzibati qayda söndürülü olsa belə."""

    EXT = "85.132.1.1"
    INT = "10.0.2.50"

    @override_settings(**ZONE)
    def test_existing_superadmin_session_is_ended_outside_and_works_inside(self):
        profile = reverse("accounts:profile")
        self._login(self.superadmin)
        self.assertEqual(self.client.get(profile, REMOTE_ADDR=self.INT).status_code, 200)
        response = self.client.get(profile, REMOTE_ADDR=self.EXT)
        self.assertEqual(response.status_code, 403)
        self.assertTemplateUsed(response, "errors/network_zone.html")
        self.assertNotIn("_auth_user_id", self.client.session)
        # Daxili zona da artıq sessiyasızdır — yenidən giriş lazımdır.
        self.assertNotEqual(self.client.get(profile, REMOTE_ADDR=self.INT).status_code, 200)
        # Qeyri-superadmin inzibati hesab (defolt qayda) kənardan işləməyə davam edir.
        self._login(self.admin)
        self.assertEqual(self.client.get(profile, REMOTE_ADDR=self.EXT).status_code, 200)

    @override_settings(**ZONE)
    def test_superadmin_password_login_from_outside_leaves_no_session(self):
        response = self.client.post(
            reverse("accounts:staff_login"),
            {"username": self.superadmin.username, "password": PASSWORD},
            REMOTE_ADDR=self.EXT,
        )
        self.assertNotIn(response.status_code, (301, 302))
        self.assertNotIn("_auth_user_id", self.client.session)
        response = self.client.get(reverse("accounts:profile"), REMOTE_ADDR=self.EXT)
        self.assertNotEqual(response.status_code, 200)

    @override_settings(**ZONE)
    def test_logout_stays_open_and_xhr_gets_json(self):
        self._login(self.superadmin)
        response = self.client.get(
            reverse("accounts:profile"), REMOTE_ADDR=self.EXT, HTTP_X_REQUESTED_WITH="XMLHttpRequest"
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["reason"], "superadmin_internal_only")
        self._login(self.superadmin)
        self.assertNotEqual(self.client.get(reverse("accounts:logout"), REMOTE_ADDR=self.EXT).status_code, 403)

    @override_settings(**ZONE, NETWORK_ZONE_SUPERADMIN_INTERNAL_ONLY=False)
    def test_setting_off_restores_previous_behaviour(self):
        self._login(self.superadmin)
        self.assertEqual(self.client.get(reverse("accounts:profile"), REMOTE_ADDR=self.EXT).status_code, 200)

    @override_settings(**ZONE, NETWORK_ZONE_SUPERADMIN_INTERNAL_ONLY=False)
    def test_control_same_password_login_succeeds_when_rule_is_off(self):
        # Yuxarıdakı «sessiya qalmır» testinin mənalı olduğunu sübut edir: qayda olmadan eyni POST daxil edir.
        self.client.post(
            reverse("accounts:staff_login"),
            {"username": self.superadmin.username, "password": PASSWORD},
            REMOTE_ADDR=self.EXT,
        )
        self.assertEqual(self.client.session.get("_auth_user_id"), str(self.superadmin.pk))


@override_settings(TEMPORARY_SUPERUSER_GRANT_ENABLED=True)  # vermək defolt bağlıdır (təhlükəsizlik auditi 2026-12-12)
class TemporarySuperuserAnywhereTest(ViewAsTestBase):
    """Sahib 2026-10-27: müvəqqəti superadmin girişi (``grant_temporary_superuser``) hər yerdən işləyir; geri alınanda
    (və ya müddəti bitəndə) daimi superadmin qaydası — yalnız daxili şəbəkə — geri qayıdır."""

    EXT = "85.132.1.1"

    @override_settings(**ZONE)
    def test_grant_allows_outside_and_revoke_restores_rule(self):
        from io import StringIO

        from django.core.management import call_command

        call_command("grant_temporary_superuser", "--username", self.admin.username, "--apply", stdout=StringIO())
        profile = reverse("accounts:profile")
        self._login(self.admin)
        self.assertEqual(self.client.get(profile, REMOTE_ADDR=self.EXT).status_code, 200)
        call_command(
            "grant_temporary_superuser", "--username", self.admin.username, "--revoke", "--apply", stdout=StringIO()
        )
        # Geri alındı — artıq superadmin deyil, adi inzibati qayda (kənardan açıq) qalır.
        self.assertEqual(self.client.get(profile, REMOTE_ADDR=self.EXT).status_code, 200)

    @override_settings(**ZONE)
    def test_password_login_from_outside_keeps_session(self):
        """Giriş sorğusunun özündə də istisna yoxlanır (əvvəl login() dərhal ləğv olunurdu — 403 «yalnız daxili şəbəkə»)."""
        from io import StringIO

        from django.core.management import call_command

        call_command("grant_temporary_superuser", "--username", self.admin.username, "--apply", stdout=StringIO())
        self.client.post(
            reverse("accounts:staff_login"),
            {"username": self.admin.username, "password": PASSWORD},
            REMOTE_ADDR=self.EXT,
        )
        self.assertIn("_auth_user_id", self.client.session)
        self.assertEqual(self.client.get(reverse("accounts:profile"), REMOTE_ADDR=self.EXT).status_code, 200)

    @override_settings(**ZONE)
    def test_permanent_superadmin_still_internal_only(self):
        self._login(self.superadmin)
        self.assertEqual(self.client.get(reverse("accounts:profile"), REMOTE_ADDR=self.EXT).status_code, 403)
