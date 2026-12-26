"""Qeyd növləri və hesablamalar — QA 2026-12-26 tapıntılarının daimi sınaqları (real HTTP ucları ilə).

1) q/b və üq düzəlişi balı giriş balından çıxarır, geri alma qaytarır; 2) RİM düzəlişi olan bal Midterm, sərbəst iş,
kurs işi və fərdi yaradıcılıq tablarında müəllimə bağlıdır; 3) kəsr bal adi saxlamada silinmir; 4) silinən bal «dəyişiklik
yoxdur» deyil; 5) Excel ekranla eynidir; 6) həddən kənar bal kəsilmir, rədd olunur; 7) «10 → 15 → 10» tərs sıra ilə.
"""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal
from html.parser import HTMLParser
from io import BytesIO, StringIO

from django.contrib.messages import get_messages
from django.core.management import call_command
from django.urls import reverse
from django.utils import timezone

from apps.registrar import creative_work, journal_extras
from apps.registrar.models import (
    AttendanceStatus,
    ComponentScore,
    CourseWork,
    KollokviumWindow,
    LessonMark,
    SelfWorkMark,
    SelfWorkTopic,
)
from apps.registrar.models.corrections import JournalCorrection
from apps.registrar.tests.test_documented_change_gates import _JournalGateSetup, _pdf
from core.rls import bypass_rls, journal_unlock


class _Form(HTMLParser):
    """Səhifənin göndərəcəyi sahələr (select: seçili, yoxdursa birinci seçim)."""

    def __init__(self, html):
        super().__init__()
        self.data, self._select, self._options = {}, None, []
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "input" and attrs.get("name"):
            self.data[attrs["name"]] = attrs.get("value") or ""
        elif tag == "select" and attrs.get("name"):
            self._select, self._options = attrs["name"], []
        elif tag == "option" and self._select:
            self._options.append((attrs.get("value") or "", "selected" in attrs))

    def handle_endtag(self, tag):
        if tag == "select" and self._select:
            chosen = [value for value, selected in self._options if selected]
            self.data[self._select] = chosen[-1] if chosen else (self._options[0][0] if self._options else "")
            self._select = None


class _Base(_JournalGateSetup):
    def setUp(self):
        super().setUp()
        with bypass_rls():
            self.offering.instructor = self.plain_teacher
            self.offering.save(update_fields=["instructor"])
        self.t = self._client(self.plain_teacher)
        self.rim = self._client(self.ikt_teacher)
        self.url = reverse("registrar:journal_detail", args=[self.offering.id])

    def post(self, name, data):
        response = self.t.post(reverse(f"registrar:{name}", args=[self.offering.id]), data)
        self.assertLess(response.status_code, 500)
        return response

    def texts(self, response):
        return " | ".join(str(item) for item in get_messages(response.wsgi_request))

    def correct(self, status=200, **data):
        body = {
            "enrollment_id": str(self.enrollment.id),
            "reason": "technical",
            "note": "Protokol əsasında rəsmi düzəliş edilir.",
            "document": _pdf(),
            **data,
        }
        url = reverse("registrar:correction_apply", args=[self.offering.id])
        response = self.rim.post(url, body, HTTP_X_REQUESTED_WITH="XMLHttpRequest")
        self.assertEqual(response.status_code, status, response.content)
        return response

    def form(self, tab):
        response = self.t.get(self.url, {"jt": tab})
        self.assertEqual(response.status_code, 200)
        return _Form(response.content.decode()).data

    def window(self):
        today = timezone.localdate()
        with bypass_rls():
            component = journal_extras.ensure_kollokviums(self.offering)[0]
            KollokviumWindow.objects.create(
                organization=self.org,
                period=self.period,
                k_index=0,
                opens_on=today - timedelta(days=1),
                closes_on=today + timedelta(days=5),
                is_active=True,
            )
        return component

    def score(self, component):
        with bypass_rls():
            row = ComponentScore.objects.filter(component=component, enrollment=self.enrollment).first()
        return None if row is None else row.score


