"""«Ayın tələbə işi» (2026-12-26): kim, kimə və nə vaxt səs verir, nə məxfi qalır, qalib necə hesablanır."""

import json
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from unittest import mock

from django.contrib.auth import get_user_model
from django.db import IntegrityError, close_old_connections, connection, transaction
from django.test import TestCase, TransactionTestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

import pytest

from apps.announcements.tests.world import build_world, client_for, member
from apps.audit.models import AuditLog
from apps.labs.exhibition import vote
from apps.labs.exhibition.service import Viewer
from apps.labs.models import Exhibition, ExhibitionVote, ExhibitionWork
from core.rate_limit import _RATE_LIMIT_FALLBACK_CACHE
from core.rls import bypass_rls


def make_hall(org, owner, **fields):
    data = {"title": "Yaz sərgisi", "is_open": True, "is_approved": True, **fields}
    return Exhibition.objects.create(organization=org, created_by=owner, **data)


def make_work(hall, author, title="Nar", **fields):
    data = {"status": "approved", "image": "x.jpg", "thumb": "y.jpg", **fields}
    return ExhibitionWork.objects.create(
        organization=hall.organization, exhibition=hall, submitted_by=author, title=title, author="Aysel", **data
    )


class SocialBase(TestCase):
    def setUp(self):
        super().setUp()
        _RATE_LIMIT_FALLBACK_CACHE.clear()  # sorğu limiti testdən testə yığılmasın

    @classmethod
    def setUpTestData(cls):
        cls.world = build_world("exs")
        cls.org, cls.s1, cls.s2 = cls.world["org"], cls.world["s1"], cls.world["s2"]
        cls.teacher = cls.world["t1"]
        cls.other = build_world("exo")
        with bypass_rls():
            cls.hall = make_hall(cls.org, cls.teacher)
            cls.nar = make_work(cls.hall, cls.s1)
            cls.gul = make_work(cls.hall, cls.s2, "Gül")
            cls.foreign_hall = make_hall(cls.other["org"], cls.other["t1"])
            cls.foreign = make_work(cls.foreign_hall, cls.other["s1"], "Yad iş")

    def call(self, user, name, *args, data=None, org=None):
        client = client_for(org or self.org, user)
        url = reverse(f"labs:{name}", args=args)
        if data is None:
            return client.get(url)
        return client.post(url, data=json.dumps(data), content_type="application/json")

    def view_as(self, target):
        """Superadmin hədəfin adından baxır — həqiqi middleware ilə."""
        root = get_user_model().objects.create_superuser("exs_root", "exs_root@qku.edu.az", "RootPass123!")
        client = client_for(self.org, root)
        client.post(reverse("accounts:view_as_start"), {"user_id": target.pk, "org": self.org.pk})
        self.assertIn("view_as_state", client.session)
        return client


