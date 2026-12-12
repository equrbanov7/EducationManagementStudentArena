"""«İmtahan balının daxil edilməsi» — yadda saxlamadan sonra bazadan YOXLAMA (sahib 2026-12-12).

Sahib: «balların bazaya yazıldığına 100 % əmin olaq; yazılmayan varsa — bu tələbələrin balı yadda saxlanmadı,
yenidən daxil edin». Server yazıdan sonra göndərilən sətirləri bazadan yenidən oxuyur; fərq varsa yenilənən səhifədə
siyahının üstündə zolaq ad-ad göstərir. Qaydalar dəyişmir: yazıcının öz mesajı ilə rədd etdiyi sətir zolağa
düşmür (`data-refused`), toxunulmamış / boş sətir yoxlanmır.
"""

from __future__ import annotations

import re
from decimal import Decimal
from unittest import mock

from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.views import exam_score_verify as verify_store
from apps.registrar import exam_score_bulk, exam_score_verify
from apps.registrar.models import FinalGrade
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

INT = "10.0.2.50"
_BANNER = re.compile(r"<div[^>]*data-ese-verify[^>]*>.*?</ul>", re.S)


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class SaveVerifyTests(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("svf")
        cls.x, cls.y = cls.enrollments

    def setUp(self):
        cache.clear()

    def client_for(self, user):
        client = Client(REMOTE_ADDR=INT)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def post(self, cells, client=None):
        """``cells`` — ``{enrollment: (dəyər, orig)}`` (imtahan xanası ``score__``)."""
        payload = {
            "action": "save_scores",
            "offering_id": str(self.offering.pk),
            "assessment": "final",
            "question_maxes": "10,10,10,10,10",
            "checked_on": timezone.localdate().isoformat(),
        }
        for enrollment, (value, orig) in cells.items():
            payload[f"score__{enrollment.pk}"] = value
            if orig is not None:
                payload[f"orig__score__{enrollment.pk}"] = orig
        client = client or self.client_for(self.staff)
        return client.post(reverse("accounts:exam_score_entry"), payload, follow=True), client

    def banner(self, response) -> str:
        match = _BANNER.search(response.content.decode())
        self.assertIsNotNone(match, "the verify banner is rendered above the roster")
        return match.group(0)

    def exam(self, enrollment):
        with bypass_rls():
            row = FinalGrade.objects.filter(enrollment=enrollment).first()
        return row.exam_score if row is not None else None

    # ── server: hər şey yazılıb → zolaq gizli, siyahı boş ─────────────────────
    def test_all_saved_shows_no_warning(self):
        response, client = self.post({self.x: ("35", ""), self.y: ("20", "")})
        self.assertEqual(response.status_code, 200)
        self.assertEqual((self.exam(self.x), self.exam(self.y)), (Decimal("35"), Decimal("20")))
        banner = self.banner(response)
        self.assertIn(" hidden", banner.split(">", 1)[0])
        self.assertNotIn("<li", banner)
        self.assertIn('data-checked="1"', banner)
        self.assertNotIn(verify_store.SESSION_KEY, client.session)  # bir dəfəlik — render götürdü

    # ── server: yazıcı «yazıldı» deyib, bazada yoxdur → ad-ad xəbərdarlıq ──────
    def test_silently_lost_row_is_listed_after_reload(self):
        original = exam_score_bulk.save_rows

        def drop_y(*, rows, **kwargs):
            result = original(rows=rows, **kwargs)
            FinalGrade.objects.filter(enrollment=self.y).update(exam_score=None)  # «itən» yazı
            return result

        with mock.patch.object(exam_score_bulk, "save_rows", side_effect=drop_y):
            response, _ = self.post({self.x: ("35", ""), self.y: ("20", "")})
        self.assertEqual(self.exam(self.x), Decimal("35"))
        banner = self.banner(response)
        self.assertNotIn(" hidden", banner.split(">", 1)[0])
        self.assertIn(f'data-enrollment="{self.y.pk}"', banner)
        self.assertIn(self.y.student.username, banner)
        self.assertNotIn(f'data-enrollment="{self.x.pk}"', banner)
        self.assertContains(response, "Bu tələbələrin balı yadda saxlanmadı")

    # ── qaydanın öz rəddi: zolağa düşmür, `data-refused`-dadır ─────────────────
    def test_rule_refused_row_is_not_listed_but_marked_refused(self):
        self.post({self.x: ("35", "")})
        # Köhnə səhifə: açılanda X boş idi (orig ""), indi 35-dir — 30 yazmaq «başqası dəyişib» kimi rədd olunur.
        response, _ = self.post({self.x: ("30", ""), self.y: ("20", "")})
        self.assertContains(response, "səhifəni yeniləyin")
        self.assertEqual(self.exam(self.x), Decimal("35"))
        banner = self.banner(response)
        self.assertNotIn("<li", banner)
        self.assertRegex(banner, rf'data-refused="[^"]*{self.x.pk}')

    # ── servis: nə yoxlanır, nə yoxlanmır ─────────────────────────────────────
    def test_unsaved_rows_compares_only_changed_rows(self):
        self.post({self.x: ("35", "")})
        rows = [
            {"enrollment_id": str(self.x.pk), "score": "35", "orig": "35"},  # toxunulmayıb
            {"enrollment_id": str(self.y.pk), "score": "", "orig": ""},  # boş = toxunma
        ]
        with bypass_rls():
            self.assertEqual(exam_score_verify.unsaved_rows(offering=self.offering, assessment="final", rows=rows), [])
            lost = exam_score_verify.unsaved_rows(
                offering=self.offering,
                assessment="final",
                rows=[{"enrollment_id": str(self.y.pk), "score": "18", "orig": ""}],
            )
            refused = exam_score_verify.unsaved_rows(
                offering=self.offering,
                assessment="final",
                rows=[{"enrollment_id": str(self.y.pk), "score": "18", "orig": ""}],
                refused={str(self.y.pk): "rədd"},
            )
            saved = exam_score_verify.unsaved_rows(
                offering=self.offering,
                assessment="final",
                rows=[{"enrollment_id": str(self.x.pk), "score": "35.0", "orig": "30"}],
            )
        self.assertEqual(lost, [{"id": str(self.y.pk), "name": self.y.student.username, "value": "18"}])
        self.assertEqual(refused, [])
        self.assertEqual(saved, [])

    def test_appeal_cell_is_compared_with_the_appeal_ledger(self):
        self.post({self.x: ("30", "")})
        appeal_row = {"enrollment_id": str(self.x.pk), "score": "40", "orig": "", "appeal_cell": True}
        with bypass_rls():
            # Apellyasiya yazılmayıb — bazada imtahan balı 30-dur, apellyasiya yoxdur → itki.
            lost = exam_score_verify.unsaved_rows(offering=self.offering, assessment="final", rows=[appeal_row])
        self.assertEqual([item["id"] for item in lost], [str(self.x.pk)])

    def test_session_result_is_one_shot_per_offering(self):
        request = mock.Mock()
        request.session = {}
        verify_store.remember(
            request, offering_id="o1", assessment="final", unsaved=[{"id": "e1", "name": "A", "value": "5"}], refused=[]
        )
        self.assertEqual(verify_store.pop(request, offering_id="o2", assessment="final")["checked"], False)
        first = verify_store.pop(request, offering_id="o1", assessment="final")
        self.assertEqual(first["unsaved"], [{"id": "e1", "name": "A", "value": "5"}])
        self.assertTrue(first["checked"])
        self.assertFalse(verify_store.pop(request, offering_id="o1", assessment="final")["checked"])
