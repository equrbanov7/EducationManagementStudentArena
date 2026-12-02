"""2026-12-02: ləğv olunmuş təkrar jurnaldakı Midterm → əsl jurnal + «Fəndən azad»; İM ekranı ləğv olunmuşa yazmır.

Vəziyyət prod 709/6 SBİO-nun kiçik nüsxəsidir: əsl jurnal «Alqoritmlər», təkrar «Alqoritmlər və perspektivləri»
(başqa fənn kodu, eyni qrup + dövr). İmtahan Mərkəzi Midterm-i təkrar jurnala yazıb, sonra təkrar ləğv olunub.
"""

from __future__ import annotations

import io
import pathlib
import tempfile
from collections import Counter
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import RequestFactory, SimpleTestCase, TestCase, override_settings
from django.utils import timezone

from apps.registrar import dup_journal_midterms_2026_12_02 as finder
from apps.registrar import dup_journal_midterms_move_2026_12_02 as mover
from apps.registrar import exam_score_entry as service
from apps.registrar import exam_score_sheets as sheets
from apps.registrar import interim_components, subject_exempt
from apps.registrar.models import (
    ComponentScore,
    CourseOffering,
    Enrollment,
    ExamAssessment,
    ExamScoreEntry,
    JournalRemoval,
    StudentAcademicRecord,
    Subject,
)
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import MidtermPeriodFixture
from core.rls import bypass_rls

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
COMMAND = "fix_dup_journal_midterms_20261202"
_MEDIA = tempfile.mkdtemp(prefix="dupjm-media-")


