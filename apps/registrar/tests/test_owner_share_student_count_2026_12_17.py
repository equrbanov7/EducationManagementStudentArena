"""MR-001910: sahibin sətir-məhdud payı olan bölünmüş jurnalda siyahı / ana səhifə sayı jurnal içi ilə eyni olsun.

236 M: sahibin payı 19, ikinci müəllimin payı 17 tələbə, açılışda 37 (1 qonaq heç bir payda deyil). Jurnal içində
sahib 19 + 1 = 20 görür, siyahı isə «37» göstərirdi."""

from __future__ import annotations

from django.urls import reverse

from apps.registrar import dashboard_data, journal_shares
from apps.registrar.models import CourseOffering
from core.rls import bypass_rls

from .journal_load_fixtures import seed_current_journal_load
from .test_journal_shares_2026_10_26 import _add_student, _ShareBase


class OwnerShareStudentCountTest(_ShareBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.guest = _add_student(cls, "jsh_guest3")  # heç bir payda deyil

    def _counts(self, user):
        with bypass_rls():
            offering = CourseOffering.objects.get(pk=self.offering.pk)
            return journal_shares.scoped_student_counts(user, [offering], {offering.pk: 3})

    def _dashboard_students(self, user):
        with bypass_rls():
            data = dashboard_data.teacher_offerings(organization=self.org, teacher=user, period=self.period)
        return {row["offering_id"]: row["students"] for row in data["rows"]}

    def _scope_rows(self, user):
        scope = self._scope(user)
        return None if scope.enrollment_ids is None else len(scope.enrollment_ids)

    def test_owner_with_row_share_counts_own_plus_uncovered(self):
        self._share(self.teacher, kinds=[], enrollments=[self.e1])
        self._share(self.seminarist, kinds=[], enrollments=[self.e2])
        self.assertEqual(self._counts(self.teacher), {self.offering.pk: 2})  # e1 + qonaq
        self.assertEqual(self._scope_rows(self.teacher), 2)  # jurnal içində də eyni
        self.assertEqual(self._dashboard_students(self.teacher), {self.offering.pk: 2})
        with bypass_rls():
            seed_current_journal_load(self.offering, teacher=self.teacher)
        response = self._client(self.teacher).get(reverse("registrar:journal_list"), {"year": ""})
        (offering,) = list(response.context["offerings"])
        self.assertEqual(offering.student_count, 2)

    def test_other_full_share_leaves_owner_only_own_rows(self):
        self._share(self.teacher, kinds=["lecture"], enrollments=[self.e1])
        self._share(self.seminarist, kinds=["seminar"])  # bütün sətirli pay
        self.assertEqual(self._counts(self.teacher), {self.offering.pk: 1})
        self.assertEqual(self._scope_rows(self.teacher), 1)

    def test_owner_without_share_keeps_full_count(self):
        self._share(self.seminarist, kinds=[], enrollments=[self.e2])
        self.assertEqual(self._counts(self.teacher), {self.offering.pk: 3})
        self.assertEqual(self._dashboard_students(self.teacher), {self.offering.pk: 3})

    def test_owner_share_without_rows_keeps_full_count(self):
        self._share(self.teacher, kinds=["lecture"])
        self._share(self.seminarist, kinds=["seminar"], enrollments=[self.e2])
        self.assertEqual(self._counts(self.teacher), {self.offering.pk: 3})

    def test_non_owner_counts_only_own_rows(self):
        self._share(self.teacher, kinds=[], enrollments=[self.e1])
        self._share(self.seminarist, kinds=[], enrollments=[self.e2])
        self.assertEqual(self._counts(self.seminarist), {self.offering.pk: 1})
        with bypass_rls():
            seed_current_journal_load(self.offering, teacher=self.seminarist)
        self.assertEqual(self._dashboard_students(self.seminarist), {self.offering.pk: 1})
