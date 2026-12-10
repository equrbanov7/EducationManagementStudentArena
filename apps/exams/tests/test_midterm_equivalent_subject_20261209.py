"""Sahib 2026-12-09: midterm imtahanı fənnin EKVİVALENT kartındadır — bal tələbənin ÖZ jurnalına düşməlidir.

«233 K ing-də Aida Heydərovanın fənnində test midterm olub amma görünmür … böyük ehtimalla duplicate fənnə görə».
İmtahan «… (İxtisas üzrə)» kartı ilə, jurnal isə adsız kartla idi — körpü ``no_enrollment`` verirdi. Bax
``apps/registrar/exam_subject_equivalence.py``.
"""

from __future__ import annotations

from decimal import Decimal
from unittest import mock

from django.contrib.auth import get_user_model

from apps.exams.services import enrollment_result_sync
from apps.exams.tests.test_midterm_journal_sync_2026_10_21 import _MidtermSetup
from apps.organizations.models import Membership
from apps.registrar import exam_result_gaps, exam_subject_equivalence
from apps.registrar.models import ComponentScore, CourseOffering, Enrollment, Subject
from core.rls import bypass_rls, journal_unlock

User = get_user_model()


class NamesEquivalentTests(_MidtermSetup):
    def test_parenthetical_qualifier_on_one_card_is_equivalent(self):
        same = exam_subject_equivalence.names_equivalent
        self.assertTrue(same("İnformasiya texnologiyaları (İxtisas üzrə)", "Informasiya texnologiyalari"))
        self.assertTrue(same("İnformasiya texnologiyaları", "İnformasiya  texnologiyaları"))

    def test_numbered_parts_and_two_different_qualifiers_are_not_equivalent(self):
        same = exam_subject_equivalence.names_equivalent
        self.assertFalse(same("Fizika (2)", "Fizika"))
        self.assertFalse(same("Riyaziyyat (II)", "Riyaziyyat"))
        self.assertFalse(same("Xarici dil (ingilis)", "Xarici dil (alman)"))
        self.assertFalse(same("Fizika", "Kimya"))
        self.assertFalse(same("", "Fizika"))


