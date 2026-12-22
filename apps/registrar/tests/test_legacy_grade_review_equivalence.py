"""Sürətli növbə yolu KÖHNƏ yolla EYNİ nəticəni verir (perf 2026-12-22).

Köhnə yol: dil/Level fənni hər fakt sətrində ``subject.name ~* …`` regex-i ilə
tanınırdı, növbə ``review_queue`` + ``order_by_severity`` ilə sıralanırdı, sayğaclar
ayrıca aqreqat idi. Yeni yol: regex fənn cədvəlində bir dəfə (``name IN (…)``),
növbə + sayğaclar BİR oxumada (``queue_snapshot``), səhifə sonra yüklənir.

Bu dəst qarışıq dataset üzərində (bilinən/naməlum mənbə × Level işarəsi × bal
nümunəsi × fənn adı × qiymətləndirmə sxemi × bağlı/bağlanmamış × canlı bal) hər
kateqoriyanın sətirlərini, tam növbənin SIRASINI və sayğacları köhnə regex
predikatı ilə hesablanmış istinadla müqayisə edir.

Yeganə QƏSDƏN fərq: köhnə yolda növbə bütün (və ya bir neçə) kateqoriyanın şərtini
BİR ``OR`` süzgəcində birləşdirirdi və ORM-in join-promotion-u həmin birləşmədə
üç-qiymətli məntiqi dəyişirdi: «Tarixi bal şkalası» çipinin ÖZÜNÜN saydığı bəzi
sətirlər (bağlanmamış və ya qiymətləndirmə sxemi olmayan açılışda) tam siyahıda
görünmürdü — çip «389» deyir, siyahı 209 az göstərirdi. Yeni yol hər kateqoriyanı
ayrıca qiymətləndirir: siyahı tam olaraq çiplərin birləşməsidir, hər çip isə köhnə
çiplə eynidir. Test bunu da kilidləyir.
"""

from decimal import Decimal
from itertools import product
from unittest import mock

from django.db import connection
from django.db.models import Q
from django.test.utils import CaptureQueriesContext

from apps.accounts.views.legacy_review.api import queue_payload
from apps.registrar import gradebook
from apps.registrar import legacy_grade_review as review_read
from apps.registrar import legacy_grade_review_counts as counts_read
from apps.registrar import legacy_grade_review_page as page
from apps.registrar import legacy_grade_review_rows as rows_read
from apps.registrar import legacy_grade_review_rules as rules
from apps.registrar.models import (
    CourseOffering,
    Enrollment,
    FinalGrade,
    LegacyGradeEvidenceKind,
    LegacyGradeFact,
    LegacyGradeMappingStatus,
    Subject,
)
from core.rls import bypass_rls

from .test_legacy_grade_review import _DIGEST, _ROW_HASH, _SNAPSHOT, _ReviewSetup


def _legacy_language_scale():
    """Köhnə predikat — hər fakt sətrində regex (istinad üçün saxlanılır)."""
    return Q(legacy_level__gt=0) | Q(enrollment__offering__subject__name__iregex=rules.LANGUAGE_SUBJECT_RE)


_KEYS = ("faculty", "kafedra", "specialty", "group", "subject", "teacher", "period", "year", "severity", "status", "q")


def _filters(**over):
    filters = dict.fromkeys(_KEYS, "")
    filters["categories"] = []
    filters.update(over)
    return filters


#: (source_system, source_table, evidence_kind)
_SOURCES = (
    ("myedu_mariadb", "yekun", LegacyGradeEvidenceKind.SUMMARY),
    ("myedu_mariadb", "journals_dates_points", LegacyGradeEvidenceKind.EXAM),
    ("myedu_mariadb", "journals_dates_points_archive", LegacyGradeEvidenceKind.RESIT),
    ("myedu_mariadb", "imthngrscxsblr", LegacyGradeEvidenceKind.EXAM_ENTRY_EXIT),
    ("myedudb", "yekun", LegacyGradeEvidenceKind.SUMMARY),
)
_LEVELS = (None, -1, 0, 1)
#: Bal nümunələri: normal (canlı ilə eyni / fərqli), 50-dən yuxarı, 100-dən yuxarı, mənfi.
_SCORES = (
    {"entry_score": Decimal("20"), "exam_score": Decimal("30"), "final_score": Decimal("50")},
    {"entry_score": Decimal("20"), "exam_score": Decimal("25"), "final_score": Decimal("45")},
    {"exam_score": Decimal("70")},
    {"resit_score": Decimal("60"), "entry_score": Decimal("55")},
    {"final_score": Decimal("117")},
    {"entry_score": Decimal("-1")},
    {},
)
_SUBJECT_NAMES = ("Proqramlaşdırma", "Xarici dil-1(elementary)", "Akademik kommunikasiya", "")
_SCHEMES = (50, 30, None)


