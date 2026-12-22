"""``confirm_matching_legacy_grades_20261222`` — canlı balı köhnə balla eyni olan növbə sətirlərinin avtomatik təsdiqi.

İddialar:

1. Önizləmə HEÇ NƏ yazmır.
2. ``--apply`` yalnız uyğun sətirləri (official / own / other) təsdiqləyir; uyğunluğu olmayan, canlı balı
   olmayan və qeydiyyata bağlanmayan sətirlərə toxunmur; ``FinalGrade`` dəyişmir; bir audit sətri yazılır.
3. Artıq qərarı olan fakt atlanır; təkrar işə salmaq heç nə yazmır.
4. Təsdiqlənmiş sətir səhifənin sayğacında «baxılıb», status süzgəcində «Təsdiqlənib» görünür.
5. ``--undo`` append-only geri alma yazır; sonradan İmtahan Mərkəzinin yazdığı qərara toxunmur.
"""

from decimal import Decimal
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.audit.models import AuditLog
from apps.organizations.models import Membership
from apps.registrar import finals
from apps.registrar import legacy_grade_auto_confirm as auto
from apps.registrar import legacy_grade_read
from apps.registrar import legacy_grade_review as review_read
from apps.registrar import legacy_grade_review_actions as review_write
from apps.registrar import legacy_grade_review_rows as rows_read
from apps.registrar import services
from apps.registrar.models import (
    FinalGrade,
    LegacyGradeEvidenceKind,
    LegacyGradeMappingStatus,
    LegacyGradeReview,
    LegacyGradeReviewDecision,
    StudentAcademicRecord,
)
from apps.registrar.tests.test_legacy_grade_review import _ReviewSetup
from core.rls import bypass_rls

User = get_user_model()
COMMAND = "confirm_matching_legacy_grades_20261222"


def _parse(output):
    """``legacy_auto_confirm: a=1 b=2`` sətirləri → lüğət siyahısı."""
    rows = []
    for line in output.splitlines():
        if not line.startswith("legacy_auto_confirm: "):
            continue
        rows.append(dict(part.split("=", 1) for part in line.split(" ")[1:]))
    return rows


