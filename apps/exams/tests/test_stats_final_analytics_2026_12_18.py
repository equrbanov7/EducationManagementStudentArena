"""«İmtahan statistikaları» — yekun imtahan analitikası (sahib 2026-12-18): A–F hərfləri, forma müqayisəsi,
sıralamalar, səhifələmə (saf ``analyze``) və ``final_analytics``-in dəst hazır deyilkən «building» qaytarması."""

from __future__ import annotations

from unittest import mock

from django.test import SimpleTestCase

from apps.exams.services import stats_final_analytics as sfa
from apps.registrar.public import final_results
from apps.registrar.public import result_analytics_common as common
from apps.registrar.tests.test_analytics import _AnalyticsBase

S_FIZ = "00000000-0000-0000-0000-0000000000a1"
S_KIM = "00000000-0000-0000-0000-0000000000a2"
G1 = "00000000-0000-0000-0000-0000000000b1"
G2 = "00000000-0000-0000-0000-0000000000b2"
F1 = "00000000-0000-0000-0000-0000000000c1"
F2 = "00000000-0000-0000-0000-0000000000c2"
C1 = "00000000-0000-0000-0000-0000000000d1"
C2 = "00000000-0000-0000-0000-0000000000d2"

INSTRUCTORS = {"o1": ("7", "Əli Məmmədov"), "o2": ("8", "Leyla Həsənova")}  # o3 — müəllimsiz


def _row(index, student, offering, total, letter, *, status="passed", kind="written", entry=40, exam=None, reason=""):
    values = dict.fromkeys(final_results.ROW_FIELDS)
    values.update(
        id=f"e{index}",
        student=student,
        offering=offering,
        entry=entry,
        exam=(total - entry) if exam is None and entry is not None and status != "none" else exam,
        total=total,
        letter=letter,
        status=status,
        kind=kind,
        reason=reason,
    )
    return tuple(values[name] for name in final_results.ROW_FIELDS)


def _dataset(rows, students=None):
    names = students or {}
    student_ids = {row[final_results.IDX["student"]] for row in rows}
    return {
        "rows": rows,
        "students": {sid: (names.get(sid, f"Tələbə {sid}"), f"u_{sid}", f"FIN{sid}", "") for sid in student_ids},
        "groups": {G1: ("G-101", 1, F1, ""), G2: ("G-201", 2, F2, "")},
        "offerings": {
            "o1": (S_FIZ, "Fizika", G1, (C1,), ""),
            "o2": (S_KIM, "Kimya", G2, (C2,), ""),
            "o3": (S_FIZ, "Fizika", G2, (C1,), ""),
        },
        "period": {"label": "2026/2027 — Payız"},
    }


def _base_rows():
    return [
        _row(1, "s1", "o1", 95, "A"),
        _row(2, "s2", "o1", 92, "A", kind="test"),
        _row(3, "s3", "o1", 85, "B"),
        _row(4, "s4", "o2", 45, "F", status="failed"),
        _row(5, "s5", "o2", 30, "F", status="failed", kind=""),
        _row(6, "s6", "o3", 72, "C", kind="practical"),
        _row(7, "s7", "o3", 0, "", status="none", entry=12),
        _row(8, "s8", "o2", 91, "A", kind="exempt", entry=None),
    ]


def _analyze(rows=None, **params):
    return sfa.analyze([_dataset(rows if rows is not None else _base_rows())], params, INSTRUCTORS)


