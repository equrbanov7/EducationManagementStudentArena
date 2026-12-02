"""Ləğv olunmuş təkrar jurnaldan əsl jurnala: Midterm köçürülür, tələbə təkrardan «Fəndən azad» edilir (2026-12-02).

Tapıcı: :mod:`apps.registrar.dup_journal_midterms_2026_12_02`. Bu modul cüt-cüt (``src`` → ``dst``) YAZIR:

* **Midterm** — mənbənin «Midterm» xanası (``ComponentKind.KOLLOKVIUM``, ad «Midterm») hədəfin EYNİ xanasına
  (``exam_score_midterm.midterm_component`` — İmtahan Mərkəzi ekranı ilə eyni komponent, tavan komponentin
  faktiki ``max_score``-u / səviyyə fənnində ``MIDTERM_MAX``). YALNIZ boş xanaya: dolu xana toxunulmur
  (eyni bal → ``target_same``, fərqli → ``target_conflict``); tavandan böyük → ``over_cap``. ``exam_source``
  mənbədən kopyalanır + ``copied_from`` / ``batch`` (geri qaytarma «dəyişməyib» yoxlaması üçün).
* **Mənbə izi** — mənbədə kağız midterm daxiletməsi (``ExamScoreEntry``, ``assessment=midterm``) varsa hədəfə BİR
  ``initial`` sətir (``exam_score_entry.new_entry`` — İM yazısı ilə eyni köməkçi; müəllif İM işçisi, vərəqsiz —
  vərəq mənbə açılışına aiddir). ``created_at`` mənbənin İLK təsdiq anına bərabərləşdirilir: tələbəyə görünmə
  gecikməsi (``exam_score_release``) İM-in əsl təsdiqindən sayılır, köçürmə anından yox.
* **Audit** — qiymət izi hədəf jurnalın tarixçəsində (``grade_audit``, növ ``midterm-paper``, fail-closed),
  daxiletmə jurnalı (``exam_score_entry.entry_log``) və cüt üzrə ``log_action`` (``batch`` + id-lər).
* **Təkrardan çıxarma** — RİM-in «Fəndən azad et» əməli: ``subject_exempt.exempt_student`` (qərar jurnalı +
  ``JournalRemoval`` səbəbi ``added_by_mistake``) → qeydiyyat ``dropped``, fənn tələbənin siyahısından düşür.
  Yalnız Midterm köçürülüb / lazım deyil / hədəfdə eynidirsə və mənbədə BAŞQA data (dərs xanası, yekun, K1–K3 …)
  yoxdursa; əks halda sayılır və tələbə təkrarda qalır (əl ilə baxılmalıdır).

``undo`` — həmin ``batch``-ın xanalarını (yalnız dəyişməyibsə) silir və «Fəndən azad» qərarlarını
``subject_exempt.restore_student`` ilə geri qaytarır. ``ExamScoreEntry`` append-only sübutdur — silinmir
(``undo_entries_kept``). Stdout-a YALNIZ saylar.
"""

from __future__ import annotations

import secrets
from collections import Counter
from decimal import Decimal
from types import SimpleNamespace

from django.apps import apps as django_apps
from django.core.exceptions import ValidationError
from django.utils import timezone

from core.audit import log_action, log_actions
from core.constants import AuditAction

RESOURCE = "registrar.dup_journal_midterms_20261202"
REASON = "Ləğv olunmuş təkrar jurnaldakı Midterm əsl jurnala köçürüldü, tələbə təkrar jurnaldan çıxarıldı"
UNDO_REASON = "Təkrar jurnal köçürməsinin geri qaytarılması"
EXEMPT_NOTE = "Ləğv olunmuş təkrar jurnal — tələbə əsl jurnaldadır (Midterm köçürüldü)"
ENTRY_NOTE = "Təkrar jurnaldan köçürüldü (%(batch)s)"
SOURCE_NOTE = "təkrar jurnaldan köçürmə · kağız midterm"
#: ``exam_score_entry.entry_log``-un dövr şəkilçisi üçün siyasət — köçürmə cari dövrdə ilkin daxiletmədir.
_FIRST_ENTRY_POLICY = SimpleNamespace(correction_mode=False, every_write_needs_submission=False, locked=False)
#: Mənbədə bu açarlardan BAŞQA data varsa tələbə təkrardan çıxarılmır (yalnız Midterm köçürülür).
_MOVABLE_EVIDENCE = frozenset({"components", "exam_entries"})


