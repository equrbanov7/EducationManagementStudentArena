"""İmtahan balı və birgə jurnal: köhnə səhifə yeni qeydi silmir, yazılmayan qeyd itmir (QA 2026-12-26).

Real HTTP uclarından: azad olunanların yekunu, Excel idxalı (ön baxış = tətbiq), sual bölgüsü, 25 % xanası, birgə jurnal.
"""

from __future__ import annotations

import datetime
import html as html_lib
import json
import re
from decimal import Decimal

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.accounts.tests import test_exam_score_retake_screen_2026_12_09 as retake_fixture
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.organizations.models import AcademicPeriod
from apps.registrar import exam_score_assessment, exempt_final, journal_removal, subject_exempt
from apps.registrar.models import (
    AttendanceStatus,
    ExamScoreEntry,
    FinalGrade,
    JournalUnwrittenCell,
    LessonMark,
    ResitRecord,
    ScheduleSlot,
)
from apps.registrar.tests import test_joint_journal as joint_fixture
from apps.registrar.tests.retake_fixture import pdf
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

INT = "10.0.2.50"
LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}


class ScoreBase(MidtermPeriodFixture):
    prefix = "qax"

    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture(cls.prefix)
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
            _assign_user_to_org(cls.rim, cls.org, ProfileRole.MEMBER, "ikt_rehber")
            cls.x, cls.y = cls.enrollments

    def setUp(self):
        cache.clear()

    def client_for(self, user):
        client = Client(REMOTE_ADDR=INT)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def save(self, user, cells, **extra):
        data = {
            "action": "save_scores",
            "offering_id": str(self.offering.pk),
            "assessment": "final",
            "question_maxes": "10,10,10,10,10",
            "checked_on": timezone.localdate().isoformat(),
            **extra,
        }
        for enrollment, (value, orig) in cells.items():
            data[f"score__{enrollment.pk}"] = value
            data[f"orig__score__{enrollment.pk}"] = orig
        return self.client_for(user).post(reverse("accounts:exam_score_entry"), data, follow=True)

    def exam(self, enrollment):
        with bypass_rls():
            grade = FinalGrade.objects.filter(enrollment=enrollment).first()
        return grade.exam_score if grade else None

    @staticmethod
    def seen(preview):
        """Brauzerin tətbiqlə geri göndərdiyi: ön baxışda görünən ballar."""
        return json.dumps({row["enrollment_id"]: row["seen"] for row in preview["rows"]})

    def imp(self, user, action, scores, **extra):
        body = "username,score\n" + "".join(f"{e.student.username},{v}\n" for e, v in scores.items())
        data = {
            "offering_id": str(self.offering.pk),
            "assessment": "final",
            "file": SimpleUploadedFile("ballar.csv", body.encode()),
            **extra,
        }
        return self.client_for(user).post(reverse(f"accounts:exam_score_import_{action}"), data)


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA, CACHES=LOCMEM)
class ExemptStaleTests(ScoreBase, TestCase):
    prefix = "qae"

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            for enrollment in (cls.x, cls.y):
                subject_exempt.exempt_student(
                    offering=cls.offering,
                    enrollment_id=enrollment.pk,
                    actor=cls.rim,
                    removal=journal_removal.clean("other", "Olimpiada qalibi"),
                )

    def form(self, user):
        """Brauzerin göndərəcəyi sahələr: render olunmuş azad formasının BÜTÜN input-ları."""
        page = self.client_for(user).get(
            reverse("accounts:profile"),
            {"section": "exam-score-entry", "ese_offering": str(self.offering.pk), "ese_assessment": "final"},
        )
        html = page.content.decode()
        form = re.search(r"<form[^>]*data-ese-exempt-form.*?</form>", html, re.S).group(0)
        data = {}
        for tag in re.findall(r"<input[^>]*>", form):
            name = re.search(r'name="([^"]*)"', tag)
            value = re.search(r'value="([^"]*)"', tag)
            if name and 'type="file"' not in tag:
                data[name.group(1)] = html_lib.unescape(value.group(1)) if value else ""
        return data

    def post(self, user, data):
        return self.client_for(user).post(reverse("accounts:exam_score_entry"), data, follow=True)

    def score(self, enrollment):
        with bypass_rls():
            row = exempt_final.latest_entries([enrollment.pk]).get(enrollment.pk)
        return row.new_score if row else None

    def test_stale_page_does_not_overwrite_other_operator(self):
        stale = self.form(self.staff)
        fresh = self.form(self.center)
        fresh[f"exempt__{self.x.pk}"] = "90"
        self.post(self.center, fresh)
        self.assertEqual(self.score(self.x), Decimal(90))
        stale[f"exempt__{self.x.pk}"] = "60"
        self.post(self.staff, stale)
        self.assertEqual(self.score(self.x), Decimal(90))

    def test_untouched_row_of_stale_page_does_not_revert(self):
        first = self.form(self.center)
        first[f"exempt__{self.x.pk}"] = "70"
        self.post(self.center, first)
        stale = self.form(self.staff)  # X = 70 görünür
        fix = self.form(self.center)
        fix[f"exempt__{self.x.pk}"] = "90"
        self.post(self.center, fix)
        stale[f"exempt__{self.y.pk}"] = "55"  # YALNIZ Y-yə toxunur
        self.post(self.staff, stale)
        self.assertEqual(self.score(self.y), Decimal(55))
        self.assertEqual(self.score(self.x), Decimal(90))

    def test_refused_value_stays_visible(self):
        data = self.form(self.staff)
        data[f"exempt__{self.x.pk}"] = "137"
        html = self.post(self.staff, data).content.decode()
        self.assertIn('ese-verify__value">137<', html)

    def test_typed_values_are_kept_as_a_browser_draft_until_written(self):
        page = self.client_for(self.staff).get(
            reverse("accounts:profile"),
            {"section": "exam-score-entry", "ese_offering": str(self.offering.pk), "ese_assessment": "final"},
        )
        self.assertContains(page, f'data-ems-draft="ese-exempt:{self.offering.pk}"')
        self.assertContains(page, exam_score_assessment.edit_window_label() + " ərzində")
        data = self.form(self.staff)
        for value, saved in (("137", False), ("85", True)):
            draft_id = f"draft-{value}-abcdef"
            data |= {f"exempt__{self.x.pk}": value, "ems_draft_id": draft_id}
            client = self.client_for(self.staff)
            client.post(reverse("accounts:exam_score_entry"), data)
            self.assertEqual(draft_id in client.session.get("ems_drafts_saved", []), saved)


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA, CACHES=LOCMEM)
class ImportTests(ScoreBase, TestCase):
    prefix = "qai"

    def test_score_typed_after_preview_is_not_overwritten(self):
        self.save(self.staff, {self.y: ("20", "")})
        preview = self.imp(self.staff, "preview", {self.x: 35, self.y: 22}).json()
        rows = {r["enrollment_id"]: r for r in preview["rows"]}
        self.assertEqual(rows[str(self.x.pk)]["status"], "new")
        self.save(self.staff, {self.x: ("41", "")})  # ön baxışdan sonra əl ilə
        self.assertEqual(self.exam(self.x), Decimal(41))
        body = self.imp(
            self.staff,
            "apply",
            {self.x: 35, self.y: 22},
            reason="technical",
            note="Y-nin balı səhv idi",
            preview_seen=self.seen(preview),
        ).json()
        self.assertEqual([row["status"] for row in body["rows"]].count("error"), 1)
        self.assertEqual(self.exam(self.y), Decimal(22))
        self.assertEqual(self.exam(self.x), Decimal(41))

    def test_score_typed_after_preview_past_period_correction_mode(self):
        self.save(self.staff, {self.y: ("20", "")})
        with bypass_rls():
            today = timezone.localdate()
            AcademicPeriod.objects.filter(pk=self.period.pk).update(
                start_date=today - datetime.timedelta(days=150),
                end_date=today - datetime.timedelta(days=30),
                is_current=False,
            )
        preview = self.imp(self.rim, "preview", {self.x: 35, self.y: 22}, correction_mode="1").json()
        rows = {r["enrollment_id"]: r for r in preview["rows"]}
        self.assertEqual(rows[str(self.x.pk)]["status"], "new")
        self.save(self.staff, {self.x: ("41", "")})  # BAŞQA operator əl ilə yazır
        self.assertEqual(self.exam(self.x), Decimal(41))
        response = self.imp(
            self.rim,
            "apply",
            {self.x: 35, self.y: 22},
            correction_mode="1",
            reason="technical",
            note="Y düzəlişi",
            justification_evidence=pdf(),
            preview_seen=self.seen(preview),
        )
        self.assertEqual(response.status_code, 200, response.content[:400])
        self.assertEqual(self.exam(self.y), Decimal(22))
        self.assertEqual(self.exam(self.x), Decimal(41))

    def test_broken_preview_data_writes_nothing(self):
        body = self.imp(self.staff, "apply", {self.x: 35}, preview_seen="[").json()
        self.assertEqual(body["rows"][0]["status"], "error")
        self.assertIsNone(self.exam(self.x))

    def test_unchanged_preview_is_applied(self):
        preview = self.imp(self.staff, "preview", {self.x: 35}).json()
        self.imp(self.staff, "apply", {self.x: 35}, preview_seen=self.seen(preview))
        self.assertEqual(self.exam(self.x), Decimal(35))

    def test_rim_head_change_promised_by_preview_is_applied(self):
        self.save(self.staff, {self.x: ("35", "")})
        preview = self.imp(self.rim, "preview", {self.x: 30}).json()
        self.assertEqual(preview["rows"][0]["status"], "change")
        self.assertTrue(preview["needs_justification"])
        body = self.imp(self.rim, "apply", {self.x: 30}, reason="technical", note="Vərəqdə səhv").json()
        self.assertEqual(self.exam(self.x), Decimal(30), body["rows"][0]["message"])
        with bypass_rls():
            entry = ExamScoreEntry.objects.filter(enrollment=self.x).order_by("-created_at").first()
        self.assertEqual((entry.kind, entry.reason), ("correction", "technical"))

    def test_center_change_after_window_is_refused_already_in_preview(self):
        self.save(self.center, {self.x: ("35", "")})
        preview = self.imp(self.staff, "preview", {self.x: 30}).json()
        body = self.imp(self.staff, "apply", {self.x: 30}, reason="technical", note="Vərəqdə səhv").json()
        self.assertEqual(self.exam(self.x), Decimal(35))
        self.assertEqual((preview["rows"][0]["status"], body["rows"][0]["status"]), ("error", "error"))
        self.assertEqual(preview["rows"][0]["message"], body["rows"][0]["message"])
        self.assertFalse(preview["needs_justification"])


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA, CACHES=LOCMEM)
class GridTests(ScoreBase, TestCase):
    prefix = "qag"

    def split(self, enrollment, values, orig, orig_split=None):
        cells = {f"q__{enrollment.pk}__{i}": str(v) for i, v in enumerate(values, 1)}
        if orig_split:
            cells[f"orig__q__{enrollment.pk}"] = ",".join(map(str, orig_split))
        return self.save(self.staff, {enrollment: (str(sum(values)), orig)}, **cells)

    def latest(self, enrollment):
        with bypass_rls():
            return (
                ExamScoreEntry.objects.filter(enrollment=enrollment)
                .order_by("-created_at")
                .values_list("question_scores", flat=True)
                .first()
            )

    def test_stale_split_with_same_total_does_not_overwrite(self):
        self.split(self.x, [10, 5, 5, 5, 5], "")
        seen = [10, 5, 5, 5, 5]
        page = self.client_for(self.staff).get(
            reverse("accounts:profile"),
            {"section": "exam-score-entry", "ese_offering": str(self.offering.pk), "ese_assessment": "final"},
        )
        self.assertContains(page, f'name="orig__q__{self.x.pk}" value="10,5,5,5,5"')
        self.split(self.x, [5, 10, 5, 5, 5], "30", seen)  # 1-ci tab bölgünü düzəldir
        html = self.split(self.x, [6, 5, 9, 5, 5], "30", seen).content.decode()  # köhnə tab
        self.assertIn("data-ese-refused", html)
        self.assertEqual([int(v) for v in self.latest(self.x)], [5, 10, 5, 5, 5])

    def test_partial_batch_names_only_the_refused_row(self):
        self.save(self.center, {self.x: ("35", "")})
        html = self.save(self.staff, {self.x: ("30", "35"), self.y: ("22", "")}).content.decode()
        self.assertEqual((self.exam(self.x), self.exam(self.y)), (Decimal(35), Decimal(22)))
        self.assertIn("data-ese-refused", html)
        self.assertIn('ese-verify__value">30<', html)


