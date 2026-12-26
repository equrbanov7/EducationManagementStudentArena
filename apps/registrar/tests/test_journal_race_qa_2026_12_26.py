"""QA 2026-12-26 («race») — jurnala EYNİ VAXTDA yazma, server tərəfi. Real HTTP ucları, real paralel tranzaksiyalar.

* sırası dəyişmiş sorğular: müəllimin SON seçimi qalır, adi təkrar heç nə yazmır;
* seyfdə qalmış köhnə nüsxə başqa cihazdakı sonrakı seçimi əvəz etmir;
* dərs silinərkən yazılan qeyd izsiz itmir, qayıb saatı düzgün qalır, sağlam xanalar yazılır;
* kilid növbəsində gözləyən yazı bağlanmış jurnala düşmür.
"""

from __future__ import annotations

import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from unittest import mock

from django.core.cache import cache
from django.db import close_old_connections, connection, connections, transaction
from django.test import Client, SimpleTestCase, TestCase, TransactionTestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone

import pytest

from apps.audit.models import AuditLog
from apps.registrar import gradebook, gradebook_lessons, journal_close, journal_mark_version, passive_autofill
from apps.registrar.models import AssessmentScheme, CourseOffering, Enrollment, JournalUnwrittenCell, Lesson, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from apps.registrar.tests.test_journal_shares_2026_10_26 import _add_student
from core.rls import bypass_rls, journal_unlock


def ms(moment):
    return str(int(moment.timestamp() * 1000))


class Kit:
    """Vərəqin göndərdiyi sahələrlə eyni POST-lar (journal_grid_autosave.js / journal_unsent.js)."""

    def build(self, prefix):
        with bypass_rls():
            _setup_offering(self, prefix)
            self.e1 = self.enrollment
            self.e2 = _add_student(self, f"{prefix}_s2")
            self.l1, self.l2 = (
                gradebook.create_lesson(
                    offering=self.offering,
                    date=timezone.localdate(),
                    kind="seminar",
                    start_time=start,
                    created_by=self.teacher,
                    allow_past=True,
                )
                for start in ("08:30", "10:10")
            )

    def login(self, user):
        client = Client(raise_request_exception=False)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def cell(self, lesson, enrollment, value, seen="", sent="", **times):
        """``value`` / ``seen`` / ``sent`` — ``status|bal``; ``times`` — ``seen_at``, ``picked``, ``chosen``."""
        key = f"{lesson.pk}__{enrollment.pk}"
        status, _sep, score = value.partition("|")
        data = {f"att__{key}": status, f"score__{key}": score, f"orig__{key}": seen}
        if sent:
            data[f"origsent__{key}"] = sent
        if times.get("seen_at"):
            data[f"seen__{key}"] = ms(times["seen_at"])
        if times.get("picked"):
            data[f"picked__{key}"] = ms(times["picked"])
        if times.get("chosen"):
            data[f"chosen__{key}"] = ms(times["chosen"])
            data[f"age__{key}"] = str(max(0, int((timezone.now() - times["chosen"]).total_seconds())))
        return data

    def save(self, *cells, client=None):
        data = {"action": "save_marks", "autosave": "1", "page_user": str(self.teacher.pk)}
        data["until_ms"] = ms(timezone.now() + timedelta(seconds=30))
        for item in cells:
            data |= item
        url = reverse("registrar:journal_detail", args=[self.offering.id])
        return (client or self.login(self.teacher)).post(url, data)

    def delete(self, lesson, client):
        url = reverse("registrar:journal_lesson_action", args=[self.offering.id, lesson.id])
        return client.post(url, {"action": "delete_lesson"})

    def mark(self, lesson, enrollment):
        with bypass_rls():
            return LessonMark.objects.filter(lesson_id=lesson.id, enrollment=enrollment).first()

    def db(self, lesson, enrollment):
        mark = self.mark(lesson, enrollment)
        return "" if mark is None else f"{mark.status}|{'' if mark.score is None else int(mark.score)}"

    def rows(self):
        with bypass_rls():
            found = JournalUnwrittenCell.objects.filter(offering=self.offering, resolved_at__isnull=True)
            return sorted(found.values_list("value", flat=True))

    def hours(self, enrollment):
        with bypass_rls():
            return Enrollment.objects.get(pk=enrollment.pk).absence_hours

    def age(self, lesson, **delta):
        """Xananın hər iki saatını keçmişə çək (vərəq onu çoxdan görüb)."""
        moment = timezone.now() - timedelta(**delta)
        with bypass_rls(), transaction.atomic(), journal_unlock():
            LessonMark.objects.filter(lesson=lesson).update(created_at=moment, updated_at=moment)