def _model(name: str, app: str = "registrar"):
    return django_apps.get_model(app, name)


def new_batch() -> str:
    return f"dupmid-{timezone.localtime():%Y%m%d-%H%M%S}-{secrets.token_hex(2)}"


def _source_component(source):
    from .interim_assessment import MIDTERM_COMPONENT_NAME
    from .models import ComponentKind

    rows = list(
        _model("AssessmentComponent").objects.filter(
            offering=source, kind=ComponentKind.KOLLOKVIUM, name__iexact=MIDTERM_COMPONENT_NAME
        )[:2]
    )
    return rows[0] if len(rows) == 1 else None


def _target_component(target, counts):
    from . import exam_score_midterm

    try:
        component = exam_score_midterm.midterm_component(target)
    except ValidationError:
        counts["pair_not_midterm_mode"] += 1
        return None
    return _model("AssessmentComponent").objects.select_for_update().get(pk=component.pk)


class _PairMove:
    """Bir cütün yazısı — kilid sırası İM yazısı ilə eyni: açılış → komponent → qeydiyyat → xana."""

    def __init__(self, *, organization, actor, source, target, batch, counts):
        self.organization = organization
        self.actor = actor
        self.source = source
        self.target = target
        self.batch = batch
        self.counts = counts
        self.scores, self.entries, self.decisions, self.changes = [], [], [], []
        self._component_id, self._component_name = None, ""

    def run(self) -> None:
        from .gradebook import journal_is_locked
        from .language_level_grading import MIDTERM_MAX, is_level

        CourseOffering = _model("CourseOffering")
        CourseOffering.objects.select_for_update().filter(pk__in=sorted([self.source.pk, self.target.pk])).exists()
        if journal_is_locked(self.target):
            self.counts["pair_target_locked"] += 1
            return
        component = _target_component(self.target, self.counts)
        if component is None:
            return
        self._component_id, self._component_name = component.pk, component.name
        cap = MIDTERM_MAX if is_level(self.target) else int(component.max_score)
        self._move_rows(component, Decimal(cap))
        self._audit(component)
        self.counts["pairs_done"] += 1

    def _move_rows(self, component, cap):
        from .dup_journal_midterms_2026_12_02 import candidate_targets, student_targets
        from .journal_hygiene_rows import evidence_counts

        Enrollment = _model("Enrollment")
        ComponentScore = _model("ComponentScore")
        sources = list(
            Enrollment.objects.select_for_update(of=("self",))
            .filter(offering=self.source)
            .exclude(status=Enrollment.Status.DROPPED)
            .select_related("student", "organization")
            .order_by("pk")
        )
        targets = {}
        for enrollment in (
            Enrollment.objects.select_for_update(of=("self",))
            .filter(offering=self.target, status=Enrollment.Status.ENROLLED)
            .select_related("student", "organization")
            .order_by("pk")
        ):
            targets[enrollment.student_id] = enrollment
        src_component = _source_component(self.source)
        src_scores = {}
        if src_component is not None:
            src_scores = {
                row.enrollment_id: row
                for row in ComponentScore.objects.filter(component=src_component, enrollment__in=sources)
            }
        existing = {
            row.enrollment_id: row
            for row in ComponentScore.objects.select_for_update()
            .filter(component=component, enrollment__in=list(targets.values()))
            .order_by("enrollment_id")
        }
        evidence = evidence_counts([row.pk for row in sources])
        per_student = student_targets(self.source, candidate_targets(self.source))
        for enrollment in sources:
            self.counts["students_seen"] += 1
            target = targets.get(enrollment.student_id)
            if target is None:
                self.counts["no_target_enrollment"] += 1
                continue
            if per_student.get(enrollment.student_id) != {self.target.pk}:
                self.counts["ambiguous_target"] += 1  # tələbə başqa «eyni kurs» jurnalında da var — əl ilə
                continue
            outcome = self._copy(enrollment, target, src_scores.get(enrollment.pk), existing.get(target.pk), cap)
            self.counts[outcome] += 1
            if outcome not in ("copied", "target_same", "nothing_to_copy"):
                continue
            if self._other_data(enrollment, evidence.get(str(enrollment.pk)) or {}, src_scores):
                self.counts["kept_other_data"] += 1
                continue
            if enrollment.status != Enrollment.Status.ENROLLED:
                self.counts["kept_not_enrolled"] += 1
                continue
            self._exempt(enrollment)

    @staticmethod
    def _other_data(enrollment, counts, src_scores) -> bool:
        extra = {key for key, value in counts.items() if value and key not in _MOVABLE_EVIDENCE}
        midterm = 1 if enrollment.pk in src_scores else 0
        return bool(extra) or int(counts.get("components") or 0) > midterm

    def _copy(self, enrollment, target, src_score, current, cap) -> str:
        if src_score is None:
            return "nothing_to_copy"
        if current is not None:
            return "target_same" if current.score == src_score.score else "target_conflict"
        if src_score.score is None or src_score.score > cap or src_score.score < 0:
            return "over_cap"
        from core.rls import journal_unlock

        source_meta = dict(src_score.exam_source or {}) if src_score.exam_source else {}
        if source_meta:
            source_meta.update({"copied_from": str(src_score.pk), "batch": self.batch})
        with journal_unlock():  # jurnalın vaxt trigger-i — İM yazısı ilə eyni rəsmi yol
            row = _model("ComponentScore").objects.create(
                organization_id=target.organization_id,
                component_id=self._component_id,
                enrollment=target,
                score=src_score.score,
                entered_by=src_score.entered_by,
                exam_source=source_meta or None,
            )
        self.scores.append({"id": str(row.pk), "score": str(row.score)})
        self._copy_entry(enrollment, target, src_score.score)
        from . import grade_audit

        self.changes.append(
            {
                "student": grade_audit.student_label(target),
                "item": self._component_name,
                "old": "",
                "new": grade_audit.score_repr(src_score.score),
                "source": f"dup_journal:{self.source.pk}",
                "note": SOURCE_NOTE,
            }
        )
        return "copied"

    def _copy_entry(self, enrollment, target, score):
        from . import exam_score_entry as entry_service
        from .models import ExamAssessment, ExamScoreEntry, ExamScoreEntryKind

        history = list(
            ExamScoreEntry.objects.filter(enrollment=enrollment, assessment=ExamAssessment.MIDTERM).order_by(
                "created_at", "pk"
            )
        )
        if not history:
            return
        first, last = history[0], history[-1]
        entry = entry_service.new_entry(
            enrollment=target,
            organization=target.organization,
            entry_kind=ExamScoreEntryKind.INITIAL,
            old_score=None,
            new_score=score,
            cleaned_questions=last.question_scores if last.new_score == score else None,
            reason="",
            note=ENTRY_NOTE % {"batch": self.batch},
            evidence=None,
            by_user=last.entered_by,
            author_name=last.entered_by_name,
            sheet=None,
            assessment=ExamAssessment.MIDTERM,
        )
        entry.full_clean(
            exclude=["entered_by", "sheet", "organization", "enrollment"],
            validate_unique=False,
            validate_constraints=False,
        )
        entry.save()
        # Görünmə gecikməsi İM-in əsl (ilk) təsdiqindən sayılsın — köçürmə yeni «təsdiq» deyil.
        ExamScoreEntry.objects.filter(pk=entry.pk).update(created_at=first.created_at)
        self.entries.append(entry)

    def _exempt(self, enrollment):
        from . import journal_removal, subject_exempt
        from .models import RemovalReason

        result = subject_exempt.exempt_student(
            offering=self.source,
            enrollment_id=enrollment.pk,
            actor=self.actor,
            reason=EXEMPT_NOTE,
            removal=journal_removal.clean(RemovalReason.ADDED_BY_MISTAKE, EXEMPT_NOTE),
        )
        self.decisions.append(result["decision_id"])
        self.counts["exempted"] += 1

    def _audit(self, component):
        from . import exam_score_entry as entry_service
        from . import exam_score_midterm, grade_audit

        if self.changes:
            grade_audit.log_grade_changes(
                offering=self.target,
                by_user=self.actor,
                kind=exam_score_midterm.AUDIT_KIND,
                changes=self.changes,
                fail_closed=True,
            )
        if self.entries:
            log_actions(
                entry_service.entry_log(
                    entry,
                    by_user=self.actor,
                    organization=self.organization,
                    policy=_FIRST_ENTRY_POLICY,
                    request=None,
                    cleaned_questions=entry.question_scores,
                )
                for entry in self.entries
            )
        if not (self.scores or self.decisions):
            return
        log_action(
            AuditAction.UPDATE,
            user=self.actor,
            organization=self.organization,
            reason=REASON,
            resource_type=RESOURCE,
            resource_id=f"{self.batch}:{self.source.pk}",
            resource_repr="Təkrar jurnaldan əsl jurnala (Midterm + Fəndən azad)",
            new_values={
                "batch": self.batch,
                "src": str(self.source.pk),
                "dst": str(self.target.pk),
                "component": str(component.pk),
                "scores": self.scores,
                "entries": [str(entry.pk) for entry in self.entries],
                "decisions": self.decisions,
            },
        )