class LettersAndSummaryTests(SimpleTestCase):
    def test_letter_counts_and_summary(self):
        payload = _analyze()
        self.assertEqual(payload["letters"]["labels"], ["A", "B", "C", "D", "E", "F"])
        self.assertEqual(payload["letters"]["counts"], [3, 1, 1, 0, 0, 2])
        self.assertEqual(payload["letters"]["selected"], [])
        summary = payload["summary"]
        self.assertEqual((summary["count"], summary["students"], summary["no_result"]), (7, 7, 1))
        self.assertEqual((summary["pass"], summary["fail"]), (5, 2))
        self.assertEqual(summary["pass_pct"], round(5 * 100 / 7, 1))
        self.assertEqual(summary["avg_total"], round((95 + 92 + 85 + 45 + 30 + 72 + 91) / 7, 1))

    def test_letter_filter_narrows_forms_and_rows_but_not_distribution_or_rankings(self):
        payload = _analyze(letters="a, f,x")
        self.assertEqual(payload["letters"]["selected"], ["A", "F"])
        self.assertEqual(payload["letters"]["counts"], [3, 1, 1, 0, 0, 2])  # filtrdən əvvəl
        self.assertEqual(payload["summary"]["count"], 7)
        self.assertEqual(payload["forms"][0]["form"], "all")
        self.assertEqual(payload["forms"][0]["count"], 5)
        self.assertEqual(payload["pagination"]["count"], 5)
        self.assertEqual({row["letter"] for row in payload["rows"]}, {"A", "F"})
        fizika = payload["rankings"]["subjects_most_a"][0]
        self.assertEqual((fizika["name"], fizika["count"], fizika["total"], fizika["share"]), ("Fizika", 2, 4, 50.0))
        # Reytinqlər hərf filtrindən asılı deyil (pay — fənnin bütün nəticələrinə görə).
        self.assertEqual(payload["rankings"], _analyze()["rankings"])
        self.assertNotIn("practical", [item["form"] for item in payload["forms"]])


class NotAdmittedTests(SimpleTestCase):
    """Sahib 2026-12-18: q/b-dən kəsilən (imtahana buraxılmayıb) A–F / F reytinqinə düşmür, ayrıca sayılır."""

    def _rows(self):
        return _base_rows() + [
            _row(20, "q1", "o2", 30, "F", status="failed", reason="qb"),
            _row(21, "q2", "o2", 25, "F", status="failed", reason="qb"),
            _row(22, "q3", "o3", 20, "F", status="failed", reason="qb"),
            _row(23, "q1", "o1", 18, "F", status="failed", reason="qb"),
        ]

    def test_barred_rows_are_counted_apart_from_letters_and_pass_rate(self):
        base, payload = _analyze(), _analyze(self._rows())
        self.assertEqual(payload["letters"]["counts"], base["letters"]["counts"])
        self.assertEqual(payload["summary"]["count"], base["summary"]["count"])
        self.assertEqual(payload["summary"]["pass_pct"], base["summary"]["pass_pct"])
        self.assertEqual(payload["summary"]["fail"], 2)
        self.assertEqual(payload["forms"], base["forms"])
        self.assertEqual(payload["pagination"]["count"], base["pagination"]["count"])
        self.assertEqual(payload["rankings"]["subjects_most_f"], base["rankings"]["subjects_most_f"])
        summary = payload["summary"]
        self.assertEqual((summary["not_admitted"], summary["not_admitted_students"]), (4, 3))
        self.assertEqual(summary["not_admitted_pct"], round(4 * 100 / 12, 1))  # 7 nəticə + 4 q/b + 1 nəticəsiz
        self.assertEqual(summary["no_result"], 1)

    def test_qb_rankings_share_over_all_final_rows(self):
        rankings = _analyze(self._rows())["rankings"]
        subjects = [(item["name"], item["count"], item["total"]) for item in rankings["subjects_most_qb"]]
        self.assertEqual(subjects, [("Kimya", 2, 5), ("Fizika", 2, 7)])  # Fizikanın nəticəsiz sətri də məxrəcdədir
        teachers = [(item["id"], item["count"], item["share"]) for item in rankings["teachers_most_qb"]]
        self.assertEqual(teachers, [("8", 2, 40.0), ("7", 1, 25.0)])

    def test_exam_fail_stays_f_and_no_barred_means_zero(self):
        payload = _analyze()
        self.assertEqual((payload["summary"]["not_admitted"], payload["summary"]["not_admitted_pct"]), (0, 0.0))
        self.assertEqual(payload["rankings"]["subjects_most_qb"], [])

    def test_before_the_exam_share_counts_rows_without_result(self):
        """2026-12-19: imtahandan əvvəl nəticəli sətir yalnız q/b idi — pay 65/65 = 100 % çıxırdı."""
        rows = [_row(30, "q1", "o1", 10, "F", status="failed", reason="qb")]
        rows += [_row(31 + i, f"n{i}", "o1", 0, "", status="none", entry=20) for i in range(3)]
        payload = _analyze(rows)
        self.assertEqual(payload["summary"]["not_admitted_pct"], 25.0)
        [subject] = payload["rankings"]["subjects_most_qb"]
        self.assertEqual((subject["count"], subject["total"], subject["share"]), (1, 4, 25.0))