class AutoConfirmSetup(_ReviewSetup):
    def setUp(self):
        super().setUp()
        self._source_pk = 100
        # official: canlı 17 == rəsmi yekun 17; növbədəki jurnal sətri 12 (canlı balla fərq).
        self.e_official = self._enrollment(1, live="17")
        self._fact(enrollment=self.e_official, source_table="yekun", exam_score=Decimal("17"))
        self.f_official = self._jdp(self.e_official, exam="12")
        # own: CONFLICT sətrinin öz təkrar imtahan balı canlı balla eynidir (imtahan balı fərqlidir).
        self.e_own = self._enrollment(2, live="31")
        self.f_own = self._jdp(
            self.e_own,
            exam="25",
            resit="31",
            mapping_status=LegacyGradeMappingStatus.CONFLICT,
            mapping_issue_code="legacy_grade_fact_conflict",
        )
        # other: eyni qeydiyyatın başqa jurnal sətri canlı balla eynidir.
        self.e_other = self._enrollment(3, live="20")
        self.f_other = self._jdp(self.e_other, exam="15")
        self._jdp(self.e_other, resit="20", kind=LegacyGradeEvidenceKind.RESIT)
        # differs: heç bir köhnə balla üst-üstə düşmür.
        self.e_differs = self._enrollment(4, live="10")
        self.f_differs = self._jdp(self.e_differs, exam="17")
        # no_live: canlı imtahan balı yoxdur (diapazondan kənar yekun ilə növbədədir).
        self.e_no_live = self._enrollment(5)
        self.f_no_live = self._fact(
            enrollment=self.e_no_live,
            source_table="yekun",
            source_pk=self._next_pk(),
            source_enrollment_ref="journal-1:student-5",
            final_score_text="117",
            final_score=Decimal("117"),
            exam_score=Decimal("17"),
        )
        # unlinked: qeydiyyata bağlanmayıb.
        self.f_unlinked = self._fact(
            source_pk=self._next_pk(),
            mapping_status=LegacyGradeMappingStatus.UNRESOLVED,
            mapping_issue_code="legacy_grade_fact_unresolved",
            exam_score_text="17",
            exam_score=Decimal("17"),
        )

    # ── köməkçilər ─────────────────────────────────────────────────────────
    def _next_pk(self):
        self._source_pk += 1
        return self._source_pk

    def _enrollment(self, n, *, live=None):
        student = User.objects.create_user(f"amlg_s{n}", f"amlg_s{n}@qku.edu.az", "pw")
        with bypass_rls():
            Membership.objects.create(
                user=student,
                organization=self.org,
                role=self.org.roles.get(name="student"),
                is_primary=True,
                is_active=True,
            )
            record = StudentAcademicRecord.objects.create(
                organization=self.org,
                student=student,
                program=self.program,
                curriculum=self.curriculum,
                group=self.group,
                admission_year=2024,
            )
            services.enroll_mandatory_subjects(record=record, period=self.period, semester_number=1)
            enrollment = student.enrollments.get()
            if live is not None:
                finals.set_exam_score(enrollment=enrollment, score=Decimal(live), by_user=self.admin)
        enrollment._amlg_n = n
        return enrollment

    def _jdp(self, enrollment, *, exam=None, resit=None, kind=LegacyGradeEvidenceKind.EXAM, **extra):
        return self._fact(
            enrollment=enrollment,
            source_table="journals_dates_points",
            source_pk=self._next_pk(),
            evidence_kind=kind,
            source_enrollment_ref=f"journal-1:student-{enrollment._amlg_n}",
            exam_score_text=exam or "",
            exam_score=Decimal(exam) if exam is not None else None,
            resit_score_text=resit or "",
            resit_score=Decimal(resit) if resit is not None else None,
            **extra,
        )

    def _fact(self, **kwargs):
        kwargs.setdefault("source_pk", self._next_pk() if hasattr(self, "_source_pk") else 1)
        if kwargs.get("enrollment") is not None and "source_enrollment_ref" not in kwargs:
            kwargs["source_enrollment_ref"] = f"journal-1:student-{getattr(kwargs['enrollment'], '_amlg_n', 0)}"
        return super()._fact(**kwargs)

    def _run(self, *args):
        out = StringIO()
        call_command(COMMAND, "--org", self.org.slug, *args, stdout=out)
        return _parse(out.getvalue())

    def _live_scores(self):
        with bypass_rls():
            return dict(FinalGrade.objects.order_by("enrollment_id").values_list("enrollment_id", "exam_score"))

    def _reviews(self, fact):
        with bypass_rls():
            return list(LegacyGradeReview.objects.filter(fact=fact).order_by("created_at", "id"))


class PreviewTests(AutoConfirmSetup):
    def test_preview_classifies_and_writes_nothing(self):
        audit_before = AuditLog.objects.count()
        live_before = self._live_scores()

        rows = self._run()

        head = rows[0]
        self.assertEqual(head["mode"], "dry_run")
        self.assertEqual(head["queue"], "6")
        for klass in ("official", "own", "other", "differs", "no_live", "unlinked"):
            self.assertEqual(head[klass], "1", klass)
        eligible = next(row for row in rows if row.get("kind") == "eligible")
        self.assertEqual(
            (eligible["total"], eligible["official"], eligible["own"], eligible["other"]), ("3", "1", "1", "1")
        )
        samples = {row["sample"]: row["klass"] for row in rows if "sample" in row}
        self.assertEqual(
            samples,
            {
                f"journals_dates_points:{self.f_official.source_pk}": "official",
                f"journals_dates_points:{self.f_own.source_pk}": "own",
                f"journals_dates_points:{self.f_other.source_pk}": "other",
            },
        )
        categories = {row["category"]: row for row in rows if "category" in row}
        self.assertEqual(categories[review_read.CATEGORY_LIVE_MISMATCH]["eligible"], "3")
        self.assertEqual(categories[LegacyGradeMappingStatus.CONFLICT.value]["own"], "1")

        with bypass_rls():
            self.assertEqual(LegacyGradeReview.objects.count(), 0)
        self.assertEqual(AuditLog.objects.count(), audit_before)
        self.assertEqual(self._live_scores(), live_before)

    def test_rounding_difference_is_not_a_match(self):
        row = {
            "enrollment_id": 1,
            "source_table": "t",
            "source_pk": 1,
            "exam_score": Decimal("17.4"),
            "resit_score": None,
        }
        self.assertEqual(auto.classify(row, Decimal("17"), [row]).klass, "rounding")
        self.assertEqual(auto.classify(row, Decimal("17.395"), [row]).klass, auto.CLASS_OWN)
        self.assertEqual(auto.classify(row, None, [row]).klass, "no_live")
        empty = dict(row, exam_score=None)
        self.assertEqual(auto.classify(empty, Decimal("17"), [empty]).klass, "no_evidence")


