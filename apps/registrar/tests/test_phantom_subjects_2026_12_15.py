"""MR-001725 (2026-12-15): «Fənlərim»də keçilməyən fənlər.

505/6 G tələbəsi «bizdə 5 fənn olmalıdır, sistemdə 7 göstərilir» yazdı. Səbəblər:

* LƏĞV olunmuş (``is_active=False``) açılışın boş qalmış qeydiyyatı «Fənlərim»də və tələbə jurnalında
  fənn kartı kimi görünürdü (idarə paneli və kredit yükü onu artıq süzürdü);
* növbəti (hələ başlamamış) Yaz semestrinin əvvəlcədən açılmış jurnalları «başqa dövrün aktiv qeydiyyatı»
  kimi cari semestr siyahısına və KPI-ya (fənn sayı, ECTS) düşürdü.

Paralel/keçmiş dövrün qeydiyyatı (SYLLABUS-07, :class:`OtherPeriodActiveEnrollmentTest`) dəyişmir.
"""

from datetime import timedelta

from django.utils import timezone

from apps.organizations.models import AcademicPeriod
from apps.registrar import gradebook
from apps.registrar import services as registrar_services
from apps.registrar.models import Enrollment, Subject
from apps.registrar.public import build_student_subjects_context
from apps.registrar.tests import test_cabinet_ui as _base  # modul kimi: pytest valideyn sinfi təkrar yığmasın
from core.constants import AcademicPeriodType


class PhantomSubjectsTest(_base.OtherPeriodActiveEnrollmentTest):
    """Eyni qurğu: cari «Yaz» + keçmiş «Yay» dövrü, tələbənin Yay qeydiyyatı (görünməlidir)."""

    # Valideynin testləri öz sinfində işləyir — burada təkrar qaçmasın.
    test_other_period_active_enrollment_gets_a_syllabus_link = None
    test_dropped_enrollment_in_other_period_is_not_pulled_in = None

    def _enroll(self, *, code, name, period, active=True):
        subject = Subject.objects.create(organization=self.org, code=code, name=name)
        offering = registrar_services.get_or_create_offering(
            organization=self.org, subject=subject, period=period, group=self.group
        )
        if not active:
            offering.is_active = False
            offering.save(update_fields=["is_active", "updated_at"])
        return Enrollment.objects.create(organization=self.org, student=self.student, offering=offering)

    def _rows(self):
        section = build_student_subjects_context(self._request(), organization=self.org)["student_subjects_section"]
        return {row["enrollment"].id for row in section["subjects"]}, section

    def test_cancelled_offering_in_current_period_is_not_a_subject(self):
        live = self._enroll(code="PH101", name="Keçilən fənn", period=self.current_period)
        cancelled = self._enroll(code="PH102", name="Ləğv olunmuş fənn", period=self.current_period, active=False)

        ids, section = self._rows()
        self.assertIn(live.id, ids)
        self.assertNotIn(cancelled.id, ids, "ləğv olunmuş jurnal tələbəyə fənn kimi görünür")
        self.assertIn(self.enrollment.id, ids, "keçmiş/paralel dövrün aktiv qeydiyyatı itməməlidir")
        self.assertEqual(section["kpis"]["subject_count"], 2)

        journal_ids = {
            row["enrollment"].id
            for row in gradebook.get_student_journal_summary(
                record=self.record, period=self.current_period, semester_number=1
            )["subjects"]
        }
        self.assertEqual(journal_ids, {live.id})

    def test_cancelled_offering_in_other_period_is_not_pulled_in(self):
        self.summer_offering.is_active = False
        self.summer_offering.save(update_fields=["is_active", "updated_at"])
        ids, _section = self._rows()
        self.assertNotIn(self.enrollment.id, ids)

    def test_future_period_enrollment_is_not_shown_in_this_semester(self):
        today = timezone.localdate()
        future = AcademicPeriod.objects.create(
            organization=self.org,
            name="Gələn semestr",
            period_type=AcademicPeriodType.SEMESTER,
            academic_year="2026/2027",
            start_date=today + timedelta(days=40),
            end_date=today + timedelta(days=160),
            is_current=False,
        )
        upcoming = self._enroll(code="PH201", name="Gələn semestrin fənni", period=future)

        ids, section = self._rows()
        self.assertNotIn(upcoming.id, ids, "hələ başlamamış dövrün fənni cari siyahıya düşür")
        self.assertIn(self.enrollment.id, ids)
        self.assertEqual(section["kpis"]["subject_count"], 1)

    def test_started_parallel_period_is_still_shown(self):
        today = timezone.localdate()
        running = AcademicPeriod.objects.create(
            organization=self.org,
            name="Paralel sessiya",
            period_type=AcademicPeriodType.SEMESTER,
            academic_year="2026/2027",
            start_date=today - timedelta(days=5),
            end_date=today + timedelta(days=30),
            is_current=False,
        )
        parallel = self._enroll(code="PH301", name="Paralel fənn", period=running)
        ids, _section = self._rows()
        self.assertIn(parallel.id, ids)
