"""Qiymətləndirilmiş imtahan nəticəsi tələbənin öz səhifəsində / jurnalında varmı — audit + bərpa (sahib 2026-11-16).

Sahib: «qiymətləndirilmiş nəticəsi olan hər tələbə üçün nəticə öz səhifəsində görünsün, yeni jurnallarında
olub-olmadığını yoxla» və «imtahan verib o fəndən jurnalı yoxdursa — başqa qrupdadırsa o fəndə alt qrupdadır».

Hər RƏSMİ cəhd (bitmiş, sınaq olmayan, hər jurnal qeydiyyatı üzrə ən son; midterm və final) canlı körpü ilə EYNİ
yoldan keçirilir (``sync_midterm_scores`` / ``sync_final_scores``-in birləşmiş forması) və nəticə sayılır:

* ``unchanged`` — bal jurnaldadır (tələbə görür); ``written`` — jurnalda YOX idi / fərqli idi → yazılır;
* ``no_enrollment`` — tələbə fənnin heç bir jurnalında deyil → SƏBƏB sayılır (``registrar.exam_result_gaps``; 2026-12-09:
  ekvivalent kart — ``equivalent_ambiguous`` / ``equivalent_unmatched`` ayrıca; ekvivalent kartın TƏK uyğun jurnalına
  körpü özü yazır və bu, ``visibility <növ>_other_card`` kimi sayılır). Bu əmr
  tələbəni jurnala YAZMIR — yerləşdirmə mövcud rəsmi addımdır: ``merge_duplicate_subjects_20261111 --only takers``
  (sahib 2026-11-11, alt qrup tələbəsi kimi sənədsiz; paket + geri qaytarma), sonra bu əmr yenidən;
* qalan statuslar (bağlı jurnal, sənədli düzəliş, gizli nəticə, yoxlanmamış, …) olduğu kimi sayılır.

Görünmə yoxlaması: yazılmış / dəyişməz balın qeydiyyatı ``dropped`` deyil (tələbə kartı görür); eyni fəndən ikinci
aktiv kart (boş qala bilər) sayılır. Kağız (İmtahan Mərkəzi) nəticəsi ``dropped`` qeydiyyatdadırsa sayılır.

Təhlükəsizlik: DEFOLT DRY-RUN (eyni kod tranzaksiyada işləyir, sonda geri qaytarılır — saylar dəqiqdir); yalnız
qeydiyyat yaradılmır / silinmir; idempotent; bildiriş GETMİR; stdout-a YALNIZ saylar + imtahan id / fənn kodu.

    manage.py audit_exam_results_20261116 --org qku --actor <superadmin>                  # DRY-RUN
    manage.py audit_exam_results_20261116 --org qku --actor <superadmin> --apply
"""

from __future__ import annotations

from collections import Counter
from datetime import timedelta

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.exams.management.commands.place_midterm_takers_20261116 import _parse_aliases
from apps.exams.models import Exam, ExamAttempt
from apps.exams.services import exam_journal_link, journal_sync, midterm_journal_sync
from apps.exams.services.access_policy import FINAL_EXAM_CATEGORY
from apps.exams.services.journal_sync import official_final_attempts
from apps.organizations.models import Organization
from apps.registrar.public import exam_journal_gaps
from apps.registrar.public import exam_journal_link as registrar_link
from apps.registrar.public import exam_journal_scope as registrar_scope
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "exam_results:"
NO_ENROLLMENT = "no_enrollment"
_REWRITE = frozenset({"written", "unchanged"})
# RİM-in təkrar jurnal paketləri (``registrar.dup_journal_midterms_2026…``) — çıxarılmanı paketə bağlamaq üçün.
_BATCH_RESOURCE_PREFIX = "registrar.dup_journal_midterms_"


class _DryRun(Exception):
    """Dry-run tranzaksiyasını geri qaytarmaq üçün."""


def _line(stdout, label, counts) -> None:
    body = " ".join(f"{key}={counts[key]}" for key in sorted(counts)) or "none=0"
    stdout.write(f"{PREFIX} {label} {body}")


