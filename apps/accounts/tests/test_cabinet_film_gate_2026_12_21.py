"""Məcburi kabinet videosu (sahib 2026-12-21).

Kilidlənən qaydalar:

* dörd gün kabinet açıqdır (hər gün bir dəfə video səhifəsi çıxır), beşinci gün yalnız video səhifəsi açılır;
* rəhbərlik, view-as, qa.* və söndürülmüş rollar azaddır; filmi olmayan rol saxlanmır;
* baxışı server sayır: irəli çəkmək və ya saxta siqnal filmi bitirmir; tam baxılanda kabinet açılır;
* bağlı kabinetdə imtahan yolları, çıxış, statik və POST yazıları işləyir; möhlət bir dəfə verilir;
* RİM siyahısı eyni siyasətdən qurulur, azad etmə səbəbsiz olmur və audit olunur.
"""

from __future__ import annotations

import datetime as dt
from pathlib import Path
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import Client, SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts import cabinet_film as policy
from apps.accounts.models import CabinetFilmProgress, RuntimeSetting
from apps.accounts.services import cabinet_film_watch as watch
from apps.accounts.views.profile.faq_catalog import media_metadata
from apps.audit.models import AuditLog
from apps.organizations.models import Membership, Organization
from core import runtime_settings as rs
from core import runtime_settings_cabinet_film as config
from core.constants import OrganizationType
from core.rls import bypass_rls

User = get_user_model()
PAGE = {"Sec-Fetch-Dest": "document", "Sec-Fetch-Mode": "navigate"}
AJAX = {"X-Requested-With": "XMLHttpRequest", "Accept": "application/json"}
DURATION = 600.0


def _duration(film):
    return DURATION if film in policy.FILM_ROLES else 0.0


class CatalogTests(SimpleTestCase):
    def test_every_film_role_has_a_published_long_film(self):
        """Məcburi filmin kataloqda faylı və uzunluğu olmalıdır — əks halda qapı səssizcə açıq qalar."""
        for film in sorted(policy.FILM_ROLES):
            guide = policy.guide_for(film)
            self.assertIsNotNone(guide, film)
            self.assertGreater(media_metadata()[guide.video]["duration"], 120, film)

    def test_every_film_role_can_be_switched(self):
        for film in policy.FILM_ROLES:
            role = {"telebe": "student", "muellim": "teacher"}.get(film, film)
            self.assertIn(role, config.ROLE_LABELS, film)


class BeatTests(SimpleTestCase):
    """Baxış sayğacı: mövqe real vaxtdan tez irəliləyə bilməz."""

    def setUp(self):
        self.now = timezone.now()
        self.row = CabinetFilmProgress(film="telebe", started_on=timezone.localdate())
        self.enterContext(patch.object(CabinetFilmProgress, "save"))
        self.enterContext(patch.object(policy, "film_duration", _duration))

    def _beat(self, position, after, **kwargs):
        self.now += dt.timedelta(seconds=after)
        return policy.record_beat(self.row, position, now=self.now, **kwargs)

    def test_forged_end_is_not_accepted(self):
        self.assertFalse(self._beat(DURATION, 0))
        self.assertEqual(self.row.position, 0)
        self.assertFalse(self._beat(DURATION, 1))
        self.assertLess(self.row.position, 3)

    def test_burst_of_beats_gains_nothing(self):
        self._beat(0, 0, starting=True)
        for _ in range(500):
            self._beat(DURATION, 0.01)
        self.assertLess(self.row.position, 15)

    def test_pause_time_is_not_watched_time(self):
        self._beat(0, 0, starting=True)
        self._beat(15, 15)
        self._beat(15, 3600, starting=True)
        self._beat(DURATION, 10)
        self.assertLess(self.row.position, 35)

    def test_full_watch_completes(self):
        self._beat(0, 0, starting=True)
        finished = [self._beat(step * 15, 15) for step in range(1, 41)]
        self.assertEqual(finished.count(True), 1)
        self.assertIsNotNone(self.row.completed_at)
        self.assertEqual(self.row.position, DURATION)

    def test_position_never_goes_back(self):
        self._beat(0, 0, starting=True)
        self._beat(15, 15)
        self._beat(3, 15)
        self.assertEqual(self.row.position, 15)


