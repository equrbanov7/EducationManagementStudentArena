"""QA 2026-12-19 (brauzerdə A–Z): yük sətri silinəndə onun TƏK BAŞINA açdığı BOŞ jurnal söndürülür.

Əvvəl sətir silinir, jurnal (29 qeydiyyatla) aktiv qalırdı — qrupun fənn siyahısında müəllimsiz, yüksüz fənn.
"""

from __future__ import annotations

import datetime

from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.registrar.models import CourseOffering, Enrollment, Lesson, Subject
from apps.workload.constants import Activity
from apps.workload.services import assign_amended, save_row_amended
from apps.workload.services.offering_sync import sync_row_offerings
from core.constants import RoleScopeType

from .factories import TEACHER_PERMS, activate_member, make_row
from .test_row_edit_amend_2026_10_15 import AMEND, _DistributedTaskMixin

User = get_user_model()


class DeleteRowRetiresEmptyJournalTest(_DistributedTaskMixin, TestCase):
    code = "QDR"

    def setUp(self):
        super().setUp()
        self.subject2 = Subject.objects.create(
            organization=self.org, code="QDR-2", name="Sosial şəbəkə analizi", ects=5
        )
        self.row2 = make_row(self.task, {**self.stack, "subject": self.subject2}, lecture_total=30, seminar_total=15)
        sync_row_offerings(self.row2, create=True)
        self.offering = CourseOffering.objects.get(organization=self.org, subject=self.subject2)
        self.assertTrue(self.offering.is_active)

    def _delete(self, row):
        self.client.force_login(self.head)
        return self._post("workload:row_delete", {"task_id": str(self.task.pk), "row_id": str(row.pk), **AMEND})

    def test_empty_journal_of_deleted_row_is_cancelled(self):
        response = self._delete(self.row2)
        self.assertEqual(response.status_code, 200, response.content)
        self.offering.refresh_from_db()
        self.assertFalse(self.offering.is_active)
        self.assertFalse(Enrollment.objects.filter(offering=self.offering, status=Enrollment.Status.ENROLLED).exists())

    def test_journal_with_a_lesson_stays_active(self):
        Lesson.objects.create(
            organization=self.org, offering=self.offering, date=datetime.date(2026, 10, 1), kind="lecture"
        )
        response = self._delete(self.row2)
        self.assertEqual(response.status_code, 200, response.content)
        self.offering.refresh_from_db()
        self.assertTrue(self.offering.is_active)

    def test_service_path_without_flag_leaves_journal_to_the_caller(self):
        # Birdəfəlik təmir əmrləri jurnalı özləri (dəqiq yoxlama ilə) söndürür — servis defoltla toxunmur.
        from apps.workload.services.row_edit import delete_row_amended

        delete_row_amended(
            task=self.task, row=self.row2, actor=self.actor, amend={"reason": "official", "note": "Təmir əmri yolu"}
        )
        self.offering.refresh_from_db()
        self.assertTrue(self.offering.is_active)

    def test_journal_covered_by_another_row_stays_active(self):
        make_row(self.task, {**self.stack, "subject": self.subject2}, lecture_total=0, seminar_total=15)
        response = self._delete(self.row2)
        self.assertEqual(response.status_code, 200, response.content)
        self.offering.refresh_from_db()
        self.assertTrue(self.offering.is_active)


