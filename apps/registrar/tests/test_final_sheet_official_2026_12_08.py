"""«Yekun bal vərəqi» — rəsmi forma (sahib 2026-12-08, «Tələbələrin biliyinin çoxballı sistemlə qiymətləndirilməsi
cədvəli»).

* başlıq: təşkilat (böyük hərflə, i → İ), forma adı, Müəllim / Fənn / Qrup + semestr / İmza;
* sütun dəsti rejimə görə: midterm jurnalı (Midterm) · köhnə kollokvium jurnalı · 5 + 5 bölgüsü («23 — 0») ·
  yaradıcılıq fənni («Fərdi yaradıcılıq işi»); «Sərbəst iş» sütunu HEÇ VAXT yoxdur;
* İmtahan / apellyasiya / Güzəşt «m / f» / Yekun bal / Təkrar imtahan (25%) + apellyasiyası / sonra yekun / Qiymət;
* yalnız kəsilən sətirlər açıq-qırmızı; altlıq (dərs saatı, laboratoriya, sabit kod, çap edən şəxs);
* formula-bənzər ad neytrallaşdırılır; sorğu sayı tələbə sayından asılı deyil; kənar istifadəçiyə 404.
"""

from __future__ import annotations

from decimal import Decimal
from io import BytesIO
from types import SimpleNamespace
from unittest import mock

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import Client, SimpleTestCase, TestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from apps.organizations.models import Membership
from apps.registrar import exam_score_ledger, final_sheet_rows, finals, journal_extras
from apps.registrar.final_sheet_xlsx import az_upper
from apps.registrar.models import (
    ComponentScore,
    Enrollment,
    ExamScoreEntry,
    ResitReason,
    ResitRecord,
    ResitStatus,
)
from core.rls import bypass_rls

from . import test_journal_final_audit as _fa  # modul importu — testləri təkrar toplanmasın

User = get_user_model()
D = Decimal


def _titles(breakdown):
    return [column.title for column in final_sheet_rows.columns(breakdown)]


class ColumnSetTest(SimpleTestCase):
    """Sütun dəsti — breakdown bayraqlarından (sorğusuz)."""

    def test_midterm_journal(self):
        titles = _titles({"standard": True, "activity_label": "seminar"})
        self.assertEqual(
            titles,
            [
                "№",
                "Tələbənin soyadı, adı, ata adı",
                "Davamiyyət",
                "Midterm",
                "Seminar",
                "Giriş balı",
                "İmtahan",
                "İmtahan apellyasiyası",
                "Güzəşt\ngiriş / imtahan",
                "Yekun bal",
                "Təkrar imtahan (25%)",
                "Təkrar imtahan apellyasiyası",
                "Təkrar imtahandan sonra yekun",
                "Qiymət",
                "Qeyd",
            ],
        )

    def test_old_kollokvium_journal_has_no_midterm(self):
        titles = _titles({"standard": False, "activity_label": "seminar", "selfwork_active": True})
        self.assertNotIn("Midterm", titles)
        self.assertIn("Kollokvium orta balı", titles)
        self.assertFalse(any("Sərbəst" in title or "SƏRBƏST" in title for title in titles))

    def test_activity_named_per_subject(self):
        self.assertIn("Laboratoriya", _titles({"standard": True, "activity_label": "lab"}))
        self.assertIn("Praktiki məşğələ", _titles({"standard": True, "practical": True}))
        split = _titles({"standard": True, "activity_split": True, "activity_label": "both"})
        self.assertIn("Seminar / Laboratoriya", split)

    def test_creative_subject_replaces_activity(self):
        titles = _titles({"standard": True, "creative": True, "activity_label": "seminar"})
        self.assertIn("Fərdi yaradıcılıq işi", titles)
        self.assertNotIn("Seminar", titles)

    def test_split_value_is_parts(self):
        detail = SimpleNamespace(split=True, seminar_part=D("2.3"), lab_part=D(0))
        parts = SimpleNamespace(activity=D("2.3"), activity_detail=detail)
        value = final_sheet_rows._activity_value({"parts": parts}, {"activity_split": True})
        self.assertEqual(value, "2.3 — 0")
        self.assertEqual(final_sheet_rows._activity_value({"parts": parts}, {}), 2.3)

    def test_number_formatting(self):
        self.assertEqual(final_sheet_rows.number(None), "—")
        self.assertEqual(final_sheet_rows.number(D("70.00")), 70)
        self.assertEqual(final_sheet_rows.number(D("8.35")), 8.35)
        self.assertEqual(final_sheet_rows.short(D("3.50")), "3.5")
        self.assertEqual(az_upper("Qərbi Kaspi Universiteti"), "QƏRBİ KASPİ UNİVERSİTETİ")