class _MixedDataset(_ReviewSetup):
    def setUp(self):
        super().setUp()
        self.pk_seq = 0
        with bypass_rls():
            self._build()

    def _offerings(self):
        offerings = []
        for index, (name, scheme_max) in enumerate(product(_SUBJECT_NAMES, _SCHEMES)):
            subject = Subject.objects.create(organization=self.org, code=f"EQ{index:02d}", name=name)
            offering = CourseOffering.objects.create(
                organization=self.org, subject=subject, period=self.period, group=self.group
            )
            if scheme_max is not None:
                scheme = gradebook.ensure_assessment_scheme(offering=offering)
                scheme.entry_score_max = scheme_max
                scheme.save(update_fields=["entry_score_max"])
            offerings.append(offering)
        return offerings

    def _facts_for(self, *, enrollment, status):
        facts = []
        for (system, table, kind), level, scores in product(_SOURCES, _LEVELS, _SCORES):
            self.pk_seq += 1
            facts.append(
                LegacyGradeFact(
                    organization=self.org,
                    enrollment=enrollment,
                    source_system=system,
                    source_table=table,
                    source_pk=self.pk_seq,
                    source_snapshot_sha256=_SNAPSHOT,
                    source_row_hash=_ROW_HASH,
                    materialization_digest=_DIGEST,
                    transform_version="legacy-grade-v1",
                    evidence_kind=kind,
                    mapping_status=status,
                    mapping_issue_code=(
                        "" if status == LegacyGradeMappingStatus.LINKED else f"legacy_grade_fact_{status}"
                    ),
                    source_student_ref=f"s{self.pk_seq % 7}",
                    source_journal_ref="j",
                    source_enrollment_ref=f"j:{self.pk_seq}" if enrollment else "",
                    legacy_level=level,
                    **{f"{key}_text": str(value) for key, value in scores.items()},
                    **scores,
                )
            )
        return facts

    def _build(self):
        facts = []
        for index, offering in enumerate(self._offerings()):
            enrollment = Enrollment.objects.create(organization=self.org, student=self.student, offering=offering)
            if index % 3 != 2:  # bəzi qeydiyyatların canlı balı yoxdur
                FinalGrade.objects.create(organization=self.org, enrollment=enrollment, exam_score=Decimal("30"))
            status = LegacyGradeMappingStatus.CONFLICT if index % 4 == 1 else LegacyGradeMappingStatus.LINKED
            facts += self._facts_for(enrollment=enrollment, status=status)
        for status in (
            LegacyGradeMappingStatus.UNRESOLVED,
            LegacyGradeMappingStatus.GROUP_MISMATCH,
            LegacyGradeMappingStatus.DISCARDED_SOURCE,
        ):
            facts += self._facts_for(enrollment=None, status=status)
        LegacyGradeFact.objects.bulk_create(facts)
        # Bir neçə qərar: baxılmış sayğacı və status süzgəci də müqayisəyə düşsün.
        queue = list(review_read.review_queue(organization=self.org).order_by("source_pk")[:40:7])
        from apps.registrar import legacy_grade_review_actions as review_write

        for number, fact in enumerate(queue):
            review_write.record_decision(
                organization=self.org,
                fact_id=str(fact.pk),
                action="verify" if number % 2 == 0 else "dispute",
                note="Kağız jurnalla tutuşduruldu.",
                actor=self.admin,
            )

    # ── İstinad (köhnə yol) ──────────────────────────────────────────────

    def _legacy_ids(self, filters):
        with mock.patch.object(rules, "_language_scale", _legacy_language_scale):
            queryset = review_read.review_queue(
                organization=self.org, categories=filters["categories"], filters=filters
            )
            return list(rows_read.order_by_severity(queryset, self.org).values_list("pk", flat=True))

    def _expected_ids(self, filters):
        """İstinad növbəsi: köhnə predikatla hesablanmış çiplərin birləşməsi, köhnə sıra qaydası ilə.

        Sıra = ``order_by_severity``-nin tərifi: ən ağır uyğun şiddət, sonra
        ``source_table``, ``source_pk`` (mətn sırası bazanın özündən).
        """
        base = {key: value for key, value in filters.items() if key not in ("categories", "severity", "status")}
        base["categories"] = []
        specs = review_read.category_specs(self.org)
        members = {spec.code: self._legacy_category(spec.code, base)[0] for spec in specs}
        chosen = [code for code in filters["categories"] if code in members] or list(members)
        rows = set().union(*(members[code] for code in chosen))
        if filters.get("severity") in review_read.SEVERITY_ORDER:
            rows &= set().union(*(members[s.code] for s in specs if s.severity == filters["severity"]))
        status = review_read.status_condition(filters.get("status", ""), self.org)
        if status is not None:
            rows &= set(LegacyGradeFact.objects.filter(status).values_list("pk", flat=True))

        def rank(pk):
            for index, severity in enumerate(review_read.SEVERITY_ORDER):
                if any(pk in members[s.code] for s in specs if s.severity == severity):
                    return index
            return len(review_read.SEVERITY_ORDER)

        ordered = LegacyGradeFact.objects.filter(pk__in=rows).order_by("source_table", "source_pk", "pk")
        return sorted(ordered.values_list("pk", flat=True), key=rank)

    def _legacy_category(self, code, filters=None):
        filters = filters or _filters()
        with mock.patch.object(rules, "_language_scale", _legacy_language_scale):
            queryset = review_read.review_queue(organization=self.org, categories=[code], filters=filters)
            total = set(queryset.values_list("pk", flat=True))
            reviewed = set(queryset.filter(review_read.reviewed_condition(self.org)).values_list("pk", flat=True))
        return total, reviewed