@override_settings(JOURNAL_TEACHER_FULL_EDIT=True)
class ReorderedRequestsTest(Kit, TestCase):
    def setUp(self):
        cache.clear()
        self.build("jrq")

    def _change_back(self, base, other):
        """``base`` → ``other`` (yavaş sorğu) → yenidən ``base`` (səhifə gizlənib). Qaytarır: iki göndəriş."""
        self.save(self.cell(self.l1, self.e1, base))
        self.age(self.l1, minutes=2)
        now = timezone.now()
        seen = now - timedelta(seconds=60)
        back = now - timedelta(seconds=2)
        slow = self.cell(self.l1, self.e1, other, base, seen_at=seen, picked=now - timedelta(seconds=5))
        last = self.cell(self.l1, self.e1, base, base, other, seen_at=seen, picked=back, chosen=back)
        return slow, last

    def test_last_choice_survives_the_late_older_request(self):
        for base, other in (("present|", "absent|"), ("present|9", "present|2"), ("absent|", "present|")):
            with self.subTest(base=base, other=other):
                with bypass_rls():
                    LessonMark.objects.all().delete()
                slow, last = self._change_back(base, other)
                before = self.mark(self.l1, self.e1)
                body = self.save(last).json()
                self.assertEqual((body["ok"], body["safe"], body["unwritten_cells"]), (True, True, []))
                after = self.mark(self.l1, self.e1)
                self.assertEqual(before.created_at, after.created_at)  # kilid saatı yerindədir
                self.assertGreater(after.updated_at, before.updated_at)
                self.save(slow)
                self.assertEqual(self.db(self.l1, self.e1), base)
                self.assertEqual(self.rows(), [])  # köhnə seçim «Yazılmamış qeyd» deyil

    def test_normal_order_still_ends_with_the_last_choice(self):
        slow, last = self._change_back("present|", "absent|")
        self.save(slow)
        self.assertEqual(self.db(self.l1, self.e1), "absent|")
        self.save(last)
        self.assertEqual(self.db(self.l1, self.e1), "present|")

    def test_frozen_presence_is_not_reopened_and_does_not_fail(self):
        """24 saatı keçmiş i/e: trigger xananı dondurub — təkrar seçim 500 vermir, kilid saatı dəyişmir."""
        self.save(self.cell(self.l1, self.e1, "present|"))
        self.age(self.l1, days=3)
        before = self.mark(self.l1, self.e1)
        now = timezone.now()
        response = self.save(self.cell(self.l1, self.e1, "present|", "present|", "absent|", seen_at=now, picked=now))
        self.assertEqual((response.status_code, response.json()["ok"]), (200, True))
        self.assertEqual(self.mark(self.l1, self.e1).created_at, before.created_at)
        late = self.save(self.cell(self.l1, self.e1, "absent|", "present|", seen_at=now, picked=timezone.now()))
        self.assertEqual((late.status_code, self.db(self.l1, self.e1)), (409, "present|"))

    def test_plain_repeats_write_nothing(self):
        chosen = timezone.now() - timedelta(seconds=3)
        first = self.cell(self.l1, self.e1, "present|7", seen_at=chosen, picked=chosen)
        self.save(first)
        lost_answer = self.cell(self.l1, self.e1, "present|7", "", "present|7", picked=chosen, chosen=chosen)
        slow, last = self._change_back("present|7", "absent|")
        self.save(last)
        for name, packet in (("eyni sorğu", first), ("cavabı itib", lost_answer), ("son seçimin təkrarı", last)):
            with self.subTest(name):
                before = self.mark(self.l1, self.e1)
                client = self.login(self.teacher)
                with CaptureQueriesContext(connection) as queries:
                    self.assertTrue(self.save(packet, client=client).json()["ok"])
                writes = [q["sql"] for q in queries if q["sql"].startswith('UPDATE "registrar_lessonmark"')]
                after = self.mark(self.l1, self.e1)
                self.assertEqual(writes, [])
                self.assertEqual((before.updated_at, before.created_at), (after.updated_at, after.created_at))

    def test_older_choice_of_a_new_cell_is_not_listed_as_unwritten(self):
        """Boş xana: q/b yolda ikən 8 bal seçilib və əvvəl çatıb. q/b-ni müəllim özü əvəz edib — siyahıya düşmür."""
        now = timezone.now()
        seen, back = now - timedelta(seconds=30), now - timedelta(seconds=2)
        self.save(self.cell(self.l1, self.e1, "present|8", "", "absent|", seen_at=seen, picked=back, chosen=back))
        self.save(self.cell(self.l1, self.e1, "absent|", "", seen_at=seen, picked=now - timedelta(seconds=5)))
        self.assertEqual((self.db(self.l1, self.e1), self.rows()), ("present|8", []))

    def test_newer_choice_that_was_not_written_stays_listed(self):
        """Tərsi: bazadakı yazı köhnədirsə, yazılmayan yeni seçim siyahıda qalır (heç nə gizlənmir)."""
        self.save(self.cell(self.l1, self.e1, "present|8"))
        self.age(self.l1, minutes=5)
        now = timezone.now()
        self.save(self.cell(self.l1, self.e1, "absent|", "", seen_at=now - timedelta(minutes=9), picked=now))
        self.assertEqual((self.db(self.l1, self.e1), self.rows()), ("present|8", ["absent|"]))


