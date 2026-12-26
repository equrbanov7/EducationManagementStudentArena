"""Müəllimin göndərdiyi heç bir qeyd izsiz itmir (sahib 2026-12-23, 236 K «Fizika»)."""

from __future__ import annotations

from datetime import timedelta
from unittest import mock

from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.organizations.public import build_own_scope
from apps.registrar import gradebook
from apps.registrar.models import JournalUnwrittenCell, Lesson, LessonKind, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.rls import bypass_rls

TODAY = timezone.localdate


@override_settings(JOURNAL_TEACHER_FULL_EDIT=True)
class UnwrittenCellTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, "jun")
            cls.old = cls._lesson(TODAY() - timedelta(days=20))
            Lesson.objects.filter(pk=cls.old.pk).update(created_at=timezone.now() - timedelta(days=20))
            cls.today = cls._lesson(TODAY())

    @classmethod
    def _lesson(cls, day):
        return gradebook.create_lesson(
            offering=cls.offering,
            date=day,
            kind=LessonKind.SEMINAR,
            start_time="08:30",
            end_time="10:00",
            topic="Mövzu",
            created_by=cls.teacher,
            allow_past=True,
        )

    def _client(self, user):
        client = Client(raise_request_exception=False)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _post(self, cells, *, user=None, **extra):
        data = {"action": "save_marks", "autosave": "1", **extra}
        for lesson, status, score, seen in cells:
            key = f"{lesson.pk}__{self.enrollment.pk}"
            data[f"att__{key}"], data[f"score__{key}"], data[f"orig__{key}"] = status, score, seen
        user = user or self.teacher
        return self._client(user).post(
            reverse("registrar:journal_detail", args=[self.offering.pk]), data | {"page_user": str(user.pk)}
        )

    def _rows(self, **extra):
        with bypass_rls():
            return list(JournalUnwrittenCell.objects.filter(offering=self.offering, **extra))

    def test_written_cell_leaves_no_row_and_answer_is_safe(self):
        body = self._post([(self.today, "present", "8", "")]).json()
        self.assertTrue(body["safe"])
        self.assertEqual(body["unwritten_cells"], [])
        self.assertEqual(self._rows(), [])

    def test_cell_waiting_for_reason_is_kept_with_value_and_author(self):
        response = self._post([(self.old, "absent", "", ""), (self.today, "present", "8", "")])
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["unwritten_cells"], [f"{self.old.pk}__{self.enrollment.pk}"])
        (row,) = self._rows()
        self.assertEqual((row.value, row.reason, row.author_id), ("absent|", "reason_required", self.teacher.pk))

    def test_retry_updates_one_row_and_later_write_closes_it(self):
        self._post([(self.old, "absent", "", "")])
        self._post([(self.old, "present", "7", "")])
        self._post([(self.old, "present", "7", "")])
        (row,) = self._rows(resolved_at__isnull=True)
        self.assertEqual(row.value, "present|7")
        self.assertEqual(len(self._rows()), 2)  # əvvəlki «q/b» bağlı siyahıda qalır
        self._post([(self.old, "present", "7", "")], full_edit_reason="Unudulmuşdu")
        (row,) = self._rows(value="present|7")
        self.assertEqual((row.resolution, row.dedupe), ("written", None))

    def test_conflicting_value_is_kept(self):
        self._post([(self.today, "present", "8", "")])
        body = self._post([(self.today, "present", "5", "")]).json()
        self.assertEqual(body["conflict"], 1)
        (row,) = self._rows()
        self.assertEqual((row.value, row.reason), ("present|5", "conflict"))

    def test_server_error_keeps_the_value(self):
        with mock.patch("apps.registrar.gradebook.save_marks", side_effect=RuntimeError("boom")):
            self.assertEqual(self._post([(self.today, "present", "8", "")]).status_code, 500)
        (row,) = self._rows()
        self.assertEqual((row.value, row.reason), ("present|8", "http_500"))

    def test_other_account_page_is_not_recorded_under_the_new_user(self):
        response = self._post([(self.today, "present", "8", "")], user=self.teacher)
        self.assertEqual(response.status_code, 200)
        data = {
            "action": "save_marks",
            "autosave": "1",
            "page_user": "999999",
            f"att__{self.old.pk}__{self.enrollment.pk}": "absent",
        }
        response = self._client(self.teacher).post(reverse("registrar:journal_detail", args=[self.offering.pk]), data)
        self.assertEqual(response.json()["code"], "user_changed")
        self.assertNotIn("safe", response.json())
        self.assertEqual(self._rows(), [])

    def test_foreign_enrollment_id_is_not_stored(self):
        data = {"action": "save_marks", "autosave": "1", f"att__{self.old.pk}__{self.offering.pk}": "absent"}
        response = self._client(self.teacher).post(reverse("registrar:journal_detail", args=[self.offering.pk]), data)
        self.assertEqual(self._rows(), [])
        # Heç yerdə saxlanmayıb — brauzer bu xananı seyfdən silmir.
        self.assertEqual(response.json()["unkept_cells"], [f"{self.old.pk}__{self.offering.pk}"])

    def _age(self, lesson, seconds):
        return {f"age__{lesson.pk}__{self.enrollment.pk}": str(seconds)}

    def _open(self):
        return [row.value for row in self._rows(resolved_at__isnull=True)]

    def test_older_value_arriving_late_never_replaces_the_newer_one(self):
        """Auditoriya kompüterində dünən qalmış «q/b» bu gün evdə yazılan 7-ni siyahıdan silmir."""
        self._post([(self.old, "present", "7", "")])
        body = self._post([(self.old, "absent", "", "")], **self._age(self.old, 86400)).json()
        self.assertTrue(body["safe"])
        self.assertEqual(self._open(), ["present|7"])
        (late,) = self._rows(resolved_at__isnull=False)
        self.assertEqual((late.value, late.resolution), ("absent|", "replaced"))

    def test_changed_value_keeps_the_previous_one_in_the_closed_list(self):
        self._post([(self.old, "absent", "", "")], **self._age(self.old, 600))
        self._post([(self.old, "present", "7", "")])
        self.assertEqual(self._open(), ["present|7"])
        self.assertEqual([row.value for row in self._rows(resolved_at__isnull=False)], ["absent|"])

    def test_late_written_old_value_leaves_the_newer_unwritten_one_open(self):
        self._post([(self.today, "present", "7", "present|3")])  # toqquşma — siyahıda
        self.assertEqual(self._open(), ["present|7"])
        self._post([(self.today, "absent", "", "")], **self._age(self.today, 3600))
        with bypass_rls():
            self.assertEqual(LessonMark.objects.get(lesson=self.today).status, "absent")
        self.assertEqual(self._open(), ["present|7"])

    def test_restore_fills_a_cell_cleared_later_when_rim_selects_the_row(self):
        """Boş xana «başqa qeyd var» deyil: RİM sətri seçirsə müəllimin balı yazılır (sahib 2026-12-26)."""
        self._post([(self.old, "present", "7", "absent|")])  # müəllim q/b görürdü, RİM sonra təmizləyib
        (row,) = self._rows()
        self._client(self.owner).post(
            reverse("registrar:journal_unwritten_action"), {"action": "restore", "row": str(row.pk)}
        )
        with bypass_rls():
            mark = LessonMark.objects.get(lesson=self.old)
        self.assertEqual((mark.status, int(mark.score)), ("present", 7))
        self.assertEqual(self._open(), [])
        self.assertEqual(self._rows()[0].resolution, "restored")

    def test_old_vault_value_does_not_overwrite_a_correction_made_later(self):
        """Kompüterdə q/b (çatıb), telefonda i/e-yə qaytarılıb; kompüter açılanda köhnə q/b yenidən gəlir."""
        self._post([(self.today, "present", "", "")])
        self._post([(self.today, "absent", "", "present|")])
        self._post([(self.today, "present", "", "absent|")])
        body = self._post([(self.today, "absent", "", "present|")], **self._age(self.today, 3600)).json()
        self.assertEqual(body["conflict"], 1)
        with bypass_rls():
            self.assertEqual(LessonMark.objects.get(lesson=self.today).status, "present")
        # Müəllim xananı özü sonra düzəldib: köhnə nüsxə bağlı siyahıdadır, qırmızı xana yoxdur (sahib 2026-12-25).
        self.assertEqual((self._open(), body["unwritten_cells"]), ([], []))
        self.assertEqual(body["outdated_cells"], [f"{self.today.pk}__{self.enrollment.pk}"])
        (late,) = self._rows(value="absent|", resolution="replaced")
        # RİM «Jurnala yaz» desə də müəllimin sonrakı düzəlişi (i/e) yerində qalır.
        with bypass_rls():
            JournalUnwrittenCell.objects.filter(pk=late.pk).update(resolved_at=None, resolution="")
        (row,) = self._rows(resolved_at__isnull=True)
        self._client(self.owner).post(
            reverse("registrar:journal_unwritten_action"), {"action": "restore", "row": str(row.pk)}
        )
        with bypass_rls():
            self.assertEqual(LessonMark.objects.get(lesson=self.today).status, "present")
        self.assertEqual(self._open(), ["absent|"])

    def test_own_older_copy_after_scores_is_not_shown_as_unwritten(self):
        """034 «Ümumi psixologiya-5» (25.12): i/e-dən sonra 10 yazılıb, köhnə «i/e» başqa vərəqdən yenə gəlir."""
        self._post([(self.today, "present", "", "")])
        self._post([(self.today, "present", "10", "present|")])
        body = self._post([(self.today, "present", "", "")], **self._age(self.today, 600)).json()
        key = f"{self.today.pk}__{self.enrollment.pk}"
        self.assertEqual((body["safe"], body["unwritten_cells"]), (True, []))
        self.assertNotIn("unwritten_notes", body)
        self.assertEqual((body["outdated_cells"], body["conflict_values"][key]), ([key], "present|10"))
        with bypass_rls():
            self.assertEqual(LessonMark.objects.get(lesson=self.today).score, 10)
        self.assertEqual([(row.value, row.resolution) for row in self._rows()], [("present|", "replaced")])

    def test_older_copy_over_another_persons_mark_stays_visible(self):
        self._post([(self.today, "present", "10", "")])
        with bypass_rls():
            LessonMark.objects.filter(lesson=self.today).update(entered_by=self.owner)
        body = self._post([(self.today, "present", "7", "")], **self._age(self.today, 600)).json()
        self.assertNotIn("outdated_cells", body)
        self.assertEqual(self._open(), ["present|7"])

    def test_red_cell_says_why_and_what_to_do(self):
        self._post([(self.today, "present", "8", "")])
        body = self._post([(self.today, "present", "5", "")]).json()
        note = body["unwritten_notes"][f"{self.today.pk}__{self.enrollment.pk}"]
        self.assertIn("heç nə etmək lazım deyil", note)
        page = self._client(self.teacher).get(reverse("registrar:journal_detail", args=[self.offering.pk]))
        self.assertContains(page, f'<p class="jd-unwritten__why">{note}</p>', html=True)
        self.assertContains(page, "data-jd-save-why")

    def test_overlapping_sends_leave_the_uncertain_correction_visible(self):
        key = f"{self.today.pk}__{self.enrollment.pk}"
        self._post([(self.today, "present", "7", "")])
        body = self._post(
            [(self.today, "present", "9", "")], **{f"origsent__{key}": "present|7", f"age__{key}": "15"}
        ).json()
        self.assertEqual((body["conflict"], body["unwritten_cells"], self._open()), (1, [key], ["present|9"]))
        self.assertNotIn(key, body.get("outdated_cells", []))
        with bypass_rls():
            self.assertEqual(LessonMark.objects.get(lesson=self.today).score, 7)
        self._post([(self.today, "present", "9", "present|7")])
        self.assertEqual(self._open(), [])

    def test_change_back_after_a_lost_answer_is_written(self):
        """q/b yazılıb, cavab itib; müəllim i/e-yə qaytarır — jurnalda q/b qalmır."""
        key = f"{self.today.pk}__{self.enrollment.pk}"
        self._post([(self.today, "present", "", "")])
        self._post([(self.today, "absent", "", "present|")])
        body = self._post(
            [(self.today, "present", "", "present|")], **{f"origsent__{key}": "absent|", f"age__{key}": "0"}
        ).json()
        self.assertEqual((body["written"], body["unwritten_cells"]), (1, []))
        with bypass_rls():
            self.assertEqual(LessonMark.objects.get(lesson=self.today).status, "present")

    def test_clearing_that_did_not_happen_is_reported(self):
        key = f"{self.today.pk}__{self.enrollment.pk}"
        self._post([(self.today, "absent", "", "")])
        body = self._post([(self.today, "", "", "absent|")]).json()
        self.assertEqual((body["safe"], body["uncleared_cells"]), (True, [key]))
        # Vərəq öz q/b-sinin çatdığını bilmir (cavab itib): xananın əsl dəyəri qayıdır.
        body = self._post([(self.today, "", "", "")], **{f"origsent__{key}": "absent|"}).json()
        self.assertEqual([(c["key"], c["value"]) for c in body["locked_cells"]], [(key, "absent|")])
        self.assertEqual(self._rows(), [])

    def test_cleared_cell_returns_the_value_that_really_is_in_the_journal(self):
        """2026-12-24: cavabı itmiş göndəriş jurnaldadır, xana boşaldılıb — ekrana vərəqin köhnə gördüyü dəyər yox."""
        key = f"{self.today.pk}__{self.enrollment.pk}"
        self._post([(self.today, "present", "7", "")])
        self._post([(self.today, "present", "8", "present|7")])
        body = self._post([(self.today, "", "", "present|7")], **{f"origsent__{key}": "present|8"}).json()
        self.assertEqual([(c["key"], c["value"]) for c in body["locked_cells"]], [(key, "present|8")])

    def test_teacher_withdraws_only_own_cancelled_value(self):
        self._post([(self.old, "absent", "", "")])
        key = f"{self.old.pk}__{self.enrollment.pk}"
        data = {"offering": str(self.offering.pk), "kind": "mark", "cell": [key]}
        url = reverse("registrar:journal_unwritten_withdraw")
        self.assertEqual(self._client(self.owner).post(url, data).json()["closed"], 0)
        self.assertEqual(self._client(self.teacher).post(url, data).json()["closed"], 1)
        self.assertEqual(self._rows()[0].resolution, "withdrawn")
        self.assertEqual(self._client(self.teacher).post(url, {"cell": ["x", "a__b"]}).json()["closed"], 0)

    def test_late_withdrawal_does_not_close_a_value_typed_after_it(self):
        self._post([(self.old, "absent", "", "")])
        key = f"{self.old.pk}__{self.enrollment.pk}"
        data = {"offering": str(self.offering.pk), "kind": "mark", "cell": [key]}
        url = reverse("registrar:journal_unwritten_withdraw")
        self.assertEqual(self._client(self.teacher).post(url, {**data, "age": "20"}).json()["closed"], 0)
        self.assertEqual(self._open(), ["absent|"])
        self.assertEqual(self._client(self.teacher).post(url, {**data, "age": "x"}).json()["closed"], 1)

    def test_manager_does_not_see_rows_of_own_study_group(self):
        """Tələbə + heyət rolu: öz qrupunun jurnalına aid sətri nə görür, nə də bağlaya bilir."""
        self._post([(self.old, "absent", "", "")])
        (row,) = self._rows()
        own = build_own_scope(user_id=self.owner.pk, offering_ids=[self.offering.pk])
        with mock.patch("apps.registrar.journal_unwritten.own_scope", return_value=own):
            page = self._client(self.owner).get(reverse("registrar:journal_unwritten"))
            self.assertEqual(page.context["total"], 0)
            self._client(self.owner).post(
                reverse("registrar:journal_unwritten_action"), {"action": "dismiss", "row": str(row.pk)}
            )
        self.assertEqual(self._open(), ["absent|"])

    def test_manager_restores_through_official_path(self):
        self._post([(self.old, "absent", "", "")])
        (row,) = self._rows()
        page = self._client(self.owner).get(reverse("registrar:journal_unwritten"))
        self.assertContains(page, "q/b")
        self._client(self.owner).post(
            reverse("registrar:journal_unwritten_action"), {"action": "restore", "row": str(row.pk)}
        )
        with bypass_rls():
            mark = LessonMark.objects.get(lesson=self.old, enrollment=self.enrollment)
        self.assertEqual(mark.status, "absent")
        self.assertEqual(self._rows()[0].resolution, "restored")

    @override_settings(JOURNAL_TEACHER_FULL_EDIT=False)
    def test_restore_works_when_the_teacher_recovery_switch_is_off(self):
        """«Data bərpası» açarı sönülü olanda da RİM köhnə q/b-ni müəllimin yazdığı i/e ilə əvəz edir."""
        self._post([(self.today, "absent", "", "")])
        with bypass_rls():
            LessonMark.objects.filter(lesson=self.today).update(created_at=timezone.now() - timedelta(minutes=20))
        self._post([(self.today, "present", "", "absent|")])
        (row,) = self._rows()
        self._client(self.owner).post(
            reverse("registrar:journal_unwritten_action"), {"action": "restore", "row": str(row.pk)}
        )
        with bypass_rls():
            self.assertEqual(LessonMark.objects.get(lesson=self.today).status, "present")
        self.assertEqual(self._rows()[0].resolution, "restored")

    def test_restore_does_not_write_into_a_retired_journal(self):
        """Birləşdirilib passiv edilmiş jurnala yazılan qeyd heç kimə görünməzdi — sətir açıq qalır."""
        self._post([(self.old, "absent", "", "")])
        (row,) = self._rows()
        with bypass_rls():
            type(self.offering).objects.filter(pk=self.offering.pk).update(is_active=False)
        self._client(self.owner).post(
            reverse("registrar:journal_unwritten_action"), {"action": "restore", "row": str(row.pk)}
        )
        with bypass_rls():
            self.assertFalse(LessonMark.objects.filter(lesson=self.old).exists())
        self.assertIsNone(self._rows()[0].resolved_at)

    def test_restore_never_overwrites_a_newer_mark(self):
        self._post([(self.today, "present", "8", "")])
        self._post([(self.today, "present", "5", "")])
        (row,) = self._rows()
        self._client(self.owner).post(
            reverse("registrar:journal_unwritten_action"), {"action": "restore", "row": str(row.pk)}
        )
        with bypass_rls():
            self.assertEqual(LessonMark.objects.get(lesson=self.today, enrollment=self.enrollment).score, 8)
        self.assertIsNone(self._rows()[0].resolved_at)

    def test_teacher_sees_own_rows_but_cannot_act_and_student_gets_404(self):
        self._post([(self.old, "absent", "", "")])
        (row,) = self._rows()
        teacher = self._client(self.teacher)
        self.assertContains(teacher.get(reverse("registrar:journal_unwritten")), "q/b")
        url = reverse("registrar:journal_unwritten_action")
        self.assertEqual(teacher.post(url, {"action": "dismiss", "row": str(row.pk)}).status_code, 404)
        student = self._client(self.enrollment.student)
        self.assertEqual(student.get(reverse("registrar:journal_unwritten")).status_code, 404)

    def test_changing_mind_closes_own_older_row_but_not_another_teachers(self):
        self._post([(self.old, "absent", "", "")])
        self._post([(self.old, "present", "9", "")], full_edit_reason="Səhv qeyd")
        (row,) = self._rows()
        self.assertEqual(row.resolution, "replaced")
        with bypass_rls():
            other = JournalUnwrittenCell.objects.create(
                organization=self.org,
                offering=self.offering,
                enrollment=self.enrollment,
                kind="mark",
                target_id=self.today.pk,
                author=self.owner,
                value="absent|",
                dedupe="x" * 32,
                first_at=timezone.now(),
                last_at=timezone.now(),
            )
        self._post([(self.today, "present", "8", "")])
        with bypass_rls():
            other.refresh_from_db()
        self.assertIsNone(other.resolved_at)

    def test_html_error_becomes_json_so_the_browser_knows_it_is_kept(self):
        with mock.patch("apps.registrar.gradebook.save_marks", side_effect=RuntimeError("boom")):
            response = self._post([(self.today, "present", "8", "")])
        self.assertEqual(response.status_code, 500)
        # 2026-12-24: server xətası keçicidir — qeyd siyahıdadır, amma brauzer də saxlayıb təkrar göndərir.
        self.assertFalse(response.json()["safe"])
        self.assertEqual(len(response.json()["unwritten_cells"]), 1)

    def test_cells_are_marked_inside_the_journal(self):
        self._post([(self.old, "absent", "", "")])
        page = self._client(self.teacher).get(reverse("registrar:journal_detail", args=[self.offering.pk]))
        self.assertContains(page, 'id="jd-unwritten-cells"')
        self.assertContains(page, f"{self.old.pk}__{self.enrollment.pk}")

    # ── Üçüncü yoxlama: səbəb pəncərəsi cavabsız qalıb, jurnal başqa cihazda açılıb ──

    def _page(self, user=None):
        return self._client(user or self.teacher).get(reverse("registrar:journal_detail", args=[self.offering.pk]))

    def test_own_open_rows_are_on_the_journal_page_with_lesson_student_and_action(self):
        self._post([(self.old, "absent", "", "")])
        page = self._page()
        (item,) = self._cells()
        self.assertEqual((item["value"], item["seen"], item["mine"]), ("absent|", "", True))
        self.assertIn(f"{self.old.date:%d.%m.%Y}", item["label"])
        self.assertTrue(item["student"])
        self.assertContains(page, "data-jd-unwritten-save")
        self.assertContains(page, item["student"])
        self.assertContains(page, "journal_unwritten_banner.js")
        self.assertContains(page, "data-jd-fe-reopen")

    def _cells(self, user=None):
        from apps.registrar.journal_unwritten import open_cells

        with bypass_rls():
            return open_cells(user or self.teacher, self.offering)

    @override_settings(JOURNAL_TEACHER_FULL_EDIT=False)
    def test_without_the_restore_mode_the_banner_has_no_action(self):
        self._post([(self.old, "absent", "", "")])
        page = self._page()
        self.assertContains(page, "data-jd-unwritten-item")
        self.assertNotContains(page, "data-jd-unwritten-save")

    def test_the_stored_cell_resent_with_a_reason_is_written_and_leaves_the_banner(self):
        self._post([(self.old, "absent", "", "")])
        (item,) = self._cells()
        status, _sep, score = item["value"].partition("|")
        body = self._post([(self.old, status, score, item["seen"])], full_edit_reason="İnternet yox idi").json()
        self.assertEqual((body["written"], body["unwritten_cells"]), (1, []))
        with bypass_rls():
            self.assertEqual(LessonMark.objects.get(lesson=self.old, enrollment=self.enrollment).status, "absent")
        self.assertEqual(self._cells(), [])

    def test_a_journal_without_open_rows_costs_one_query_and_rows_do_not_add_more(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        def cost(rows):
            # Dərhal oxunur: test klientinin növbəti sorğusu `connection.queries_log`-u sıfırlayır.
            with bypass_rls(), CaptureQueriesContext(connection) as captured:
                self.assertEqual(len(self._cells()), rows)
            return len([query for query in captured.captured_queries if 'FROM "' in query["sql"]])

        self.assertEqual(cost(0), 1)
        self._post([(self.old, "absent", "", "")])
        cost(1)  # keşlər dolsun
        one = cost(1)
        lessons = [self._lesson(TODAY() - timedelta(days=day)) for day in (21, 22, 23)]
        self._post([(lesson, "absent", "", "") for lesson in lessons])
        self.assertEqual(cost(4), one)