class EquivalenceTests(_MixedDataset):
    def test_the_dataset_exercises_every_raw_value_category(self):
        with bypass_rls():
            for code in (review_read.CATEGORY_LIVE_MISMATCH, review_read.CATEGORY_OUT_OF_RANGE):
                self.assertTrue(self._legacy_category(code)[0], code)
            # Bağlanmamış «şkala» sətirləri də var — köhnə çox-seçim xətası məhz onlardadır.
            unknown, _ = self._legacy_category(review_read.CATEGORY_SCALE_UNKNOWN)
            self.assertTrue(LegacyGradeFact.objects.filter(pk__in=unknown, enrollment__isnull=True).exists())
            self.assertTrue(LegacyGradeFact.objects.filter(pk__in=unknown, enrollment__isnull=False).exists())

    def test_every_category_selects_exactly_the_same_rows_and_counts(self):
        with bypass_rls():
            counts = counts_read.queue_counts(organization=self.org, filters=_filters())
            for row in counts["categories"]:
                total, reviewed = self._legacy_category(row["code"])
                snapshot = counts_read.queue_snapshot(organization=self.org, filters=_filters(categories=[row["code"]]))
                self.assertEqual(set(snapshot.ordered_ids), total, row["code"])
                self.assertEqual((row["total"], row["reviewed"]), (len(total), len(reviewed)), row["code"])

    def test_the_whole_queue_is_the_union_of_the_chips_in_the_old_order(self):
        with bypass_rls():
            for filters in (
                _filters(),
                _filters(severity="critical"),
                _filters(severity="watch"),
                _filters(status="pending"),
                _filters(status="verified"),
                _filters(status="disputed"),
                _filters(q="s3"),
                _filters(categories=[review_read.CATEGORY_LIVE_MISMATCH]),
            ):
                snapshot = counts_read.queue_snapshot(organization=self.org, filters=filters)
                self.assertEqual(snapshot.ordered_ids, self._expected_ids(filters), filters)

    def test_old_single_query_list_differs_only_by_rows_its_own_chip_counted(self):
        """Köhnə tam siyahı ⊆ yeni; artıq sətirlər yalnız köhnə «şkala» çipinin özünün saydığı sətirlərdir."""
        with bypass_rls():
            legacy = self._legacy_ids(_filters())
            new = counts_read.queue_snapshot(organization=self.org, filters=_filters()).ordered_ids
            chip, _ = self._legacy_category(review_read.CATEGORY_SCALE_UNKNOWN)
        self.assertEqual([pk for pk in new if pk in set(legacy)], legacy, "köhnə sətirlər eyni sırada qalır")
        self.assertTrue(set(new) - set(legacy) <= chip)

    def test_progress_matches_the_old_queue_size(self):
        with bypass_rls():
            for filters in (_filters(), _filters(severity="critical"), _filters(q="s3")):
                progress = counts_read.queue_counts(organization=self.org, filters=filters)["progress"]
                expected = self._expected_ids(filters)
                reviewed = LegacyGradeFact.objects.filter(pk__in=expected).filter(
                    review_read.reviewed_condition(self.org)
                )
                self.assertEqual((progress["total"], progress["reviewed"]), (len(expected), reviewed.count()), filters)

    def test_several_categories_are_exactly_the_union_of_their_chips(self):
        """Köhnə çox-seçim xətası düzəldilib: seçim = ayrı-ayrı çiplərin birləşməsi."""
        codes = [review_read.CATEGORY_OUT_OF_RANGE, review_read.CATEGORY_SCALE_UNKNOWN]
        with bypass_rls():
            union = set().union(*(self._legacy_category(code)[0] for code in codes))
            snapshot = counts_read.queue_snapshot(organization=self.org, filters=_filters(categories=codes))
        self.assertEqual(set(snapshot.ordered_ids), union)
        self.assertEqual(snapshot.counts["progress"]["total"], len(union))

    def test_the_language_subjects_are_matched_on_the_subject_table_not_per_row(self):
        sql = str(review_read.review_queue(organization=self.org).query)
        self.assertNotIn('"registrar_subject"."name"::text ~*', sql)
        self.assertIn('U0."name"::text ~*', sql)