@override_settings(JOURNAL_TEACHER_FULL_EDIT=True)
class VaultCopyTest(Kit, TestCase):
    def setUp(self):
        cache.clear()
        self.build("jrv")
        self.now = timezone.now()

    def _vault(self, *, picked_ago):
        """Kompüter: q/b göndərilib (cavab itib), sonra i/e seçilib və seyfdə qalıb."""
        picked = self.now - timedelta(seconds=picked_ago)
        return self.cell(self.l1, self.e1, "present|", "", "absent|", seen_at=picked - timedelta(minutes=5),
                         picked=picked, chosen=picked)  # fmt: skip

    def test_later_choice_on_the_phone_is_kept(self):
        self.save(self.cell(self.l1, self.e1, "absent|"))
        self.age(self.l1, minutes=3)  # telefonda yenidən q/b seçilib — kompüterdəki i/e-dən 5 dəqiqə sonra
        self.save(self._vault(picked_ago=8 * 60))
        self.assertEqual(self.db(self.l1, self.e1), "absent|")

    def test_slow_own_request_still_gives_way_to_the_last_choice(self):
        self.save(self.cell(self.l1, self.e1, "absent|"))  # yavaş sorğu indi çatıb
        self.save(self._vault(picked_ago=30))
        self.assertEqual(self.db(self.l1, self.e1), "present|")


class SlowLimitTest(SimpleTestCase):
    def test_limit_equals_the_browser_timeout(self):
        from pathlib import Path

        from django.conf import settings

        source = Path(settings.BASE_DIR, "apps/registrar/static/registrar/js/journal_unsent.js").read_text()
        limit = int(journal_mark_version.SLOW_LIMIT.total_seconds() * 1000)
        self.assertRegex(source, rf"TIMEOUT_MS\s*=\s*{limit}\b")


def in_threads(*workers):
    def run(fn):
        close_old_connections()
        try:
            return fn()
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=len(workers)) as pool:
        return [future.result(timeout=60) for future in [pool.submit(run, fn) for fn in workers]]


