"""«Yeni il yolkası» (2026-12-25): bir istifadəçiyə bir oyuncaq, arzunun məxfiliyi, pillələr, ulduz, ana səhifə bloku."""

import json
import re
from datetime import date
from unittest import mock

from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.template import Context, Template
from django.test import RequestFactory, SimpleTestCase, TestCase, override_settings
from django.urls import reverse

from apps.accounts.views import science_room_yolka as views
from apps.announcements.tests.world import build_world, member
from apps.audit.models import AuditLog
from apps.labs.models import YolkaOrnament, YolkaStar
from apps.labs.yolka import access, rules, service
from core.rls import bypass_rls

LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "lab-yolka"}}
SEASON = 2027
SPOT = {"x": 500, "y": 300}
SECRET = "Gizli arzu: sessiyanı əla bitirmək"


class RulesTests(SimpleTestCase):
    def test_season_is_open_from_december_to_january(self):
        self.assertEqual(rules.season(date(2026, 12, 1)), 2027)
        self.assertEqual(rules.season(date(2027, 1, 31)), 2027)
        self.assertIsNone(rules.season(date(2026, 11, 30)))
        self.assertIsNone(rules.season(date(2027, 2, 1)))

    def test_higher_average_unlocks_nicer_ornaments(self):
        first = ("ball", "heart", "cone")
        second = first + ("bell", "cane", "candle", "mitten")
        self.assertEqual(rules.student_kinds(None), first)
        self.assertEqual(rules.student_kinds(50.99), first)
        self.assertEqual(rules.student_kinds(51), second)
        self.assertEqual(rules.student_kinds(80.5), second + ("snowflake", "gift", "snowman"))
        self.assertIn("pomegranate", rules.student_kinds(81))
        self.assertNotIn("crystal", rules.student_kinds(90.99))
        self.assertEqual(set(rules.student_kinds(91)), set(rules.KINDS))
        # Hər oyuncaq düz bir pillədədir və əməkdaş dəsti ortalamadan asılı deyil.
        tiered = [kind for _floor, _label, kinds in rules.TIERS for kind in kinds]
        self.assertEqual(sorted(tiered), sorted(rules.KINDS))
        self.assertEqual(rules.allowed_kinds(student=False, average=99), rules.STAFF_KINDS)
        self.assertLessEqual(set(rules.STAFF_KINDS), set(rules.KINDS))

    def test_star_goes_to_the_highest_average_and_ties_are_documented(self):
        enough = rules.STAR_MIN_CREDITS
        self.assertEqual(rules.leaders({}), frozenset())
        self.assertEqual(rules.leaders({"a": (95.0, enough), "b": (94.99, 240)}), {"a"})
        # Ortalama bərabərdir → krediti çox olan.
        self.assertEqual(rules.leaders({"a": (95.0, 60), "b": (95.0, 90)}), {"b"})
        # Hər ikisi bərabərdir → ikisi də haqlıdır (ilk taxan saxlayır — bazadakı tək ulduz).
        self.assertEqual(rules.leaders({"a": (95.0, 60), "b": (95.0, 60), "c": (80.0, 200)}), {"a", "b"})
        # Bir-iki fənlə «100» ulduz almır.
        self.assertEqual(rules.leaders({"a": (100.0, enough - 1), "b": (70.0, enough)}), {"b"})

    def test_spots_must_be_on_a_branch(self):
        self.assertTrue(rules.on_tree(500, 300))
        self.assertTrue(rules.on_tree(250, 840))
        for x, y in ((500, 60), (40, 500), (960, 860), (500, 950), (80, 870)):
            self.assertFalse(rules.on_tree(x, y), (x, y))
        # Girlyandın lampaları və SVG qatları eyni rəqəmlərdən qurulur.
        self.assertEqual(len(rules.layer_paths()), len(rules.LAYERS))
        self.assertTrue(all(rules.on_tree(x, y) for x, y, _tone in rules.lights()))