class FormsTests(SimpleTestCase):
    def test_all_first_then_fixed_order_with_unknown_and_exempt(self):
        forms = _analyze()["forms"]
        self.assertEqual([item["form"] for item in forms], ["all", "test", "written", "practical", "unknown", "exempt"])
        by_form = {item["form"]: item for item in forms}
        self.assertEqual(by_form["all"]["count"], 7)
        self.assertEqual(by_form["unknown"]["count"], 1)
        self.assertEqual(by_form["unknown"]["letters"]["F"], 1)
        self.assertEqual(by_form["unknown"]["f_pct"], 100.0)
        self.assertEqual(by_form["written"]["count"], 3)  # s1 (A) + s3 (B) + s4 (F)
        self.assertEqual(by_form["written"]["a_pct"], 33.3)
        self.assertEqual(str(by_form["unknown"]["label"]), str(common.form_label("unknown")))
        self.assertIsNone(by_form["exempt"]["avg_exam"])  # azad sətirdə imtahan balı yoxdur

    def test_format_filter_restricts_to_one_form(self):
        payload = _analyze(format="coding")  # coding → praktiki
        self.assertEqual([item["form"] for item in payload["forms"]], ["all", "practical"])
        self.assertEqual(payload["summary"]["count"], 1)
        self.assertEqual(payload["summary"]["no_result"], 0)

    def test_forms_by_avg_sorted_desc_without_all(self):
        ranking = _analyze()["rankings"]["forms_by_avg"]
        self.assertNotIn("all", [item["form"] for item in ranking])
        averages = [item["avg_total"] for item in ranking]
        self.assertEqual(averages, sorted(averages, reverse=True))


class RankingTests(SimpleTestCase):
    def test_teacher_rankings_use_instructor_map_and_skip_missing(self):
        rankings = _analyze()["rankings"]
        most_a = rankings["teachers_most_a"]
        self.assertEqual([(item["id"], item["count"]) for item in most_a], [("7", 2), ("8", 1)])
        self.assertEqual(most_a[0]["name"], "Əli Məmmədov")
        self.assertEqual(most_a[0]["share"], round(2 * 100 / 3, 1))
        self.assertEqual([(item["id"], item["count"]) for item in rankings["teachers_most_f"]], [("8", 2)])
        names = {item["name"] for key in ("teachers_most_a", "teachers_most_f") for item in rankings[key]}
        self.assertNotIn("", names)

    def test_avg_rankings_need_min_sample(self):
        rows = [_row(i, f"a{i}", "o1", 90, "A") for i in range(sfa.MIN_SAMPLE)]
        rows += [_row(100 + i, f"b{i}", "o2", 50, "E") for i in range(sfa.MIN_SAMPLE - 1)]
        rankings = _analyze(rows)["rankings"]
        self.assertEqual([item["name"] for item in rankings["subjects_best_avg"]], ["Fizika"])
        self.assertEqual([item["name"] for item in rankings["subjects_worst_avg"]], ["Fizika"])
        self.assertEqual(rankings["subjects_best_avg"][0]["total"], sfa.MIN_SAMPLE)
        rows.append(_row(999, "b99", "o2", 50, "E"))
        worst = _analyze(rows)["rankings"]["subjects_worst_avg"]
        self.assertEqual([item["name"] for item in worst], ["Kimya", "Fizika"])

    def test_teacher_filter_and_department_filter(self):
        payload = _analyze(teachers="8")
        self.assertEqual(payload["summary"]["count"], 3)
        self.assertEqual({row["teacher"] for row in payload["rows"]}, {"Leyla Həsənova"})
        payload = _analyze(departments=C1)  # o1 + o3
        self.assertEqual(payload["summary"]["count"], 4)
        self.assertEqual(payload["summary"]["no_result"], 1)

    def test_group_faculty_subject_and_search_filters(self):
        self.assertEqual(_analyze(groups=f"unit:{G1},17")["summary"]["count"], 3)
        self.assertEqual(_analyze(faculties=F2)["summary"]["count"], 4)
        self.assertEqual(_analyze(subjects=S_KIM)["summary"]["count"], 3)
        rows = _base_rows()
        data = _dataset(rows, students={"s3": "Nərgiz Əliyeva"})
        payload = sfa.analyze([data], {"q": "nergiz"}, INSTRUCTORS)
        self.assertEqual([row["student"] for row in payload["rows"]], ["Nərgiz Əliyeva"])