class OfficialSheetTest(TestCase):
    setUpTestData = classmethod(_fa.FinalBreakdownAuditColumnsTest.setUpTestData.__func__)

    def setUp(self):
        scope = bypass_rls()
        scope.__enter__()
        self.addCleanup(scope.__exit__, None, None, None)
        self.teacher.first_name, self.teacher.last_name = "Vüsal", "Heydərov"
        self.teacher.save(update_fields=["first_name", "last_name"])
        names = [("Aydan", "Abbasova"), ("Kamran", "Bayramov"), ("Leyla", "Cəfərova")]
        for student, (first, last) in zip(self.students, names, strict=True):
            student.first_name, student.last_name = first, last
            student.save(update_fields=["first_name", "last_name"])

    # ── köməkçilər ─────────────────────────────────────────────────────────
    def _client(self, user):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _url(self):
        return reverse("registrar:final_sheet_xlsx", args=[self.offering.id])

    def _sheet(self, user=None):
        from openpyxl import load_workbook

        resp = self._client(user or self.teacher).get(self._url())
        self.assertEqual(resp.status_code, 200)
        return load_workbook(BytesIO(resp.content)).active

    def _rows(self, ws):
        return [[cell.value for cell in row] for row in ws.iter_rows()]

    def _body(self, ws):
        rows = self._rows(ws)
        head = rows[8]
        body = {row[1]: dict(zip(head, row, strict=True)) for row in rows[9:-1]}
        return head, body

    def _entry(self, enrollment, kind, old, new, assessment="final"):
        return ExamScoreEntry.objects.create(
            organization=self.org,
            enrollment=enrollment,
            kind=kind,
            assessment=assessment,
            old_score=old,
            new_score=new,
            entered_by=self.teacher,
            entered_by_name="Müəllim",
        )

    def _exam(self, enrollment, score):
        finals.set_exam_score(enrollment=enrollment, score=score, by_user=self.teacher)

    def _midterm(self, enrollment, score):
        component = journal_extras.ensure_kollokviums(self.offering)[0]
        ComponentScore.objects.update_or_create(
            component=component, enrollment=enrollment, defaults={"organization": self.org, "score": D(score)}
        )

    def _resit(self, enrollment, score):
        ResitRecord.objects.update_or_create(
            enrollment=enrollment,
            defaults={
                "organization": self.org,
                "reason": ResitReason.EXAM,
                "status": ResitStatus.COMPLETED,
                "resit_score": D(score),
            },
        )

    # ── başlıq / altlıq ────────────────────────────────────────────────────
    def test_header_rows_and_footer(self):
        ws = self._sheet()
        rows = self._rows(ws)
        self.assertEqual(rows[0][0], "FA UNİV")
        self.assertEqual(rows[2][0], "Tələbələrin biliyinin çoxballı sistemlə qiymətləndirilməsi cədvəli")
        self.assertEqual(rows[4][0].strip(), "Müəllim: Heydərov Vüsal")
        self.assertEqual(rows[5][0].strip(), "Fənn: Statistika")
        self.assertIn("Qrup: G1", rows[6][0])
        self.assertIn("Semestr: Cari semestr", rows[6][0])
        self.assertTrue(rows[7][0].strip().startswith("İmza: ____"))
        merged = {str(rng) for rng in ws.merged_cells.ranges}
        self.assertTrue({"A1:O1", "A3:O3", "A5:O5", "A8:O8"} <= merged)
        head = rows[8]
        self.assertEqual(head[:4], ["№", "Tələbənin soyadı, adı, ata adı", "Davamiyyət", "Midterm"])
        self.assertTrue(all(ws.cell(row=9, column=col).font.b for col in range(1, len(head) + 1)))
        self.assertEqual(ws.cell(row=10, column=3).border.left.color.rgb[-6:], "000000")
        self.assertEqual(ws.page_setup.orientation, "landscape")
        self.assertTrue(ws.sheet_properties.pageSetUpPr.fitToPage)
        footer = [value for value in rows[-1] if value]
        self.assertEqual(footer[0], "Seçilmiş dərs saatı: 20")
        self.assertEqual(footer[1], "Laboratoriya işi yoxdur")
        self.assertRegex(footer[2], r"^Bal vərəqinin kodu: YBV-[0-9A-F]{8}$")
        self.assertTrue(footer[3].startswith("Çap edən şəxs: Heydərov Vüsal · "))
        self.assertEqual(len(rows), 9 + 3 + 1)

    def test_lab_footer_and_code_stable(self):
        import datetime

        from django.utils import timezone

        from apps.registrar import gradebook
        from apps.registrar.models import LessonKind

        first = self._rows(self._sheet())[-1]
        self.assertEqual(self._rows(self._sheet())[-1][5], first[5])  # eyni data → eyni kod
        gradebook.create_lesson(
            allow_past=True,
            offering=self.offering,
            date=timezone.localdate() - datetime.timedelta(days=3),
            kind=LessonKind.LAB,
        )
        footer = [value for value in self._rows(self._sheet())[-1] if value]
        self.assertEqual(footer[1], "Laboratoriya işi var")
        self._exam(self.enrollments[1], 30)
        changed = [value for value in self._rows(self._sheet())[-1] if value]
        self.assertNotEqual(changed[2], first[5])  # bal dəyişdi → yeni kod

    # ── dəyərlər ───────────────────────────────────────────────────────────
    def test_values_appeal_concession_retake(self):
        s0, s1, s2 = self.enrollments
        # s0: midterm 20 + 2 güzəşt (ComponentScore = 22), imtahan 30 + 3 güzəşt (FinalGrade = 33).
        self._midterm(s0, 22)
        self._entry(s0, "initial", None, 20, assessment="midterm")
        self._entry(s0, "concession", 20, 22, assessment="midterm")
        self._exam(s0, 33)
        self._entry(s0, "initial", None, 30)
        self._entry(s0, "concession", 30, 33)
        # s1: imtahan 18 → apellyasiya 24.
        self._midterm(s1, 25)
        self._exam(s1, 24)
        self._entry(s1, "initial", None, 18)
        self._entry(s1, "appeal", 18, 24)
        # s2: imtahan 5 (kəsildi), sonra 25 % = 20.
        self._midterm(s2, 25)
        self._exam(s2, 5)
        self._entry(s2, "initial", None, 5)
        with bypass_rls():
            breakdown = journal_extras.get_final_breakdown(self.offering)
        rows_by = {row["enrollment"].pk: row for row in breakdown["rows"]}
        head, body = self._body(self._sheet())
        a = body["Abbasova Aydan"]
        self.assertEqual(a["Midterm"], 20)  # güzəştdən ƏVVƏL
        self.assertEqual(a["Giriş balı"], int(rows_by[s0.pk]["entry"]) - 2)
        self.assertEqual(a["İmtahan"], 30)
        self.assertEqual(a["İmtahan apellyasiyası"], "—")
        self.assertEqual(a["Güzəşt\ngiriş / imtahan"], "2 / 3")
        self.assertEqual(a["Yekun bal"], int(rows_by[s0.pk]["entry"]) + 33)
        self.assertEqual(a["Giriş balı"] + a["İmtahan"] + 2 + 3, a["Yekun bal"])  # sütunlar toplanır
        self.assertEqual(a["Təkrar imtahan (25%)"], "—")
        b = body["Bayramov Kamran"]
        self.assertEqual((b["İmtahan"], b["İmtahan apellyasiyası"], b["Güzəşt\ngiriş / imtahan"]), (18, 24, "0 / 0"))
        c = body["Cəfərova Leyla"]
        self.assertEqual(c["Qiymət"], "F")
        self.assertEqual(c["Təkrar imtahandan sonra yekun"], "—")

        self._resit(s2, 20)
        entry_c = int(rows_by[s2.pk]["entry"])
        with mock.patch.object(
            exam_score_ledger,
            "retake_for",
            return_value={str(s2.pk): exam_score_ledger.RetakeSplit(True, D(20), D(23), "app")},
        ):
            _head, body = self._body(self._sheet())
        c = body["Cəfərova Leyla"]
        self.assertEqual(c["İmtahan"], 5)
        self.assertEqual(c["Yekun bal"], entry_c + 5)  # 25 %-dən əvvəlki yekun
        self.assertEqual((c["Təkrar imtahan (25%)"], c["Təkrar imtahan apellyasiyası"]), (20, 23))
        self.assertEqual(c["Təkrar imtahandan sonra yekun"], entry_c + 20)  # ResitRecord-dakı bal
        _head, body = self._body(self._sheet())  # real retake_for: apellyasiyasız ResitRecord
        self.assertEqual(
            (body["Cəfərova Leyla"]["Təkrar imtahan (25%)"], body["Cəfərova Leyla"]["Təkrar imtahan apellyasiyası"]),
            (20, "—"),
        )

    def test_red_fill_only_on_failed_rows(self):
        s0, s1, s2 = self.enrollments
        for enrollment in (s0, s1, s2):
            self._midterm(enrollment, 25)
        self._exam(s0, 40)
        self._exam(s1, 2)  # kəsilir
        ws = self._sheet()
        names = {ws.cell(row=row, column=2).value: row for row in range(10, 13)}
        for name, row in names.items():
            fills = {ws.cell(row=row, column=col).fill.fgColor.rgb[-6:] for col in range(1, 16)}
            fonts = {
                (getattr(ws.cell(row=row, column=col).font.color, "rgb", None) or "")[-6:] for col in range(1, 16)
            }
            if name == "Bayramov Kamran":
                self.assertEqual(fills, {"FEE2E2"})
                self.assertEqual(fonts, {"B91C1C"})
                self.assertEqual(ws.cell(row=row, column=14).value, "F")
            else:
                self.assertEqual(fills, {"000000"}, name)  # dolğu yoxdur
                self.assertNotIn("B91C1C", fonts, name)
        for row in range(1, 10):  # başlıqda da rəng yoxdur
            self.assertIsNone(ws.cell(row=row, column=1).fill.fill_type)

    def test_formula_like_name_is_neutralised(self):
        student = self.students[1]
        student.first_name, student.last_name = "x", "=HYPERLINK(1)"
        student.save(update_fields=["first_name", "last_name"])
        values = [cell.value for row in self._sheet().iter_rows() for cell in row]
        self.assertIn("'=HYPERLINK(1) x", values)
        self.assertNotIn("=HYPERLINK(1) x", values)

    def test_exempt_rows_stay_at_the_end(self):
        from apps.registrar import final_sheet

        breakdown = {"standard": True, "activity_label": "seminar", "rows": [], "lesson_hours": 20}
        breakdown["exempt_rows"] = [
            {"student": self.students[0], "score": D(85), "score_display": "85", "letter": "B", "reason": "Köçürmə"}
        ]
        from openpyxl import load_workbook

        payload, _code = final_sheet.build_sheet(offering=self.offering, breakdown=breakdown, finals={"rows": []})
        rows = [[cell.value for cell in row] for row in load_workbook(BytesIO(payload)).active.iter_rows()]
        exempt = rows[9]
        self.assertEqual(exempt[:2], [1, "Abbasova Aydan"])
        self.assertEqual(set(exempt[2:-1]), {"—"})
        self.assertIn("85 (B)", exempt[-1])
        self.assertIn("Köçürmə", exempt[-1])

    # ── performans / giriş ─────────────────────────────────────────────────
    def test_query_count_constant(self):
        client = self._client(self.teacher)

        def count():
            with CaptureQueriesContext(connection) as captured:
                self.assertEqual(client.get(self._url()).status_code, 200)
            return len(captured)

        count()
        three = count()
        for i in range(3, 10):
            student = User.objects.create_user(f"fa_s{i}", f"fa_s{i}@qku.edu.az", "pw")
            Membership.objects.create(
                user=student,
                organization=self.org,
                role=self.org.roles.get(name="student"),
                is_primary=True,
                is_active=True,
            )
            enrollment = Enrollment.objects.create(organization=self.org, student=student, offering=self.offering)
            self._entry(enrollment, "initial", None, 30)
        self._entry(self.enrollments[0], "initial", None, 30)
        count()
        self.assertEqual(count(), three)

    def test_stranger_gets_404(self):
        stranger = User.objects.create_user("fs_off_stranger", "fs_off_stranger@qku.edu.az", "pw")
        self.assertEqual(self._client(stranger).get(self._url()).status_code, 404)