@pytest.mark.postgres
@override_settings(JOURNAL_TEACHER_FULL_EDIT=True)
class ParallelTest(Kit, TransactionTestCase):
    """Prod kimi: ``ATOMIC_REQUESTS=True``, hər sorğu öz bağlantısında."""

    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL")
        cache.clear()
        self.build("jrp")
        db = connections.settings["default"]
        self.addCleanup(db.__setitem__, "ATOMIC_REQUESTS", db["ATOMIC_REQUESTS"])
        db["ATOMIC_REQUESTS"] = True

    def _delete_beside(self, *cells):
        """Dərs silinir (kilid alınıb, dərs hələ silinməyib); bu an başqa sorğu ``cells`` göndərir."""
        deleter, writer = self.login(self.teacher), self.login(self.teacher)
        inside = threading.Event()
        real = passive_autofill.delete_lesson_row

        def paused(lesson):
            inside.set()
            time.sleep(1.2)  # yazan sorğu bu müddətdə açılış kilidini gözləyir
            return real(lesson)

        def write():
            self.assertTrue(inside.wait(15))
            return self.save(*cells, client=writer)

        with mock.patch.object(gradebook_lessons.passive_autofill, "delete_lesson_row", paused):
            _removed, answer = in_threads(lambda: self.delete(self.l1, deleter), write)
        with bypass_rls():
            self.assertFalse(Lesson.objects.filter(pk=self.l1.id).exists())
        return answer

    def test_packet_beside_a_deletion_keeps_the_healthy_cells(self):
        self.save(self.cell(self.l1, self.e1, "absent|"))
        self.assertEqual(self.hours(self.e1), self.l1.hours)
        answer = self._delete_beside(self.cell(self.l1, self.e2, "absent|"), self.cell(self.l2, self.e1, "absent|"))
        body = answer.json()
        self.assertEqual((answer.status_code, body["written"]), (200, 1), body)
        self.assertEqual(self.db(self.l2, self.e1), "absent|")
        self.assertEqual(self.hours(self.e1), self.l2.hours)  # silinən dərsin saatı çıxılıb, yenisi sayılıb
        self.assertEqual(self.hours(self.e2), 0)
        # Silinən dərsin qeydi «yazıldı» deyilmir və müəllimin siyahısında qalır.
        self.assertEqual(body["unwritten_cells"], [f"{self.l1.id}__{self.e2.pk}"])
        self.assertEqual(self.rows(), ["absent|"])

    def test_mark_written_before_the_deletion_is_in_the_history(self):
        """Silmə sorğusu açılış kilidini gözləyir; bu müddətdə yazılan q/b tarixçədə köhnə dəyəri ilə görünür."""
        deleter, writer = self.login(self.teacher), self.login(self.teacher)
        held = threading.Event()
        real = gradebook_lessons.journal_write_race.hold_lesson

        def waiting(lesson):
            held.set()
            time.sleep(1.2)  # silmə kiliddən əvvəl dayanıb — yazı bu arada tam bitir
            return real(lesson)

        def write():
            self.assertTrue(held.wait(15))
            return self.save(self.cell(self.l1, self.e1, "absent|"), client=writer)

        with mock.patch.object(gradebook_lessons.journal_write_race, "hold_lesson", waiting):
            _removed, answer = in_threads(lambda: self.delete(self.l1, deleter), write)
        self.assertEqual(answer.json()["written"], 1)
        with bypass_rls():
            self.assertFalse(Lesson.objects.filter(pk=self.l1.id).exists())
            logs = AuditLog.objects.filter(resource_id=str(self.offering.pk)).values_list("changes", flat=True)
            traces = [c for row in logs for c in row or [] if isinstance(c, dict) and c.get("new") == "—"]
        self.assertEqual(len(traces), 1)
        self.assertEqual(self.hours(self.e1), 0)

    def test_two_deletions_at_once_leave_one_history_row(self):
        clients = [self.login(self.teacher), self.login(self.teacher)]
        barrier = threading.Barrier(2)

        def remove(client):
            barrier.wait(10)
            return self.delete(self.l1, client).status_code

        codes = in_threads(*[lambda c=c: remove(c) for c in clients])
        self.assertTrue(all(code < 500 for code in codes), codes)
        with bypass_rls():
            logs = AuditLog.objects.filter(resource_id=str(self.offering.pk)).values_list("changes", flat=True)
            removed = [c for row in logs for c in row or [] if isinstance(c, dict) and c.get("new") == "silindi"]
        self.assertEqual(len(removed), 1)

    def _hold_offering(self, held, release):
        with bypass_rls(), transaction.atomic():
            CourseOffering.objects.select_for_update().get(pk=self.offering.pk)
            held.set()
            release.wait(15)

    def _close(self):
        with bypass_rls():
            journal_close.close_journals(
                organization=self.org, period=self.period, by_user=self.owner, reason="Semestr sonu"
            )

    @override_settings(JOURNAL_TEACHER_FULL_EDIT=False)
    def test_queued_save_sees_the_journal_that_was_closed_meanwhile(self):
        """Yazı kilid növbəsindədir, jurnal bu arada bağlanır (köhnə yol: sxem birbaşa dəyişir) — yazılmır."""
        writer = self.login(self.teacher)
        self.save(self.cell(self.l2, self.e1, "present|"), client=writer)
        held, release = threading.Event(), threading.Event()

        def close():
            self.assertTrue(held.wait(15))
            time.sleep(1.2)  # müəllimin sorğusu artıq növbədədir
            with bypass_rls():
                AssessmentScheme.objects.filter(offering=self.offering).update(
                    is_published=True, approval_status="approved"
                )
            release.set()

        def write():
            self.assertTrue(held.wait(15))
            return self.save(self.cell(self.l1, self.e1, "present|3"), client=writer)

        _held, _closed, answer = in_threads(lambda: self._hold_offering(held, release), close, write)
        body = answer.json()
        self.assertEqual((answer.status_code, body["ok"]), (409, False), body)
        self.assertEqual((self.db(self.l1, self.e1), self.rows()), ("", ["present|3"]))
        self.assertIn("bağlıdır", body["message"])

    @override_settings(JOURNAL_TEACHER_FULL_EDIT=False)
    def test_closing_waits_for_the_save_in_progress(self):
        held, release = threading.Event(), threading.Event()
        done = []

        def close():
            self.assertTrue(held.wait(15))
            self._close()
            done.append("closed")

        def finish():
            self.assertTrue(held.wait(15))
            time.sleep(1)
            done.append("saved")
            release.set()

        in_threads(lambda: self._hold_offering(held, release), close, finish)
        self.assertEqual(done, ["saved", "closed"])

    @override_settings(JOURNAL_TEACHER_FULL_EDIT=False)
    def test_closing_beside_many_saves_has_no_deadlock(self):
        clients = [self.login(self.teacher) for _n in range(4)]
        with bypass_rls():
            AssessmentScheme.objects.filter(offering=self.offering).delete()  # sxemi də hər iki tərəf yarada bilər
        barrier = threading.Barrier(5)

        def write(n):
            lesson, enrollment = [(a, b) for a in (self.l1, self.l2) for b in (self.e1, self.e2)][n]
            barrier.wait(10)
            answer = self.save(self.cell(lesson, enrollment, "present|"), client=clients[n])
            return answer, lesson, enrollment

        def close():
            barrier.wait(10)
            self._close()

        *answers, _closed = in_threads(*[lambda n=n: write(n) for n in range(4)], close)
        for answer, lesson, enrollment in answers:
            body = answer.json()
            self.assertIn(answer.status_code, (200, 409), body)
            self.assertEqual(self.db(lesson, enrollment), "present|" if answer.status_code == 200 else "")
        with bypass_rls():
            self.assertTrue(AssessmentScheme.objects.get(offering=self.offering).is_published)


class CloseCostTest(Kit, TestCase):
    def test_closing_locks_only_open_journals_in_one_query(self):
        self.build("jrc")
        with bypass_rls():
            for _round in range(2):
                with CaptureQueriesContext(connection) as queries:
                    journal_close.close_journals(
                        organization=self.org, period=self.period, by_user=self.owner, reason="Semestr sonu"
                    )
                locks = [q["sql"] for q in queries if "FOR NO KEY UPDATE" in q["sql"]]
                self.assertEqual(len(locks), 1 if connection.vendor == "postgresql" else 0)
