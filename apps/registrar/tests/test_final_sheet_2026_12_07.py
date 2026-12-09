"""«Yekun bal vərəqi» (sahib 2026-12-07): «Yekun qiymət» tabının yığcam xlsx-i.

* 2026-12-08 rəsmi forma: sütunlar № · ad · Davamiyyət · … · Giriş balı · … · Qiymət · Qeyd — Auditoriya saatı və
  ayrıca «Buraxılan» sütunu YOX (q/b sayı / limit Qeyd-dədir, bax ``test_final_sheet_official_2026_12_08``);
* limitə yaxın qeydi q/b sayı ilə (saat yox);
* giriş jurnal səhifəsi ilə eyni (kənar istifadəçiyə 404).
"""

from io import BytesIO

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from apps.registrar import final_sheet

from . import test_journal_final_audit as _fa  # modul importu — testləri təkrar toplanmasın

User = get_user_model()


class FinalSheetTest(TestCase):
    setUpTestData = classmethod(_fa.FinalBreakdownAuditColumnsTest.setUpTestData.__func__)

    def _client(self, user):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _url(self):
        return reverse("registrar:final_sheet_xlsx", args=[self.offering.id])

    def test_teacher_downloads_compact_sheet(self):
        from openpyxl import load_workbook

        resp = self._client(self.teacher).get(self._url())
        self.assertEqual(resp.status_code, 200)
        self.assertIn("yekun-bal-vereqi-FA101.xlsx", resp["Content-Disposition"])
        ws = load_workbook(BytesIO(resp.content)).active
        rows = [[cell.value for cell in row] for row in ws.iter_rows()]
        head = next(row for row in rows if row and row[0] == "№")
        joined = " ".join(str(value) for value in head)
        self.assertNotIn("Auditoriya", joined)
        self.assertNotIn("Sərbəst", joined)
        self.assertIn("Giriş balı", joined)
        self.assertEqual(head[-1], "Qeyd")
        body = rows[rows.index(head) + 1 : -2]  # sondan ikinci sətir altlıq, sonuncu qiymət şkalası (2026-12-09)
        self.assertEqual(len(body), 3)
        self.assertEqual([row[0] for row in body], [1, 2, 3])
        self.assertTrue(str(rows[-2][0]).startswith("Seçilmiş dərs saatı"))
        self.assertTrue(str(rows[-1][0]).startswith("Qiymət şkalası:"))

    def test_stranger_gets_404(self):
        stranger = User.objects.create_user("fs_stranger", "fs_stranger@qku.edu.az", "pw")
        self.assertEqual(self._client(stranger).get(self._url()).status_code, 404)

    def test_near_limit_note_counts_qb_not_hours(self):
        row = {"qb_count": 6, "limit_qb": 7, "warning": True, "barred": False}
        self.assertEqual(final_sheet.qb_text(row), "6/7")
        self.assertIn("(6/7 q/b)", final_sheet.note_text(row))
        self.assertNotIn("saat", final_sheet.note_text(row))
        self.assertIn("buraxılmır", final_sheet.note_text({**row, "barred": True}))