class UiReconfirmNotifiesOnlyChangedTeacherTest(_DistributedTaskMixin, TestCase):
    """QA 2026-12-19: «Bölgünü təsdiqlə» (UI) bir sətirlik düzəlişdən sonra kafedranın BÜTÜN müəllimlərinə təkrar
    «Dərs yükü təyin edildi» göndərirdi (22 bildiriş). İndi yalnız yükü dəyişən / yeni müəllimə gedir."""

    code = "QRN"

    def setUp(self):
        super().setUp()
        from apps.notifications.models import InAppNotification

        from .test_targeted_notify_2026_10_17 import AMEND as NOTIFY_AMEND
        from .test_targeted_notify_2026_10_17 import _notified

        self._notified = _notified
        self.InAppNotification = InAppNotification
        self.newcomer = User.objects.create_user("qrn_new", "qrn_new@x.test", "pw")
        activate_member(
            self.org,
            self.newcomer,
            "teacher",
            permissions=TEACHER_PERMS,
            scope_unit=self.stack["chair"],
            level=50,
            scope_type=RoleScopeType.COURSE,
        )
        self.assertEqual(_notified(self.teacher), 1)  # ilk təsdiq — hamıya
        row = save_row_amended(
            task=self.task,
            actor=self.actor,
            data={"subject_text": "Yeni fənn", "lecture_total": 30},
            amend=NOTIFY_AMEND,
        )
        assign_amended(
            row=row,
            actor=self.actor,
            amend=NOTIFY_AMEND,
            activity=Activity.LECTURE,
            teacher_id=self.newcomer.pk,
            hours=30,
        )

    def test_ui_reconfirm_notifies_only_newcomer(self):
        self.client.force_login(self.head)
        response = self._post("workload:confirm", {"task_id": str(self.task.pk)})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["notified"], 1)
        self.assertEqual(self._notified(self.newcomer), 1)
        self.assertEqual(self._notified(self.teacher), 1)  # dəyişməyən müəllimə təkrar bildiriş yoxdur


class OverviewStatusMapCountsEveryLiveStatusTest(TestCase):
    """QA 2026-12-19: «Təsdiq axını» «Düzəliş edilib» / «Yekun təsdiq gözləyir» kafedralarını saymırdı (cəm 0)."""

    def test_every_chair_is_counted(self):
        from apps.workload.constants import TaskStatus
        from apps.workload.services.overview import LIVE_STATUSES, _status_map

        rows = [{"status": str(status)} for status in LIVE_STATUSES] + [{"status": str(TaskStatus.AMENDED)}]
        result = {item["key"]: item["count"] for item in _status_map(rows)}
        self.assertEqual(sum(result.values()), len(rows))
        self.assertGreaterEqual(result[str(TaskStatus.AMENDED)], 1)


class ManageOnlyAddsRowToConfirmedTaskTest(_DistributedTaskMixin, TestCase):
    """QA 2026-12-19: tədris şöbəsi (``workload.manage``, bölgü yox) təsdiqlənmiş sənədə sətir əlavə edəndə
    «yükünü bölmək səlahiyyətiniz yoxdur» görürdü — indi mesaj bunun düzəliş olduğunu və kimin edəcəyini deyir."""

    code = "QMO"

    def test_manage_only_gets_clear_message(self):
        office = User.objects.create_user("qmo_office", "qmo_office@x.test", "pw")
        activate_member(
            self.org,
            office,
            "teaching_office_staff",
            permissions=["workload.view", "workload.manage"],
            scope_unit=self.stack["chair"],
            level=60,
            scope_type=RoleScopeType.UNIT,
        )
        self.client.force_login(office)
        response = self._post(
            "workload:row_save",
            {"task_id": str(self.task.pk), "subject_text": "Yeni seçmə fənn", "lecture_total": 15, **AMEND},
        )
        self.assertEqual(response.status_code, 403, response.content)
        body = response.json()
        self.assertEqual(body["error"], "workload.distribute_denied")
        self.assertIn("düzəliş", body["message"])
        self.assertNotIn("bölmək səlahiyyətiniz", body["message"])


class IntensiveNegativeHoursRejectedTest(TestCase):
    """QA 2026-12-19: intensiv kursda −5 saat səssizcə 0 olurdu — indi açıq xəta."""

    def test_negative_is_rejected_zero_and_blank_are_zero(self):
        from apps.workload.services.intensive import _int
        from apps.workload.services.scoping import WorkloadDenied

        self.assertEqual(_int(""), 0)
        self.assertEqual(_int("12"), 12)
        with self.assertRaises(WorkloadDenied) as ctx:
            _int("-5")
        self.assertEqual(ctx.exception.code, "workload.negative_number")