@override_settings(REGISTRAR_JOINT_JOURNAL_UI_ENABLED=True, CACHES=LOCMEM)
class JointJournalSaveTests(TestCase):
    _fixture = joint_fixture.JointJournalTests
    setUpTestData = classmethod(_fixture.setUpTestData.__func__)
    lessons, _client = _fixture.lessons, _fixture._client

    def setUp(self):
        cache.clear()
        ScheduleSlot.objects.filter(kind="seminar").update(start_time="10:30", end_time="12:00")
        self.made = self.lessons("seminar")
        self.url = reverse("registrar:joint_journal", args=[self.row.pk, "seminar"])

    def key(self, index):
        return f"{self.made[index].pk}__{self.enrollments[index].pk}"

    def sheet(self, client):
        """Render olunmuş formanın bütün sahələri (brauzer göndərişi)."""
        html = client.get(self.url).content.decode()
        form = re.search(r"<form[^>]*data-joint-marks-form.*?</form>", html, re.S).group(0)
        data = {}
        for tag in re.findall(r"<input[^>]*>", form):
            name, value = re.search(r'name="([^"]*)"', tag), re.search(r'value="([^"]*)"', tag)
            if name:
                data[name.group(1)] = html_lib.unescape(value.group(1)) if value else ""
        for name, body in re.findall(r'<select[^>]*name="([^"]*)"[^>]*>(.*?)</select>', form, re.S):
            chosen = re.search(r'value="([^"]*)"[^>]*selected', body)
            data[name] = chosen.group(1) if chosen else ""
        self.assertIn("action", data)
        return data

    def texts(self, response):
        return [(m.level_tag, str(m)) for m in response.context["messages"]]

    def mark(self, index):
        return LessonMark.objects.filter(lesson=self.made[index], enrollment=self.enrollments[index]).first()

    def open_cells(self, index):
        return JournalUnwrittenCell.objects.filter(
            enrollment=self.enrollments[index], target_id=self.made[index].pk, resolved_at__isnull=True
        )

    def test_one_save_reaches_every_group(self):
        client = self._client()
        data = self.sheet(client)
        for i in (0, 1):
            data[f"score__{self.key(i)}"] = str(7 + i)
        response = client.post(self.url, data, follow=True)
        self.assertEqual([self.mark(i).score for i in (0, 1)], [Decimal(7), Decimal(8)], self.texts(response))

    def test_conflict_value_is_kept_in_unwritten_list(self):
        client = self._client()
        data = self.sheet(client)
        LessonMark.objects.create(
            organization=self.org,
            lesson=self.made[0],
            enrollment=self.enrollments[0],
            status="present",
            score=4,
            entered_by=self.teacher,
        )
        data[f"score__{self.key(0)}"] = "9"
        client.post(self.url, data)
        self.assertEqual(self.mark(0).score, Decimal(4))
        self.assertEqual([c.value for c in self.open_cells(0)], ["present|9"])

    def test_control_ordinary_journal_keeps_the_same_refusal(self):
        """Nəzarət: eyni toqquşma ADİ jurnalda siyahıya düşür (testin qurulması düzgündür)."""
        LessonMark.objects.create(
            organization=self.org,
            lesson=self.made[0],
            enrollment=self.enrollments[0],
            status="present",
            score=4,
            entered_by=self.teacher,
        )
        key = self.key(0)
        self._client().post(
            reverse("registrar:journal_detail", args=[self.offerings[0].pk]),
            {"action": "save_marks", f"att__{key}": "present", f"score__{key}": "9", f"orig__{key}": ""},
        )
        self.assertEqual(self.mark(0).score, Decimal(4))
        self.assertEqual([c.value for c in self.open_cells(0)], ["present|9"])

    def test_untouched_cell_excused_meanwhile_does_not_block_other_group(self):
        first = LessonMark.objects.create(
            organization=self.org,
            lesson=self.made[0],
            enrollment=self.enrollments[0],
            status="absent",
            entered_by=self.teacher,
        )
        client = self._client()
        data = self.sheet(client)  # 1-ci qrupun q/b xanası göndərişə düşür, toxunulmur
        self.assertEqual(data.get(f"att__{self.key(0)}"), "absent")
        LessonMark.objects.filter(pk=first.pk).update(status=AttendanceStatus.EXCUSED)  # dekanlıq üzrlü edir
        data[f"score__{self.key(1)}"] = "8"
        response = client.post(self.url, data, follow=True)
        self.assertIsNotNone(self.mark(1), self.texts(response))

    def test_transferred_student_does_not_block_other_group(self):
        client = self._client()
        data = self.sheet(client)
        type(self.enrollments[0]).objects.filter(pk=self.enrollments[0].pk).update(status="dropped")
        data[f"score__{self.key(1)}"] = "8"
        response = client.post(self.url, data, follow=True)
        self.assertIsNotNone(self.mark(1), self.texts(response))

    def test_bad_value_refusal_names_the_student(self):
        client = self._client()
        data = self.sheet(client)
        data[f"score__{self.key(0)}"] = "11"
        data[f"score__{self.key(1)}"] = "8"
        response = client.post(self.url, data, follow=True)
        self.assertIsNone(self.mark(1))
        text = " ".join(t for _l, t in self.texts(response))
        self.assertIn(self.enrollments[0].student.username, text)
        self.assertIn("— 11", text)
        self.assertNotIn(self.enrollments[1].student.username, text)
        self.assertEqual([c.value for c in self.open_cells(1)], ["present|8"])  # geri alınan qeyd itmir

    def test_corrected_resubmit_closes_the_unwritten_rows(self):
        client = self._client()
        data = self.sheet(client)
        data[f"score__{self.key(1)}"] = "8"
        client.post(self.url, data | {f"score__{self.key(0)}": "11"})
        client.post(self.url, data | {f"score__{self.key(0)}": "10"})
        self.assertEqual([self.mark(i).score for i in (0, 1)], [Decimal(10), Decimal(8)])
        self.assertFalse(self.open_cells(0).exists() or self.open_cells(1).exists())

    def test_double_add_lesson_creates_once(self):
        type(self.made[0]).objects.filter(pk__in=[m.pk for m in self.made]).delete()
        slot = ScheduleSlot.objects.get(offering=self.offerings[0], kind="seminar")
        client = self._client()
        data = {"action": "add_lesson", "date": timezone.localdate(), "topic": "Mövzu", "slot_id": slot.pk}
        client.post(self.url, data)
        client.post(self.url, data)
        self.assertEqual(type(self.made[0]).objects.filter(kind="seminar").count(), 2)

    def test_group_journal_then_stale_joint_sheet(self):
        client = self._client()
        data = self.sheet(client)
        key = self.key(0)
        self._client().post(
            reverse("registrar:journal_detail", args=[self.offerings[0].pk]),
            {"action": "save_marks", f"att__{key}": "present", f"score__{key}": "6", f"orig__{key}": ""},
        )
        self.assertEqual(self.mark(0).score, Decimal(6))
        data[f"score__{key}"] = "3"
        data[f"score__{self.key(1)}"] = "8"
        response = client.post(self.url, data, follow=True)
        self.assertEqual((self.mark(0).score, self.mark(1).score), (Decimal(6), Decimal(8)))
        self.assertIn("warning", [level for level, _t in self.texts(response)])

    def test_mark_sent_after_the_time_limit_is_reported_and_kept(self):
        """Vaxtı bitən, yadda saxlanmamış qeyd göndərilir (joint_journal.js): kilid qalır, qeyd siyahıya düşür."""
        LessonMark.objects.create(
            organization=self.org,
            lesson=self.made[0],
            enrollment=self.enrollments[0],
            status="absent",
            entered_by=self.teacher,
        )
        client = self._client()
        data = self.sheet(client)
        LessonMark.objects.filter(lesson=self.made[0]).update(
            created_at=timezone.now() - datetime.timedelta(hours=30),
            updated_at=timezone.now() - datetime.timedelta(hours=30),
        )
        data |= {f"att__{self.key(0)}": "present", f"score__{self.key(0)}": "9", f"score__{self.key(1)}": "8"}
        response = client.post(self.url, data, follow=True)
        self.assertEqual((self.mark(0).status, self.mark(1).score), ("absent", Decimal(8)))
        self.assertIn("warning", [level for level, _t in self.texts(response)])
        self.assertEqual([c.value for c in self.open_cells(0)], ["present|9"])


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA, CACHES=LOCMEM)
class RetakeCellTests(MidtermPeriodFixture, TestCase):
    _fixture = retake_fixture.RetakeScreenTests
    setUpTestData = classmethod(_fixture.setUpTestData.__func__)
    setUp = _fixture.setUp
    client_for, final_score = _fixture.client_for, _fixture.final_score
    admitted_application, chance, grant = _fixture.admitted_application, _fixture.chance, _fixture.grant

    def post(self, **cells):
        data = {
            "action": "save_scores",
            "offering_id": str(self.offering.pk),
            "assessment": "final",
            "question_maxes": "10,10,10,10,10",
            "checked_on": timezone.localdate().isoformat(),
            **cells,
        }
        return self.client_for(self.staff).post(reverse("accounts:exam_score_entry"), data, follow=True)

    def ready(self):
        self.final_score(10)
        self.admitted_application()
        response, data = self.grant("final", "retake_25", document=pdf("emr.pdf"))
        self.assertEqual(response.status_code, 200, data)

    def test_refused_retake_value_is_shown(self):
        self.ready()
        html = self.post(**{f"retake__{self.enrollment.pk}": "73"}).content.decode()
        with bypass_rls():
            record = ResitRecord.objects.filter(enrollment=self.enrollment).first()
        self.assertIsNone(record and record.resit_score)
        self.assertIn("data-ese-refused", html)
        self.assertIn('ese-verify__value">73<', html)

    def test_retake_double_submit_is_idempotent(self):
        self.ready()
        for _ in range(2):
            self.post(**{f"retake__{self.enrollment.pk}": "41", f"orig__retake__{self.enrollment.pk}": ""})
        with bypass_rls():
            self.assertEqual(ResitRecord.objects.get(enrollment=self.enrollment).resit_score, Decimal("41"))

    def test_stale_retake_page_does_not_overwrite(self):
        self.ready()
        key = self.enrollment.pk
        self.post(**{f"retake__{key}": "41", f"orig__retake__{key}": ""})
        self.post(**{f"retake__{key}": "33", f"orig__retake__{key}": ""})
        with bypass_rls():
            self.assertEqual(ResitRecord.objects.get(enrollment=self.enrollment).resit_score, Decimal("41"))
