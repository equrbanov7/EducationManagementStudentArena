"""«İmtahan balının daxil edilməsi» — 25 % XANALARININ yazı ardıcıllığı (2026-12-25).

``exam_score_retake_write.save_cells`` 25 % vəziyyətini sətir yazısından ƏVVƏL, kilidsiz oxuyurdu. O oxu ilə yazı
arasında başqa yazıcı (onlayn təkrar imtahanın körpüsü — ``retake_results.record_attempt_result`` — və ya başqa tab)
balı dəyişsə, forma təzə balın üstündən yazıb «yazıldı» deyirdi. İndi müraciət sətri kilidlənir, vəziyyət kilid
altında təzədən oxunur və köhnə səhifə yoxlaması təkrarlanır: sətir rədd olunur («səhifəni yeniləyin»), bazadakı
bal qalır; göndərilən bal artıq bazadadırsa — sakit keçir (təkrar yazı / hadisə yoxdur).
"""

from __future__ import annotations

from decimal import Decimal
from unittest import mock

from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.registrar import exam_score_retake, finals, retake_results
from apps.registrar.models import (
    ResitRecord,
    RetakeApplication,
    RetakeApplicationEvent,
    RetakeEventAction,
    RetakeKind,
    RetakeStatus,
)
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

_LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA, CACHES=_LOCMEM)
class RetakeWriteOrderTests(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("rwo")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
            cls.enrollment = cls.enrollments[0]
            finals.set_exam_score(enrollment=cls.enrollment, score=10, by_user=cls.teacher)
            cls.application = RetakeApplication.objects.create(
                organization=cls.org,
                student=cls.enrollment.student,
                enrollment=cls.enrollment,
                subject=cls.offering.subject,
                period=cls.period,
                kind=RetakeKind.RETAKE_25,
                status=RetakeStatus.EXAM_GRANTED,
                attempt_number=1,
                base_exam_score=Decimal("10"),
                payment_verified_by=cls.center,
                payment_verified_at=timezone.now(),
            )

    def setUp(self):
        cache.clear()
        self.client = Client(REMOTE_ADDR="10.0.2.50")
        self.client.force_login(self.staff)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()

    def post(self, value, orig):
        payload = {
            "action": "save_scores",
            "offering_id": str(self.offering.pk),
            "assessment": "final",
            "question_maxes": "10,10,10,10,10",
            "checked_on": timezone.localdate().isoformat(),
            f"retake__{self.enrollment.pk}": value,
            f"orig__retake__{self.enrollment.pk}": orig,
        }
        return self.client.post(reverse("accounts:exam_score_entry"), payload, follow=True)

    def retake(self):
        with bypass_rls():
            return ResitRecord.objects.get(enrollment=self.enrollment).resit_score

    def events(self):
        with bypass_rls():
            return RetakeApplicationEvent.objects.filter(
                application=self.application, action=RetakeEventAction.RESULT_RECORDED
            ).count()

    def racing(self, score, *, manual=False):
        """Yazıcı 25 % vəziyyətini oxuyandan SONRA, sətir yazısından ƏVVƏL başqa yazıcı balı dəyişir (bir dəfə)."""
        original = exam_score_retake.states_for
        fired = []

        def read_then_other_writer(enrollment_ids):
            result = original(enrollment_ids)
            if not fired:
                fired.append(True)
                if manual:  # başqa tab — bal ekranının öz yazısı
                    retake_results.record_entry_result(
                        actor=self.center, application=self.application, score=score, entry="correction"
                    )
                else:  # onlayn təkrar imtahanın körpüsü
                    retake_results.record_attempt_result(application=self.application, score=score, attempt=None)
            return result

        return mock.patch.object(exam_score_retake, "states_for", read_then_other_writer)

    def test_first_entry_does_not_replace_a_retake_score_written_meanwhile(self):
        with self.racing(38):
            response = self.post("12", "")
        self.assertEqual(self.retake(), Decimal("38"))  # körpünün balı itmir
        self.assertEqual(self.events(), 1)  # yalnız körpünün hadisəsi
        self.assertContains(response, "səhifəni yeniləyin")  # sətir rədd olunur — «yazıldı» deyilmir

    def test_same_value_already_stored_by_the_other_writer_is_a_quiet_skip(self):
        with self.racing(12):
            response = self.post("12", "")
        self.assertEqual(self.retake(), Decimal("12"))
        self.assertEqual(self.events(), 1)  # təkrar hadisə / audit yoxdur
        self.assertNotContains(response, "səhifəni yeniləyin")

    def test_correction_does_not_replace_a_change_made_in_another_tab(self):
        self.post("41", "")
        self.assertEqual(self.retake(), Decimal("41"))
        before = self.events()
        with self.racing(44, manual=True):
            response = self.post("43", "41")
        self.assertEqual(self.retake(), Decimal("44"))
        self.assertEqual(self.events(), before + 1)
        self.assertContains(response, "səhifəni yeniləyin")

    def test_untouched_race_free_write_still_lands(self):
        response = self.post("41", "")
        self.assertEqual(self.retake(), Decimal("41"))
        self.assertNotContains(response, "səhifəni yeniləyin")
        with bypass_rls():
            self.application.refresh_from_db()
        self.assertEqual(self.application.status, RetakeStatus.COMPLETED)
