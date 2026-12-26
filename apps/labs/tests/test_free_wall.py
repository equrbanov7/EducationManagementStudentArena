"""«Sərbəst otaq» divarı (2026-12-27): kim yazır, kim nə görür, süzgəc, limit, şikayət həddi və moderasiya."""

from datetime import timedelta
from unittest import mock

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from apps.announcements.tests.world import member
from apps.audit.models import AuditLog
from apps.labs.exhibition import free_wall as wall
from apps.labs.exhibition.service import Viewer
from apps.labs.models import FreeWallMark, FreeWallReport
from core.rate_limit import _RATE_LIMIT_FALLBACK_CACHE
from core.rls import bypass_rls

from .test_exhibition_vote import SocialBase

TEXT = {"kind": "text", "color": "red", "size": "medium", "look": "spray", "x": 0.5, "y": 0.4, "text": "Salam, divar!"}
SPLASH = {"kind": "splash", "color": "blue", "size": "large", "x": 0.1, "y": 0.9}
CLOSED = "Sərbəst otaq hazırda bağlıdır."


class WallBase(SocialBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.head = member(cls.org, "exs_head", "chair_head", unit=cls.world["chair_a"])
            cls.s1.first_name, cls.s1.last_name = "Nərmin", "Gizlizadə"
            cls.s1.save()

    def post(self, user, name="free_wall", *args, **data):
        return self.call(user, name, *args, data=data)

    def write(self, user=None, **data):
        _RATE_LIMIT_FALLBACK_CACHE.clear()
        res = self.post(user or self.s1, **{**TEXT, **data})
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()["mark"]

    def see(self, user=None, **query):
        client_url = reverse("labs:free_wall") + ("?" + "&".join(f"{k}={v}" for k, v in query.items()) if query else "")
        from apps.announcements.tests.world import client_for

        return client_for(self.org, user or self.s2).get(client_url)

    def texts(self, user=None):
        return [m["text"] for m in self.see(user).json()["marks"] if m["kind"] == "text"]

    def journal(self, user=None, kind="all"):
        from apps.announcements.tests.world import client_for

        return client_for(self.org, user or self.head).get(reverse("labs:free_wall_journal") + f"?filter={kind}")


class WritingTests(WallBase):
    def test_everybody_paints_and_writes_and_sees_it_at_once_without_the_author(self):
        self.assertEqual(self.post(self.s1, **SPLASH).status_code, 200)
        mark = self.write()
        self.write(self.teacher, text="Müəllimdən salam")
        res = self.see()
        data = res.json()
        self.assertEqual([m["kind"] for m in data["marks"]], ["splash", "text", "text"], "yazı üst qatdadır")
        self.assertEqual((data["marks"][1]["id"], data["marks"][1]["mine"]), (mark["id"], False))
        for secret in ("Nərmin", "Gizlizadə", self.s1.username, "author", str(self.s1.pk) + '"'):
            self.assertNotIn(secret, res.content.decode())
        self.assertNotIn("author", mark)
        self.assertTrue(next(m for m in self.see(self.s1).json()["marks"] if m["kind"] == "text")["mine"])
        self.assertEqual(self.see(self.head).json()["marks"][1]["author"], "Nərmin Gizlizadə")

    def test_bad_input_is_refused_and_not_kept(self):
        bad = [
            {**TEXT, "kind": "pencil"},
            {**TEXT, "color": "#ff0000"},
            {**TEXT, "color": ["red"]},
            {**TEXT, "size": "huge"},
            {**TEXT, "look": "<b>"},
            {**TEXT, "x": 1.2},
            {**TEXT, "x": float("nan")},
            {**TEXT, "y": True},
            {**TEXT, "y": "0.5"},
            {**TEXT, "text": "  \u200b "},
            {**TEXT, "text": ["a"]},
            {**TEXT, "text": "a" * 81},
        ]
        for data in bad:
            _RATE_LIMIT_FALLBACK_CACHE.clear()
            self.assertEqual(self.post(self.s1, **data).status_code, 400, data)
        with bypass_rls():
            self.assertFalse(FreeWallMark.objects.exists())

    def test_blocked_text_never_reaches_the_wall_but_stays_in_the_journal(self):
        res = self.post(self.s1, **{**TEXT, "text": "sən ş ə r ə f s i z"})
        self.assertEqual((res.status_code, res.json()["error"]), (422, "insult"))
        self.assertNotIn("ə r ə f", res.json()["message"])
        self.assertEqual(self.texts(), [])
        row = self.journal(kind="rejected").json()["rows"][0]
        self.assertEqual((row["author"], row["state"], row["reason"]), ("Nərmin Gizlizadə", "rejected", "insult"))
        with bypass_rls():
            log = AuditLog.objects.filter(resource_type="FreeWallMark", action="deny").get()
            self.assertEqual((log.user_id, log.new_values), (self.s1.pk, {"reason": "insult"}))
            self.assertNotIn("ş ə r", log.resource_repr)

    def test_personal_data_is_masked_even_in_the_journal(self):
        self.assertEqual(self.post(self.s1, **{**TEXT, "text": "yaz 050 123 45 67"}).json()["error"], "contact")
        with bypass_rls():
            self.assertNotRegex(FreeWallMark.objects.get().text, r"\d")

    def test_self_harm_gets_help_not_blame_and_a_separate_sign(self):
        res = self.post(self.s1, **{**TEXT, "text": "yaşamaq istəmirəm"})
        self.assertEqual(res.json()["error"], "care")
        self.assertIn("psixoloquna", res.json()["message"])
        self.assertNotRegex(res.json()["message"], r"\d|söyüş|təhqir")
        data = self.journal(kind="care").json()
        self.assertEqual((data["care"], [r["reason"] for r in data["rows"]]), (1, ["care"]))

    def test_rate_limits(self):
        codes = [self.post(self.s1, **TEXT).status_code for _ in range(4)]
        self.assertEqual(codes, [200, 200, 200, 429])
        self.assertEqual(self.post(self.s2, **TEXT).status_code, 200, "limit hər istifadəçinin özünündür")
        codes = [self.post(self.s1, **SPLASH).status_code for _ in range(31)]
        self.assertEqual((codes.count(200), codes[-1]), (30, 429))

    def test_hourly_limit_counts_refused_texts_too(self):
        with mock.patch("apps.labs.views.free_wall.TEXT_RATES", (("labs-wall-text-hour", "20/1h"),)):
            codes = [self.post(self.s1, **{**TEXT, "text": "siktir"}).status_code for _ in range(21)]
        self.assertEqual((codes.count(422), codes[-1]), (20, 429))


class PrivacyTests(WallBase):
    def test_other_organization_is_fully_separate(self):
        mark = self.write()
        for user in (self.other["s1"], self.other["dean"]):
            self.assertEqual(self.call(user, "free_wall", org=self.other["org"]).json()["marks"], [])
            for name in ("free_wall_report", "free_wall_delete"):
                res = self.call(user, name, mark["id"], data={}, org=self.other["org"])
                self.assertEqual(res.status_code, 404)
        dean, org = self.other["dean"], self.other["org"]
        res = self.call(dean, "free_wall_moderate", mark["id"], data={"action": "hide"}, org=org)
        self.assertEqual(res.status_code, 404)
        self.assertEqual(self.call(dean, "free_wall_journal", org=org).json()["rows"], [])
        self.call(dean, "free_wall_room", data={"closed": True}, org=org)
        self.assertEqual(self.texts(), ["Salam, divar!"], "yad təşkilatın bağlaması bura təsir etmir")

    def test_journal_and_moderation_are_only_for_approvers(self):
        mark = self.write()
        for user in (self.s1, self.s2, self.teacher):
            self.assertEqual(self.journal(user).status_code, 403)
            self.assertEqual(self.post(user, "free_wall_moderate", mark["id"], action="hide").status_code, 403)
            self.assertEqual(self.post(user, "free_wall_room", closed=True).status_code, 403)
        for user in (self.head, self.world["dean"]):
            self.assertEqual(self.journal(user).status_code, 200)

    def test_view_as_only_looks(self):
        mark = self.write()
        client = self.view_as(self.head)
        data = client.get(reverse("labs:free_wall")).json()
        self.assertEqual((data["moderator"], data["can_write"], len(data["marks"])), (False, False, 1))
        self.assertNotIn("author", data["marks"][0])
        self.assertEqual(client.get(reverse("labs:free_wall_journal")).status_code, 403)
        for name, args in (
            ("free_wall", []),
            ("free_wall_room", []),
            ("free_wall_report", [mark["id"]]),
            ("free_wall_delete", [mark["id"]]),
            ("free_wall_moderate", [mark["id"]]),
        ):
            res = client.post(reverse(f"labs:{name}", args=args), "{}", content_type="application/json")
            self.assertEqual((res.status_code, res.json()["error"]), (403, "view_as"), name)

    def test_anonymous_is_sent_to_login(self):
        self.client.logout()
        self.assertEqual(self.client.get(reverse("labs:free_wall")).status_code, 302)


class ModerationTests(WallBase):
    def setUp(self):
        super().setUp()
        with bypass_rls():
            self.readers = [member(self.org, f"exs_r{n}", "student", unit=self.world["g1"]) for n in range(4)]

    def test_three_different_reports_hide_the_text_until_a_moderator_looks(self):
        mark = self.write()
        for _ in range(3):
            self.assertEqual(self.post(self.readers[0], "free_wall_report", mark["id"]).status_code, 200)
        self.post(self.readers[1], "free_wall_report", mark["id"])
        self.assertEqual(self.texts(), ["Salam, divar!"], "bir nəfərin şikayəti bir dəfə sayılır")
        self.assertEqual(self.post(self.readers[2], "free_wall_report", mark["id"]).status_code, 200)
        self.assertEqual(self.texts(), [])
        row = self.journal(kind="reported").json()["rows"][0]
        self.assertEqual((row["id"], row["reports"]), (mark["id"], 3))
        self.assertEqual(self.post(self.head, "free_wall_moderate", mark["id"], action="show").status_code, 200)
        self.assertEqual(self.post(self.readers[3], "free_wall_report", mark["id"]).status_code, 200)
        self.assertEqual(self.texts(), ["Salam, divar!"], "moderator qaytarıb: şikayət bir daha özü gizlətmir")

    def test_own_text_and_a_splash_cannot_be_reported(self):
        mark = self.write()
        self.assertEqual(self.post(self.s1, "free_wall_report", mark["id"]).status_code, 400)
        splash = self.post(self.s1, **SPLASH).json()["mark"]
        self.assertEqual(self.post(self.s2, "free_wall_report", splash["id"]).status_code, 404)
        with bypass_rls():
            self.assertFalse(FreeWallReport.objects.exists())

    def test_author_removes_only_the_own_text_and_the_journal_keeps_it(self):
        mark = self.write()
        self.assertEqual(self.post(self.s2, "free_wall_delete", mark["id"]).status_code, 404)
        self.assertEqual(self.post(self.s1, "free_wall_delete", mark["id"]).status_code, 200)
        self.assertEqual(self.texts(), [])
        row = self.journal().json()["rows"][0]
        self.assertEqual((row["state"], row["text"]), ("removed", "Salam, divar!"))
        self.assertEqual(self.post(self.head, "free_wall_moderate", mark["id"], action="show").status_code, 409)

    def test_hidden_by_a_moderator_cannot_be_touched_by_the_author(self):
        mark = self.write()
        self.post(self.head, "free_wall_moderate", mark["id"], action="hide")
        self.assertEqual(self.texts(), [])
        self.assertEqual(self.post(self.s1, "free_wall_delete", mark["id"]).status_code, 404)
        self.assertEqual(self.post(self.head, "free_wall_moderate", mark["id"], action="burn").status_code, 400)
        with bypass_rls():
            log = AuditLog.objects.filter(resource_id=mark["id"], action="update").get()
            self.assertEqual((log.user_id, log.new_values), (self.head.pk, {"state": "hidden"}))

    def test_hide_everything_of_one_person(self):
        mark = self.write()
        self.post(self.s1, **SPLASH)
        self.write(self.s2, text="Başqasının yazısı")
        res = self.post(self.head, "free_wall_moderate", mark["id"], action="hide_all")
        self.assertEqual(res.json()["hidden"], 2)
        self.assertEqual([m.get("text") for m in self.see().json()["marks"]], ["Başqasının yazısı"])

    def test_closed_room(self):
        mark = self.write()
        self.assertEqual(self.post(self.head, "free_wall_room", closed="yes").status_code, 400)
        self.assertEqual(self.post(self.head, "free_wall_room", closed=True).status_code, 200)
        data = self.see().json()
        self.assertEqual((data["closed"], data["marks"]), (True, []))
        for user in (self.s1, self.head):
            res = self.post(user, **TEXT)
            self.assertEqual((res.status_code, res.json()["message"]), (403, CLOSED))
        self.assertEqual(len(self.see(self.head).json()["marks"]), 1, "moderator bağlı otağı da görür")
        self.assertEqual(self.post(self.s1, "free_wall_delete", mark["id"]).status_code, 200)
        self.post(self.head, "free_wall_room", closed=False)
        self.write(self.s2)

    def test_system_switch_closes_it_for_everyone(self):
        with mock.patch("apps.labs.exhibition.free_wall.runtime_settings.get_bool", return_value=False):
            for user in (self.s1, self.head):
                self.assertEqual(self.see(user).status_code, 403)
                self.assertEqual(self.post(user, **SPLASH).status_code, 403)


class WeekTests(WallBase):
    def test_new_week_is_clean_and_the_old_one_is_read_only(self):
        mark = self.write()
        old = wall.week_of() - timedelta(days=7)
        with bypass_rls():
            FreeWallMark.objects.filter(pk=mark["id"]).update(week=old)
        data = self.see().json()
        self.assertEqual((data["marks"], data["weeks"]), ([], [wall.week_of().isoformat(), old.isoformat()]))
        data = self.see(week=old.isoformat()).json()
        self.assertEqual((len(data["marks"]), data["can_write"]), (1, False))
        for bad in ("2026-99-99", "x", (old + timedelta(days=1)).isoformat(), "2999-01-07"):
            self.assertEqual(self.see(week=bad).status_code, 404, bad)

    def test_week_starts_on_monday_in_baku(self):
        from datetime import date, datetime, timezone

        self.assertEqual(wall.week_of(datetime(2026, 12, 27, 19, 59, tzinfo=timezone.utc)), date(2026, 12, 21))
        self.assertEqual(wall.week_of(datetime(2026, 12, 27, 20, 1, tzinfo=timezone.utc)), date(2026, 12, 28))

    def test_unchanged_answer_is_tiny_and_every_change_is_noticed(self):
        mark = self.write()
        version = self.see().json()["version"]
        data = self.see(v=version).json()
        self.assertEqual(data, {"success": True, "unchanged": True, "version": version})
        self.post(self.head, "free_wall_moderate", mark["id"], action="hide")
        self.assertEqual(self.see(v=version).json()["marks"], [])

    def test_answer_is_bounded_and_does_not_query_per_mark(self):
        def rows(count, kind):
            text = "Yazı" if kind == "text" else ""
            for n in range(count):
                yield FreeWallMark(
                    organization=self.org, author=self.s1, week=wall.week_of(), kind=kind, color="red", size="small",
                    look="marker" if text else "", x=n / 1000, y=0.5, text=text,
                )  # fmt: skip

        counts = []
        with bypass_rls():
            for size in (3, 300):
                FreeWallMark.objects.bulk_create([*rows(size, "splash"), *rows(size, "text")])
                viewer = Viewer(self.head, self.org)
                self.assertTrue(viewer.is_approver)
                with CaptureQueriesContext(connection) as seen:
                    data = wall.wall(viewer)
                    wall.journal(viewer)
                counts.append(len(seen))
        self.assertEqual(counts[0], counts[1])
        self.assertEqual(len(data["marks"]), wall.MAX_SPLASHES + wall.MAX_TEXTS)
