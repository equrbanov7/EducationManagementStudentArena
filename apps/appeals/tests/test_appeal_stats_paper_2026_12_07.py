"""«Apellyasiya statistikası» — kağız (yazılı / praktiki) imtahan apellyasiyaları (sahib 2026-12-07).

Sahib: «sağdakı apellyasiya balı ilə bal yazılıbsa deməli apellyasiya verilib o fənn — apellyasiyaya düşsün»;
«apellyasiya ilə düzəldilmiş hər şey həmin müəllimə yazılsın statistik olaraq, onun fənninə».

* hər (qeydiyyat, mərhələ) = bir apellyasiya; bal dəyişibsə «qəbul», dəyişməyibsə «rədd»;
* müəllim + «Qərarı verən müəllim» = açılışın müəllimi (balı yazan mərkəz işçisi deyil);
* forma (yazılı / praktiki / test) və tip (midterm / final) süzgəcləri vərəqdən; sayğac + qrafik birləşmişdir.
"""

from __future__ import annotations

from decimal import Decimal

from django.urls import reverse

from apps.accounts.models import ProfileRole
from apps.appeals.models import Appeal
from apps.exams.models import Exam, ExamAttempt
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.registrar.models import ExamScoreEntry, ExamScoreSheet
from apps.registrar.tests.test_analytics import User, _AnalyticsBase
from core.rls import bypass_rls