@override_settings(CABINET_FILM_GATE_ENABLED=True, RUNTIME_SETTINGS_ENABLED=True)
class _GateBase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user("cf_owner", "cf_owner@qku.edu.az", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="CF Univ",
                slug="cf-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=cls.owner,
                status="active",
                is_active=True,
            )
            cls.student = cls._member("cf_student", "student", first_name="Murad", last_name="Tələbəyev")
            cls.teacher = cls._member("cf_teacher", "teacher", first_name="Aysel", last_name="Müəllimova")
            cls.rector = cls._member("cf_rector", "rector")
            cls.rim = cls._member("cf_rim", "ikt_rehber")

    @classmethod
    def _member(cls, username, role, **names):
        user = User.objects.create_user(username, f"{username}@qku.edu.az", "pw", **names)
        cls._join(user, role, primary=True)
        return user

    @classmethod
    def _join(cls, user, role, *, primary=False):
        return Membership.objects.create(
            user=user, organization=cls.org, role=cls.org.roles.get(name=role), is_primary=primary, is_active=True
        )

    def setUp(self):
        rs.invalidate()
        self.enterContext(patch.object(policy, "film_duration", _duration))
        self.film_url = reverse("accounts:cabinet_film")
        self.cabinet = reverse("accounts:profile")

    def _client(self, user):
        client = Client()
        client.force_login(user)
        return client

    def _get(self, client, path, headers=PAGE):
        return client.get(path, headers=headers)

    def _row(self, user, *, days_ago=0, **fields):
        with bypass_rls():
            return CabinetFilmProgress.objects.create(
                organization=self.org,
                user=user,
                film={"cf_teacher": "muellim", "cf_rim": "ikt_rehber"}.get(user.username, "telebe"),
                started_on=timezone.localdate() - dt.timedelta(days=days_ago),
                **fields,
            )

    def _reload(self, row):
        with bypass_rls():
            row.refresh_from_db()
        return row

    def _set(self, key, value):
        with bypass_rls():
            RuntimeSetting.objects.update_or_create(key=key, defaults={"value": value})
        rs.invalidate()

    def assertGated(self, response):
        self.assertEqual(response.status_code, 302)
        self.assertTrue(response.headers["Location"].startswith(self.film_url), response.headers["Location"])


class ReminderTests(_GateBase):
    def test_first_cabinet_page_of_the_day_opens_the_film_page(self):
        client = self._client(self.student)
        self.assertGated(self._get(client, self.cabinet))
        page = self._get(client, self.film_url)
        self.assertContains(page, "data-cabinet-film")
        self.assertContains(page, "4 gün qalıb")
        self.assertContains(page, "Sonra baxacağam")
        self.assertContains(page, "Gələn ildən bütün işlər bu videodakı təlimat əsasında görüləcək")

    def test_later_opens_the_cabinet_for_today_and_shows_the_countdown(self):
        client = self._client(self.student)
        response = client.post(reverse("accounts:cabinet_film_later"))
        self.assertRedirects(response, self.cabinet, fetch_redirect_response=False)
        page = self._get(client, self.cabinet)
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "data-cabinet-film-notice")
        self.assertContains(page, "4 gün qalıb")

    def test_reminder_returns_the_next_day(self):
        client = self._client(self.student)
        client.post(reverse("accounts:cabinet_film_later"))
        session = client.session
        session[policy.SESSION_LATER] = (timezone.localdate() - dt.timedelta(days=1)).isoformat()
        session.save()
        self.assertGated(self._get(client, self.cabinet))

    def test_other_pages_stay_open_while_there_is_time(self):
        response = self._get(self._client(self.student), reverse("accounts:my_results"))
        self.assertFalse(response.headers.get("Location", "").startswith(self.film_url))

    def test_last_open_day_and_the_day_after(self):
        self._row(self.student, days_ago=3)
        client = self._client(self.student)
        client.post(reverse("accounts:cabinet_film_later"))
        self.assertContains(self._get(client, self.cabinet), "bu gün son gündür")
        with bypass_rls():
            CabinetFilmProgress.objects.update(started_on=timezone.localdate() - dt.timedelta(days=4))
        self.assertGated(self._get(self._client(self.student), self.cabinet))


