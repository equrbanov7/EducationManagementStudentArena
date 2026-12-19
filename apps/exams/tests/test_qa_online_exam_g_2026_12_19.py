"""QA 2026-12-19 (G — onlayn test imtahanı): qalan aşağı səviyyəli tapıntılar.

* B2 — nəticələr KPI «Maks. bal» test üçün sabit 100 idi, cədvəl isə 5/5 göstərirdi.
* B4 — davam edən cəhd sətirdə «qalan: 1», ixracda «Yoxlayan: Avtomatik (sistem)» göstərirdi.
* B5 — yer nömrəsi olmayan zal kompüteri cəhdə bağlanmırdı (``room_computer`` NULL qalırdı).
"""

from django.urls import reverse

from apps.exams.models import ExamAnswer, ExamAttempt, ExamQuestion, ExamRoomComputer, FinalExamTicket
from apps.exams.services.attempt_budget import attempts_left_map
from apps.exams.services.final_center import begin_attempt_for_ticket, enter_waiting, start_room
from apps.exams.services.results_export import exam_attempt_rows
from apps.exams.services.results_export_meta import auto_checker_label, checked_by_map
from apps.exams.tests.test_final_center_flow import _FlowBase
from apps.exams.tests.test_results_attempt_budget import _ResultsBase


class ResultsMaxScoreKpiTest(_ResultsBase):
    """B2: «Maks. bal» cədvəlin «Bal …/N» dəyəri ilə eyni mənbədən gəlir."""

    def _questions(self, points_list):
        return [
            ExamQuestion.objects.create(exam=self.exam, order=index, text=f"S{index}", points=points)
            for index, points in enumerate(points_list, start=1)
        ]

    def test_kpi_matches_delivered_question_points_not_100(self):
        self.exam.random_question_count = 0  # hamısı
        self.exam.save(update_fields=["random_question_count"])
        questions = self._questions([1, 1, 1, 1, 1])
        attempt = self._attempt(self.students[0], "submitted")
        for question in questions:
            ExamAnswer.objects.create(attempt=attempt, question=question)

        response, _ = self._get()

        stats = response.context["review_stats"]
        self.assertEqual(stats["max_score"], "5")
        row = response.context["attempts_data"][0]
        self.assertEqual(row["test_result"].max_score_display, stats["max_score"])
        self.assertContains(response, '<span class="etp-kpi__value">5</span>', html=False)
        self.assertNotContains(response, '<span class="etp-kpi__value">100</span>', html=False)

    def test_kpi_without_attempts_uses_exam_definition(self):
        # Hər tələbəyə 2 sual düşür — maksimum ən yüksək ballı 2 aktiv sualın cəmidir.
        self.exam.random_question_count = 2
        self.exam.save(update_fields=["random_question_count"])
        self._questions([1, 3, 2])
        ExamQuestion.objects.create(exam=self.exam, order=9, text="Passiv", points=10, is_active=False)

        response, _ = self._get()

        self.assertEqual(response.context["review_stats"]["max_score"], "5")


class InProgressAttemptDisplayTest(_ResultsBase):
    """B4: davam edən cəhd büdcədə sayılır (yalnız göstəriş), «Yoxlayan» isə statusu göstərir."""

    def test_running_attempt_counts_in_display_budget_only(self):
        self.exam.max_attempts_per_user = 1
        self.exam.save(update_fields=["max_attempts_per_user"])
        student = self.students[0]
        self._attempt(student, "in_progress")

        # Giriş qapısının məntiqi (model metodu) dəyişmir.
        self.assertEqual(self.exam.attempts_left_for(student), 1)
        self.assertEqual(attempts_left_map(self.exam, [student.id]), {student.id: 1})
        self.assertEqual(attempts_left_map(self.exam, [student.id], count_open=True), {student.id: 0})

        response, _ = self._get()
        self.assertEqual(response.context["attempts_data"][0]["attempts_left"], 0)

    def test_checker_label_is_status_until_attempt_is_finished(self):
        running = self._attempt(self.students[0], "in_progress")
        done = self._attempt(self.students[1], "submitted")
        attempts = list(ExamAttempt.objects.filter(pk__in=[running.pk, done.pk]).select_related("exam", "user"))

        labels = checked_by_map(attempts)

        self.assertEqual(labels[running.pk], str(running.get_status_display()))
        self.assertNotEqual(labels[running.pk], auto_checker_label())
        self.assertEqual(labels[done.pk], auto_checker_label())
        rows = exam_attempt_rows(attempts)
        self.assertEqual(rows[running.pk]["checked_by"], str(running.get_status_display()))
        self.assertEqual(rows[done.pk]["checked_by"], auto_checker_label())

    def test_running_test_attempt_row_badge_is_not_success(self):
        attempt = self._attempt(self.students[0], "in_progress")
        response, _ = self._get()
        label = str(attempt.get_status_display())
        self.assertContains(response, f'fa-hourglass-half" aria-hidden="true"></i>{label}')
        self.assertNotContains(response, f'fa-circle-check" aria-hidden="true"></i>{label}')


class SeatlessHallComputerLinkTest(_FlowBase):
    """B5: yer nömrəsi olmayan kompüter — qapının tanıdığı kompüter cəhdə bağlanır."""

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        ExamRoomComputer.objects.filter(pk=cls.computer.pk).update(seat_number=None)
        cls.computer.refresh_from_db()

    def test_begin_endpoint_links_seatless_computer(self):
        client, _ = self._entry_client()
        client.post(reverse("exams:final_exam_entry"), {"action": "confirm", "accept_rules": "1", "language": ""})
        self.ticket.refresh_from_db()
        self.assertIsNone(self.ticket.seat_number)
        start_room(self.session, self.invigilator)

        response = client.post(reverse("exams:final_exam_begin", args=[self.ticket.pk]))

        self.assertTrue(response.json()["success"])
        self.ticket.refresh_from_db()
        self.assertEqual(self.ticket.attempt.room_id, self.room.pk)
        self.assertEqual(self.ticket.attempt.room_computer_id, self.computer.pk)

    def test_computer_of_another_room_is_not_linked(self):
        from apps.exams.models import ExamRoom

        other_room = ExamRoom.objects.create(
            organization=self.org, name="Zal X", code="ZX", capacity=5, created_by=self.center
        )
        other = ExamRoomComputer.objects.create(
            organization=self.org,
            room=other_room,
            label="PC-X",
            mac_address="AA:BB:CC:DD:EE:99",
            ip_address="10.9.9.9",
            created_by=self.center,
        )
        enter_waiting(self.ticket, language="")
        start_room(self.session, self.invigilator)
        self.ticket.refresh_from_db()

        attempt = begin_attempt_for_ticket(self.ticket, computer=other)

        self.assertEqual(attempt.room_id, self.room.pk)
        self.assertIsNone(attempt.room_computer_id)

    def test_seat_number_linking_is_unchanged(self):
        seated = ExamRoomComputer.objects.create(
            organization=self.org,
            room=self.room,
            label="PC-07",
            seat_number=7,
            mac_address="AA:BB:CC:DD:EE:07",
            ip_address="10.0.0.7",
            created_by=self.center,
        )
        enter_waiting(self.ticket, language="")
        FinalExamTicket.objects.filter(pk=self.ticket.pk).update(seat_number=7)
        start_room(self.session, self.invigilator)
        self.ticket.refresh_from_db()

        # Bilet yeri varsa yer nömrəsi qalib gəlir (ötürülən kompüter nəzərə alınmır).
        attempt = begin_attempt_for_ticket(self.ticket, computer=self.computer)

        self.assertEqual(attempt.room_computer_id, seated.pk)