class AppealStatsPaperTest(_AnalyticsBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.center = User.objects.create_user("asp_center", "asp_center@qku.edu.az", "pw")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_staff")
            cls.teacher.first_name, cls.teacher.last_name = "Fənn", "Müəllimi"
            cls.teacher.save(update_fields=["first_name", "last_name"])
            written = ExamScoreSheet.objects.create(
                organization=cls.org,
                offering=cls.offering,
                created_by_name="asp",
                assessment="midterm",
                exam_kind="written",
            )
            practical = ExamScoreSheet.objects.create(
                organization=cls.org,
                offering=cls.offering,
                created_by_name="asp",
                assessment="final",
                exam_kind="practical",
            )
            first, second, third = (cls.enrollments[f"an_student{i}"] for i in range(3))

            def entry(enrollment, assessment, new, *, old=None, kind="initial", sheet=None):
                ExamScoreEntry.objects.create(
                    organization=cls.org,
                    enrollment=enrollment,
                    assessment=assessment,
                    kind=kind,
                    old_score=None if old is None else Decimal(old),
                    new_score=Decimal(new),
                    entered_by=cls.center,
                    entered_by_name="asp",
                    sheet=sheet,
                )

            entry(first, "midterm", "18", sheet=written)
            entry(second, "midterm", "12", sheet=written)
            entry(third, "final", "40", sheet=practical)
            # Apellyasiyalar (vərəqsiz): student0 18 → 22 → 24 (qəbul), student1 12 → 12 (rədd), student2 40 → 45.
            entry(first, "midterm", "22", old="18", kind="appeal")
            entry(first, "midterm", "24", old="22", kind="appeal")
            entry(second, "midterm", "12", old="12", kind="appeal")
            entry(third, "final", "45", old="40", kind="appeal")
            # Apellyasiyasız düzəliş sayılmır.
            entry(second, "final", "30", sheet=practical)
            # Bir onlayn (test) apellyasiyası — birləşmə yoxlaması.
            exam = Exam.objects.create(
                title="ASP Online", author=cls.owner, organization=cls.org, exam_type="test", exam_type_extended="final"
            )
            attempt = ExamAttempt.objects.create(user=first.student, exam=exam, status="submitted", attempt_number=1)
            Appeal.objects.create(
                attempt=attempt, exam=exam, student=first.student, organization=cls.org, status="pending"
            )

    def _get(self, name, **params):
        self.client.force_login(self.center)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()
        response = self.client.get(reverse(f"appeals:{name}"), params, HTTP_X_REQUESTED_WITH="XMLHttpRequest")
        self.assertEqual(response.status_code, 200)
        return response.json()

    def _paper(self, **params):
        data = self._get("appeal_stats_data", **params)
        return data, [row for row in data["results"] if row.get("source") == "paper"]

    def test_paper_rows_status_teacher_and_link(self):
        data, rows = self._paper()
        by_user = {(row["username"], row["type"]): row for row in rows}
        self.assertEqual(len(rows), 3)
        self.assertEqual(len(data["results"]), 4)  # + onlayn apellyasiya
        accepted = [row for row in rows if row["username"] == "an_student0"][0]
        self.assertEqual(accepted["status_code"], "accepted")
        self.assertEqual((accepted["old_score"], accepted["new_score"]), ("18", "24"))
        self.assertEqual(accepted["teacher"], "Fənn Müəllimi")
        self.assertEqual(accepted["decided_by_teacher"], "Fənn Müəllimi")
        self.assertEqual(accepted["group"], "KE-101")
        self.assertIn("CS101", accepted["subject"])
        self.assertIn("section=exam-score-entry", accepted["detail_url"])
        self.assertIn(f"ese_offering={self.offering.pk}", accepted["detail_url"])
        self.assertIn("ese_assessment=midterm", accepted["detail_url"])
        rejected = [row for row in rows if row["username"] == "an_student1"][0]
        self.assertEqual(rejected["status_code"], "rejected")
        self.assertEqual(len(by_user), 3)

    def test_format_filter(self):
        _, written = self._paper(format="written")
        self.assertEqual(sorted(row["username"] for row in written), ["an_student0", "an_student1"])
        _, practical = self._paper(format="coding")
        self.assertEqual([row["username"] for row in practical], ["an_student2"])
        data, paper = self._paper(format="test")
        self.assertEqual(paper, [])
        self.assertEqual(len(data["results"]), 1)

    def test_type_and_status_filters(self):
        _, midterm = self._paper(type="midterm")
        self.assertEqual(len(midterm), 2)
        _, final = self._paper(type="final")
        self.assertEqual([row["username"] for row in final], ["an_student2"])
        _, quiz = self._paper(type="quiz")
        self.assertEqual(quiz, [])
        _, accepted = self._paper(status="accepted")
        self.assertEqual(sorted(row["username"] for row in accepted), ["an_student0", "an_student2"])
        _, pending = self._paper(status="pending")
        self.assertEqual(pending, [])

    def test_teacher_group_and_faculty_filters(self):
        _, own = self._paper(teachers=str(self.teacher.pk))
        self.assertEqual(len(own), 3)
        _, other = self._paper(teachers=str(self.dean.pk))
        self.assertEqual(other, [])
        _, grouped = self._paper(groups=f"unit:{self.group.pk}")
        self.assertEqual(len(grouped), 3)
        _, faculty = self._paper(faculties=str(self.faculty.pk))
        self.assertEqual(len(faculty), 3)

    def test_summary_and_charts_include_paper(self):
        summary = self._get("appeal_stats_data")["summary"]
        self.assertEqual(summary["total"], 4)
        self.assertEqual(summary["students"], 3)
        self.assertEqual(summary["exams"], 3)  # onlayn imtahan + (açılış, midterm) + (açılış, final)
        counts = {row["code"]: row["n"] for row in summary["by_status"]}
        self.assertEqual((counts["accepted"], counts["rejected"], counts["pending"]), (2, 1, 1))
        charts = self._get("appeal_stats_charts", format="written")
        teacher = dict(zip(charts["by_teacher"]["labels"], charts["by_teacher"]["counts"]))
        self.assertEqual(teacher, {"Fənn Müəllimi": 2})
        subject = dict(zip(charts["by_subject"]["labels"], charts["by_subject"]["counts"]))
        self.assertEqual(subject, {"CS101 — Proqramlaşdırma": 2})
        self.assertEqual(sum(charts["by_status"]["counts"]), 2)

    def test_sorting_and_paging_merge(self):
        data = self._get("appeal_stats_data", sort="student")
        names = [row["username"] for row in data["results"]]
        self.assertEqual(names, sorted(names))
        self.assertEqual(data["pagination"]["count"], 4)

    def test_filters_and_teacher_search_list_offering_instructor(self):
        filters = self._get("appeal_stats_filters")
        self.assertIn(self.teacher.pk, [row["id"] for row in filters["teachers"]])
        found = self._get("appeal_stats_teacher_search", q="Müəllimi")
        self.assertEqual([row["id"] for row in found["results"]], [str(self.teacher.pk)])