class BlockTests(_GateBase):
    def setUp(self):
        super().setUp()
        self.row = self._row(self.student, days_ago=4)
        self.client = self._client(self.student)

    def test_every_page_leads_to_the_film(self):
        for path in (self.cabinet, reverse("accounts:my_results"), self.cabinet + "?section=applications"):
            with self.subTest(path=path):
                self.assertGated(self._get(self.client, path))

    def test_section_fragment_answers_with_a_redirect(self):
        url = "/accounts/profile/api/sections/my-results/"
        response = self._get(self.client, url, AJAX)
        self.assertEqual(response.status_code, 403)
        self.assertTrue(response.json()["cabinet_film_required"])
        self.assertEqual(response.json()["redirect"], self.film_url)

    def test_film_page_has_no_later_button(self):
        page = self._get(self.client, self.film_url)
        self.assertContains(page, "Vaxt bitib")
        self.assertNotContains(page, "Sonra baxacağam")
        self.assertContains(page, "2 saat möhlət al")

    def test_exam_section_logout_and_saves_stay_open(self):
        exams = self._get(self.client, self.cabinet + "?section=assigned-exams")
        self.assertFalse(exams.headers.get("Location", "").startswith(self.film_url))
        logout = self.client.post(reverse("accounts:logout"), headers=PAGE)
        self.assertFalse(logout.headers.get("Location", "").startswith(self.film_url))

    def test_running_exam_control_live_host_and_password_stay_open(self):
        """Zala nəzarət edən və ya canlı test aparan şəxs müddət bitəndə ekranını itirmir (review 2026-12-21)."""
        paths = [
            "/exams/center/rooms/1/monitor/",
            "/exams/center/sessions/1/monitor/",
            "/exams/riyaziyyat/supervision/",
            "/live/host/123456/presentation/",
            *(f"{self.cabinet}?section={name}" for name in ("change-password", "exam-center-pins")),
            "/accounts/profile/api/sections/change-password/",
        ]
        for path in paths:
            with self.subTest(path=path):
                response = self._get(self.client, path)
                self.assertFalse(response.headers.get("Location", "").startswith(self.film_url), path)
                self.assertNotIn(b"cabinet_film_required", response.content)

    def test_grace_page_shows_the_deadline_not_zero_days(self):
        self.client.post(reverse("accounts:cabinet_film_later"))
        page = self._get(self.client, self.film_url)
        self.assertContains(page, "Möhlətiniz")
        self.assertNotContains(page, "0 gün qalıb")
        self.assertNotContains(page, "Sabah yenidən")

    def test_one_late_signal_cannot_finish_the_film(self):
        self.row.last_beat_at = timezone.now() - dt.timedelta(hours=1)
        self.row.save(update_fields=["last_beat_at"])
        self.assertFalse(policy.record_beat(self.row, DURATION))
        self.assertLessEqual(self.row.position, policy.MAX_BEAT_GAP * policy.MAX_SPEED + 2)

    def test_post_is_never_redirected(self):
        response = self.client.post(self.cabinet, headers=PAGE)
        self.assertFalse(response.headers.get("Location", "").startswith(self.film_url))

    def test_grace_is_given_once(self):
        later = reverse("accounts:cabinet_film_later")
        self.assertRedirects(self.client.post(later), self.cabinet, fetch_redirect_response=False)
        page = self._get(self.client, self.cabinet)
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "Möhlətiniz ")
        with bypass_rls():
            CabinetFilmProgress.objects.update(grace_until=timezone.now() - dt.timedelta(minutes=1))
        client = self._client(self.student)
        self.assertGated(self._get(client, self.cabinet))
        self.assertRedirects(client.post(later), self.film_url, fetch_redirect_response=False)
        self.assertGated(self._get(client, self.cabinet))

    def test_no_grace_when_switched_off(self):
        self._set(config.KEY_GRACE_HOURS, "0")
        self.assertNotContains(self._get(self.client, self.film_url), "möhlət al")

    def test_watching_to_the_end_opens_the_cabinet(self):
        beat = reverse("accounts:cabinet_film_beat")
        self.assertFalse(self.client.post(beat, {"position": "600"}).json()["done"])
        self.client.post(beat, {"position": "0", "start": "1"})
        with bypass_rls():
            CabinetFilmProgress.objects.update(
                position=590, last_beat_at=timezone.now() - dt.timedelta(seconds=15)
            )  # fmt: skip
        self.assertTrue(self.client.post(beat, {"position": "600"}).json()["done"])
        self.assertEqual(self._get(self.client, self.cabinet).status_code, 200)
        self.assertRedirects(self._get(self.client, self.film_url), self.cabinet, fetch_redirect_response=False)
        self.assertNotContains(self._get(self.client, self.cabinet), "data-cabinet-film-notice")

    def test_bad_positions_are_ignored(self):
        beat = reverse("accounts:cabinet_film_beat")
        for value in ("nan", "inf", "abc", "-5"):
            self.assertEqual(self.client.post(beat, {"position": value}).json()["position"], 0, value)

    def test_next_returns_to_the_wanted_page_but_not_outside(self):
        wanted = reverse("accounts:my_results")
        location = self._get(self.client, wanted).headers["Location"]
        self.assertIn("next=", location)
        self.assertContains(self._get(self.client, location), f'href="{wanted}"')
        self.assertNotContains(self._get(self.client, self.film_url + "?next=https://evil.example/"), "evil.example")