class PageViewTests(_MixedDataset):
    """Əsas siyahı / «Arayış üçün» və gizlədilən «Silinmiş köhnə jurnal» (sahib 2026-12-22)."""

    def _payload(self, view, **over):
        return queue_payload(
            organization=self.org, user=None, filters=_filters(view=view, **over), page_size=100, can_review=True
        )

    def test_main_view_is_the_linked_part_of_the_old_queue_in_the_same_order(self):
        with bypass_rls():
            legacy = self._expected_ids(_filters())
            linked = set(LegacyGradeFact.objects.filter(enrollment__isnull=False).values_list("pk", flat=True))
            expected = [pk for pk in legacy if pk in linked]
            snapshot = counts_read.queue_snapshot(organization=self.org, filters=_filters(view=page.VIEW_MAIN))
        self.assertTrue(expected)
        self.assertEqual(snapshot.ordered_ids, expected)

    def test_reference_view_holds_only_unlinked_rows_without_discarded_journals(self):
        with bypass_rls():
            legacy = self._expected_ids(_filters())
            visible = set(
                LegacyGradeFact.objects.filter(enrollment__isnull=True)
                .exclude(mapping_status=LegacyGradeMappingStatus.DISCARDED_SOURCE)
                .values_list("pk", flat=True)
            )
            expected = [pk for pk in legacy if pk in visible]
            snapshot = counts_read.queue_snapshot(organization=self.org, filters=_filters(view=page.VIEW_REFERENCE))
        self.assertTrue(expected)
        self.assertEqual(snapshot.ordered_ids, expected)

    def test_discarded_journals_appear_nowhere_on_the_page_but_stay_in_the_database(self):
        discarded = str(LegacyGradeMappingStatus.DISCARDED_SOURCE.value)
        with bypass_rls():
            hidden = set(
                LegacyGradeFact.objects.filter(mapping_status=discarded).values_list("pk", flat=True).iterator()
            )
            self.assertTrue(hidden, "dataset-də silinmiş jurnal sətri olmalıdır")
            for view in page.VIEWS:
                payload = self._payload(view)
                self.assertNotIn(discarded, [row["code"] for row in payload["categories"]], view)
                snapshot = counts_read.queue_snapshot(organization=self.org, filters=_filters(view=view))
                self.assertFalse(hidden & set(snapshot.ordered_ids), view)
                # Həmin kateqoriyanı əl ilə seçmək də onları göstərmir.
                chosen = counts_read.queue_snapshot(
                    organization=self.org, filters=_filters(view=view, categories=[discarded])
                )
                self.assertFalse(hidden & set(chosen.ordered_ids), view)
            self.assertEqual(LegacyGradeFact.objects.filter(mapping_status=discarded).count(), len(hidden))

    def test_counts_and_progress_are_per_view(self):
        with bypass_rls():
            main = self._payload(page.VIEW_MAIN)
            reference = self._payload(page.VIEW_REFERENCE)
        by_code = {row["code"]: row["total"] for row in main["categories"]}
        self.assertEqual(by_code[str(LegacyGradeMappingStatus.UNRESOLVED.value)], 0)
        self.assertGreater(by_code[review_read.CATEGORY_LIVE_MISMATCH], 0)
        by_code = {row["code"]: row["total"] for row in reference["categories"]}
        self.assertEqual(by_code[review_read.CATEGORY_LIVE_MISMATCH], 0)
        self.assertGreater(by_code[str(LegacyGradeMappingStatus.UNRESOLVED.value)], 0)
        for payload in (main, reference):
            self.assertEqual(payload["progress"]["total"], payload["total"])
        self.assertEqual(main["view"], page.VIEW_MAIN)
        self.assertEqual(reference["view"], page.VIEW_REFERENCE)

    def test_unknown_view_falls_back_to_the_main_list(self):
        self.assertEqual(page.normalize_view("anything"), page.VIEW_MAIN)
        self.assertEqual(page.normalize_view(""), page.VIEW_MAIN)
        self.assertEqual(page.normalize_view("reference"), page.VIEW_REFERENCE)


