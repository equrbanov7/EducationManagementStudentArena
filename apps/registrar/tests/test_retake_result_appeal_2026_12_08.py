"""25 % təkrar imtahanın NƏTİCƏ APELLYASİYASI (sahib 2026-12-08) — ``retake_results.record_appeal``.

Yoxlanır: rollar (İmtahan Mərkəzinin rəhbəri / işçisi, RİM rəhbəri — əsas apellyasiya ilə eyni; dekan / müəllim
yox), status qapısı (yalnız tamamlanmış 25 %), tavan, sənəd qaydası (tənzimləmə yanılıdırsa məcburi, hadisədə
saxlanır), hadisənin forması (``RESULT_RECORDED`` + ``{"appeal": True, "score", "previous_score"}``),
``exam_score_ledger.retake_for`` + «Yekun imtahan nəticələri» onu apellyasiya kimi görür, keş atılır, HTTP ucu,
növbə düyməsi bayrağı və sənədin qorunan media qaydası.
"""

from __future__ import annotations

from decimal import Decimal
from unittest import mock

from django.core.exceptions import PermissionDenied, ValidationError
from django.test import RequestFactory
from django.urls import reverse

from apps.registrar import (
    exam_score_ledger,
    final_results,
)
from apps.registrar import final_results_query as query
from apps.registrar import (
    final_results_store,
    finals,
    retake_decisions,
    retake_desk,
    retake_media,
    retake_results,
    retake_services,
)
from apps.registrar.models import ResitRecord, RetakeApplicationEvent, RetakeEventAction, RetakeStatus
from core.rls import bypass_rls

from .retake_fixture import RetakeBase, User, pdf

_DOC_SETTING = "apps.registrar.exam_score_assessment.appeal_document_required"