class WhoTests(_GateBase):
    def assertFree(self, user):
        response = self._get(self._client(user), self.cabinet)
        self.assertFalse(response.headers.get("Location", "").startswith(self.film_url))

    def test_vice_rector_is_free(self):
        with bypass_rls():
            vice_rector = self._member("cf_vice_rector", "vice_rector")
        self.assertFree(vice_rector)

    def test_leadership_is_free_even_when_it_also_teaches(self):
        self.assertFree(self.rector)
        with bypass_rls():
            self._join(self.rector, "teacher")
        self.assertFree(self.rector)

    def test_switched_off_role_and_switched_off_flow(self):
        self._set(config.ROLE_PREFIX + "teacher", "0")
        self.assertFree(self.teacher)
        self.assertGated(self._get(self._client(self.student), self.cabinet))
        self._set(config.KEY_ENABLED, "0")
        self.assertFree(self.student)

    def test_switched_off_office_role_frees_the_whole_account(self):
        """Sahib 2026-12-25: «RİM rəhbəri azaddır» — həm də müəllim olsa, vaxtı bitsə belə."""
        for role in ("ikt_rehber", "teaching_office_head"):
            with self.subTest(role=role):
                with bypass_rls():
                    user = self._member(f"cf_two_{role}", role)
                    self._join(user, "teacher")
                self._row(user, days_ago=9)
                self.assertGated(self._get(self._client(user), self.cabinet))
                self._set(config.ROLE_PREFIX + role, "0")
                client = self._client(user)
                page = self._get(client, self.cabinet)
                self.assertEqual(page.status_code, 200)
                self.assertNotContains(page, "data-cabinet-film-notice")
                with bypass_rls():
                    self.assertNotIn(user.pk, {row["user_id"] for row in watch.dataset(self.org)})
        # Əsas rol müəllimlik olsa da nəticə eynidir.
        self.assertEqual(policy.film_for_roles(["teacher", "ikt_rehber"]), "")

    def test_switched_off_teacher_role_does_not_free_other_duties(self):
        self._set(config.ROLE_PREFIX + "teacher", "0")
        self.assertEqual(policy.film_for_roles(["tutor", "teacher"]), "tutor")
        self.assertEqual(policy.film_for_roles(["teacher"]), "")

    def test_role_without_a_film_is_never_held(self):
        with patch.object(policy, "film_duration", lambda film: 0.0):
            self.assertFree(self.student)

    def test_primary_role_decides_the_film(self):
        self.assertEqual(policy.film_for_roles(["teacher", "chair_head"]), "muellim")
        self.assertEqual(policy.film_for_roles(["chair_head", "teacher"]), "chair_head")

    def test_tutor_or_laborant_who_teaches_watches_the_desk_role_first(self):
        """Sahib 2026-12-22: müəllimlik «əsas» qeyd olunsa da, birinci tyutor / laborant filmi gəlir."""
        for role in ("tutor", "lab_assistant", "dean_office_assistant"):
            with self.subTest(role=role):
                names = policy.film_order([(False, -50, "teacher"), (True, -40, role)])
                self.assertEqual(names, [role, "teacher"])
                self.assertEqual(policy.film_for_roles(names), role)
        # Digər rollarda əsas üzvlük qərar verir; başqa rolların sırası pozulmur.
        self.assertEqual(policy.film_order([(False, -50, "teacher"), (True, -70, "chair_head")])[0], "teacher")
        self.assertEqual(
            policy.desk_role_first(["teacher", "chair_head", "tutor", "hr"]), ["chair_head", "tutor", "teacher", "hr"]
        )
        self.assertEqual(policy.desk_role_first(["tutor", "teacher"]), ["tutor", "teacher"])

    def test_laborant_teacher_gets_the_same_order_everywhere(self):
        """Məcburi səhifə, RİM siyahısı və FAQ pleyeri eyni rolu birinci göstərir."""
        from apps.accounts.views.profile.faq_tours import active_tour_roles

        with bypass_rls():
            self._join(self.teacher, "lab_assistant")
        client = self._client(self.teacher)
        client.post(reverse("accounts:cabinet_film_later"))
        response = client.get(reverse("accounts:profile"), {"section": "faq"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(policy.required_film(response.wsgi_request), "lab_assistant")
        self.assertEqual(list(active_tour_roles(response.wsgi_request)), ["lab_assistant", "muellim"])
        with bypass_rls():
            person = next(p for p in watch.dataset(self.org) if p["user_id"] == self.teacher.pk)
        self.assertEqual(person["role"], "lab_assistant")

    def test_changing_the_days_applies_to_running_periods(self):
        self._row(self.student, days_ago=4)
        self.assertGated(self._get(self._client(self.student), reverse("accounts:my_results")))
        self._set(config.KEY_DAYS, "10")
        response = self._get(self._client(self.student), reverse("accounts:my_results"))
        self.assertFalse(response.headers.get("Location", "").startswith(self.film_url))

    def test_one_film_is_enough_after_a_role_change(self):
        self._row(self.teacher, days_ago=20, completed_at=timezone.now())
        with bypass_rls():
            Membership.objects.filter(user=self.teacher).update(is_primary=False)
            self._join(self.teacher, "chair_head", primary=True)
        self.assertFree(self.teacher)

    def test_film_media_is_only_for_people_who_must_watch(self):
        url = reverse("accounts:cabinet_film_media", kwargs={"extension": "mp4"})
        self.assertEqual(self._client(self.rector).get(url).status_code, 404)

    def test_finished_viewer_costs_no_extra_query(self):
        self._row(self.student, completed_at=timezone.now())
        client = self._client(self.student)
        path = reverse("accounts:my_results")
        self._get(client, path)
        request = _request(client, self.student, self.org)
        request.session.load()
        request.session.get(policy.SESSION_STATE)
        with self.assertNumQueries(0):
            state = policy._cached(request, "telebe")
        self.assertTrue(state.done)


def _request(client, user, organization):
    from types import SimpleNamespace

    return SimpleNamespace(session=client.session, user=user, organization=organization)


class WatchListTests(_GateBase):
    def setUp(self):
        super().setUp()
        self._row(self.student, days_ago=9, position=300)
        self.client = self._client(self.rim)
        self.client.post(reverse("accounts:cabinet_film_later"))
        self.url = self.cabinet + "?section=film-watch"
        self.action = reverse("accounts:cabinet_film_exempt")

    def test_list_follows_the_gate(self):
        with bypass_rls():
            rows = {row["username"]: row for row in watch.dataset(self.org)}
        self.assertEqual(set(rows), {"cf_student", "cf_teacher", "cf_rim"})
        self.assertEqual((rows["cf_student"]["status"], rows["cf_student"]["percent"]), (watch.BLOCKED, 50))
        self.assertEqual(rows["cf_teacher"]["status"], watch.ABSENT)

    def test_only_the_rim_head_sees_the_section(self):
        self.assertContains(self._get(self.client, self.url), "data-fw-root")
        teacher = self._client(self.teacher)
        teacher.post(reverse("accounts:cabinet_film_later"))
        self.assertNotContains(self._get(teacher, self.url), "data-fw-root")
        self.assertEqual(teacher.get(reverse("accounts:cabinet_film_export")).status_code, 403)
        self.assertEqual(teacher.post(self.action, {"action": "exempt", "reason": "x"}).status_code, 403)

    def test_filters(self):
        page = self._get(self.client, self.url + "&vw_status=blocked")
        self.assertContains(page, "cf_student")
        self.assertNotContains(page, "cf_teacher")
        self.assertContains(self._get(self.client, self.url + "&vw_q=muellimova"), "cf_teacher")

    def test_the_settings_button_opens_the_video_group(self):
        self.assertContains(self._get(self.client, self.url), "section=system-settings&amp;ss_group=cabinet_film")

    def test_the_script_posts_form_fields_because_the_view_reads_post(self):
        script = Path(settings.BASE_DIR, "apps/accounts/static/accounts/js/profile/film_watch.js").read_text("utf-8")
        self.assertIn("body: new URLSearchParams(data)", script)
        self.assertNotIn("data: data", script)

    def test_exempt_needs_a_reason_opens_the_cabinet_and_is_audited(self):
        data = {"action": "exempt", "user": self.student.pk}
        self.assertEqual(self.client.post(self.action, data).status_code, 400)
        self.assertEqual(self.client.post(self.action, {**data, "reason": "Eşitmə məhdudiyyəti"}).status_code, 200)
        self.assertEqual(self._get(self._client(self.student), self.cabinet).status_code, 200)
        with bypass_rls():
            self.assertTrue(AuditLog.objects.filter(resource_type="accounts.cabinet_film", user=self.rim).exists())
        self.assertContains(self._get(self.client, self.url + "&vw_status=exempt"), "Eşitmə məhdudiyyəti")
        self.client.post(self.action, {"action": "restore", "user": self.student.pk})
        self.assertGated(self._get(self._client(self.student), self.cabinet))

    def test_leadership_is_not_on_the_list(self):
        response = self.client.post(self.action, {"action": "exempt", "user": self.rector.pk, "reason": "x"})
        self.assertEqual(response.status_code, 404)

    def test_export(self):
        response = self.client.get(reverse("accounts:cabinet_film_export"), {"vw_role": "student"})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.content.startswith(b"PK"))