class QueueScreenBudgetTests(_ReviewSetup):
    """Ekran (görünüşlə) sabit sayda sorğu atır — sətir sayından asılı deyil."""

    def _seed(self, count, start):
        for index in range(count):
            self._fact(source_pk=start + index, exam_score_text="70", exam_score=Decimal("70"))

    def _queries(self):
        with CaptureQueriesContext(connection) as captured:
            payload = queue_payload(organization=self.org, user=None, filters=_filters(view="main"), can_review=True)
        return len(captured.captured_queries), payload

    def test_budget_is_constant_for_the_main_view(self):
        with bypass_rls():
            gradebook.ensure_assessment_scheme(offering=self.offering)
            self._seed(3, 1)
            small, payload = self._queries()
            self.assertEqual(payload["total"], 3)
            self._seed(30, 100)
            large, payload = self._queries()
        self.assertEqual(payload["total"], 33)
        self.assertEqual(len(payload["results"]), 25)
        self.assertEqual(small, large)
        self.assertLessEqual(large, 3, "bir oxuma + səhifə sətirləri + tarixçə")


class ReasonSentenceTests(_ReviewSetup):
    """«Niyə burada» — sətrin öz rəqəmləri ilə bir cümlə."""

    def _row(self, **kwargs):
        fact = self._fact(**kwargs)
        with bypass_rls():
            facts = rows_read.load_page([fact.pk], self.org)
            return rows_read.serialize_page(facts, self.org)[0]

    def test_live_mismatch_names_both_numbers(self):
        with bypass_rls():
            FinalGrade.objects.create(organization=self.org, enrollment=self.enrollment, exam_score=Decimal("8"))
        row = self._row(exam_score_text="17", exam_score=Decimal("17"))
        reasons = {category["code"]: category["reason"] for category in row["categories"]}
        self.assertEqual(
            reasons[review_read.CATEGORY_LIVE_MISMATCH],
            "Köhnə sistemdə imtahan balı 17, indiki sistemdə 8 — fərqlidir.",
        )
        self.assertEqual(row["live_exam_score_display"], "8")

    def test_out_of_range_names_the_value_and_the_bounds(self):
        row = self._row(final_score_text="117", final_score=Decimal("117"))
        reasons = {category["code"]: category["reason"] for category in row["categories"]}
        self.assertEqual(
            reasons[review_read.CATEGORY_OUT_OF_RANGE],
            "Köhnə sistemdə yekun bal 117 — icazə verilən 0–100 aralığından kənardır.",
        )

    def test_status_categories_get_a_plain_sentence(self):
        row = self._row(
            mapping_status=LegacyGradeMappingStatus.UNRESOLVED,
            mapping_issue_code="legacy_grade_fact_unresolved",
        )
        self.assertIn("indiki ballara təsir etmir", row["categories"][0]["reason"])