class RowsTests(SimpleTestCase):
    def test_rows_sorted_by_total_then_name_and_exclude_no_result(self):
        payload = _analyze()
        totals = [row["total"] for row in payload["rows"]]
        self.assertEqual(totals, [95, 92, 91, 85, 72, 45, 30])
        first = payload["rows"][0]
        self.assertEqual(first["group"], "G-101")
        self.assertEqual(first["subject"], "Fizika")
        self.assertEqual(first["teacher"], "Əli Məmmədov")
        self.assertEqual((first["form"], first["entry"], first["exam"], first["letter"]), ("written", 40, 55, "A"))
        no_teacher = next(row for row in payload["rows"] if row["total"] == 72)
        self.assertEqual(no_teacher["teacher"], "")

    def test_pagination(self):
        rows = [_row(i, f"p{i:02d}", "o1", 60, "D") for i in range(25)]
        payload = _analyze(rows, page="2")
        self.assertEqual(len(payload["rows"]), 5)
        self.assertEqual(payload["pagination"], {"page": 2, "num_pages": 2, "count": 25, "start": 21, "end": 25})
        self.assertEqual(payload["rows"][0]["student"], "Tələbə p20")  # bərabər bal → ad üzrə
        clamped = _analyze(rows, page="99")["pagination"]
        self.assertEqual((clamped["page"], clamped["start"]), (2, 21))
        empty = sfa.analyze([], {}, {})
        self.assertEqual(empty["pagination"], {"page": 1, "num_pages": 1, "count": 0, "start": 0, "end": 0})
        self.assertEqual(empty["forms"][0]["form"], "all")
        self.assertIsNone(empty["summary"]["pass_pct"])


class FinalAnalyticsStateTests(_AnalyticsBase):
    def _stub(self):
        return {
            "rows": [_row(1, str(self.students[0].pk), str(self.offering.pk), 88, "B")],
            "students": {str(self.students[0].pk): ("Tələbə Bir", "an_student0", "FIN1", "")},
            "groups": {str(self.group.pk): ("KE-101", 1, str(self.faculty.pk), "")},
            "offerings": {str(self.offering.pk): (str(self.subject.pk), "Proqramlaşdırma", str(self.group.pk), (), "")},
        }

    def test_building_when_dataset_missing(self):
        with mock.patch.object(final_results, "dataset", return_value=None) as dataset:
            result = sfa.final_analytics(self.org, {"year": "2024", "semester": "fall"})
        dataset.assert_called_once()
        self.assertEqual(dataset.call_args.kwargs["missing"], "schedule")
        self.assertEqual(result["state"], "building")
        self.assertEqual(result["periods"], ["2024/2025 — 2024/2025 Payız"])
        self.assertEqual(result["final"]["summary"]["count"], 0)

    def test_ready_with_stubbed_dataset_and_teacher_names(self):
        with mock.patch.object(final_results, "dataset", return_value=self._stub()):
            result = sfa.final_analytics(self.org, {"year": "2024", "semester": "", "teachers": str(self.teacher.pk)})
        self.assertEqual(result["state"], "ready")
        rows = result["final"]["rows"]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["teacher"], "an_teacher")
        self.assertEqual(result["final"]["rankings"]["teachers_most_a"], [])

    def test_no_year_uses_current_selection(self):
        with (
            mock.patch.object(common, "current_selection", return_value={"year": "2024", "semester": "fall"}),
            mock.patch.object(final_results, "dataset", return_value=self._stub()),
        ):
            result = sfa.final_analytics(self.org, {})
        self.assertEqual(result["periods"], ["2024/2025 — 2024/2025 Payız"])
        self.assertEqual(result["final"]["summary"]["count"], 1)
        with mock.patch.object(common, "current_selection", return_value={"year": "", "semester": ""}):
            empty = sfa.final_analytics(self.org, {})
        self.assertEqual((empty["periods"], empty["state"]), ([], "ready"))