class ApplyTests(AutoConfirmSetup):
    def test_apply_confirms_exactly_the_matching_rows(self):
        expected_codes = {
            fact.pk: review_read.encode_category_codes(
                review_read.matched_category_codes(organization=self.org, fact_id=fact.pk)
            )
            for fact in (self.f_official, self.f_own, self.f_other)
        }
        live_before = self._live_scores()
        audit_before = AuditLog.objects.count()

        rows = self._run("--apply", "--chunk-size", "2")

        done = next(row for row in rows if row.get("mode") == "apply_done")
        self.assertEqual((done["written"], done["official"], done["own"], done["other"]), ("3", "1", "1", "1"))
        batch = done["batch"]
        self.assertRegex(batch, auto.BATCH_RE.pattern)

        for fact, needle in (
            (self.f_official, "rəsmi yekun balı ilə eynidir"),
            (self.f_own, "öz təkrar imtahan balı ilə eynidir"),
            (self.f_other, "başqa köhnə təkrar imtahan balı ilə eynidir"),
        ):
            (review,) = self._reviews(fact)
            self.assertEqual(review.decision, LegacyGradeReviewDecision.VERIFIED)
            self.assertEqual(review.reason_code, auto.REASON_AUTO_MATCHED)
            self.assertEqual(review.reviewed_by_id, self.owner.pk)
            self.assertEqual(review.reviewed_by_name, self.owner.get_username())
            self.assertEqual(review.category_codes, expected_codes[fact.pk])
            self.assertIn(needle, review.note)
            self.assertIn(batch, review.note)
            self.assertIn("sahibin qərarı", review.note)
            self.assertEqual(len(review.evidence_digest), 64)
        self.assertIn("indiki imtahan balı 17 ", self._reviews(self.f_official)[0].note)

        for fact in (self.f_differs, self.f_no_live, self.f_unlinked):
            self.assertEqual(self._reviews(fact), [], fact.source_pk)
        self.assertEqual(self._live_scores(), live_before)
        self.assertEqual(AuditLog.objects.count(), audit_before + 1)
        self.assertTrue(
            AuditLog.objects.filter(resource_id=batch, resource_type="registrar.legacy_grade_review").exists()
        )

    def test_already_reviewed_rows_are_skipped_and_rerun_is_idempotent(self):
        with bypass_rls():
            review_write.record_decision(
                organization=self.org,
                fact_id=str(self.f_official.pk),
                action="dispute",
                note="Kağız lazımdır.",
                actor=self.admin,
            )
        rows = self._run()
        already = next(row for row in rows if row.get("kind") == "already_reviewed")
        self.assertEqual((already["total"], already["official"]), ("1", "1"))

        rows = self._run("--apply")
        done = next(row for row in rows if row.get("mode") == "apply_done")
        self.assertEqual(done["written"], "2")
        self.assertEqual(len(self._reviews(self.f_official)), 1)  # ikinci qərar YOXDUR

        rows = self._run("--apply")
        done = next(row for row in rows if row.get("mode") == "apply_done")
        self.assertEqual(done["written"], "0")
        with bypass_rls():
            self.assertEqual(LegacyGradeReview.objects.count(), 3)

    def test_confirmed_rows_count_as_done_on_the_page(self):
        before = review_read.progress(organization=self.org)
        self.assertEqual(before["reviewed"], 0)

        self._run("--apply")

        after = review_read.progress(organization=self.org)
        self.assertEqual(after["total"], before["total"])
        self.assertEqual(after["reviewed"], 3)
        verified = set(
            review_read.review_queue(
                organization=self.org, filters={"status": review_read.STATUS_VERIFIED}
            ).values_list("pk", flat=True)
        )
        self.assertEqual(verified, {self.f_official.pk, self.f_own.pk, self.f_other.pk})
        pending = set(
            review_read.review_queue(organization=self.org, filters={"status": review_read.STATUS_PENDING}).values_list(
                "pk", flat=True
            )
        )
        self.assertEqual(pending, {self.f_differs.pk, self.f_no_live.pk, self.f_unlinked.pk})
        self.assertEqual(
            review_read.review_queue(organization=self.org, filters={"status": review_read.STATUS_CORRECTED}).count(), 0
        )
        prepared = rows_read.prepared_page_queryset(
            review_read.review_queue(organization=self.org, filters={"status": review_read.STATUS_VERIFIED}), self.org
        )
        statuses = {row["review"]["status"] for row in rows_read.serialize_page(list(prepared), self.org)}
        self.assertEqual(statuses, {review_read.STATUS_VERIFIED})
        # Sticky kateqoriya: canlı-uyğunsuzluq sətri hələ də öz çipində sayılır.
        chips = {row["code"]: row for row in review_read.category_counts(organization=self.org)}
        self.assertEqual(chips[review_read.CATEGORY_LIVE_MISMATCH]["reviewed"], 3)
        # Transkript nişanı: təsdiqdən sonra «yoxlanmalıdır» yoxdur.
        marks = legacy_grade_read.legacy_grade_facts_for_enrollments(
            organization=self.org, enrollment_ids=[self.e_official.pk]
        )[self.e_official.pk]
        queued = next(m for m in marks if m["source_pk"] == self.f_official.source_pk)
        self.assertFalse(queued["review_required"])


