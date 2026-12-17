"""Sahib 2026-12-03 — ümumi sorğu nəticələri ixtisas / kurs üzrə: snapshot, filtrlər, bölgü, Excel.

* Yeni göndərişdə (anonim — bufer + köçürmə, şəxsli — birbaşa) cavab respondentin növü, ixtisası,
  kursu, fakültəsi və (sahib 2026-12-03) qrupu ilə yazılır; şəxs / vaxt yazılmır. Köhnə (snapshot-suz) cavablar bölgüsüz.
* Bölgü xanası k-dan az → «<k», qardaş qaydası; filtr kiçik qrup / tamamlayıcı fərq yaradırsa gizli.
* Davam edən sorğu RİM rəhbərindən başqasına qıfıllı qalır; canlı nəticədə filtr / bölgü / ixrac yoxdur.
* XLSX «Ümumi» və «Ətraflı» — vərəqlər, «<k» xanaları, audit; icazə CSV ilə eyni.
"""

from __future__ import annotations

import io

from django.test import TestCase
from django.urls import reverse

from apps.audit.models import AuditLog
from apps.organizations.models import OrgUnit
from apps.registrar.models import Curriculum, Program, StudentAcademicRecord
from apps.surveys.constants import QuestionKind
from apps.surveys.models import (
    Survey,
    SurveyParticipation,
    SurveyPendingSubmission,
    SurveySubmission,
    SurveySubmissionAnswer,
)
from apps.surveys.services import survey_builder as builder
from apps.surveys.services.survey_breakdown import attach_breakdowns, parse_filters
from apps.surveys.services.survey_buffer import enqueue, flush
from apps.surveys.services.survey_participation import participation_breakdown
from apps.surveys.services.survey_results import question_results
from apps.surveys.services.survey_snapshot import respondent_profile
from core.constants import AuditAction, OrgUnitType
from core.rls import bypass_rls

from .builder_world import TODAY, answer_payload, make_survey, manager, questions_of
from .factories import build_world, client_for, member

PROFILE = "/accounts/profile/"
SECTION = PROFILE + "?section=evaluation-results"
KINDS = ((QuestionKind.LIKERT5, "Sistemdən razıyam"), (QuestionKind.SINGLE, "Ən çox hansı bölməni işlədirsiniz?"))


def seed(survey, count, *, kind="", program=None, year=None, faculty=None, likert=4, pick=0):
    """``count`` cavab birbaşa (buferdən köçmüş kimi) — verilmiş snapshot ilə."""
    questions = questions_of(survey)
    with bypass_rls():
        for _index in range(count):
            submission = SurveySubmission.objects.create(
                organization_id=survey.organization_id,
                survey=survey,
                respondent_kind=kind,
                program=program,
                course_year=year,
                faculty=faculty,
            )
            rows = []
            for question in questions:
                row = SurveySubmissionAnswer(
                    organization_id=survey.organization_id, submission=submission, question=question
                )
                if question.kind == QuestionKind.LIKERT5:
                    row.number = likert
                else:
                    row.choices = [question.options["choices"][pick]["key"]]
                rows.append(row)
            SurveySubmissionAnswer.objects.bulk_create(rows)