class RetakeResultAppealTests(RetakeBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.center = cls._role_user("rt_center", "exam_center_head")
            cls.center_staff = cls._role_user("rt_center_staff", "exam_center_staff")
            cls.rim = cls._role_user("rt_rim", "ikt_rehber")

    @classmethod
    def _role_user(cls, username, role_name):
        user = User.objects.create_user(username, f"{username}@qku.edu.az", "pw")
        cls._member(user, cls.org.roles.get(name=role_name))
        return user

    def _completed(self, score=12):
        self.fail_exam(score=10)
        with bypass_rls():
            app = retake_services.apply(
                student=self.student,
                organization=self.org,
                enrollment_id=self.enrollment.id,
                kind="retake_25",
                receipt=pdf(),
            )
            retake_decisions.verify_payment(
                actor=self.accountant, organization=self.org, application_id=app.id, paid_amount="100"
            )
            retake_decisions.admit(actor=self.dean, organization=self.org, application_id=app.id)
            if score is not None:
                retake_decisions.record_result(
                    actor=self.dean, organization=self.org, application_id=app.id, score=score
                )
            app.refresh_from_db()
        return app

    def _appeal(self, app, *, actor=None, score=18, document=None, note="Apellyasiya komissiyası"):
        with bypass_rls():
            return retake_results.record_appeal(
                actor=actor or self.center,
                organization=self.org,
                application_id=app.id,
                score=score,
                note=note,
                document=document,
            )

    # ── rollar ──────────────────────────────────────────────────────────────
    def test_appeal_roles_match_main_exam_appeal(self):
        app = self._completed()
        for actor, score in ((self.center, 14), (self.center_staff, 16), (self.rim, 18)):
            with self.subTest(actor=actor.username):
                self._appeal(app, actor=actor, score=score)
                with bypass_rls():
                    self.assertEqual(ResitRecord.objects.get(enrollment=self.enrollment).resit_score, Decimal(score))
        for actor in (self.dean, self.teacher, self.accountant, self.student):
            with self.subTest(denied=actor.username), self.assertRaises(PermissionDenied):
                self._appeal(app, actor=actor, score=20)

    # ── status qapısı və tavan ──────────────────────────────────────────────
    def test_only_completed_retake_25_accepts_an_appeal(self):
        app = self._completed(score=None)
        self.assertEqual(app.status, RetakeStatus.ADMITTED)
        with self.assertRaises(ValidationError):
            self._appeal(app)
        with bypass_rls():
            self.assertFalse(ResitRecord.objects.filter(enrollment=self.enrollment, resit_score__isnull=False).exists())

    def test_score_above_exam_cap_is_rejected(self):
        app = self._completed()
        with self.assertRaises(ValidationError):
            self._appeal(app, score=61)
        with self.assertRaises(ValidationError):
            self._appeal(app, score="abc")
        with bypass_rls():
            self.assertEqual(ResitRecord.objects.get(enrollment=self.enrollment).resit_score, Decimal("12"))

    def test_reason_is_mandatory_and_reaches_the_audit_row(self):
        """Təhlükəsizlik auditi 2026-12-12 (EXAMSCORE-02): yazılı səbəb məcburidir, «Nəzarət» onu göstərir."""
        app = self._completed()
        for empty in ("", "   "):
            with self.subTest(note=empty), self.assertRaises(ValidationError):
                self._appeal(app, note=empty)
        with bypass_rls():
            self.assertEqual(ResitRecord.objects.get(enrollment=self.enrollment).resit_score, Decimal("12"))
        self._appeal(app, score=19, note="Komissiya protokolu №2")
        from apps.audit.models import AuditLog

        with bypass_rls():
            row = AuditLog.objects.filter(reason="retake_result_appeal").latest("created_at")
        self.assertEqual(row.new_values["note"], "Komissiya protokolu №2")
        self.assertFalse(row.new_values["has_document"])

    # ── sənəd qaydası ───────────────────────────────────────────────────────
    def test_document_optional_by_default(self):
        app = self._completed()
        with mock.patch(_DOC_SETTING, return_value=False):
            self._appeal(app)
        with bypass_rls():
            event = app.events.filter(action=RetakeEventAction.RESULT_RECORDED).order_by("-created_at").first()
        self.assertFalse(event.document)

    def test_document_required_when_setting_on_and_stored_on_event(self):
        app = self._completed()
        with mock.patch(_DOC_SETTING, return_value=True):
            with self.assertRaises(ValidationError):
                self._appeal(app)
            self._appeal(app, document=pdf("apellyasiya.pdf"))
        with bypass_rls():
            event = app.events.filter(action=RetakeEventAction.RESULT_RECORDED).order_by("-created_at").first()
        self.assertTrue(event.document.name.startswith("retake_documents/"))
        self.assertEqual(event.metadata["document"], event.document.name)
        # Qorunan media: sahib, apellyasiyanı yazan rol və iz heyəti görür; yad tələbə / müəllim görmür.
        with bypass_rls():
            self.assertTrue(retake_media.check_document_access(self.student, event.document.name))
            self.assertTrue(retake_media.check_document_access(self.rim, event.document.name))
            self.assertTrue(retake_media.check_document_access(self.dean, event.document.name))
            self.assertFalse(retake_media.check_document_access(self.other, event.document.name))
            self.assertFalse(retake_media.check_document_access(self.teacher, event.document.name))

    # ── hadisə + ledger + nəticələr cədvəli ─────────────────────────────────
    def test_event_shape_and_ledger_sees_the_appeal(self):
        app = self._completed()
        self._appeal(app, score=18)
        with bypass_rls():
            app.refresh_from_db()
            events = list(app.events.filter(action=RetakeEventAction.RESULT_RECORDED).order_by("created_at"))
            result = finals.compute_final_result(enrollment=self.enrollment)
            split = exam_score_ledger.retake_for([self.enrollment.id])[str(self.enrollment.id)]
        self.assertEqual(len(events), 2)
        metadata = events[-1].metadata
        self.assertIs(metadata["appeal"], True)
        self.assertEqual((Decimal(metadata["score"]), Decimal(metadata["previous_score"])), (18, 12))
        self.assertEqual(events[-1].actor_role, "exam_center")
        self.assertEqual(app.status, RetakeStatus.COMPLETED)
        self.assertEqual(app.result_score, Decimal("18"))
        self.assertEqual(app.result_total, result["total"])
        self.assertEqual(result["effective_exam"], Decimal("18"))
        self.assertEqual(split, exam_score_ledger.RetakeSplit(True, Decimal("12"), Decimal("18"), str(app.pk)))

    def test_final_results_row_shows_retake_appeal_and_offering_is_marked(self):
        app = self._completed()
        key = final_results.cache_key(self.org.pk, self.past.pk)
        # 2026-12-09: dəst atılmır — yalnız bu açılış «çirkli» qeyd olunur, növbəti oxu onu yerində yeniləyir.
        with mock.patch.object(final_results_store, "mark") as mark:
            with self.captureOnCommitCallbacks(execute=True):
                self._appeal(app, score=18)
        marked = [offerings for (called_key, offerings), _kw in mark.call_args_list if called_key == key]
        self.assertTrue(any(str(self.enrollment.offering_id) in offerings for offerings in marked), mark.call_args_list)
        with bypass_rls():
            data = final_results.build_dataset(self.org, self.past)
        rows = {item["id"]: item for item in query.serialize(data, data["rows"])}
        row = rows[str(self.enrollment.id)]
        self.assertTrue(row["resit"])
        self.assertEqual((row["main_exam"], row["resit_score"], row["resit_appeal"]), (10, 12, 18))
        self.assertEqual(row["resit_appeal_delta"], 6)
        self.assertEqual(row["total_before"], 10)  # giriş 0 + əsas imtahan 10
        self.assertEqual(row["total"], 18)

    # ── əl apellyasiyası onlayn yenidən sinxrondan üstündür (review 2026-12-08) ──
    def test_online_resync_does_not_overwrite_manual_appeal(self):
        import datetime
        from types import SimpleNamespace

        from django.utils import timezone

        app = self._completed(score=20)
        finished = timezone.now() - datetime.timedelta(hours=1)
        attempt = SimpleNamespace(pk=901, exam_id=77, finished_at=finished)
        self._appeal(app, score=25)
        with bypass_rls():
            # Açar düzəlişi / sync_final_scores / rəqəmsal apellyasiya — hamısı eyni körpü yolu.
            retake_results.record_attempt_result(application=app, score=21, attempt=attempt)
            retake_results.record_attempt_result(application=app, score=22, attempt=attempt, appeal_id=5)
            app.refresh_from_db()
            split = exam_score_ledger.retake_for([self.enrollment.id])[str(self.enrollment.id)]
            self.assertEqual(ResitRecord.objects.get(enrollment=self.enrollment).resit_score, Decimal("25"))
            self.assertEqual(app.result_score, Decimal("25"))
            self.assertEqual(app.events.filter(action=RetakeEventAction.RESULT_RECORDED).count(), 2)
        self.assertEqual((split.score, split.appeal), (Decimal("20"), Decimal("25")))
        self.assertTrue(retake_results.has_later_manual_appeal(app, attempt))

    def test_attempt_finished_after_manual_appeal_still_writes(self):
        import datetime
        from types import SimpleNamespace

        from django.utils import timezone

        app = self._completed(score=20)
        self._appeal(app, score=25)
        later = SimpleNamespace(pk=902, exam_id=77, finished_at=timezone.now() + datetime.timedelta(minutes=5))
        with bypass_rls():
            self.assertFalse(retake_results.has_later_manual_appeal(app, later))
            retake_results.record_attempt_result(application=app, score=21, attempt=later)
            self.assertEqual(ResitRecord.objects.get(enrollment=self.enrollment).resit_score, Decimal("21"))

    def test_without_manual_appeal_resync_updates_result(self):
        import datetime
        from types import SimpleNamespace

        from django.utils import timezone

        app = self._completed(score=20)
        attempt = SimpleNamespace(pk=903, exam_id=77, finished_at=timezone.now() - datetime.timedelta(hours=1))
        with bypass_rls():
            retake_results.record_attempt_result(application=app, score=21, attempt=attempt)
            self.assertEqual(ResitRecord.objects.get(enrollment=self.enrollment).resit_score, Decimal("21"))

    # ── HTTP + növbə ────────────────────────────────────────────────────────
    def test_endpoint_roles_and_not_found(self):
        app = self._completed()
        url = reverse("retake:result_appeal", args=[app.id])
        response = self.client_for(self.center).post(url, {"score": "17", "note": "komissiya"})
        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["ok"])
        self.assertEqual(self.client_for(self.dean).post(url, {"score": "19"}).status_code, 403)
        missing = reverse("retake:result_appeal", args=["00000000-0000-0000-0000-000000000000"])
        self.assertEqual(self.client_for(self.center).post(missing, {"score": "19"}).status_code, 404)
        bad = self.client_for(self.center).post(url, {"score": "99"})
        self.assertEqual(bad.status_code, 400)
        self.assertFalse(bad.json()["ok"])
        with bypass_rls():
            self.assertEqual(ResitRecord.objects.get(enrollment=self.enrollment).resit_score, Decimal("17"))
            self.assertEqual(RetakeApplicationEvent.objects.filter(application=app, metadata__appeal=True).count(), 1)

    def test_desk_row_flag_for_appeal_roles_only(self):
        app = self._completed()
        factory = RequestFactory()

        def flag(user):
            request = factory.get("/", {"rt_tab": "all", "rt_status": ""})
            request.user = user
            with bypass_rls():
                data = retake_desk.build(request, self.org)
            rows = [row for row in data.get("rows", []) if row.get("id") == str(app.pk)]
            return bool(rows and rows[0].get("can_appeal_result"))

        self.assertFalse(flag(self.dean))
        with mock.patch.object(retake_results, "can_appeal", return_value=True):
            self.assertTrue(flag(self.dean))
