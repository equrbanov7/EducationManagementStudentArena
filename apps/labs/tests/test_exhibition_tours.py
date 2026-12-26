"""Müəllimin turu (2026-12-26): kim qurur, kim açır, bağlanan əsər necə gizlənir, xatirə zalında sual niyə yoxdur."""

import json
import uuid

from django.db import IntegrityError, connection, transaction
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from apps.announcements.tests.world import member
from apps.audit.models import AuditLog
from apps.labs.exhibition import tours
from apps.labs.exhibition.service import Viewer
from apps.labs.models import Exhibition, ExhibitionTour, ExhibitionTourStop, ExhibitionWork
from apps.notifications.models import InAppNotification
from core.rls import bypass_rls

from .test_exhibition_vote import SocialBase, make_hall, make_work


class TourTests(SocialBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.colleague = member(cls.org, "exs_t2", "teacher", unit=cls.world["chair_a"])
            cls.head = member(cls.org, "exs_head", "chair_head", unit=cls.world["chair_a"])
            cls.stranger = member(cls.org, "exs_dean2", "dean", unit=cls.world["f2"])

    def payload(self, *works, **data):
        stops = [{"work": str(getattr(work, "pk", work))} for work in works or (self.nar, self.gul, "history-nizami")]
        return {"title": "Rəng haqqında", "intro": "Giriş", "stops": stops, **data}

    def create(self, user=None, payload=None):
        return self.call(user or self.teacher, "exhibition_tours", data=payload or self.payload())

    def tour(self, **data):
        res = self.create(payload=self.payload(**data))
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()["tour"]

    def approve(self, pk, user=None, version=None):
        user = user or self.head
        version = version or self.call(user, "exhibition_tour", pk).json().get("tour", {}).get("version", "")
        return self.call(user, "exhibition_tour_approve", pk, data={"version": version})

    def open_tour(self, **data):
        """Müəllimin turu, kafedra müdiri təsdiqləyib."""
        made = self.tour(**data)
        self.assertEqual(self.approve(made["id"]).status_code, 200)
        return made

    def test_unapproved_tour_is_hidden_from_everyone_but_the_author_and_the_approver(self):
        made = self.tour(title="Gizli ad")
        self.assertFalse(made["is_approved"])
        for user in (self.s1, self.colleague, self.stranger):
            res = self.call(user, "exhibition_tour", made["id"])
            self.assertEqual((res.status_code, res.json()["message"]), (403, "Tur hələ təsdiqlənməyib."))
            self.assertNotIn("Gizli", res.content.decode())
            self.assertNotIn("Gizli", self.call(user, "exhibition_tours").content.decode())
            self.assertEqual(self.approve(made["id"], user, "x").status_code, 403)
        self.assertEqual(self.approve(made["id"], self.teacher).status_code, 403, "müəllim özü təsdiqləmir")
        for user in (self.head, self.world["dean"]):
            queue = self.call(user, "exhibition_tours").json()
            self.assertEqual([(t["id"], t["stops"]) for t in queue["pending"]], [(made["id"], 3)])
            self.assertTrue(self.call(user, "exhibition_tour", made["id"]).json()["tour"]["can_approve"])
        self.assertEqual(self.approve(made["id"]).status_code, 200)
        self.assertEqual(self.call(self.s1, "exhibition_tour", made["id"]).status_code, 200)
        self.assertEqual(self.call(self.head, "exhibition_tours").json()["pending"], [])
        with bypass_rls():
            row = ExhibitionTour.objects.get()
            self.assertEqual((row.approved_by_id, row.approved_at is not None), (self.head.pk, True))
            told = InAppNotification.objects.filter(link__contains=made["id"]).values_list("recipient_id", flat=True)
            self.assertEqual(set(told), {self.head.pk, self.teacher.pk})

    def test_every_change_by_the_teacher_closes_the_tour_again(self):
        made = self.open_tour()
        same = {"title": "Rəng haqqında", "intro": "Giriş"}
        base = [{"work": str(self.nar.pk)}, {"work": str(self.gul.pk)}, {"work": "history-nizami"}]
        changes = [
            {**same, "title": "Başqa", "stops": base},
            {**same, "intro": "Yeni", "stops": base},
            {**same, "stops": [{**base[0], "note": "Qeyd"}, *base[1:]]},
            {**same, "stops": [{**base[0], "question": "Sual?"}, *base[1:]]},
            {**same, "stops": base[::-1]},
        ]
        for change in changes:
            res = self.call(self.teacher, "exhibition_tour", made["id"], data={**same, "stops": base})
            self.approve(made["id"])
            res = self.call(self.teacher, "exhibition_tour", made["id"], data={**same, "stops": base})
            self.assertTrue(res.json()["tour"]["is_approved"], "dəyişiklik yoxdursa təsdiq qalır")
            res = self.call(self.teacher, "exhibition_tour", made["id"], data=change)
            self.assertFalse(res.json()["tour"]["is_approved"], change)
            self.assertEqual(self.call(self.s1, "exhibition_tour", made["id"]).status_code, 403)
        with bypass_rls():
            row = ExhibitionTour.objects.get()
            self.assertEqual((row.approved_by, row.approved_at), (None, None))

    def test_approver_opens_only_what_was_read(self):
        made = self.tour()
        seen = self.call(self.head, "exhibition_tour", made["id"]).json()["tour"]["version"]
        self.call(self.teacher, "exhibition_tour", made["id"], data=self.payload(title="Sonradan dəyişdi"))
        self.assertEqual(self.approve(made["id"], version=seen).status_code, 409)
        self.assertEqual(self.call(self.s1, "exhibition_tour", made["id"]).status_code, 403)
        self.assertEqual(self.approve(made["id"]).status_code, 200)

    def test_approvers_own_tour_is_open_at_once(self):
        made = self.create(self.head).json()["tour"]
        self.assertTrue(made["is_approved"])
        self.assertEqual(self.call(self.s1, "exhibition_tour", made["id"]).status_code, 200)
        res = self.call(self.head, "exhibition_tour", made["id"], data=self.payload(title="Yeni"))
        self.assertTrue(res.json()["tour"]["is_approved"])

    def test_approver_reads_the_notes_of_closed_works(self):
        made = self.tour(stops=[{"work": str(self.nar.pk), "note": "Gizli qeyd"}, {"work": "it-a"}, {"work": "it-b"}])
        with bypass_rls():
            Exhibition.objects.filter(pk=self.hall.pk).update(is_open=False)
        stop = self.call(self.head, "exhibition_tour", made["id"]).json()["tour"]["stops"][0]
        self.assertEqual((stop["available"], stop["title"], stop["note"]), (False, "", "Gizli qeyd"))

    def test_teacher_builds_and_a_member_opens_it_by_link(self):
        stops = [
            {"work": str(self.nar.pk), "note": "Fona baxın.\nSonra işığa.", "question": "Hansı rəng üstündür?"},
            {"work": "heroes-wcuroyad", "note": "Bir dəqiqə dayanın."},
            {"work": "history-nizami"},
        ]
        made = self.open_tour(stops=stops)
        data = self.call(self.s2, "exhibition_tour", made["id"]).json()["tour"]
        self.assertEqual((data["can_edit"], data["can_delete"], data["title"]), (False, False, "Rəng haqqında"))
        self.assertEqual([s["hall"] for s in data["stops"]], [str(self.hall.pk), "heroes", "history"])
        self.assertEqual(data["stops"][0]["note"], "Fona baxın.\nSonra işığa.")
        self.assertEqual(data["stops"][0]["question"], "Hansı rəng üstündür?")
        self.assertEqual(self.call(self.s2, "exhibition_tours").json()["tours"], [], "başqasının turu siyahıda deyil")
        mine = self.call(self.teacher, "exhibition_tours").json()
        self.assertEqual((mine["can_create"], mine["tours"][0]["stops"]), (True, 3))
        self.assertTrue(made["can_edit"])

    def test_only_hall_creators_build_tours(self):
        self.assertEqual(self.create(self.s1).status_code, 403)
        self.assertFalse(self.call(self.s1, "exhibition_tours").json()["can_create"])

    def test_link_is_for_signed_in_members_of_the_same_organization(self):
        made = self.open_tour()
        url = reverse("labs:exhibition_tour", args=[made["id"]])
        self.assertEqual(self.client.get(url).status_code, 302)
        for user in (self.other["s1"], self.other["t1"], self.other["dean"]):
            res = self.call(user, "exhibition_tour", made["id"], org=self.other["org"])
            self.assertEqual(res.status_code, 404)
            self.assertEqual(self.call(user, "exhibition_tours", org=self.other["org"]).json()["pending"], [])
            res = self.call(user, "exhibition_tour_approve", made["id"], data={"version": "x"}, org=self.other["org"])
            self.assertEqual(res.status_code, 404)
            res = self.call(user, "exhibition_tour_delete", made["id"], data={}, org=self.other["org"])
            self.assertEqual(res.status_code, 404)
        self.assertEqual(self.call(self.s1, "exhibition_tour", uuid.uuid4()).status_code, 404)

    def test_works_that_close_later_disappear_from_the_tour(self):
        made = self.open_tour(
            stops=[{"work": str(w.pk), "note": f"Qeyd {w.title}"} for w in (self.nar, self.gul)]
            + [{"work": "it-eniac"}]
        )
        hide = [
            (ExhibitionWork, self.nar.pk, {"status": "pending"}, {"status": "approved"}, 2),
            (Exhibition, self.hall.pk, {"is_open": False}, {"is_open": True}, 1),
            (Exhibition, self.hall.pk, {"is_approved": False}, {"is_approved": True}, 1),
            (Exhibition, self.hall.pk, {"is_archived": True}, {"is_archived": False}, 1),
        ]
        for model, pk, off, on, left in hide:
            with bypass_rls():
                model.objects.filter(pk=pk).update(**off)
            res = self.call(self.s2, "exhibition_tour", made["id"])
            self.assertEqual(len(res.json()["tour"]["stops"]), left, off)
            self.assertNotIn("Nar", res.content.decode())
            own = self.call(self.teacher, "exhibition_tour", made["id"]).json()["tour"]["stops"]
            self.assertEqual((len(own), own[0]["available"], own[0]["title"]), (3, False, ""))
            # bağlı dayanacaq redaktəyə mane olmur
            again = {"title": "Yeni ad", "stops": [{"work": s["work"], "note": s["note"]} for s in own]}
            self.assertEqual(self.call(self.teacher, "exhibition_tour", made["id"], data=again).status_code, 200)
            with bypass_rls():
                model.objects.filter(pk=pk).update(**on)
            self.assertEqual(self.approve(made["id"]).status_code, 200)
        self.assertEqual(len(self.call(self.s2, "exhibition_tour", made["id"]).json()["tour"]["stops"]), 3)

    def test_stops_are_checked(self):
        with bypass_rls():
            pending = make_work(self.hall, self.s2, "Gözləyir", status="pending")
            closed = make_work(make_hall(self.org, self.colleague, is_open=False), self.s2)
        rest = ("history-nizami", "it-eniac")
        bad = [
            self.payload(self.nar, self.gul),
            self.payload(*[f"history-a{n}" for n in range(11)]),
            self.payload(self.nar, self.nar, self.gul),
            self.payload(pending, *rest),
            self.payload(closed, *rest),
            self.payload(self.foreign, *rest),
            self.payload("nowhere-x", *rest),
            self.payload("m-" + str(self.nar.pk), *rest),
            self.payload("history-nizami\n", *rest[1:], self.nar),
            self.payload(stops="x"),
            self.payload(stops=[1, 2, 3]),
            self.payload(title="  "),
        ]
        for data in bad:
            self.assertEqual(self.create(payload=data).status_code, 400, data)
        with bypass_rls():
            self.assertFalse(ExhibitionTour.objects.exists())

    def test_no_question_in_memorial_halls(self):
        with bypass_rls():
            memorial = make_work(make_hall(self.org, self.teacher, theme="memorial"), self.teacher)
        for work in ("heroes-wcuroyad", str(memorial.pk)):
            stops = [{"work": work, "question": "Sual?"}, {"work": "it-eniac"}, {"work": str(self.nar.pk)}]
            self.assertEqual(self.create(payload=self.payload(stops=stops)).status_code, 400)
        made = self.open_tour(
            stops=[{"work": str(self.nar.pk), "question": "Sual?"}, {"work": "it-a"}, {"work": "it-b"}]
        )
        with bypass_rls():
            Exhibition.objects.filter(pk=self.hall.pk).update(theme="memorial")
        self.assertEqual(self.call(self.s2, "exhibition_tour", made["id"]).json()["tour"]["stops"][0]["question"], "")
        row = {"organization": self.org, "tour_id": made["id"], "position": 9}
        with bypass_rls(), self.assertRaises(IntegrityError), transaction.atomic():
            ExhibitionTourStop.objects.create(exhibit="heroes-x", question="Sual?", **row)

    def test_only_the_author_edits_and_deletes(self):
        made = self.tour()
        for user in (self.colleague, self.world["dean"], self.s1):
            self.assertEqual(self.call(user, "exhibition_tour", made["id"], data=self.payload()).status_code, 403)
            self.assertEqual(self.call(user, "exhibition_tour_delete", made["id"], data={}).status_code, 403)
        change = self.payload("it-eniac", self.gul, self.nar, title="Yeni")
        res = self.call(self.teacher, "exhibition_tour", made["id"], data=change)
        self.assertEqual(
            [s["work"] for s in res.json()["tour"]["stops"]], ["it-eniac", str(self.gul.pk), str(self.nar.pk)]
        )
        self.assertEqual(self.call(self.teacher, "exhibition_tour_delete", made["id"], data={}).status_code, 200)
        self.assertEqual(self.call(self.teacher, "exhibition_tour", made["id"]).status_code, 404)
        with bypass_rls():
            self.assertFalse(ExhibitionTourStop.objects.exists())
            actions = AuditLog.objects.filter(resource_type="ExhibitionTour").values_list("action", flat=True)
            self.assertEqual(sorted(actions), sorted(["create", "update", "delete"]))

    def test_view_as_reads_but_never_writes(self):
        made = self.tour()
        client = self.view_as(self.teacher)
        body = {"data": json.dumps(self.payload()), "content_type": "application/json"}
        for name, args in (
            ("exhibition_tours", []),
            ("exhibition_tour", [made["id"]]),
            ("exhibition_tour_delete", [made["id"]]),
        ):
            self.assertEqual(client.post(reverse(f"labs:{name}", args=args), **body).status_code, 403, name)
        data = client.get(reverse("labs:exhibition_tour", args=[made["id"]])).json()["tour"]
        self.assertEqual((data["can_edit"], data["can_delete"]), (False, False))

    def test_view_as_an_approver_cannot_approve_or_read_the_queue(self):
        made = self.tour()
        client = self.view_as(self.head)
        listing = client.get(reverse("labs:exhibition_tours")).json()
        self.assertEqual((listing["pending"], listing["is_approver"]), ([], False))
        url = reverse("labs:exhibition_tour_approve", args=[made["id"]])
        self.assertEqual(client.post(url, "{}", content_type="application/json").status_code, 403)
        self.assertEqual(client.get(reverse("labs:exhibition_tour", args=[made["id"]])).status_code, 403)
        with bypass_rls():
            self.assertFalse(ExhibitionTour.objects.get().is_approved)

    def test_queue_does_not_query_per_tour(self):
        self.tour()
        with bypass_rls():
            tours.list_mine(Viewer(self.head, self.org))  # bölmə ağacının keşi dolsun
        counts = []
        for _ in range(2):
            self.tour()
            self.tour()
            with bypass_rls(), CaptureQueriesContext(connection) as seen:
                tours.list_mine(Viewer(self.head, self.org))
            counts.append(len(seen))
        self.assertEqual(counts[0], counts[1])

    def test_opening_does_not_query_per_stop(self):
        with bypass_rls():
            works = [make_work(make_hall(self.org, self.teacher), self.s1, f"İş {n}") for n in range(10)]
            viewer = Viewer(self.teacher, self.org)
            counts = []
            for size in (3, 10):
                stops = [{"work": str(work.pk)} for work in works[:size]]
                made = tours.create_tour(viewer, {"title": "T", "stops": stops})
                with CaptureQueriesContext(connection) as seen:
                    tours.open_tour(viewer, made["id"])
                counts.append(len(seen))
        self.assertEqual(counts[0], counts[1])