@override_settings(CACHES=LOCMEM)
class YolkaBase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.world = build_world("yolka")
        cls.org = cls.world["org"]
        cls.s1, cls.s2, cls.teacher, cls.dean = (cls.world[key] for key in ("s1", "s2", "t1", "dean"))
        with bypass_rls():
            cls.rim = member(cls.org, "yolka_rim", "ikt_rehber")

    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.table = {"scores": {}, "complete": True}
        for target, value in (
            ("apps.labs.yolka.rules.season", mock.Mock(return_value=SEASON)),
            ("apps.labs.yolka.service.student_averages", mock.Mock(side_effect=lambda org: self.table)),
        ):
            patcher = mock.patch(target, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def average(self, user, value, credits=60):
        self.table["scores"][str(user.pk)] = (value, credits)
        cache.clear()

    def call(self, user, name, data=None, query=None):
        self.client.force_login(user)
        url = reverse(f"accounts:yolka_{name}")
        if data is None:
            return self.client.get(url, query or {})
        return self.client.post(url, data=json.dumps(data), content_type="application/json")

    def hang(self, user, **fields):
        return self.call(user, "hang", data={"kind": "ball", "color": "red", **SPOT, **fields})

    def as_view_as(self, view, user, method="get"):
        factory = RequestFactory()
        request = (
            factory.post("/", data="{}", content_type="application/json") if method == "post" else factory.get("/")
        )
        request.user, request.organization, request.is_view_as = user, self.org, True
        return view(request)


class OneOrnamentTests(YolkaBase):
    def test_second_hang_changes_the_same_ornament(self):
        first = self.hang(self.s1, wish="birinci")
        self.assertEqual(first.status_code, 200, first.content)
        self.assertEqual(first.json()["state"]["total"], 1)
        moved = self.hang(self.s1, color="blue", x=450, y=600, wish="ikinci")
        self.assertEqual(moved.status_code, 200, moved.content)
        row = YolkaOrnament.objects.get(user=self.s1)
        self.assertEqual((row.color, row.x, row.y, row.wish, row.season), ("blue", 450, 600, "ikinci", SEASON))
        self.assertEqual(YolkaOrnament.objects.filter(organization=self.org).count(), 1)
        self.assertEqual(moved.json()["state"]["mine"]["wish"], "ikinci")

    def test_database_refuses_a_second_ornament(self):
        fields = {"organization": self.org, "user": self.s1, "season": SEASON, "kind": "ball", "color": "red"}
        YolkaOrnament.objects.create(x=500, y=300, **fields)
        with self.assertRaises(IntegrityError), transaction.atomic():
            YolkaOrnament.objects.create(x=480, y=400, **fields)
        # Növbəti mövsümdə yenisi asıla bilər.
        YolkaOrnament.objects.create(x=480, y=400, **{**fields, "season": SEASON + 1})

    def test_bad_input_is_refused_on_the_server(self):
        for bad in (
            {"x": 40, "y": 500},
            {"x": 500, "y": 990},
            {"x": "500"},
            {"x": True},
            {"x": 5000},
            {"kind": "rocket"},
            {"color": "black"},
            {"wish": "a" * (service.WISH_MAX + 1)},
        ):
            res = self.hang(self.s1, **bad)
            self.assertEqual(res.status_code, 400, (bad, res.content))
        self.assertEqual(self.call(self.s1, "hang", data=None).status_code, 405)
        self.assertFalse(YolkaOrnament.objects.exists())

    def test_remove_and_staff_may_hang_too(self):
        self.assertEqual(self.hang(self.teacher, kind="lantern").status_code, 200)
        self.assertEqual(self.hang(self.s1).status_code, 200)
        res = self.call(self.s1, "remove", data={})
        self.assertEqual((res.status_code, res.json()["state"]["total"], res.json()["state"]["mine"]), (200, 1, None))

    def test_closed_yolka_and_view_as_do_not_write(self):
        self.assertEqual(self.as_view_as(views.yolka_hang, self.s1, "post").status_code, 403)
        with mock.patch("apps.labs.yolka.rules.season", return_value=None):
            self.assertEqual(self.hang(self.s1).status_code, 404)
            self.assertEqual(self.call(self.s1, "state").status_code, 404)
            page = self.client.get(reverse("accounts:yolka_page"))
            self.assertEqual(page.status_code, 200)
            self.assertNotIn("data-yolka ", page.content.decode())
        with mock.patch("core.runtime_settings.get_bool", return_value=False):
            self.assertEqual(self.hang(self.s1).status_code, 404)
        self.assertFalse(YolkaOrnament.objects.exists())

    def test_other_university_does_not_see_the_ornaments(self):
        self.hang(self.s1)
        other = build_world("yolkab")
        res = self.call(other["s1"], "state")
        self.assertEqual((res.json()["state"]["total"], res.json()["state"]["items"]), (0, []))


class TierTests(YolkaBase):
    def test_student_cannot_hang_an_ornament_above_the_average(self):
        self.assertEqual(self.hang(self.s1, kind="crystal").status_code, 403)
        self.average(self.s1, 75.0)
        self.assertEqual(self.hang(self.s1, kind="lantern").status_code, 403)
        self.assertEqual(self.hang(self.s1, kind="gift").status_code, 200)
        self.average(self.s1, 93.4)
        res = self.hang(self.s1, kind="crystal")
        self.assertEqual(res.status_code, 200, res.content)
        me = res.json()["state"]["me"]
        self.assertEqual((me["student"], me["average"], set(me["kinds"])), (True, "93.40", set(rules.KINDS)))

    def test_staff_get_every_ornament_without_an_average(self):
        self.average(self.teacher, 99.0)  # əməkdaşın «ortalaması» nəzərə alınmır
        self.assertEqual(self.hang(self.teacher, kind="crystal").status_code, 200)
        res = self.hang(self.teacher, kind="snowflake")
        me = res.json()["state"]["me"]
        self.assertEqual((me["student"], me["average"], tuple(me["kinds"])), (False, None, rules.STAFF_KINDS))


class StarTests(YolkaBase):
    def test_only_the_top_student_places_the_star_and_only_once(self):
        self.average(self.s1, 96.5, 120)
        self.average(self.s2, 91.0, 120)
        self.assertFalse(self.call(self.s2, "state").json()["state"]["me"]["can_star"])
        self.assertTrue(self.call(self.s1, "state").json()["state"]["me"]["can_star"])
        for user in (self.s2, self.teacher, self.rim):
            self.assertEqual(self.call(user, "star", data={}).status_code, 403)
        res = self.call(self.s1, "star", data={})
        self.assertEqual(res.status_code, 200, res.content)
        star = res.json()["state"]["star"]
        self.assertEqual((star["average"], star["mine"], star["group"]), ("96.50", True, "Qrup G1"))
        self.assertIn("yolka_s1", star["name"])
        self.assertEqual(self.call(self.s1, "star", data={}).status_code, 409)
        # Başqaları kimin taxdığını görür; ulduz sonradan ortalama dəyişsə də qalır.
        self.average(self.s2, 99.0, 120)
        seen = self.call(self.s2, "state").json()["state"]
        self.assertEqual((seen["star"]["mine"], seen["me"]["can_star"]), (False, False))
        self.assertEqual(self.call(self.s2, "star", data={}).status_code, 409)
        self.assertEqual(YolkaStar.objects.get().user, self.s1)

    def test_star_waits_for_complete_averages_and_enough_credits(self):
        self.average(self.s1, 100.0, rules.STAR_MIN_CREDITS - 1)
        self.assertEqual(self.call(self.s1, "star", data={}).status_code, 403)
        self.average(self.s1, 100.0, rules.STAR_MIN_CREDITS)
        self.table["complete"] = False
        self.assertEqual(self.call(self.s1, "star", data={}).status_code, 403)
        self.assertFalse(YolkaStar.objects.exists())

    def test_database_keeps_one_star_per_season(self):
        YolkaStar.objects.create(organization=self.org, user=self.s1, season=SEASON, average="90.00")
        with self.assertRaises(IntegrityError), transaction.atomic():
            YolkaStar.objects.create(organization=self.org, user=self.s2, season=SEASON, average="90.00")


class WishPrivacyTests(YolkaBase):
    def setUp(self):
        super().setUp()
        self.assertEqual(self.hang(self.s1, wish=SECRET).status_code, 200)

    def assertHidden(self, response):
        self.assertEqual(response.status_code, 200, response.content)
        text = response.content.decode()
        self.assertNotIn("Gizli arzu", text)
        self.assertNotIn(json.dumps(SECRET)[1:12], text)

    def test_author_sees_and_edits_the_wish(self):
        state = self.call(self.s1, "state").json()["state"]
        self.assertEqual((state["mine"]["wish"], state["mine"]["has_wish"]), (SECRET, True))
        self.assertIn("Gizli arzu", self.client.get(reverse("accounts:yolka_page")).content.decode())
        self.assertEqual(self.hang(self.s1, wish="").json()["state"]["mine"]["has_wish"], False)

    def test_nobody_else_receives_the_wish_anywhere(self):
        with bypass_rls():
            superuser = member(self.org, "yolka_root", "teacher")
            superuser.is_superuser = superuser.is_staff = True
            superuser.save(update_fields=["is_superuser", "is_staff"])
            rim_staff = member(self.org, "yolka_rimstaff", "rim_staff")
        for user in (self.s2, self.teacher, self.dean, superuser, rim_staff):
            self.assertHidden(self.call(user, "state"))
            self.assertHidden(self.hang(user))
            self.assertHidden(self.client.get(reverse("accounts:yolka_page")))
            # Arzu ``shared`` olmadan (köhnə izahla) yazılıb — adsız ümumi siyahıya da düşmür.
            self.assertHidden(self.call(user, "wishes"))

    def test_shared_wish_is_read_by_everyone_without_the_author(self):
        self.assertEqual(self.hang(self.s1, wish="Hamıya sağlamlıq", shared=True).status_code, 200)
        for user in (self.s2, self.teacher, self.dean):
            data = self.call(user, "wishes").json()
            # Yalnız mətn: ad, istifadəçi adı, oyuncaq və vaxt müəllifi tanıdardı.
            self.assertEqual((data["total"], data["items"]), (1, [{"wish": "Hamıya sağlamlıq"}]))
        page = self.client_page(self.s2)
        self.assertIn("data-wishes-load", page)
        self.assertNotIn("Hamıya sağlamlıq", page)
        self.assertEqual(self.call(self.rim, "wishes").json()["items"][0]["username"], "yolka_s1")

    def test_earlier_private_wish_stays_private_until_its_text_changes(self):
        # Köçürmə və ya rəng dəyişməsi köhnə (məxfi) arzunu açmır.
        mine = self.hang(self.s1, wish=SECRET, color="gold", shared=True).json()["state"]["mine"]
        self.assertFalse(mine["wish_shared"])
        self.assertHidden(self.call(self.s2, "wishes"))
        self.assertTrue(self.hang(self.s1, wish="Yeni arzu", shared=True).json()["state"]["mine"]["wish_shared"])
        # Köçürmə (``shared`` göndərilmir) açıq arzunu gizlətmir; köhnə vərəqdən yazılan yeni mətn isə məxfidir.
        self.assertTrue(self.hang(self.s1, wish="Yeni arzu", x=520).json()["state"]["mine"]["wish_shared"])
        self.assertFalse(self.hang(self.s1, wish="Başqa mətn").json()["state"]["mine"]["wish_shared"])
        self.assertEqual(self.call(self.s2, "wishes").json()["total"], 0)

    def test_offensive_wish_is_refused_when_everyone_would_read_it(self):
        with mock.patch("apps.labs.yolka.service.contains_profanity", return_value=True):
            self.assertEqual(self.hang(self.s1, wish="pis söz", shared=True).status_code, 400)
        self.assertEqual(self.call(self.s1, "state").json()["state"]["mine"]["wish"], SECRET)

    def test_rim_head_hides_and_shows_a_wish(self):
        self.hang(self.s1, wish="Uyğunsuz yazı", shared=True)
        row = self.call(self.rim, "wishes").json()["items"][0]
        self.assertEqual((row["shared"], row["hidden"]), (True, False))
        self.assertIn("data-wish-hide-url", self.client_page(self.rim))
        self.assertNotIn("data-wish-hide-url", self.client_page(self.s2))
        body = {"id": row["id"], "hidden": True}
        for user in (self.s1, self.s2, self.teacher, self.dean):
            self.assertEqual(self.call(user, "wish_hide", data=body).status_code, 403)
        self.assertEqual(self.as_view_as(views.yolka_wish_hide, self.rim, "post").status_code, 403)
        self.assertEqual(self.call(self.s2, "wishes").json()["total"], 1)
        self.assertEqual(self.call(self.rim, "wish_hide", data=body).json(), {"success": True, "hidden": True})
        self.assertEqual(self.call(self.s2, "wishes").json()["items"], [])
        hidden = self.call(self.rim, "wishes").json()["items"][0]
        self.assertEqual((hidden["hidden"], hidden["at"]), (True, row["at"]))
        # Müəllif mətni dəyişsə də arzu gizli qalır; oyuncaq yolkadadır və müəllif vəziyyəti görür.
        state = self.hang(self.s1, wish="Başqa uyğunsuz yazı", shared=True).json()["state"]
        self.assertEqual((state["total"], state["mine"]["wish_hidden"]), (1, True))
        self.assertEqual(self.call(self.s2, "wishes").json()["total"], 0)
        self.call(self.rim, "wish_hide", data={**body, "hidden": False})
        self.assertEqual(self.call(self.s2, "wishes").json()["items"], [{"wish": "Başqa uyğunsuz yazı"}])
        logs = AuditLog.objects.filter(resource_type="yolka_wish", resource_id=row["id"])
        self.assertEqual(logs.count(), 2)
        self.assertFalse([log for log in logs if "uyğunsuz" in str(log.__dict__).lower()])

    def test_hiding_needs_an_ornament_of_this_university(self):
        with bypass_rls():
            other = build_world("yolkad")
            foreign = YolkaOrnament.objects.create(
                organization=other["org"], user=other["s1"], season=SEASON, kind="ball", color="red", wish="x", **SPOT
            )
        for pk in (str(foreign.pk), "səhv", None):
            self.assertEqual(self.call(self.rim, "wish_hide", data={"id": pk, "hidden": True}).status_code, 404)
        with bypass_rls():
            foreign.refresh_from_db()
        self.assertFalse(foreign.wish_hidden)

    def test_everyone_sees_who_hung_each_ornament(self):
        name = self.s1.get_full_name()
        self.assertTrue(name)
        for user in (self.s2, self.teacher, self.dean, self.rim):
            items = self.call(user, "state").json()["state"]["items"]
            # Yer, növ, rəng və ad — başqa heç nə (arzu, id, istifadəçi adı) yoxdur.
            self.assertEqual(items, [[SPOT["x"], SPOT["y"], 0, 0, name]])

    def test_only_the_rim_head_reads_the_wishes(self):
        self.assertTrue(access.is_rim_head(self.rim, self.org))
        self.assertFalse(access.is_rim_head(self.dean, self.org))
        self.assertFalse(access.is_rim_head(self.rim, build_world("yolkac")["org"]))
        res = self.call(self.rim, "wishes")
        self.assertEqual(res.status_code, 200, res.content)
        data = res.json()
        self.assertEqual(
            (data["total"], data["items"][0]["wish"], data["items"][0]["username"]), (1, SECRET, "yolka_s1")
        )
        # RİM rəhbərinin öz vəziyyətində və səhifəsində də başqasının arzusu yoxdur — yalnız ayrıca siyahıda.
        self.assertHidden(self.call(self.rim, "state"))
        page = self.client.get(reverse("accounts:yolka_page"))
        self.assertHidden(page)
        self.assertIn("data-wishes-load", page.content.decode())
        # Açılış audit jurnalına düşür, arzunun mətni isə yox.
        with bypass_rls():
            logs = AuditLog.objects.filter(resource_type="yolka_wishes")
            self.assertEqual(logs.count(), 1)
            self.assertNotIn("Gizli arzu", json.dumps(list(logs.values()), default=str))

    def client_page(self, user) -> str:
        self.client.force_login(user)
        return self.client.get(reverse("accounts:yolka_page")).content.decode()

    def test_view_as_never_shows_a_wish(self):
        res = self.as_view_as(views.yolka_wishes, self.rim)
        self.assertEqual((res.status_code, json.loads(res.content)["items"]), (200, []))
        own = self.as_view_as(views.yolka_state, self.s1)
        self.assertEqual(own.status_code, 200)
        self.assertNotIn("Gizli arzu", own.content.decode())
        self.assertTrue(json.loads(own.content)["state"]["mine"]["has_wish"])

    def test_inactive_or_demoted_rim_head_loses_access(self):
        from apps.organizations.models import Membership

        with bypass_rls():
            Membership.objects.filter(user=self.rim).update(is_active=False)
        res = self.call(self.rim, "wishes")
        self.assertIn(res.status_code, (200, 404))  # üzvlüyü olmayanın təşkilatı da seçilmir → «bağlıdır»
        self.assertNotIn("Gizli arzu", res.content.decode())
        with bypass_rls():
            Membership.objects.filter(user=self.rim).update(is_active=True, role=self.org.roles.get(name="rim_staff"))
        cache.clear()
        res = self.call(self.rim, "wishes")
        self.assertEqual((res.status_code, res.json()["items"]), (200, []))


class HomeBlockTests(YolkaBase):
    def render(self, user):
        request = RequestFactory().get("/")
        request.user, request.organization = user, self.org
        return Template("{% load yolka %}{% yolka_teaser %}").render(Context({"request": request}))

    def test_block_shows_hung_ornaments_without_inline_css_or_js(self):
        self.hang(self.s1, wish=SECRET)
        self.hang(self.teacher, kind="bell", color="gold", x=520, y=640)
        html = self.render(self.s2)
        self.assertIn("data-yolka-teaser", html)
        self.assertIn(reverse("accounts:yolka_page"), html)
        scene = json.loads(
            re.search(r'<script id="yolka-teaser-scene" type="application/json">(.*?)</script>', html, re.S)[1]
        )
        self.assertEqual((scene["total"], len(scene["items"]), scene["mine"]), (2, 2, None))
        self.assertIn(
            [520, 640, rules.KINDS.index("bell"), rules.COLORS.index("gold"), self.teacher.get_full_name()],
            scene["items"],
        )
        # Ən son asan ana səhifədə yazılır (telefonda siçan yoxdur).
        self.assertIn(f"Son oyuncağı asdı: {self.teacher.get_full_name()}", html)
        self.assertNotIn("Gizli arzu", html)
        # CSP: inline <style>, style="…", on*= və src-siz icra olunan <script> yoxdur.
        self.assertNotIn("<style", html)
        self.assertIsNone(re.search(r"\sstyle\s*=", html))
        self.assertIsNone(re.search(r"\son[a-z]+\s*=", html))
        for tag in re.findall(r"<script\b[^>]*>", html):
            self.assertTrue(" src=" in tag or 'type="application/json"' in tag, tag)
        # Qar yalnız blokun içindəki kətandadır.
        self.assertEqual(html.count("<canvas"), 2)
        self.assertIn("data-teaser-snow", html)
        # Öz oyuncağı ayrıca gəlir ki, kiçik yolkada vurğulansın.
        mine = json.loads(re.search(r'application/json">(.*?)</script>', self.render(self.s1), re.S)[1])["mine"]
        self.assertEqual((mine["x"], mine["y"]), (SPOT["x"], SPOT["y"]))

    def test_block_is_capped_and_hidden_out_of_season(self):
        rows = [
            YolkaOrnament(organization=self.org, user=user, season=SEASON, kind="ball", color="red", x=500, y=300)
            for user in (self.s1, self.s2, self.teacher, self.dean, self.rim)
        ]
        YolkaOrnament.objects.bulk_create(rows)
        with mock.patch.object(service, "TEASER_LIMIT", 3):
            scene = service.scene(self.org, SEASON, service.TEASER_LIMIT)
        self.assertEqual((len(scene["items"]), scene["total"]), (3, 5))
        with mock.patch("apps.labs.yolka.rules.season", return_value=None):
            self.assertEqual(self.render(self.s1).strip(), "")

    def test_home_page_carries_the_block(self):
        self.client.force_login(self.s1)
        res = self.client.get(reverse("accounts:profile"))
        self.assertEqual(res.status_code, 200)
        self.assertIn("data-yolka-teaser", res.content.decode())

    def test_scene_queries_never_load_the_wish_column(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        self.hang(self.s1, wish=SECRET)
        cache.clear()
        with CaptureQueriesContext(connection) as queries:
            service.scene(self.org, SEASON)
        self.assertTrue(queries.captured_queries)
        self.assertFalse([q["sql"] for q in queries.captured_queries if '"wish"' in q["sql"]])

    def test_winter_mode_switch_hides_the_block_only_for_that_user(self):
        from apps.labs.templatetags.yolka import winter_cookie

        def html(user, cookies):
            request = RequestFactory().get("/")
            request.user, request.organization = user, self.org
            request.COOKIES.update(cookies)
            source = "{% load yolka %}{% winter_toggle %}|{% yolka_teaser %}"
            return Template(source).render(Context({"request": request})).split("|", 1)

        off = {winter_cookie(self.s1): "off"}
        toggle, block = html(self.s1, {})
        self.assertIn('aria-checked="true"', toggle)
        self.assertIn("data-yolka-teaser", block)
        with self.assertNumQueries(0):
            toggle, block = html(self.s1, off)
        self.assertIn('aria-checked="false"', toggle)
        self.assertNotIn("data-yolka-teaser", block)
        # Eyni brauzerdə başqa istifadəçinin seçiminə toxunmur.
        self.assertIn("data-yolka-teaser", html(self.s2, off)[1])
        # Yolka ümumiyyətlə söndürülübsə açar da görünmür.
        with mock.patch("apps.labs.yolka.rules.current_season", return_value=None):
            self.assertNotIn("data-winter-toggle", html(self.s1, {})[0])

    def test_staff_may_hang_every_ornament(self):
        for user in (self.teacher, self.dean, self.rim):
            for kind in rules.KINDS:
                self.assertEqual(self.hang(user, kind=kind).status_code, 200, kind)
        self.assertEqual({k for _f, _l, kinds in rules.TIERS for k in kinds}, set(rules.KINDS))
        self.assertEqual(set(rules.KIND_LABELS), set(rules.KINDS))