class BreakdownWorld(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svbd", students=6, records=False)
        org = cls.w["org"]
        cls.qc = manager(cls.w)
        with bypass_rls():
            cls.rim = member(org, "svbd_rim", "ikt_rehber")
            cls.rector = member(org, "svbd_rector", "rector")
            cls.chair = member(org, "svbd_chair", "chair_head", unit=cls.w["chair_a"])
            cls.p1 = Program.objects.get(organization=org)
            cls.p2 = Program.objects.create(organization=org, code="P2-svbd", name="İkinci ixtisas")
            cls.g3 = OrgUnit.objects.create(
                organization=org,
                name="G-301",
                slug="svbd-g3",
                unit_type=OrgUnitType.GROUP,
                parent=cls.w["chair_b"],
                settings={"course_year": 3},
            )
            for index, student in enumerate(cls.w["students"][:4]):
                program, group = (cls.p1, cls.w["group"]) if index < 3 else (cls.p2, cls.g3)
                curriculum = Curriculum.objects.get_or_create(organization=org, program=program, admission_year=2025)[0]
                StudentAcademicRecord.objects.create(
                    organization=org,
                    student=student,
                    program=program,
                    curriculum=curriculum,
                    group=group,
                    admission_year=2025,
                )

    def page(self, user, url):
        return client_for(self.w["org"], user).get(url)

    def builder_results(self, survey, query=""):
        return PROFILE + f"?section=surveys-builder&survey={survey.pk}&tab=results{query}"


class SnapshotOnSubmitTest(BreakdownWorld):
    def test_profile_resolves_student_staff_and_unknown(self):
        with bypass_rls():
            student = respondent_profile(self.w["org"].pk, self.w["students"][0])
            staff = respondent_profile(self.w["org"].pk, self.w["teacher_a"])
            bare = respondent_profile(self.w["org"].pk, self.w["students"][5])
        self.assertEqual(student["respondent_kind"], "student")
        self.assertEqual(student["program_id"], self.p1.pk)
        self.assertEqual(student["course_year"], 2)
        self.assertEqual(student["faculty_id"], self.w["faculty"].pk)
        self.assertEqual(student["group_id"], self.w["group"].pk)  # sahib 2026-12-03: qrup da yazılır
        self.assertEqual(
            staff,
            {
                "respondent_kind": "staff",
                "program_id": None,
                "course_year": None,
                "faculty_id": None,
                "group_id": None,
                "sealed": "",
            },
        )
        self.assertEqual(bare["respondent_kind"], "student")  # akademik qeydsiz tələbə
        self.assertIsNone(bare["program_id"])

    def test_anonymous_submission_buffers_and_flushes_snapshot(self):
        survey = make_survey(self.w, kinds=KINDS, k=3)
        response = client_for(self.w["org"], self.w["students"][3]).post(
            reverse("surveys:take", args=[survey.pk]), answer_payload(survey)
        )
        self.assertEqual(response.status_code, 302)
        with bypass_rls():
            payload = SurveyPendingSubmission.objects.get(survey=survey).payload
            # Sahib 2026-12-03: qrup da snapshot-dadır; adi (məxfi olmayan) anonim sorğuda möhür BOŞDUR.
            self.assertEqual(
                payload["profile"],
                {
                    "kind": "student",
                    "program": str(self.p2.pk),
                    "course_year": 3,
                    "faculty": str(self.w["faculty"].pk),
                    "group": str(self.g3.pk),
                    "seal": "",
                },
            )
            flush(survey.pk, final=True)
            submission = SurveySubmission.objects.get(survey=survey)
        self.assertIsNone(submission.respondent_id)
        self.assertIsNone(submission.submitted_at)
        self.assertEqual(
            (submission.respondent_kind, submission.program_id, submission.course_year, submission.group_id),
            ("student", self.p2.pk, 3, self.g3.pk),
        )
        self.assertEqual(submission.sealed, "")

    def test_staff_submission_goes_to_staff_bucket(self):
        survey = make_survey(self.w, kinds=KINDS, k=3, audience="everyone")
        client_for(self.w["org"], self.w["teacher_a"]).post(
            reverse("surveys:take", args=[survey.pk]), answer_payload(survey)
        )
        with bypass_rls():
            self.assertEqual(SurveyPendingSubmission.objects.get(survey=survey).payload["profile"]["kind"], "staff")

    def test_named_submission_writes_snapshot_directly(self):
        survey = make_survey(self.w, kinds=KINDS, anonymous=False)
        client_for(self.w["org"], self.w["students"][0]).post(
            reverse("surveys:take", args=[survey.pk]), answer_payload(survey)
        )
        with bypass_rls():
            submission = SurveySubmission.objects.get(survey=survey)
        self.assertEqual(submission.respondent_id, self.w["students"][0].pk)
        self.assertEqual(
            (submission.respondent_kind, submission.program_id, submission.course_year, submission.faculty_id),
            ("student", self.p1.pk, 2, self.w["faculty"].pk),
        )

    def test_padding_batch_keeps_existing_snapshots(self):
        survey = make_survey(self.w, kinds=KINDS, k=3)
        seed(survey, 3, kind="student", program=self.p2, year=3)
        with bypass_rls():
            enqueue(
                survey,
                [],
                profile={"respondent_kind": "student", "program_id": self.p1.pk, "course_year": 2, "faculty_id": None},
            )
            flush(survey.pk, final=True)
            by_program = sorted(
                SurveySubmission.objects.filter(survey=survey).values_list("program_id", flat=True), key=str
            )
        self.assertEqual(sorted([self.p1.pk, self.p2.pk, self.p2.pk, self.p2.pk], key=str), by_program)

    def test_deleted_program_reference_does_not_break_flush(self):
        import uuid

        survey = make_survey(self.w, kinds=KINDS, k=3)
        ghost = {"respondent_kind": "student", "program_id": uuid.uuid4(), "course_year": 2, "faculty_id": None}
        with bypass_rls():
            enqueue(survey, [], profile=ghost)
            self.assertEqual(flush(survey.pk, final=True), 1)
            submission = SurveySubmission.objects.get(survey=survey)
        self.assertEqual(
            (submission.respondent_kind, submission.program_id, submission.course_year), ("student", None, 2)
        )

    def test_old_pending_rows_without_profile_still_flush(self):
        survey = make_survey(self.w, kinds=KINDS, k=3)
        with bypass_rls():
            for _ in range(3):
                SurveyPendingSubmission.objects.create(
                    organization_id=survey.organization_id, survey=survey, payload={"answers": []}
                )
            self.assertEqual(flush(survey.pk), 3)
            self.assertEqual(SurveySubmission.objects.filter(survey=survey, respondent_kind="").count(), 3)


class BreakdownResultsTest(BreakdownWorld):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.survey = make_survey(cls.w, title="Sistem qiymətləndirməsi", kinds=KINDS, k=3)
        faculty = cls.w["faculty"]
        seed(cls.survey, 6, kind="student", program=cls.p1, year=2, faculty=faculty, likert=5)
        seed(cls.survey, 2, kind="student", program=cls.p2, year=3, faculty=faculty, likert=1)
        seed(cls.survey, 4, kind="staff", likert=3, pick=1)
        seed(cls.survey, 5, likert=4)  # köhnə — snapshot-suz
        with bypass_rls():
            builder.close(cls.survey)

    def _results(self, **params):
        with bypass_rls():
            filters = parse_filters(params)
            data = question_results(self.survey, filters=filters)
            attach_breakdowns(self.survey, data, filters)
        return data

    def test_cells_below_k_are_suppressed_with_sibling_guard(self):
        likert = next(card for card in self._results()["questions"] if card["kind"] == QuestionKind.LIKERT5)
        rows = {row["key"]: row for row in likert["by_program"]["rows"]}
        self.assertEqual(set(rows), {str(self.p1.pk), str(self.p2.pk), "staff", "none"})
        self.assertFalse(rows[str(self.p1.pk)]["suppressed"])
        self.assertEqual(rows[str(self.p1.pk)]["cells"][4]["pct"], 100)
        self.assertIsNone(rows[str(self.p1.pk)]["cells"][4]["count"])  # anonim — say yoxdur
        hidden = rows[str(self.p2.pk)]
        self.assertTrue(hidden["suppressed"])
        self.assertEqual((hidden["cells"], hidden["avg"], hidden["n_label"]), ([], None, "<3"))
        # Tək gizli xana çıxma ilə açılmasın: ən kiçik görünən sətir (Əməkdaş, 4) də gizlənir.
        self.assertTrue(rows["staff"]["suppressed"])
        self.assertFalse(rows["none"]["suppressed"])
        years = {row["key"]: row for row in likert["by_course_year"]["rows"]}
        self.assertTrue(years["3"]["suppressed"])
        self.assertFalse(years["2"]["suppressed"])
        self.assertEqual(years["2"]["label"], "II kurs")

    def test_filters_narrow_results_and_guard_small_groups(self):
        data = self._results(sv_program=str(self.p1.pk))
        self.assertTrue(data["filtered"])
        self.assertFalse(data["suppressed"])
        likert = next(card for card in data["questions"] if card["kind"] == QuestionKind.LIKERT5)
        self.assertEqual(likert["avg"], 5.0)
        self.assertTrue(self._results(sv_program=str(self.p2.pk))["suppressed"])  # 2 < k
        self.assertFalse(self._results(sv_kind="staff")["suppressed"])
        self.assertFalse(self._results(sv_year="2", sv_faculty=str(self.w["faculty"].pk))["suppressed"])
        self.assertEqual(parse_filters({"sv_year": "99", "sv_kind": "x", "sv_program": "bad"}).params(), {})

    def test_complement_guard_hides_filter_close_to_total(self):
        survey = make_survey(self.w, kinds=KINDS, k=3)
        seed(survey, 5, kind="student", program=self.p1, year=2)
        seed(survey, 2, kind="staff")
        with bypass_rls():
            builder.close(survey)
            data = question_results(survey, filters=parse_filters({"sv_kind": "student"}))
        self.assertTrue(data["suppressed"])  # 7 − 5 = 2 < k — 2 əməkdaşın cavabını açardı

    def test_builder_page_shows_filters_breakdown_and_old_note(self):
        page = self.page(self.qc, self.builder_results(self.survey))
        self.assertContains(page, "data-svb-breakdown")
        self.assertContains(page, 'name="sv_program"')
        self.assertContains(page, 'data-svb-breakdown-table="program"')
        self.assertContains(page, 'data-svb-breakdown-table="course_year"')
        self.assertContains(page, "data-svb-unassigned")
        # Sahib 2026-12-17: yaradan da dəqiq say görür (səbət «5+» yox).
        self.assertRegex(page.content.decode(), r"\b\d+ cavab bölgüsüz \(köhnə cavablar\)")
        self.assertNotContains(page, "5+ cavab bölgüsüz")
        self.assertContains(page, 'data-svb-xlsx="summary"')
        self.assertContains(page, 'data-svb-participation-by="program"')
        self.assertNotContains(page, 'style="')
        self.assertNotContains(page, "<script>")
        hidden = self.page(self.qc, self.builder_results(self.survey, f"&sv_program={self.p2.pk}"))
        self.assertContains(hidden, "data-svb-filter-hidden")
        self.assertNotContains(hidden, "svb-bars__row")

    def test_results_section_view_for_granted_viewer_only(self):
        """Sahib 2026-12-05: kafedra ayarlarda seçiləndə müdir bölgünü də, ixracı da görür; seçilməyən rektor — heç nə."""
        url = SECTION + f"&er_survey={self.survey.pk}"
        self.assertNotContains(self.page(self.chair, url), "data-svr-survey-result")
        with bypass_rls():
            Survey.objects.filter(pk=self.survey.pk).update(results_viewers={"units": [str(self.w["chair_a"].pk)]})
        chair = self.page(self.chair, url)
        self.assertContains(chair, "data-svr-survey-result")
        self.assertContains(chair, "data-svb-breakdown")
        self.assertContains(chair, 'data-section="evaluation-results"')
        self.assertContains(chair, 'data-svb-xlsx="detail"')
        rector = self.page(self.rector, url)
        self.assertNotContains(rector, "data-svr-survey-result")

    def test_participation_by_program_and_year(self):
        survey = make_survey(self.w, kinds=KINDS, k=3)
        with bypass_rls():
            for student in self.w["students"][:3]:
                SurveyParticipation.objects.create(
                    organization_id=survey.organization_id, survey=survey, user=student, completed_on=TODAY()
                )
            data = participation_breakdown(survey)
        programs = {row["label"]: row for row in data["program"]}
        self.assertEqual(programs[self.p1.name]["expected"], "<5")
        self.assertEqual(programs[self.p1.name]["rate"], 100)
        self.assertEqual(programs[self.p2.name]["rate"], 0)
        # 2026-12-06: qeydsiz tələbə auditoriyada deyil — «Bölgüsüz» sətri yaranmır.
        self.assertNotIn("Bölgüsüz", programs)
        self.assertEqual([row["label"] for row in data["course_year"]][:2], ["II kurs", "III kurs"])


class LiveAndExportTest(BreakdownWorld):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.done = make_survey(cls.w, title="Bitmiş sorğu", kinds=KINDS, k=3)
        seed(cls.done, 6, kind="student", program=cls.p1, year=2, likert=5)
        seed(cls.done, 2, kind="student", program=cls.p2, year=3, likert=2)
        seed(cls.done, 4, likert=3)
        cls.live = make_survey(cls.w, title="Davam edən anonim", kinds=KINDS, k=3)
        seed(cls.live, 31, kind="student", program=cls.p1, year=2)
        cls.named_open = make_survey(cls.w, title="Davam edən şəxsli", kinds=KINDS, anonymous=False)
        seed(cls.named_open, 3, kind="student", program=cls.p1, year=2)
        with bypass_rls():
            builder.close(cls.done)

    def xlsx(self, user, survey, query="?mode=summary"):
        return self.page(user, reverse("surveys:builder_export_xlsx", args=[survey.pk]) + query)

    def book(self, response):
        from openpyxl import load_workbook

        self.assertEqual(response.status_code, 200)
        self.assertIn(".xlsx", response["Content-Disposition"])
        return load_workbook(io.BytesIO(response.content))

    def test_live_anonymous_survey_has_no_breakdown(self):
        locked = self.page(self.qc, self.builder_results(self.live))
        self.assertContains(locked, "data-svb-results-locked")
        self.assertNotContains(locked, "data-svb-breakdown")
        self.assertNotContains(locked, "svb-bars__row")
        rim = self.page(self.rim, self.builder_results(self.live, f"&sv_program={self.p1.pk}"))
        self.assertContains(rim, "data-svb-live-results")
        self.assertNotContains(rim, "data-svb-breakdown")
        # Sahib 2026-12-06: ekranda bölgü yenə yoxdur, amma RİM aralıq Excel hesabatını yükləyir.
        self.assertContains(rim, 'data-svb-xlsx="interim"')
        self.assertNotContains(rim, 'data-svb-xlsx="summary"')
        self.assertEqual(self.xlsx(self.rim, self.live).status_code, 200)
        self.assertEqual(self.xlsx(self.qc, self.live).status_code, 409)

    def test_summary_workbook(self):
        before = AuditLog.objects.filter(action=AuditAction.EXPORT, resource_type="surveys.survey_results").count()
        book = self.book(self.xlsx(self.qc, self.done))
        self.assertEqual(
            book.sheetnames,
            [
                "Məlumat",
                "Nəticələr",
                "Açıq cavablar",
                "İştirak — Fakültə",
                "İştirak — İxtisas",
                "İştirak — Kurs",
                "İştirak — Tədris bölməsi",
                "İştirak — İxtisas və kurs",
                "Orta bal — Fakültə",
                "Orta bal — İxtisas",
                "Orta bal — Kurs",
                "Orta bal — Tədris bölməsi",
                "Orta bal — İxtisas və kurs",
            ],
        )
        results = [[cell.value for cell in row] for row in book["Nəticələr"].iter_rows(values_only=False)]
        self.assertEqual(results[0][:3], ["Sual", "Variant", "Faiz (%)"])
        self.assertIn("Say", results[0])  # sahib 2026-12-17: icazəli baxıcıya da dəqiq say (RİM-dəki kimi)
        log = AuditLog.objects.filter(action=AuditAction.EXPORT, resource_type="surveys.survey_results").latest(
            "created_at"
        )
        self.assertEqual(
            AuditLog.objects.filter(action=AuditAction.EXPORT, resource_type="surveys.survey_results").count(),
            before + 1,
        )
        self.assertEqual(log.new_values["mode"], "summary")

    def test_detail_workbook_marks_small_cells(self):
        book = self.book(self.xlsx(self.qc, self.done, "?mode=detail&sv_kind=student"))
        self.assertEqual(book.sheetnames[:3], ["Məlumat", "Paylanma — Fakültə", "Paylanma — İxtisas"])
        sheet = book["Paylanma — İxtisas"]
        header = [cell.value for cell in sheet[1]]
        self.assertEqual(header[:3], ["Sual", "Variant", "Ümumi — say"])  # 2026-12-17: dəqiq say + faiz
        self.assertIn(f"{self.p2.name} — say", header)  # daxili kod göstərilmir (2026-12-13)
        values = {cell.value for row in sheet.iter_rows() for cell in row}
        self.assertIn("<3", values)
        info = {row[0].value: row[1].value for row in book["Məlumat"].iter_rows(min_row=2)}
        self.assertIn("Respondent: Tələbə", info["Filtrlər"])

    def test_permissions_match_csv_rule(self):
        self.assertEqual(self.xlsx(self.w["teacher_a"], self.done).status_code, 403)
        self.assertEqual(self.xlsx(self.chair, self.done).status_code, 403)
        # Sahib 2026-12-05: rektor (``*``) icazə siyahısında deyilsə ixrac edə bilmir; yaradan / RİM rəhbəri edir.
        self.assertEqual(self.xlsx(self.rector, self.done).status_code, 403)
        self.assertEqual(self.xlsx(self.qc, self.done).status_code, 200)
        self.assertEqual(self.xlsx(self.rim, self.done).status_code, 200)
        # Bitməmiş şəxsli sorğu: yalnız RİM rəhbəri (yaradana da 409).
        self.assertEqual(self.xlsx(self.qc, self.named_open).status_code, 409)
        book = self.book(self.xlsx(self.rim, self.named_open, "?mode=summary"))
        header = [cell.value for cell in book["Nəticələr"][1]]
        self.assertIn("Say", header)  # şəxsli — say da