class NameMatchTest(SimpleTestCase):
    def test_suffix_is_dropped_and_prefix_is_word_bound(self):
        self.assertEqual(
            finder.normalize_name("Biologiyanın müasir problemləri və perspektivləri"),
            finder.normalize_name("BİOLOGİYANIN  müasir problemləri"),
        )
        a, b, c = (Subject(pk=n, name=name) for n, name in ((1, "Fizika"), (2, "Fizika və astronomiya"), (3, "Fiz")))
        self.assertEqual(finder.match_kind(a, b), "prefix")
        self.assertEqual(finder.match_kind(a, c), "")
        self.assertEqual(finder.match_kind(a, a), "subject")

    def test_parse_pairs(self):
        src, dst = "642fd163-bfea-49ea-ad38-ce4c2c104723", "9e5a7ebf-1ea3-4dca-a0b5-d16f0089f82b"
        self.assertEqual(finder.parse_pairs(f"{src}:{dst}"), [(src, dst)])
        for raw in ("x:y", src, f"{src}:{dst},{src}:{dst}"):
            with self.assertRaises(ValueError):
                finder.parse_pairs(raw)

    def test_workflow_wiring(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn(f"          - {COMMAND}\n", text)
        self.assertIn(f"            {COMMAND})\n", text)
        self.assertIn(f'[ "$COMMAND" = "{COMMAND}" ]', text)
        self.assertIn("|dupmid|dupjm|", text)


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class DupJournalMidtermsTest(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("dupjm")
            cls.admin = cls._member("dupjm_admin", "ikt_rehber")
            cls.admin.is_superuser = True
            cls.admin.is_staff = True
            cls.admin.save(update_fields=["is_superuser", "is_staff"])
            dup_subject = Subject.objects.create(
                organization=cls.org, code="CS299", name="Alqoritmlər və perspektivləri"
            )
            cls.dup = CourseOffering.objects.create(
                organization=cls.org, subject=dup_subject, period=cls.period, group=cls.group
            )
            cls.dup_enrollments = [
                Enrollment.objects.create(organization=cls.org, student=row.student, offering=cls.dup)
                for row in cls.enrollments
            ]
            sheet = sheets.create_sheet(
                offering=cls.dup,
                by_user=cls.center,
                assessment=ExamAssessment.MIDTERM,
                question_maxes=[30],
                checked_on=timezone.localdate(),
            )
            result = service.save_roster_scores(
                offering=cls.dup,
                rows=[
                    {"enrollment_id": str(cls.dup_enrollments[0].pk), "score": "25"},
                    {"enrollment_id": str(cls.dup_enrollments[1].pk), "score": "27"},
                ],
                by_user=cls.center,
                sheet=sheet,
            )
            assert result["written"] == 2, result
            cls.dup.is_active = False  # «Ləğv et»: balı olan qeydiyyatlar ``enrolled`` qalır
            cls.dup.save(update_fields=["is_active"])

    def setUp(self):
        scope = bypass_rls()
        scope.__enter__()
        self.addCleanup(scope.__exit__, None, None, None)

    def _target_scores(self):
        component = interim_components.ensure_kollokviums(self.offering)[0]
        return {
            row.enrollment_id: row
            for row in ComponentScore.objects.filter(component=component, enrollment__in=self.enrollments)
        }

    def _status(self, enrollment):
        return Enrollment.objects.get(pk=enrollment.pk).status

    def _move(self):
        counts = Counter()
        batch = mover.run(
            organization=self.org,
            actor=self.admin,
            counts=counts,
            batch="",
            pairs=[(str(self.dup.pk), str(self.offering.pk))],
        )
        return counts, batch

    # ── tapıcı ────────────────────────────────────────────────────────────────
    def test_finder_pairs_duplicate_with_real_journal(self):
        rows = finder.find(self.org)
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(
            (row["src"], row["dst"], row["match"], row["problem"]),
            (str(self.dup.pk), str(self.offering.pk), "name", ""),
        )
        self.assertEqual((row["students"], row["with_data"], row["midterms"]), (2, 2, 2))
        self.assertEqual(finder.auto_pairs(rows), [(str(self.dup.pk), str(self.offering.pk))])

    def test_finder_flags_ambiguous_target(self):
        twin_subject = Subject.objects.create(organization=self.org, code="CS298", name="Alqoritmlər")
        twin = CourseOffering.objects.create(
            organization=self.org, subject=twin_subject, period=self.period, group=self.group
        )
        Enrollment.objects.create(organization=self.org, student=self.enrollments[0].student, offering=twin)
        row = finder.find(self.org)[0]
        self.assertEqual((row["problem"], row["ambiguous"], row["dst"]), ("ambiguous", 1, str(self.offering.pk)))
        self.assertEqual(finder.auto_pairs([row]), [])
        counts, _batch = self._move()  # açıq cüt də iki hədəfli tələbəyə toxunmur
        self.assertEqual((counts["ambiguous_target"], counts["copied"], counts["exempted"]), (1, 1, 1))
        self.assertEqual(self._status(self.dup_enrollments[0]), Enrollment.Status.ENROLLED)

    def test_pair_validation(self):
        self.assertEqual(finder.validate_pair(self.org, self.offering.pk, self.dup.pk)[3], "pair_source_active")
        other_subject = Subject.objects.create(organization=self.org, code="CS777", name="Kimya")
        other = CourseOffering.objects.create(
            organization=self.org, subject=other_subject, period=self.period, group=self.group
        )
        self.assertEqual(finder.validate_pair(self.org, self.dup.pk, other.pk)[3], "pair_not_same_course")

    # ── köçürmə ───────────────────────────────────────────────────────────────
    def test_copies_into_empty_target_and_exempts_from_duplicate(self):
        counts, batch = self._move()
        self.assertEqual((counts["copied"], counts["exempted"], counts["pairs_done"]), (2, 2, 1))
        scores = self._target_scores()
        self.assertEqual(scores[self.enrollments[0].pk].score, Decimal("25"))
        self.assertEqual(scores[self.enrollments[1].pk].score, Decimal("27"))
        meta = scores[self.enrollments[0].pk].exam_source
        self.assertEqual((meta["source"], meta["batch"]), ("paper_sheet", batch))
        source_entry = ExamScoreEntry.objects.get(enrollment=self.dup_enrollments[0])
        entry = ExamScoreEntry.objects.get(enrollment=self.enrollments[0])
        self.assertEqual((entry.assessment, entry.kind, entry.new_score), ("midterm", "initial", Decimal("25")))
        self.assertEqual(entry.created_at, source_entry.created_at)  # görünmə gecikməsi yenidən başlamır
        self.assertIsNone(entry.sheet_id)
        for enrollment in self.dup_enrollments:
            self.assertEqual(self._status(enrollment), Enrollment.Status.DROPPED)
            self.assertEqual(JournalRemoval.objects.get(enrollment=enrollment).reason, "added_by_mistake")
        record = StudentAcademicRecord.objects.get(student=self.enrollments[0].student)
        self.assertEqual(subject_exempt.student_exempt_subjects(record, self.period), [])
        self.assertEqual(finder.find(self.org), [])  # təkrarda tələbə qalmadı

    def test_never_overwrites_filled_target(self):
        component = interim_components.ensure_kollokviums(self.offering)[0]
        ComponentScore.objects.create(
            organization=self.org, component=component, enrollment=self.enrollments[0], score=20
        )
        counts, _batch = self._move()
        self.assertEqual((counts["target_conflict"], counts["copied"], counts["exempted"]), (1, 1, 1))
        self.assertEqual(self._target_scores()[self.enrollments[0].pk].score, Decimal("20"))
        self.assertEqual(self._status(self.dup_enrollments[0]), Enrollment.Status.ENROLLED)  # əl ilə baxılmalıdır
        self.assertEqual(self._status(self.dup_enrollments[1]), Enrollment.Status.DROPPED)
        again, _ = self._move()
        self.assertEqual(again["copied"], 0)
        self.assertEqual(again["target_conflict"], 1)

    def test_undo_removes_copies_and_restores_enrollments(self):
        _counts, batch = self._move()
        undone = Counter()
        mover.undo(organization=self.org, actor=self.admin, counts=undone, batch=batch)
        self.assertEqual((undone["undo_scores_removed"], undone["undo_restored"]), (2, 2))
        self.assertEqual(undone["undo_entries_kept"], 2)
        self.assertEqual(self._target_scores(), {})
        for enrollment in self.dup_enrollments:
            self.assertEqual(self._status(enrollment), Enrollment.Status.ENROLLED)
        unknown = Counter()
        mover.undo(organization=self.org, actor=self.admin, counts=unknown, batch="dupmid-20261202-000000-abcd")
        self.assertEqual(unknown["undo_batch_unknown"], 1)

    # ── əmr ───────────────────────────────────────────────────────────────────
    def test_command_dry_run_lists_ids_only_and_writes_nothing(self):
        out = io.StringIO()
        call_command(COMMAND, "--org", self.org.slug, "--actor", self.admin.username, "--auto", stdout=out)
        text = out.getvalue()
        self.assertIn(f"dupjm: src={self.dup.pk} dst={self.offering.pk} match=name problem=none students=2", text)
        self.assertIn("copied=2", text)
        self.assertIn("mode=dry_run", text)
        for enrollment in self.enrollments:
            self.assertNotIn(enrollment.student.username, text)
        self.assertEqual(self._target_scores(), {})
        self.assertEqual(self._status(self.dup_enrollments[0]), Enrollment.Status.ENROLLED)
        with self.assertRaises(CommandError):
            call_command(COMMAND, "--org", self.org.slug, "--actor", self.admin.username, "--apply", stdout=out)

    # ── qoruyucu: İM ekranı ləğv olunmuş jurnala yazmır ──────────────────────
    def test_exam_score_sheet_refuses_inactive_offering(self):
        sheet = sheets.create_sheet(
            offering=self.dup,
            by_user=self.center,
            assessment=ExamAssessment.MIDTERM,
            question_maxes=[30],
            checked_on=timezone.localdate(),
        )
        with self.assertRaises(ValidationError) as caught:
            service.save_roster_scores(
                offering=self.dup,
                rows=[{"enrollment_id": str(self.dup_enrollments[0].pk), "score": "20"}],
                by_user=self.center,
                sheet=sheet,
            )
        self.assertIn("ləğv olunub", " ".join(caught.exception.messages))
        with self.assertRaises(ValidationError):
            sheets.sheet_metadata_from_post({"assessment": "midterm"}, {}, offering=self.dup)

    def test_entry_view_refuses_inactive_offering_id(self):
        from apps.accounts.views.exam_score_entry import ExamScoreEntryError, _offering_or_error

        request = RequestFactory().post("/", {"offering_id": str(self.dup.pk)})
        request.user = self.center
        with self.assertRaises(ExamScoreEntryError) as caught:
            _offering_or_error(request, self.org)
        self.assertIn("ləğv olunub", str(caught.exception))
        self.assertEqual(_offering_or_error(request, self.org, str(self.offering.pk)), self.offering)