def move_pair(*, organization, actor, source, target, batch, counts) -> None:
    _PairMove(organization=organization, actor=actor, source=source, target=target, batch=batch, counts=counts).run()


def run(*, organization, actor, counts: Counter, batch: str, pairs) -> str:
    """Açıq / avtomatik cütləri köçür: ``pairs`` = ``[(src_id, dst_id)]``."""
    from .dup_journal_midterms_2026_12_02 import validate_pair

    batch = batch or new_batch()
    for source_id, target_id in pairs:
        source, target, kind, error = validate_pair(organization, source_id, target_id)
        if error:
            counts[error] += 1
            continue
        counts[f"match_{kind}"] += 1
        move_pair(organization=organization, actor=actor, source=source, target=target, batch=batch, counts=counts)
    return batch


def undo(*, organization, actor, counts: Counter, batch: str) -> None:
    from core.rls import journal_unlock

    from . import grade_audit, subject_exempt

    AuditLog = _model("AuditLog", "audit")
    ComponentScore = _model("ComponentScore")
    CourseOffering = _model("CourseOffering")
    rows = list(
        AuditLog.objects.filter(organization=organization, resource_type=RESOURCE, new_values__batch=batch).order_by(
            "created_at"
        )
    )
    if not rows:
        counts["undo_batch_unknown"] += 1
        return
    for row in rows:
        values = row.new_values or {}
        source = CourseOffering.objects.filter(organization=organization, pk=values.get("src")).first()
        target = CourseOffering.objects.filter(organization=organization, pk=values.get("dst")).first()
        changes = []
        for item in values.get("scores") or []:
            score = (
                ComponentScore.objects.select_for_update(of=("self",))
                .filter(pk=item.get("id"))
                .select_related("enrollment__student", "component")
                .first()
            )
            if score is None:
                counts["undo_score_missing"] += 1
                continue
            meta = score.exam_source or {}
            if str(score.score) != str(item.get("score")) or (meta and meta.get("batch") != batch):
                counts["undo_score_changed"] += 1
                continue
            changes.append(
                {
                    "student": grade_audit.student_label(score.enrollment),
                    "item": score.component.name,
                    "old": grade_audit.score_repr(score.score),
                    "new": "",
                    "source": f"dup_journal_undo:{batch}",
                    "note": UNDO_REASON,
                }
            )
            with journal_unlock():
                score.delete()
            counts["undo_scores_removed"] += 1
        if changes and target is not None:
            grade_audit.log_grade_changes(
                offering=target, by_user=actor, kind="midterm-paper", changes=changes, fail_closed=True
            )
        counts["undo_entries_kept"] += len(values.get("entries") or [])
        for decision_id in values.get("decisions") or []:
            if source is None:
                counts["undo_source_missing"] += 1
                continue
            try:
                subject_exempt.restore_student(
                    offering=source, decision_id=decision_id, actor=actor, reason=UNDO_REASON
                )
            except subject_exempt.HygieneError as exc:
                counts[f"undo_restore_refused_{exc.code}"] += 1
                continue
            counts["undo_restored"] += 1
        log_action(
            AuditAction.UPDATE,
            user=actor,
            organization=organization,
            reason=UNDO_REASON,
            resource_type=f"{RESOURCE}.undo",
            resource_id=row.resource_id,
            resource_repr="Təkrar jurnal köçürməsi geri qaytarıldı",
            old_values={"batch": batch},
        )


__all__ = ["RESOURCE", "move_pair", "new_batch", "run", "undo"]