class VoteTests(SocialBase):
    def cast(self, user, work):
        return self.call(user, "exhibition_vote", data={"work": str(getattr(work, "pk", work))})

    def votes(self, work, count, month, start=0):
        with bypass_rls():
            for n in range(start, start + count):
                user = get_user_model().objects.create_user(f"v{month:%m}_{n}", f"v{month:%m}_{n}@qku.edu.az")
                ExhibitionVote.objects.create(organization=self.org, user=user, work=work, month=month)

    def december(self):
        patcher = mock.patch.object(vote, "month_of", return_value=date(2026, 12, 1))
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_one_vote_a_month_that_can_be_moved(self):
        with bypass_rls():
            third = make_work(self.hall, member(self.org, "exs_s3", "student"), "Üçüncü")
        res = self.cast(self.s1, self.gul)
        self.assertEqual((res.status_code, res.json()["mine"]["work"]), (200, str(self.gul.pk)), res.content)
        self.assertEqual(self.cast(self.s1, self.gul).status_code, 200)
        self.assertEqual(self.cast(self.s1, third).status_code, 200)
        with bypass_rls():
            self.assertEqual(ExhibitionVote.objects.get().work_id, third.pk)
            logs = AuditLog.objects.filter(resource_type="ExhibitionVote")
            self.assertEqual(logs.count(), 2, "təkrar eyni səs qeyd yaratmır")
            text = json.dumps(list(logs.values("resource_repr", "old_values", "new_values", "changes")), default=str)
        for secret in (str(third.pk), str(self.gul.pk), "Üçüncü", "Gül"):
            self.assertNotIn(secret, text)
        self.assertEqual(self.call(self.s1, "exhibition_vote").json()["mine"]["work"], str(third.pk))

    def test_the_database_keeps_one_vote_per_month(self):
        row = {"organization": self.org, "user": self.s1, "month": date(2026, 12, 1)}
        with bypass_rls():
            ExhibitionVote.objects.create(work=self.gul, **row)
            with self.assertRaises(IntegrityError), transaction.atomic():
                ExhibitionVote.objects.create(work=self.nar, **row)

    def test_only_students_and_not_for_themselves(self):
        self.assertEqual(self.cast(self.s1, self.nar).status_code, 403)
        for user in (self.teacher, self.world["dean"]):
            self.assertEqual(self.cast(user, self.gul).status_code, 403)
            self.assertFalse(self.call(user, "exhibition_vote").json()["can_vote"])
            self.assertEqual(self.call(user, "exhibition_vote_hall", self.hall.pk).json()["works"], [])
        self.assertEqual(self.call(self.s1, "exhibition_vote_hall", self.hall.pk).json()["works"], [str(self.gul.pk)])
        res = self.client.get(reverse("labs:exhibition_vote"))
        self.assertEqual(res.status_code, 302)

    def test_hidden_foreign_and_staff_works_cannot_be_chosen(self):
        with bypass_rls():
            cases = [
                make_work(self.hall, self.s2, "Gözləyir", status="pending"),
                make_work(self.hall, self.teacher, "Müəllimin işi"),
                make_work(make_hall(self.org, self.teacher, is_open=False), self.s2),
                make_work(make_hall(self.org, self.teacher, is_approved=False), self.s2),
                make_work(make_hall(self.org, self.teacher, is_archived=True), self.s2),
                make_work(make_hall(self.org, self.teacher, theme="memorial"), self.s2),
                self.foreign,
                "history-nizami",
                "",
            ]
        for work in cases:
            self.assertEqual(self.cast(self.s1, work).status_code, 404, work)
        self.assertEqual(self.call(self.s1, "exhibition_vote_hall", self.foreign_hall.pk).json()["works"], [])
        with bypass_rls():
            self.assertFalse(ExhibitionVote.objects.exists())

    def test_view_as_neither_writes_nor_reveals_the_vote(self):
        self.cast(self.s1, self.gul)
        client = self.view_as(self.s1)
        res = client.post(
            reverse("labs:exhibition_vote"), json.dumps({"work": str(self.gul.pk)}), content_type="application/json"
        )
        self.assertEqual(res.status_code, 403)
        res = client.get(reverse("labs:exhibition_vote"))
        self.assertEqual((res.status_code, res.json()["mine"], res.json()["can_vote"]), (200, None, False))
        self.assertNotIn(str(self.gul.pk), res.content.decode())

    def test_running_month_shows_no_numbers(self):
        self.december()
        self.votes(self.gul, 5, date(2026, 12, 1))
        data = self.call(self.s1, "exhibition_vote").json()
        self.assertIsNone(data["winner"])
        self.assertNotIn("votes", json.dumps(data))

    def test_winner_of_the_last_month_needs_three_votes_and_ties_show_everyone(self):
        self.december()
        november = date(2026, 11, 1)
        self.votes(self.gul, 2, november)
        self.assertIsNone(self.call(self.s1, "exhibition_vote").json()["winner"])
        self.votes(self.gul, 1, november, start=2)
        self.votes(self.nar, 3, november, start=10)
        won = self.call(self.teacher, "exhibition_vote").json()["winner"]
        self.assertEqual((won["month"], won["votes"]), ("2026-11", 3))
        self.assertEqual({w["title"] for w in won["works"]}, {"Nar", "Gül"})
        self.votes(self.nar, 1, november, start=20)
        won = self.call(self.teacher, "exhibition_vote").json()["winner"]
        self.assertEqual(([w["title"] for w in won["works"]], won["votes"]), (["Nar"], 4))
        self.assertNotIn("v11_", json.dumps(won))
        self.assertIsNone(self.call(self.other["s1"], "exhibition_vote", org=self.other["org"]).json()["winner"])
        with bypass_rls():
            ExhibitionWork.objects.filter(pk=self.nar.pk).update(status="rejected")
        won = self.call(self.teacher, "exhibition_vote").json()["winner"]
        self.assertEqual([w["title"] for w in won["works"]], ["Gül"], "divardan götürülən iş göstərilmir")

    def test_winner_query_count_does_not_grow(self):
        self.december()
        self.votes(self.gul, 3, date(2026, 11, 1))
        with bypass_rls():
            viewer = Viewer(self.s1, self.org)
            with CaptureQueriesContext(
                connection,
            ) as one:
                vote.winner(viewer)
            for n in range(4):
                self.votes(make_work(self.hall, self.s2, f"İş {n}"), 3, date(2026, 11, 1), start=100 + n * 10)
            with CaptureQueriesContext(connection) as many:
                self.assertEqual(len(vote.winner(viewer)["works"]), 5)
        self.assertEqual(len(one), len(many))

    def test_month_follows_baku_time(self):
        self.assertEqual(vote.month_of(datetime(2026, 11, 30, 19, 59, tzinfo=timezone.utc)), date(2026, 11, 1))
        self.assertEqual(vote.month_of(datetime(2026, 11, 30, 20, 0, tzinfo=timezone.utc)), date(2026, 12, 1))

    def test_a_vote_for_a_hidden_work_can_be_given_again(self):
        self.cast(self.s1, self.gul)
        with bypass_rls():
            ExhibitionWork.objects.filter(pk=self.gul.pk).update(status="pending")
        self.assertEqual(self.call(self.s1, "exhibition_vote").json()["mine"], {"work": "", "title": ""})


@pytest.mark.postgres
class SimultaneousVoteTests(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("Real row locks require PostgreSQL")

    def test_parallel_votes_leave_one_row(self):
        world = build_world("exp")
        org, voter = world["org"], world["s1"]
        with bypass_rls():
            hall = make_hall(org, world["t1"])
            works = [make_work(hall, world["s2"], f"İş {n}") for n in range(4)]
        barrier = threading.Barrier(4)

        def run(work):
            close_old_connections()
            try:
                with bypass_rls():
                    barrier.wait(timeout=10)
                    return vote.cast(Viewer(voter, org), str(work.pk))["work"]
            finally:
                connection.close()

        with ThreadPoolExecutor(max_workers=4) as pool:
            done = [future.result(timeout=30) for future in [pool.submit(run, work) for work in works]]
        self.assertEqual(done, [str(work.pk) for work in works])
        with bypass_rls():
            self.assertEqual(ExhibitionVote.objects.filter(user=voter).count(), 1)