class AttendanceCorrection(_Base):
    def _mark(self, score="10"):
        lesson = self._lesson()
        key = f"{lesson.id}__{self.enrollment.id}"
        self.t.post(
            self.url,
            {
                "action": "save_marks",
                "autosave": "1",
                f"att__{key}": "present",
                f"score__{key}": score,
                f"orig__{key}": "",
            },
        )
        with bypass_rls():
            return LessonMark.objects.get(lesson=lesson, enrollment=self.enrollment)

    def _row(self):
        response = self.t.get(self.url)
        return next(ctx["journal"]["rows"][0] for ctx in response.context if "journal" in ctx)

    def _excel(self):
        from openpyxl import load_workbook

        response = self.t.get(reverse("registrar:journal_xlsx", args=[self.offering.id]))
        self.assertEqual(response.status_code, 200)
        rows = [list(row) for row in load_workbook(BytesIO(response.content)).worksheets[0].iter_rows(values_only=True)]
        start = next(i for i, row in enumerate(rows) if row[0] and str(row[0]).startswith("Soyad"))
        return rows[start + 1], rows

    def _attendance(self, mark, status, code=200):
        return self.correct(
            code, mark_id=str(mark.id), lesson_id=str(mark.lesson_id), field="attendance", new_status=status
        )

    def test_score_leaves_with_absence_and_returns_with_reversal(self):
        for status in ("absent", "excused"):
            with self.subTest(status):
                with bypass_rls(), journal_unlock():
                    LessonMark.objects.filter(lesson__offering=self.offering).delete()
                mark = self._mark()
                before = self._row()["entry_score"]
                self._attendance(mark, status)
                mark.refresh_from_db()
                self.assertEqual((mark.status, mark.score), (status, None))
                self.assertLess(self._row()["entry_score"], before)
                with bypass_rls():
                    correction = JournalCorrection.objects.filter(lesson_mark=mark).latest("created_at")
                self.assertEqual(correction.old_score, 10)
                response = self.rim.post(
                    reverse("registrar:correction_delete", args=[self.offering.id]),
                    {
                        "correction_id": str(correction.id),
                        "reason": "technical",
                        "note": "Səhv düzəliş geri alınır.",
                        "document": _pdf(),
                    },
                    HTTP_X_REQUESTED_WITH="XMLHttpRequest",
                )
                self.assertEqual(response.status_code, 200, response.content)
                mark.refresh_from_db()
                self.assertEqual((mark.status, mark.score), ("present", Decimal("10")))
                self.assertEqual(self._row()["entry_score"], before)

    def test_fractional_score_is_not_lost_silently(self):
        mark = self._mark()
        with bypass_rls(), journal_unlock():
            LessonMark.objects.filter(pk=mark.pk).update(score=Decimal("7.5"))
        self._attendance(mark, "absent", code=400)
        mark.refresh_from_db()
        self.assertEqual((mark.status, mark.score), ("present", Decimal("7.5")))

    def test_excel_matches_screen(self):
        mark = self._mark("")
        self._attendance(mark, "excused")
        row, rows = self._excel()
        self.assertEqual(row[1], "üq")
        self.assertTrue(any("üq — üzrlü qayıb" in str(value) for line in rows for value in line))
        with bypass_rls(), journal_unlock():
            type(mark.lesson).objects.filter(pk=mark.lesson_id).update(hours=1)
            LessonMark.objects.filter(pk=mark.pk).update(status=AttendanceStatus.ABSENT)
        shown = self._row()["eligibility"]["absence_count"]
        row, _rows = self._excel()
        self.assertEqual(row[1], "q/b")
        self.assertEqual(Decimal(str(row[-2])), Decimal(str(shown)))
        self.assertEqual(Decimal(str(row[-2])), Decimal("0.5"))

    def test_command_counts_old_rows_without_names(self):
        mark = self._mark()
        out = StringIO()
        call_command("count_absent_scored_marks", stdout=out)
        self.assertIn("TOTAL: 0 ", out.getvalue())
        with bypass_rls(), journal_unlock():
            LessonMark.objects.filter(pk=mark.pk).update(status=AttendanceStatus.EXCUSED)
        out = StringIO()
        call_command("count_absent_scored_marks", stdout=out)
        self.assertIn("TOTAL: 1 (absent=0 excused=1 journals=1)", out.getvalue())
        self.assertIn(str(self.offering.pk), out.getvalue())
        mark.refresh_from_db()
        self.assertEqual((mark.status, mark.score), ("excused", Decimal("10")))


