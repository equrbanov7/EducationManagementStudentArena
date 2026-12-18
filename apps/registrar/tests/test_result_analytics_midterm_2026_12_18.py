"""«İmtahan statistikaları» — Midterm nəticə analitikası registrar balından (sahib 2026-12-18).

Fikstura (Payız 2026/2027, şkala 30):

* O1 = «Proqramlaşdırma» (kafedra C) · qrup G1 (fakültə F) · müəllim T1 — 12 bal:
  30 28 25 20 (kağız yazılı), 18 17 (kağız praktiki), 15 (kağız, ``exam_kind`` yoxdur → yazılı),
  15 12 10 (onlayn test), 5 0 (jurnal);
* O2 = «Tarix» · qrup G2 (fakültə F2) · müəllim T2 — 4 jurnal balı: 22 19.5 16 8 (+ çıxarılmış qeydiyyatın 20-si);
  bir də balsız «Midterm 10» komponenti (şkalada görünmür).

Köhnə dövr (Payız 2025/2026): «Kollokvium 1/2/3» /10, 3 tələbə. Yaz 2026/2027: bir Midterm balı.
"""

from __future__ import annotations

from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import SimpleTestCase, TestCase
from django.test.utils import CaptureQueriesContext

from apps.organizations.models import AcademicPeriod, Membership, Organization, OrgUnit
from apps.registrar.models import AssessmentComponent, ComponentScore, CourseOffering, Enrollment, Subject
from apps.registrar.result_analytics import midterm_analytics, parse_range
from core.constants import AcademicPeriodType, OrganizationType, OrgUnitType
from core.rls import bypass_rls

User = get_user_model()

PAPER = {"source": "paper_sheet", "sheet_id": 1, "attempt_id": None}
O1_SCORES = (
    (30, {**PAPER, "exam_kind": "written"}),
    (28, {**PAPER, "exam_kind": "written"}),
    (25, {**PAPER, "exam_kind": "written"}),
    (20, {**PAPER, "exam_kind": "written"}),
    (18, {**PAPER, "exam_kind": "practical"}),
    (17, {**PAPER, "exam_kind": "practical"}),
    (15, dict(PAPER)),
    (15, {"attempt_id": 11, "exam_id": 1, "percent": 50}),
    (12, {"attempt_id": 12, "exam_id": 1, "percent": 40}),
    (10, {"attempt_id": 13, "exam_id": 1, "percent": 33}),
    (5, None),
    (0, None),
)
O2_SCORES = (Decimal("22"), Decimal("19.5"), Decimal("16"), Decimal("8"))


def _period(org, name, year, start, end):
    return AcademicPeriod.objects.create(
        organization=org,
        name=name,
        period_type=AcademicPeriodType.SEMESTER,
        academic_year=year,
        start_date=start,
        end_date=end,
    )


class MidtermAnalyticsTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        owner = User.objects.create_user("mt_owner", "mt_owner@qku.edu.az", "pw")
        with bypass_rls():
            org = cls.org = Organization.objects.create(
                name="MT Univ",
                slug="mt-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=owner,
                status="active",
                is_active=True,
            )
            unit = OrgUnit.objects.create
            cls.faculty = unit(organization=org, name="MT Fakültə", slug="mt-f", unit_type=OrgUnitType.FACULTY)
            cls.faculty2 = unit(organization=org, name="MT Fakültə 2", slug="mt-f2", unit_type=OrgUnitType.FACULTY)
            cls.chair = unit(
                organization=org, name="MT Kafedra", slug="mt-c", unit_type=OrgUnitType.CHAIR, parent=cls.faculty
            )
            cls.g1 = unit(
                organization=org, name="MT-101", slug="mt-g1", unit_type=OrgUnitType.GROUP, parent=cls.faculty
            )
            cls.g2 = unit(
                organization=org, name="MT-202", slug="mt-g2", unit_type=OrgUnitType.GROUP, parent=cls.faculty2
            )
            cls.fall = _period(org, "Payız", "2026/2027", "2026-09-15", "2027-01-31")
            cls.spring = _period(org, "Yaz", "2026/2027", "2027-02-01", "2027-06-30")
            cls.old = _period(org, "Payız", "2025/2026", "2025-09-15", "2026-01-31")
            cls.s1 = Subject.objects.create(organization=org, code="MT1", name="Proqramlaşdırma", chair_unit=cls.chair)
            cls.s2 = Subject.objects.create(organization=org, code="MT2", name="Tarix")
            cls.t1 = User.objects.create_user("mt_t1", "mt_t1@qku.edu.az", "pw", first_name="Aysel", last_name="Bəy")
            cls.t2 = User.objects.create_user("mt_t2", "mt_t2@qku.edu.az", "pw", first_name="Rauf", last_name="Cəf")
            cls.students = [
                User.objects.create_user(
                    f"mt_s{i:02d}", f"mt_s{i:02d}@qku.edu.az", "pw", first_name=f"Ad{i:02d}", last_name=f"Soyad{i:02d}"
                )
                for i in range(12)
            ]
            for user, role in [(cls.t1, "teacher"), (cls.t2, "teacher")] + [(s, "student") for s in cls.students]:
                Membership.objects.create(
                    user=user, organization=org, role=org.roles.get(name=role), is_primary=True, is_active=True
                )
            special = cls.students[4]
            special.first_name, special.last_name = "Zərifə", "Qasımova"
            special.save(update_fields=["first_name", "last_name"])

            def offering(subject, period, group, teacher):
                return CourseOffering.objects.create(
                    organization=org, subject=subject, period=period, group=group, instructor=teacher
                )

            def component(off, name="Midterm", max_score=30, kind="kollokvium"):
                return AssessmentComponent.objects.create(
                    organization=org, offering=off, name=name, kind=kind, max_score=max_score
                )

            def enroll(off, student, status=Enrollment.Status.ENROLLED):
                return Enrollment.objects.create(organization=org, student=student, offering=off, status=status)

            def score(comp, enrollment, value, source=None):
                ComponentScore.objects.create(
                    organization=org, component=comp, enrollment=enrollment, score=value, exam_source=source
                )

            cls.o1 = offering(cls.s1, cls.fall, cls.g1, cls.t1)
            mid1 = component(cls.o1)
            seminar = component(cls.o1, name="Seminar", max_score=30, kind="seminar")
            for student, (value, source) in zip(cls.students, O1_SCORES):
                enrollment = enroll(cls.o1, student)
                score(mid1, enrollment, value, source)
                score(seminar, enrollment, 29)  # Midterm deyil — sayılmır
            cls.o2 = offering(cls.s2, cls.fall, cls.g2, cls.t2)
            mid2 = component(cls.o2)
            component(cls.o2, name="Midterm 10", max_score=10)  # balsız köhnə şablon
            for student, value in zip(cls.students, O2_SCORES):
                score(mid2, enroll(cls.o2, student), value)
            score(mid2, enroll(cls.o2, cls.students[11], Enrollment.Status.DROPPED), 20)
            cls.o_old = offering(cls.s1, cls.old, cls.g1, cls.t1)
            parts = [component(cls.o_old, name=f"Kollokvium {n}", max_score=10) for n in (1, 2, 3)]
            for student in cls.students[:3]:
                enrollment = enroll(cls.o_old, student)
                for n, part in enumerate(parts, start=1):
                    score(part, enrollment, 6 + n)
            cls.o_spring = offering(cls.s1, cls.spring, cls.g1, cls.t1)
            score(component(cls.o_spring), enroll(cls.o_spring, cls.students[0]), 24)

    def run_it(self, **params):
        params.setdefault("year", "2026")
        params.setdefault("semester", "fall")
        with bypass_rls():
            return midterm_analytics(self.org, params)

    def count(self, **params):
        return self.run_it(**params)["summary"]["count"]

    # ── forma, xülasə, paylanma ────────────────────────────────────────────────

    def test_form_classification(self):
        data = self.run_it()
        forms = {item["form"]: item for item in data["forms"]}
        self.assertEqual([item["form"] for item in data["forms"]], ["test", "written", "practical", "journal"])
        self.assertEqual(
            {key: item["count"] for key, item in forms.items()}, {"test": 3, "written": 5, "practical": 2, "journal": 6}
        )
        self.assertEqual(forms["written"]["label"], "Yazılı")
        self.assertEqual(forms["practical"]["avg"], 17.5)
        self.assertEqual(forms["test"]["median"], 12)
        self.assertEqual(forms["journal"]["students"], 6)
        self.assertIsNone(forms["test"]["in_range"])

    def test_summary_and_distribution(self):
        data = self.run_it()
        summary = data["summary"]
        self.assertEqual(data["scale"], 30)
        self.assertEqual(data["scales"], [{"max": 30, "label": "0–30", "count": 16, "students": 12}])
        self.assertEqual(summary["count"], 16)  # çıxarılmış qeydiyyat və Seminar sayılmır
        self.assertEqual((summary["students"], summary["subjects"], summary["groups"]), (12, 2, 2))
        self.assertEqual(summary["median"], 16.5)
        self.assertEqual((summary["min"], summary["max"], summary["zero"], summary["full"]), (0, 30, 1, 1))
        self.assertEqual(summary["avg"], round(float(sum(Decimal(v) for v, _ in O1_SCORES) + sum(O2_SCORES)) / 16, 2))
        self.assertEqual(summary["half_or_more"], 11)
        self.assertEqual(summary["half_or_more_pct"], 68.8)
        dist = data["distribution"]
        self.assertEqual(dist["labels"], ["0–5", "5–10", "10–15", "15–20", "20–25", "25–30"])
        self.assertEqual(dist["counts"], [1, 2, 2, 6, 2, 3])
        by_form = {item["form"]: item["counts"] for item in dist["by_form"]}
        self.assertEqual(by_form["written"], [0, 0, 0, 1, 1, 3])
        self.assertIsNone(data["range"])
        self.assertEqual(data["components"], [])

    # ── şkala və dövr ─────────────────────────────────────────────────────────

    def test_both_scales_default_largest_and_switch(self):
        data = self.run_it(year="", semester="")
        self.assertEqual([(s["max"], s["count"]) for s in data["scales"]], [(30, 17), (10, 9)])
        self.assertEqual(data["scale"], 30)
        self.assertEqual(data["summary"]["count"], 17)
        old = self.run_it(year="", semester="", scale="10")
        self.assertEqual(old["scale"], 10)
        self.assertEqual(old["summary"]["count"], 9)
        self.assertEqual(old["distribution"]["labels"], ["0–2", "2–4", "4–6", "6–8", "8–10"])
        self.assertEqual(old["distribution"]["counts"], [0, 0, 0, 3, 6])
        self.assertEqual(
            [(c["name"], c["count"], c["avg"]) for c in old["components"]],
            [("Kollokvium 1", 3, 7), ("Kollokvium 2", 3, 8), ("Kollokvium 3", 3, 9)],
        )
        self.assertEqual({row["form"] for row in old["rows"]}, {"journal"})
        self.assertEqual(self.run_it(year="", semester="", scale="77")["scale"], 30)  # yoxdur → defolt

    def test_period_resolution(self):
        self.assertEqual(self.count(semester="spring"), 1)
        self.assertEqual(self.count(semester=""), 17)
        old = self.run_it(year="2025", semester="fall")
        self.assertEqual(old["scale"], 10)
        self.assertEqual(old["summary"]["count"], 9)
        self.assertEqual(self.count(semester="bogus"), 17)  # naməlum semestr → ilin hamısı

    def test_empty_data_returns_zeros(self):
        for params in ({"year": "2030"}, {"semester": "summer"}, {"teachers": "999999"}):
            data = self.run_it(**params)
            self.assertEqual(data["summary"]["count"], 0)
            self.assertIsNone(data["scale"])
            self.assertEqual(data["rows"], [])
            self.assertEqual(data["pagination"]["count"], 0)
            self.assertEqual(data["rankings"]["subjects_best"], [])

    # ── aralıq ────────────────────────────────────────────────────────────────

    def test_range_inclusive_and_rows_limited(self):
        data = self.run_it(range_min="15", range_max="20")
        block = data["range"]
        self.assertEqual((block["min"], block["max"], block["count"]), (15, 20, 7))
        self.assertEqual(block["students"], 7)
        self.assertEqual(block["share"], 43.8)
        by_form = {item["form"]: (item["count"], item["share"]) for item in block["by_form"]}
        self.assertEqual(by_form["written"], (2, 40.0))
        self.assertEqual(by_form["journal"], (2, 33.3))
        self.assertEqual(data["summary"]["count"], 16)  # xülasəyə təsir etmir
        self.assertEqual(data["pagination"]["count"], 7)
        scores = [row["score"] for row in data["rows"]]
        self.assertEqual(scores, [20, 19.5, 18, 17, 16, 15, 15])
        self.assertEqual({item["form"]: item["in_range"] for item in data["forms"]}["test"], 1)

    def test_range_parsing(self):
        self.assertEqual(parse_range({"range_min": "20", "range_max": "15"}, 30), (15, 20))
        self.assertEqual(parse_range({"range_min": "25", "range_max": "99"}, 30), (25, 30))
        self.assertEqual(parse_range({"range_max": "10,5"}, 30), (0, Decimal("10.5")))
        self.assertIsNone(parse_range({"range_min": "abc", "range_max": ""}, 30))
        self.assertIsNone(parse_range({}, 30))
        open_top = self.run_it(range_min="25")
        self.assertEqual((open_top["range"]["min"], open_top["range"]["max"], open_top["range"]["count"]), (25, 30, 3))

    # ── süzgəclər ─────────────────────────────────────────────────────────────

    def test_filters(self):
        self.assertEqual(self.count(format="test"), 3)
        self.assertEqual(self.count(format="written"), 5)
        self.assertEqual(self.count(format="coding"), 2)  # praktiki
        self.assertEqual(self.count(teachers=str(self.t2.pk)), 4)
        self.assertEqual(self.count(teachers=f"{self.t1.pk},x"), 12)
        self.assertEqual(self.count(subjects=str(self.s2.pk)), 4)
        self.assertEqual(self.count(groups=f"unit:{self.g2.pk}"), 4)
        self.assertEqual(self.count(groups="5"), 16)  # köhnə kohort id-si registrar üçün nəzərə alınmır
        self.assertEqual(self.count(faculties=str(self.faculty.pk)), 12)
        self.assertEqual(self.count(faculties=str(self.faculty2.pk)), 4)
        self.assertEqual(self.count(departments=str(self.chair.pk)), 12)
        self.assertEqual(self.count(departments=str(self.faculty.pk)), 12)  # alt-ağacdakı kafedra
        self.assertEqual(self.count(departments=str(self.faculty2.pk)), 0)
        self.assertEqual(self.count(q="zerife"), 1)
        self.assertEqual(self.count(subjects="not-a-uuid"), 16)

    # ── sıralamalar və siyahı ─────────────────────────────────────────────────

    def test_rankings(self):
        data = self.run_it()
        ranks = data["rankings"]
        self.assertEqual([item["name"] for item in ranks["subjects_best"]], ["Proqramlaşdırma"])  # Tarix: 4 < 10
        self.assertEqual(ranks["subjects_best"][0]["count"], 12)
        self.assertEqual([item["id"] for item in ranks["teachers_worst"]], [str(self.t1.pk)])
        self.assertEqual(ranks["teachers_best"][0]["name"], "Aysel Bəy")
        self.assertEqual([item["name"] for item in ranks["groups_best"]], ["MT-101"])
        self.assertEqual(ranks["subjects_in_range"], [])
        ranged = self.run_it(range_min="15", range_max="20")["rankings"]
        self.assertEqual(
            [(item["name"], item["in_range"], item["share"]) for item in ranged["subjects_in_range"]],
            [("Proqramlaşdırma", 5, 41.7), ("Tarix", 2, 50.0)],
        )
        self.assertEqual([item["in_range"] for item in ranged["teachers_in_range"]], [5, 2])

    def test_rows(self):
        data = self.run_it()
        self.assertEqual(data["pagination"], {"page": 1, "num_pages": 1, "count": 16, "start": 1, "end": 16})
        first = data["rows"][0]
        self.assertEqual(
            first,
            {
                "student": "Soyad00 Ad00",
                "username": "mt_s00",
                "group": "MT-101",
                "subject": "Proqramlaşdırma",
                "teacher": "Aysel Bəy",
                "form": "written",
                "form_label": "Yazılı",
                "component": "Midterm",
                "score": 30,
                "max": 30,
            },
        )
        self.assertEqual(data["rows"][-1]["score"], 0)
        self.assertEqual(self.run_it(page="99")["pagination"]["page"], 1)

    def test_query_count_is_constant(self):
        def queries(**params):
            params = {"year": "2026", "semester": "fall", **params}
            with bypass_rls(), CaptureQueriesContext(connection) as ctx:
                midterm_analytics(self.org, params)
            return len(ctx.captured_queries)

        before = queries(range_min="10", range_max="20")
        with bypass_rls():
            extra = CourseOffering.objects.create(
                organization=self.org, subject=self.s2, period=self.fall, group=self.g1, instructor=self.t2
            )
            comp = AssessmentComponent.objects.create(
                organization=self.org, offering=extra, name="Midterm", kind="kollokvium", max_score=30
            )
            for i, student in enumerate(self.students):
                enrollment = Enrollment.objects.create(organization=self.org, student=student, offering=extra)
                ComponentScore.objects.create(
                    organization=self.org, component=comp, enrollment=enrollment, score=i, exam_source=None
                )
        self.assertEqual(self.count(), 28)
        self.assertEqual(queries(range_min="10", range_max="20"), before)
        # dövrlər + şkalalar + histoqram + xülasə + forma tələbələri + komponentlər + 3 sıralama + səhifə (say+sətir)
        self.assertLessEqual(before, 11)


class EmptyOrganizationTest(SimpleTestCase):
    def test_no_params_parse_errors(self):
        self.assertIsNone(parse_range({"range_min": "nan"}, 30))
        self.assertIsNone(parse_range({"range_min": "5"}, None))