class Command(BaseCommand):
    help = "Qiymətləndirilmiş imtahan nəticələri jurnalda / tələbə səhifəsində varmı: audit + bərpa (defolt dry-run)."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True, help="təşkilatın slug-ı (məs. qku)")
        parser.add_argument("--actor", required=True, help="aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="həqiqətən yaz (defolt: dry-run)")
        parser.add_argument("--detail", action="store_true", help="jurnalsız hallar: fənn kodu + qrup adı (şəxssiz)")
        parser.add_argument(
            "--alias",
            default="",
            help="sahibin «eyni fənn» cütləri QKU-A=QKU-B[,…] (2026-12-10): bal YALNIZ mövcud jurnal xanasına yazılır",
        )

    def handle(self, *args, **options):
        apply = bool(options["apply"])
        self.counts = {"midterm": Counter(), "final": Counter()}
        self.gaps = {"midterm": Counter(), "final": Counter()}
        self.visibility: Counter = Counter()
        self.paper: Counter = Counter()
        self.cleanup: Counter = Counter()
        self.gap_rows: Counter = Counter()
        self.details: Counter = Counter()
        self.detail = bool(options.get("detail"))
        self._card_hints: dict = {}
        self.relinked = 0
        self.alias_counts = None
        try:
            with rls_worker_atomic(), bypass_rls():
                organization = Organization.objects.filter(slug=str(options["org"]).strip()).first()
                if organization is None:
                    raise CommandError("organization_not_found")
                actor = get_user_model().objects.filter(username=options["actor"], is_active=True).first()
                if actor is None or not actor.is_superuser:
                    raise CommandError("actor_must_be_active_superuser")
                period = registrar_link.current_period(organization)
                if period is None:
                    raise CommandError("current_period_missing")
                aliases = _parse_aliases(options.get("alias") or "")
                try:
                    with transaction.atomic():
                        if aliases:
                            try:
                                self.alias_counts = registrar_scope.add_alias_pairs(organization, aliases)
                            except LookupError as exc:
                                raise CommandError(str(exc)) from exc
                        self._run(organization, period)
                        if not apply:
                            raise _DryRun
                except _DryRun:
                    pass
        except CommandError:
            raise
        except Exception as exc:  # prod-data-ops traceback-i gizlədir — kod görünsün
            raise CommandError(f"audit_failed_{type(exc).__name__.lower()}") from exc
        self._report(apply)

    # ── addımlar ────────────────────────────────────────────────────────────────
    def _run(self, organization, period) -> None:
        exams = list(
            Exam.objects.filter(
                organization=organization,
                is_deleted=False,
                subject__isnull=False,
                exam_type_extended__in=[journal_sync.MIDTERM_EXAM_CATEGORY, FINAL_EXAM_CATEGORY],
            )
            .select_related("organization", "journal_teacher")
            .order_by("pk")
        )
        for exam in exams:
            old_ids, new_ids = exam_journal_link.refresh_links(exam)
            self.relinked += int(old_ids != new_ids)
        attempts = ExamAttempt.objects.filter(exam__organization=organization)
        self.before_finals = self._final_scores(organization)
        pending = []
        for attempt in midterm_journal_sync.official_attempts(attempts):
            status, row = self._sync("midterm", attempt)
            self._count("midterm", attempt, status, row, pending)
        for attempt in official_final_attempts(attempts):
            status, row = self._sync("final", attempt)
            self._count("final", attempt, status, row, pending)
        for exam in exams:
            self.cleanup.update(exam_journal_link.clear_stale(exam))
        self._gaps(organization, period, pending)
        self._paper(organization, period)

    def _sync(self, kind, attempt):
        with transaction.atomic():
            if kind == "midterm":
                return midterm_journal_sync.sync_midterm_attempt(attempt, notify=False)
            status, row = journal_sync.sync_final_attempt(attempt)
        if status == "written" and row is not None and hasattr(row, "exam_score"):
            if self.before_finals.get(row.enrollment_id, object()) == row.exam_score:
                status = "unchanged"
        return status, row

    def _final_scores(self, organization) -> dict:
        FinalGrade = django_apps.get_model("registrar", "FinalGrade")
        return dict(
            FinalGrade.objects.filter(organization=organization, exam_score__isnull=False).values_list(
                "enrollment_id", "exam_score"
            )
        )

    def _count(self, kind, attempt, status, row, pending) -> None:
        self.counts[kind][status] += 1
        if status == NO_ENROLLMENT:
            pending.append((kind, attempt))
        elif status in _REWRITE and row is not None:
            self._visible(kind, row, attempt)

    def _visible(self, kind, row, attempt=None) -> None:
        enrollment = getattr(row, "enrollment", None)
        if enrollment is None:
            return
        exam_subject = getattr(getattr(attempt, "exam", None), "subject_id", None)
        if exam_subject is not None and enrollment.offering.subject_id != exam_subject:
            # Bal imtahanın fənnindən FƏRQLİ kartın jurnalındadır (əkiz / sahibin cütü / ekvivalent kart, 2026-12-09).
            self.visibility[f"{kind}_other_card"] += 1
            if self.detail:
                self._card_detail(kind, attempt, enrollment)
        Enrollment = django_apps.get_model("registrar", "Enrollment")
        if enrollment.status == Enrollment.Status.DROPPED:
            self.visibility[f"{kind}_on_dropped"] += 1
            return
        self.visibility[f"{kind}_visible"] += 1
        offering = enrollment.offering
        twin_cards = (
            Enrollment.objects.filter(
                student_id=enrollment.student_id,
                offering__period_id=offering.period_id,
                offering__subject_id=offering.subject_id,
            )
            .exclude(pk=enrollment.pk)
            .exclude(status=Enrollment.Status.DROPPED)
        )
        if twin_cards.exists():
            self.visibility[f"{kind}_second_card"] += 1
            if self.detail:
                self._second_card_detail(kind, attempt, enrollment, twin_cards)

    def _card_detail(self, kind, attempt, enrollment) -> None:
        """Bal imtahanın fənnindən fərqli kartdadır — imtahan + iki fənn kodu + qrup (şəxssiz, 2026-12-11)."""
        exam = attempt.exam
        exam_code = getattr(exam.subject, "code", "") or "-"
        offering = enrollment.offering
        key = (
            exam.pk,
            f"{kind}_other_card",
            getattr(offering.subject, "code", "") or "-",
            getattr(offering.group, "name", "") or "-",
            self._card_hint(exam, offering, exam_code),
        )
        self.details[key] += 1

    def _card_hint(self, exam, offering, exam_code) -> str:
        """Fənn ADLARI (şəxs yox) + qrupda imtahan fənninin öz jurnalı varmı (2026-12-11, «dəqiq fənn»)."""
        hint = self._card_hints.get((exam.pk, offering.pk))
        if hint is None:
            Offering = django_apps.get_model("registrar", "CourseOffering")
            own = Offering.objects.filter(
                period_id=offering.period_id, group_id=offering.group_id, subject_id=exam.subject_id
            ).exists()
            hint = (
                f"exam_subject={exam_code} «{getattr(exam.subject, 'name', '')[:70]}» "
                f"journal «{getattr(offering.subject, 'name', '')[:70]}» "
                f"exam_subject_journal_in_group={int(own)}"
            )
            self._card_hints[(exam.pk, offering.pk)] = hint
        return hint

    def _second_card_detail(self, kind, attempt, enrollment, twin_cards) -> None:
        """Tələbə eyni fəndən 2 aktiv jurnaldadır — hər birində neçə qeyd var (şəxssiz, 2026-12-11)."""

        def marks(row_id) -> str:
            """``i/e sayı + q/b sayı + ballı xana + komponent`` — hansı jurnalın «əsl» olduğunu görmək üçün."""
            lesson_marks = django_apps.get_model("registrar", "LessonMark").objects.filter(enrollment_id=row_id)
            present = lesson_marks.filter(status="present").count()
            absent = lesson_marks.filter(status="absent").count()
            scored = lesson_marks.filter(score__isnull=False).count()
            components = (
                django_apps.get_model("registrar", "ComponentScore").objects.filter(enrollment_id=row_id).count()
            )
            return f"ie{present}/qb{absent}/bal{scored}/k{components}"

        others = [
            f"{getattr(row.offering.group, 'name', '-')}:{row.status}:{marks(row.pk)}"
            for row in twin_cards.select_related("offering__group")[:3]
        ]
        key = (
            attempt.exam_id,
            f"{kind}_second_card",
            getattr(enrollment.offering.subject, "code", "") or "-",
            getattr(enrollment.offering.group, "name", "") or "-",
            f"this_marks={marks(enrollment.pk)} others={','.join(others)}",
        )
        self.details[key] += 1

    def _gaps(self, organization, period, pending) -> None:
        if not pending:
            return
        student_gaps = exam_journal_gaps.student_gaps
        ctx = student_gaps.context(organization, period)
        units: dict = {}
        for kind, attempt in pending:
            exam = attempt.exam
            if exam.pk not in units:
                units[exam.pk] = list(exam.allowed_units.values_list("pk", flat=True))
            gap = student_gaps.classify_student(
                ctx,
                student_id=attempt.user_id,
                subject_id=exam.subject_id,
                exam_group_ids=units[exam.pk],
                exam_id=exam.pk,
            )
            self.gaps[kind][gap.reason] += 1
            self.gap_rows[(kind, exam.pk, gap.reason)] += 1
            if self.detail:
                code, group, hint = student_gaps.describe(
                    ctx,
                    gap,
                    student_id=attempt.user_id,
                    subject_id=exam.subject_id,
                    exam_group_ids=units[exam.pk],
                    exam_id=exam.pk,
                )
                self.details[(exam.pk, gap.reason, code, group, hint)] += 1

    def _paper(self, organization, period) -> None:
        """İmtahan Mərkəzinin kağız nəticəsi tələbənin GÖRMƏDİYİ (``dropped``) qeydiyyatdadırmı."""
        Entry = django_apps.get_model("registrar", "ExamScoreEntry")
        Enrollment = django_apps.get_model("registrar", "Enrollment")
        rows = (
            Entry.objects.filter(organization=organization, enrollment__offering__period=period)
            .values_list("enrollment_id", "assessment", "enrollment__status", "enrollment__student_id")
            .distinct()
        )
        seen = set()
        for enrollment_id, assessment, status, student_id in rows:
            if (enrollment_id, assessment) in seen:
                continue
            seen.add((enrollment_id, assessment))
            self.paper[f"{assessment}_entries"] += 1
            if status != Enrollment.Status.DROPPED:
                continue
            self.paper[f"{assessment}_on_dropped"] += 1
            moved = Enrollment.objects.filter(
                student_id=student_id,
                offering__period=period,
                offering__subject_id=Enrollment.objects.filter(pk=enrollment_id).values("offering__subject_id")[:1],
            ).exclude(status=Enrollment.Status.DROPPED)
            if moved.exists():
                self.paper[f"{assessment}_on_dropped_other_card"] += 1
            elif self.detail:
                self._paper_detail(organization, enrollment_id, assessment, student_id)

    def _paper_detail(self, organization, enrollment_id, assessment, student_id) -> None:
        """Kağız nəticə görünməyən (``dropped``, başqa kart yox) sətrin ŞƏXSSİZ izahı (2026-12-11)."""
        Enrollment = django_apps.get_model("registrar", "Enrollment")
        Record = django_apps.get_model("registrar", "StudentAcademicRecord")
        Removal = django_apps.get_model("registrar", "JournalRemoval")
        row = (
            Enrollment.objects.filter(pk=enrollment_id)
            .values(
                "offering__subject__code",
                "offering__subject__name",
                "offering__group__name",
                "offering__group_id",
                "superseded_by_id",
            )
            .first()
        )
        if row is None:
            return
        record = (
            Record.objects.filter(organization=organization, student_id=student_id, is_active=True)
            .order_by("-created_at")
            .values("status", "group_id")
            .first()
        )
        removal = (
            Removal.objects.filter(enrollment_id=enrollment_id)
            .order_by("-created_at")
            .values("action", "reason", "created_at", "actor_id")
            .first()
        )
        entered = (
            django_apps.get_model("registrar", "ExamScoreEntry")
            .objects.filter(enrollment_id=enrollment_id, assessment=assessment)
            .order_by("-created_at")
            .values_list("created_at", flat=True)
            .first()
        )
        # Çıxarılma bal yazılandan SONRA olubsa — «səhvən əlavə» qərarı nəticəni görmədən verilib.
        order = "-"
        if removal and entered:
            order = "removed_after_score" if removal["created_at"] > entered else "removed_before_score"
        hint = (
            f"record={(record or {}).get('status') or 'none'} "
            f"own_group={int(bool(record) and record['group_id'] == row['offering__group_id'])} "
            f"superseded={int(bool(row['superseded_by_id']))} "
            f"removal={(removal or {}).get('action') or '-'}:{(removal or {}).get('reason') or '-'} {order}"
        )
        hint = f"«{(row['offering__subject__name'] or '')[:70]}» {hint}"
        hint = f"{hint} {self._removal_who(organization, removal, entered)}"
        key = (
            0,
            f"paper_{assessment}_on_dropped",
            row["offering__subject__code"] or "-",
            row["offering__group__name"] or "-",
            hint,
        )
        self.details[key] += 1

    def _removal_batch(self, organization, removal) -> str:
        """Çıxarılma RİM paketi ilə (``dupmid-…``) edilibsə — paketin id-si, yoxsa boş sətir.

        Sahib 2026-12-11: «rektor çıxarıbsa bunu çıxart, öz əməlində qalsın» — paket işini şəxsə/rola
        yox, əməliyyatın özünə bağla. Paket eyni tranzaksiyada ``batch``-lı audit sətri yazır.
        """
        window = timedelta(minutes=10)
        created = removal["created_at"]
        row = (
            django_apps.get_model("audit", "AuditLog")
            .objects.filter(
                organization=organization,
                resource_type__startswith=_BATCH_RESOURCE_PREFIX,
                new_values__has_key="batch",
                created_at__gte=created - window,
                created_at__lte=created + window,
            )
            .filter(**({"user_id": removal["actor_id"]} if removal.get("actor_id") else {"user__isnull": True}))
            .exclude(resource_type__endswith=".undo")
            .order_by("created_at")
            .values_list("new_values", flat=True)
            .first()
        )
        return str((row or {}).get("batch") or "")[:40]

    def _removal_who(self, organization, removal, entered) -> str:
        """Sahib 2026-12-11: «kim etdiyini görə bilək» — çıxaranın id-si, rolu/bölməsi, tarixlər (AD YOX)."""
        if not removal:
            return "by=- at=-"
        at = removal["created_at"].date().isoformat()
        score_at = entered.date().isoformat() if entered else "-"
        batch = self._removal_batch(organization, removal)
        if batch:
            return f"by=batch:{batch} at={at} score_at={score_at}"
        actor_id = removal.get("actor_id")
        where = "-"
        if actor_id:
            membership = (
                django_apps.get_model("organizations", "Membership")
                .objects.filter(organization=organization, user_id=actor_id, is_active=True)
                .order_by("-is_primary", "-created_at")
                .values("role__name", "scope_unit__name")
                .first()
            )
            if membership:
                where = f"{membership['role__name'] or '-'}@{(membership['scope_unit__name'] or '-')[:50]}"
        return f"by=uid:{actor_id or '-'} role=«{where}» at={at} score_at={score_at}"

    def _report(self, apply) -> None:
        self.stdout.write(f"{PREFIX} mode {'apply' if apply else 'dry_run'}=1")
        if self.alias_counts is not None:
            self.stdout.write(f"{PREFIX} aliases pairs={self.alias_counts[0]} added={self.alias_counts[1]}")
        for kind in ("midterm", "final"):
            _line(self.stdout, f"{kind}_status", self.counts[kind])
            _line(self.stdout, f"{kind}_no_enrollment_reason", self.gaps[kind])
        _line(self.stdout, "visibility", self.visibility)
        _line(self.stdout, "paper", self.paper)
        _line(self.stdout, "stale_cells", self.cleanup)
        self.stdout.write(f"{PREFIX} links relinked={self.relinked}")
        for (kind, exam_id, reason), count in sorted(self.gap_rows.items(), key=lambda item: (-item[1], item[0])):
            self.stdout.write(f"{PREFIX} gap kind={kind} exam={exam_id} reason={reason} n={count}")
        for (exam_id, reason, code, group, hint), count in sorted(self.details.items(), key=lambda item: item[0]):
            line = f"{PREFIX} detail exam={exam_id} reason={reason} subject={code} group={group} n={count} | {hint}"
            self.stdout.write(line[:400])