class RimCorrectedCells(_Base):
    def test_midterm(self):
        component = self.window()
        key = f"{component.id}__{self.enrollment.id}"
        self.correct(target="component", component_id=str(component.id), new_score_cm="9")
        self.assertNotIn(f"kscore__{key}", self.form("kollokvium"))
        body = self.post(
            "journal_kollokvium_save", {f"kscore__{key}": "3", f"korig__{key}": "9", "autosave": "1"}
        ).json()
        self.assertEqual(self.score(component), 9)
        self.assertEqual(body["written"], 0)
        [cell] = body["locked_cells"]
        self.assertEqual((cell["key"], cell["code"], cell["value"]), (key, "corrected", "9"))
        self.assertIn("rəsmi düzəliş", cell["message"])
        # Müəllimin yazmaq istədiyi bal itmir — «Yazılmamış qeydlər»də qalır.
        from apps.registrar.models import JournalUnwrittenCell

        with bypass_rls():
            self.assertEqual(JournalUnwrittenCell.objects.filter(offering=self.offering).count(), 1)
        for value in ("3", ""):  # adi forma: dəyişmək və silmək
            response = self.post("journal_kollokvium_save", {f"kscore__{key}": value, f"korig__{key}": "9"})
            self.assertEqual(self.score(component), 9)
            self.assertIn("RİM rəsmi düzəliş edib", self.texts(response))
        self.correct(target="component", component_id=str(component.id), new_score_cm="8")  # RİM yenə dəyişir
        self.assertEqual(self.score(component), 8)

    def test_untouched_corrected_cell_is_not_reported(self):
        component = self.window()
        key = f"{component.id}__{self.enrollment.id}"
        self.correct(target="component", component_id=str(component.id), new_score_cm="9")
        body = self.post(
            "journal_kollokvium_save", {f"kscore__{key}": "9", f"korig__{key}": "9", "autosave": "1"}
        ).json()
        self.assertEqual(body.get("locked_cells") or [], [])
        self.assertTrue(body["safe"])

    def test_selfwork(self):
        for points in (5, 1):
            with self.subTest(points):
                with bypass_rls():
                    topic = journal_extras.add_selfwork_topic(offering=self.offering, title=f"Mövzu {points}")
                    SelfWorkTopic.objects.filter(pk=topic.pk).update(max_points=points)
                key = f"{topic.id}__{self.enrollment.id}"
                if points > 1:
                    self.correct(target="selfwork", topic_id=str(topic.id), new_points="4.5")
                    field, value, orig = f"swp__{key}", "2", "4.5"
                else:
                    self.correct(target="selfwork", topic_id=str(topic.id), new_done="1")
                    field, value, orig = f"sw__{key}", "0", "1"
                self.assertNotIn(field, self.form("serbest"))
                response = self.post("journal_selfwork_action", {field: value, f"sworig__{key}": orig})
                with bypass_rls():
                    mark = SelfWorkMark.objects.get(topic=topic)
                self.assertTrue(mark.done)
                self.assertEqual(mark.points, Decimal("4.5") if points > 1 else None)
                self.assertIn("RİM rəsmi düzəliş edib", self.texts(response))

    def test_coursework(self):
        self.correct(target="coursework", new_score_cw="85", new_topic="T", new_date="2024-12-01")
        seen = f"cwseen__{self.enrollment.id}"
        data = {
            "cw_enrollment": str(self.enrollment.id),
            "cw_filled": str(self.enrollment.id),
            "cw_topic": "T",
            "cw_score": "40",
            "cw_date": "2024-12-01",
            seen: self.form("kurs-isi").get(seen, ""),
        }
        response = self.post("journal_coursework_save", data)
        with bypass_rls():
            self.assertEqual(CourseWork.objects.get().score, 85)
        self.assertIn("RİM rəsmi düzəliş edib", self.texts(response))

    def test_creative_work(self):
        with bypass_rls():
            component = creative_work.ensure_component(self.offering)
        self.correct(target="component", component_id=str(component.id), new_score_cm="9")
        key = str(self.enrollment.id)
        with bypass_rls():
            [row] = [r for r in creative_work.tab_context(self.offering)["rows"] if str(r["enrollment"].id) == key]
            self.assertTrue(row["locked"])
            for value in ("3", ""):
                post = {f"crscore__{key}": value, f"crorig__{key}": "9"}
                result = creative_work.save(offering=self.offering, post=post, by_user=self.plain_teacher)
                self.assertEqual([item["reason"] for item in result["skipped"]], ["corrected"])
        self.assertEqual(self.score(component), 9)

    def test_reversal_reopens_the_cell(self):
        component = self.window()
        key = f"{component.id}__{self.enrollment.id}"
        self.post("journal_kollokvium_save", {f"kscore__{key}": "5", f"korig__{key}": "", "autosave": "1"})
        self.correct(target="component", component_id=str(component.id), new_score_cm="9")
        from apps.registrar.models import ComponentScoreCorrection

        with bypass_rls():
            correction = ComponentScoreCorrection.objects.get()
        response = self.rim.post(
            reverse("registrar:correction_delete", args=[self.offering.id]),
            {
                "correction_id": str(correction.id),
                "type": "component",
                "component_id": str(component.id),
                "enrollment_id": str(self.enrollment.id),
                "reason": "technical",
                "note": "Səhv düzəliş geri alınır.",
                "document": _pdf(),
            },
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.score(component), 5)
        self.assertIn(f"kscore__{key}", self.form("kollokvium"))
        self.post("journal_kollokvium_save", {f"kscore__{key}": "6", f"korig__{key}": "5", "autosave": "1"})
        self.assertEqual(self.score(component), 6)