class UndoTests(AutoConfirmSetup):
    def test_undo_withdraws_the_batch_append_only(self):
        rows = self._run("--apply")
        batch = next(row for row in rows if row.get("mode") == "apply_done")["batch"]
        # İmtahan Mərkəzi sonradan bir sətrə özü baxıb — geri alma ona TOXUNMAMALIDIR.
        with bypass_rls():
            review_write.record_decision(
                organization=self.org,
                fact_id=str(self.f_other.pk),
                action="verify",
                note="Kağızla yoxlandı.",
                actor=self.admin,
            )

        preview = self._run("--undo")[0]
        self.assertEqual(
            (preview["mode"], preview["batch"], preview["to_withdraw"], preview["superseded"]),
            ("undo_dry_run", batch, "2", "1"),
        )
        with bypass_rls():
            self.assertEqual(LegacyGradeReview.objects.count(), 4)

        audit_before = AuditLog.objects.count()
        done = next(row for row in self._run("--undo", batch, "--apply") if row.get("mode") == "undo_done")
        self.assertEqual(done["withdrawn"], "2")
        self.assertEqual(AuditLog.objects.count(), audit_before + 1)

        for fact in (self.f_official, self.f_own):
            auto_review, withdrawal = self._reviews(fact)  # köhnə qərar SİLİNMİR
            self.assertEqual(auto_review.reason_code, auto.REASON_AUTO_MATCHED)
            self.assertEqual(withdrawal.reason_code, auto.REASON_AUTO_WITHDRAWN)
            self.assertNotEqual(withdrawal.decision, LegacyGradeReviewDecision.VERIFIED)
            self.assertEqual(withdrawal.category_codes, auto_review.category_codes)
            self.assertIn(batch, withdrawal.note)
        self.assertEqual(self._reviews(self.f_other)[-1].reason_code, review_write.REASON_VERIFIED)

        withdrawn = set(auto.withdrawn_fact_ids(self.org).values_list("fact_id", flat=True))
        self.assertEqual(withdrawn, {self.f_official.pk, self.f_own.pk})
        verified = set(
            review_read.review_queue(
                organization=self.org, filters={"status": review_read.STATUS_VERIFIED}
            ).values_list("pk", flat=True)
        )
        self.assertEqual(verified, {self.f_other.pk})
        marks = legacy_grade_read.legacy_grade_facts_for_enrollments(
            organization=self.org, enrollment_ids=[self.e_official.pk]
        )[self.e_official.pk]
        queued = next(m for m in marks if m["source_pk"] == self.f_official.source_pk)
        self.assertTrue(queued["review_required"])

        # Paket bağlıdır: «latest» artıq açıq paket tapmır; açıq id ilə təkrar — heç nə yazmır.
        with self.assertRaisesMessage(CommandError, "no_open_batch"):
            self._run("--undo")
        again = next(row for row in self._run("--undo", batch, "--apply") if row.get("mode") == "undo_done")
        self.assertEqual(again["withdrawn"], "0")
        # Geri alınmış sətir yenidən avtomatik təsdiqlənmir (artıq qərarı var).
        rerun = next(row for row in self._run("--apply") if row.get("mode") == "apply_done")
        self.assertEqual(rerun["written"], "0")

    def test_undo_rejects_a_malformed_batch(self):
        with self.assertRaisesMessage(CommandError, "batch_format_invalid"):
            self._run("--undo", "amlg-bad")