class AutoConfirmOnThePageTests(_ReviewSetup):
    """Avtomatik təsdiq səhifədə: «Avtomatik təsdiqlənib»; geri alınıbsa — yenidən «Baxılmayıb»."""

    def _review(self, fact, *, decision, reason_code, note="Sistem"):
        from apps.registrar.models import LegacyGradeReview

        return LegacyGradeReview.objects.create(
            organization=self.org,
            fact=fact,
            decision=decision,
            reason_code=reason_code,
            note=note,
            evidence_digest="0" * 64,
            reviewed_by=self.admin,
        )

    def _state(self, fact):
        facts = rows_read.load_page([fact.pk], self.org)
        return rows_read.serialize_page(facts, self.org)[0]["review"]

    def _ids(self, status):
        filters = _filters(status=status)
        return set(counts_read.queue_snapshot(organization=self.org, filters=filters).ordered_ids)

    def test_auto_confirmed_and_withdrawn_rows(self):
        from apps.registrar import legacy_grade_auto_confirm as auto
        from apps.registrar import legacy_grade_read
        from apps.registrar.models import LegacyGradeReviewDecision

        with bypass_rls():
            confirmed = self._fact(source_pk=1, final_score_text="117", final_score=Decimal("117"))
            withdrawn = self._fact(source_pk=2, final_score_text="118", final_score=Decimal("118"))
            for fact in (confirmed, withdrawn):
                self._review(
                    fact,
                    decision=LegacyGradeReviewDecision.VERIFIED,
                    reason_code=auto.REASON_AUTO_MATCHED,
                    note="Canlı bal köhnə balla eynidir.",
                )
            self._review(withdrawn, decision=LegacyGradeReviewDecision.DISPUTED, reason_code=auto.REASON_AUTO_WITHDRAWN)

            state = self._state(confirmed)
            self.assertEqual(state["status"], review_read.STATUS_VERIFIED)
            self.assertEqual(state["decision_label"], "Avtomatik təsdiqlənib")
            self.assertEqual(state["note"], "Canlı bal köhnə balla eynidir.")

            state = self._state(withdrawn)
            self.assertEqual(state["status"], review_read.STATUS_PENDING)
            self.assertEqual(state["history_count"], 2)

            self.assertEqual(self._ids("verified"), {confirmed.pk})
            self.assertEqual(self._ids("pending"), {withdrawn.pk})
            self.assertEqual(self._ids("disputed"), set())
            progress = counts_read.queue_counts(organization=self.org, filters=_filters())["progress"]
            self.assertEqual((progress["total"], progress["reviewed"]), (2, 1))

            marks = legacy_grade_read.legacy_grade_facts_for_enrollments(
                organization=self.org, enrollment_ids=[self.enrollment.pk]
            )[self.enrollment.pk]
            by_pk = {mark["source_pk"]: mark for mark in marks}
            self.assertEqual(by_pk[withdrawn.source_pk]["review_status"], "pending")
            self.assertTrue(by_pk[withdrawn.source_pk]["review_required"])
            self.assertFalse(by_pk[confirmed.source_pk]["review_required"])