class MidtermValues(_Base):
    def setUp(self):
        super().setUp()
        self.component = self.window()
        self.key = f"{self.component.id}__{self.enrollment.id}"

    def send(self, value, orig="", **extra):
        return self.post("journal_kollokvium_save", {f"kscore__{self.key}": value, f"korig__{self.key}": orig, **extra})

    def test_fractional_score_survives_plain_save(self):
        with bypass_rls():
            ComponentScore.objects.create(
                organization=self.org, component=self.component, enrollment=self.enrollment, score=Decimal("7.5")
            )
        data = {name: value for name, value in self.form("kollokvium").items() if self.key in name}
        self.assertEqual(data[f"kscore__{self.key}"], data[f"korig__{self.key}"])
        self.post("journal_kollokvium_save", data)
        self.assertEqual(self.score(self.component), Decimal("7.5"))

    def test_deletion_is_reported(self):
        self.send("8", autosave="1")
        response = self.send("", "8")
        self.assertIsNone(self.score(self.component))
        self.assertIn("Silinən bal: 1", self.texts(response))
        self.assertNotIn("Dəyişiklik yoxdur", self.texts(response))

    def test_out_of_range_is_rejected(self):
        for value in ("45", "-5"):
            with self.subTest(value):
                self.assertEqual(self.send(value, autosave="1").json()["written"], 0)
                self.assertIsNone(self.score(self.component))
        self.assertIn("hədd daxilində", self.texts(self.send("45")))
        self.send("0", autosave="1")
        self.assertEqual(self.score(self.component), 0)

    def test_reordered_change_back_keeps_last_choice(self):
        self.send("10", autosave="1")
        with bypass_rls(), journal_unlock():
            ComponentScore.objects.update(updated_at=timezone.now() - timedelta(minutes=2))
        seen = {f"kseen__{self.key}": str(int((timezone.now() - timedelta(seconds=60)).timestamp() * 1000))}
        body = self.send("10", "10", autosave="1", **{f"korigsent__{self.key}": "15"}, **seen).json()
        self.assertTrue(body["safe"])
        late = self.send("15", "10", autosave="1", **seen).json()  # köhnə sorğu gec çatır
        self.assertEqual(self.score(self.component), 10)
        self.assertEqual(late["written"], 0)


class RangeValues(_Base):
    def test_coursework(self):
        for value in ("850", "-1", "1e30"):
            with self.subTest(value):
                response = self.post(
                    "journal_coursework_save",
                    {"cw_enrollment": str(self.enrollment.id), "cw_topic": "T", "cw_score": value, "cw_date": ""},
                )
                with bypass_rls():
                    self.assertFalse(CourseWork.objects.exists())
                self.assertIn("0–100", self.texts(response))

    def test_selfwork_huge_number(self):
        with bypass_rls():
            topic = journal_extras.add_selfwork_topic(offering=self.offering, title="Mövzu")
            SelfWorkTopic.objects.filter(pk=topic.pk).update(max_points=5)
        key = f"{topic.id}__{self.enrollment.id}"
        for value in ("1e30", "6", "-1", "abc"):
            with self.subTest(value):
                self.post("journal_selfwork_action", {f"swp__{key}": value, f"sworig__{key}": ""})
                with bypass_rls():
                    self.assertFalse(SelfWorkMark.objects.filter(points__isnull=False).exists())

    def test_correction_with_text_instead_of_number(self):
        self.correct(target="coursework", new_score_cw="85", new_topic="T", new_date="2024-12-01")
        self.correct(400, target="coursework", new_score_cw="abc", new_topic="T", new_date="2024-12-01")
        with bypass_rls():
            self.assertEqual(CourseWork.objects.get().score, 85)
            component = journal_extras.ensure_kollokviums(self.offering)[0]
        self.correct(400, target="component", component_id=str(component.id), new_score_cm="abc")
        self.assertIsNone(self.score(component))