class EquivalentSubjectMidtermTests(_MidtermSetup):
    def setUp(self):
        super().setUp()
        with bypass_rls():
            self.variant = Subject.objects.create(
                organization=self.org, code="CS101-IX", name=f"{self.subject.name} (İxtisas üzrə)"
            )
            self.other_teacher = User.objects.create_user("eq_teacher2", "eq_teacher2@qku.edu.az", "pw")
            Membership.objects.create(
                user=self.other_teacher,
                organization=self.org,
                role=self.org.roles.get(name="teacher"),
                is_primary=True,
                is_active=True,
            )

    def _variant_exam(self, *, groups=True):
        exam, options = self._exam(title="İT MT")
        with bypass_rls():
            exam.subject = self.variant
            exam.save(update_fields=["subject"])
            if groups:
                exam.allowed_units.add(self.group)
        return exam, options

    def _classify(self, exam):
        with bypass_rls():
            ctx = exam_result_gaps.context(self.org, self.period)
            return exam_result_gaps.classify_student(
                ctx,
                student_id=self.student.pk,
                subject_id=self.variant.pk,
                exam_group_ids=[self.group.pk],
                exam_id=exam.pk,
            )

    def test_unique_equivalent_journal_receives_the_midterm(self):
        exam, options = self._variant_exam()
        with self.assertLogs("apps.registrar.exam_bridge", "WARNING") as logs:
            attempt = self._finish(exam, options, correct=2)  # 66.7% × 30 = 20
        row = self._score_row()
        self.assertIsNotNone(row)
        self.assertEqual(row.score, Decimal("20"))
        self.assertEqual(row.exam_source["attempt_id"], attempt.pk)
        self.assertTrue(any("equivalent subject card journal" in line for line in logs.output))
        with bypass_rls():
            match = exam_subject_equivalence.match_student(
                self.org, student_id=self.student.pk, subject_id=self.variant.pk, period=self.period, exam_id=exam.pk
            )
        self.assertEqual(match.status, exam_subject_equivalence.UNIQUE)
        self.assertEqual(match.enrollment.pk, self.enrollment.pk)

    def test_stale_cleanup_keeps_the_equivalent_journal_score(self):
        """Sahib 2026-12-10: audit / resync ekvivalent jurnala yazılmış balı «köhnə xana» kimi silməsin."""
        from apps.exams.services import exam_journal_link as exam_link

        exam, options = self._variant_exam()
        self._finish(exam, options, correct=3)
        self.assertEqual(self._score_row().score, Decimal("30"))
        with bypass_rls():
            exam.refresh_from_db()
            cleared = exam_link.clear_stale(exam)
        self.assertEqual(sum(cleared.values()), 0, cleared)
        self.assertEqual(self._score_row().score, Decimal("30"))

    def test_equivalent_path_keeps_manual_teacher_score(self):
        with bypass_rls(), journal_unlock():
            ComponentScore.objects.create(
                organization=self.org, component=self._midterm(), enrollment=self.enrollment, score=11
            )
        self._finish(*self._variant_exam(), correct=3)
        row = self._score_row()
        self.assertEqual(row.score, Decimal("11"))
        self.assertFalse(row.exam_source)

    def test_two_equivalent_journals_are_ambiguous_and_nothing_is_written(self):
        with bypass_rls():
            twin = Subject.objects.create(organization=self.org, code="CS101-B", name=self.subject.name)
            second = CourseOffering.objects.create(
                organization=self.org, subject=twin, group=self.group, period=self.period, instructor=self.teacher
            )
            Enrollment.objects.create(organization=self.org, student=self.student, offering=second)
        exam, options = self._variant_exam()
        with self.assertLogs("apps.registrar.exam_bridge", "WARNING") as logs:
            self._finish(exam, options, correct=3)
        with bypass_rls():
            self.assertFalse(ComponentScore.objects.filter(enrollment__student=self.student).exists())
        self.assertTrue(any("ambiguous" in line for line in logs.output))
        self.assertEqual(self._classify(exam).reason, exam_result_gaps.EQUIVALENT_AMBIGUOUS)

    def test_different_teacher_on_the_directly_assigned_group_matches(self):
        """Sahib 2026-12-10 (imtahan 145): imtahan tələbənin ÖZ qrupuna təyin olunub — müəllim fərqli olsa da sübutdur."""
        with bypass_rls():
            CourseOffering.objects.filter(pk=self.offering.pk).update(instructor=self.other_teacher)
        exam, options = self._variant_exam()
        self._finish(exam, options, correct=3)
        self.assertEqual(self._score_row().score, Decimal("30"))

    def test_different_teacher_via_the_group_family_only_is_not_a_match(self):
        with bypass_rls():
            CourseOffering.objects.filter(pk=self.offering.pk).update(instructor=self.other_teacher)
        sibling = self._family_unit()
        exam, options = self._variant_exam(groups=False)
        with bypass_rls():
            exam.allowed_units.add(sibling)
        self._finish(exam, options, correct=3)
        self.assertIsNone(self._score_row())
        gap = self._classify(exam)
        self.assertEqual(gap.reason, exam_result_gaps.EQUIVALENT_UNMATCHED)
        self.assertNotIn(gap.reason, exam_result_gaps.PLACEABLE)  # başqa jurnala yerləşdirilmir

    def test_explicit_journal_link_is_accepted_without_teacher_match(self):
        with bypass_rls():
            CourseOffering.objects.filter(pk=self.offering.pk).update(instructor=self.other_teacher)
        exam, options = self._variant_exam(groups=False)
        with bypass_rls():
            exam.journal_offerings.add(self.offering)
        self._finish(exam, options, correct=3)
        self.assertEqual(self._score_row().score, Decimal("30"))

    def test_exam_outside_the_group_is_not_a_match(self):
        self._finish(*self._variant_exam(groups=False), correct=3)
        self.assertIsNone(self._score_row())

    def test_own_card_journal_in_the_group_family_blocks_equivalence(self):
        with bypass_rls():
            CourseOffering.objects.create(
                organization=self.org, subject=self.variant, group=self.group, period=self.period, instructor=None
            )
        self._finish(*self._variant_exam(), correct=3)
        self.assertIsNone(self._score_row())

    def _family_own_card_journal(self, instructor):
        """Qrupun alt qrupunda (ailədə) imtahanın ÖZ kartının jurnalı — 233 K ing / 233 K az halının modeli."""
        sibling = self._family_unit()
        with bypass_rls():
            CourseOffering.objects.create(
                organization=self.org, subject=self.variant, group=sibling, period=self.period, instructor=instructor
            )

    def _family_unit(self):
        """Qrupun alt qrupu (eyni ixtisas altında, ``parent_group`` izi ilə) — qrup AİLƏSİ."""
        from apps.organizations.models import OrgUnit
        from core.constants import OrgUnitType

        with bypass_rls():
            spec = OrgUnit.objects.create(
                organization=self.org, name="EQ spec", slug="eq-spec", unit_type=OrgUnitType.SPECIALTY
            )
            OrgUnit.objects.filter(pk=self.group.pk).update(parent=spec)
            sibling = OrgUnit.objects.create(
                organization=self.org,
                name="EQ sub",
                slug="eq-sub",
                unit_type=OrgUnitType.GROUP,
                parent=spec,
                settings={"parent_group": str(self.group.pk)},
            )
        return sibling

    def test_family_own_card_journal_of_another_teacher_does_not_block(self):
        """Sahib 2026-12-10 (imtahan 145): ailədəki BAŞQA müəllimin öz-kart jurnalı ing tələbəsinin jurnalı deyil."""
        self._family_own_card_journal(self.other_teacher)
        exam, options = self._variant_exam()
        self._finish(exam, options, correct=3)
        self.assertEqual(self._score_row().score, Decimal("30"))
        with bypass_rls():
            why = exam_subject_equivalence.explain(
                self.org, student_id=self.student.pk, subject_id=self.variant.pk, period=self.period, exam_id=exam.pk
            )
        self.assertEqual("linked=0 teacher=1 group=1 direct=1 blocked=0", why)

    def test_family_own_card_journal_of_the_exam_teacher_still_blocks(self):
        self._family_own_card_journal(self.teacher)
        self._finish(*self._variant_exam(), correct=3)
        self.assertIsNone(self._score_row())

    def test_same_card_path_is_unchanged(self):
        with mock.patch.object(exam_subject_equivalence, "match_student") as spy:
            self._finish(*self._exam(), correct=2)
        spy.assert_not_called()
        self.assertEqual(self._score_row().score, Decimal("20"))

    def test_enrollment_hook_finds_the_equivalent_exam(self):
        exam, options = self._variant_exam()
        self._finish(exam, options, correct=2)
        with bypass_rls(), journal_unlock():
            ComponentScore.objects.filter(enrollment=self.enrollment).delete()
        counts = enrollment_result_sync.sync_rows(
            self.org.pk, [(self.student.pk, self.offering.pk, self.subject.pk)], scope=bypass_rls
        )
        self.assertEqual(counts["midterm_written"], 1)
        self.assertEqual(self._score_row().score, Decimal("20"))

    def test_enrollment_hook_ignores_unrelated_subjects(self):
        with bypass_rls():
            self.assertEqual(
                exam_subject_equivalence.equivalent_exam_ids(self.org.pk, self.student.pk, self.subject.pk), set()
            )
