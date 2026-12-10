"""Birləşdirilmiş dublikat hesabın imtahan cəhdini ƏSAS hesaba köçür (sahib 2026-12-10).

Hal: dublikat hesab əsas hesaba birləşdirilib və bloklanıb (``merge_duplicate_student``), amma tələbə midterm-i
SONRA dublikat hesabla verib (PİN girişi). Dublikatın qeydi «Akademik məzuniyyət»dədir, jurnal sətri dondurulub —
nəticə jurnala düşmür (``audit_exam_results_20261116``: ``reason=dropped``, ``group=-``).

Sahib: «birləşdir hesabları, nəticə əsas hesaba düşsün».

``--exam`` (imtahan id-ləri) + ``--pairs DUP:KEEP[,…]`` (hesab id-ləri) — YALNIZ verilən cütlər və imtahanlar.
Qapılar: dublikat hesab bloklanıb (``is_active=False``); əsas hesab aktivdir və tələbədir; əsas hesabın HƏMİN
imtahanda cəhdi yoxdur (varsa ``conflict`` — toxunulmur). Cəhd nömrəsi saxlanılır. Balı jurnala yazmaq ayrıca
addımdır — ``audit_exam_results_20261116`` (mövcud xana). DEFOLT DRY-RUN; stdout-a YALNIZ saylar.

    manage.py move_duplicate_exam_attempts_20261210 --org qku --exam 61 --pairs 11049:9323,11052:9352 [--apply]
"""

from __future__ import annotations

from collections import Counter

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.exams.models import Exam, ExamAttempt
from apps.organizations.models import Membership, Organization
from core import audit as audit_service
from core.constants import AuditAction
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "dup_attempts:"
MAX_ITEMS = 20


class _DryRun(Exception):
    pass


def _ids(raw: str) -> list:
    out = []
    for chunk in (part.strip() for part in str(raw or "").split(",")):
        if not chunk:
            continue
        if not chunk.isdigit():
            raise CommandError("exam_format")
        out.append(int(chunk))
    if not out or len(out) > MAX_ITEMS:
        raise CommandError("exam_count")
    return sorted(set(out))


def _pairs(raw: str) -> list:
    out = []
    for chunk in (part.strip() for part in str(raw or "").split(",")):
        if not chunk:
            continue
        left, sep, right = chunk.partition(":")
        if not sep or not left.isdigit() or not right.isdigit() or left == right:
            raise CommandError("pairs_format")
        out.append((int(left), int(right)))
    if not out or len(out) > MAX_ITEMS or len({dup for dup, _keep in out}) != len(out):
        raise CommandError("pairs_count")
    return out


class Command(BaseCommand):
    help = "Bloklanmış dublikat hesabın imtahan cəhdini əsas hesaba köçürür (verilən imtahanlar) — dry-run defolt."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True)
        parser.add_argument("--exam", required=True, help="imtahan id-ləri, vergüllə")
        parser.add_argument("--pairs", required=True, help="DUBLİKAT:ƏSAS hesab id cütləri, vergüllə")
        parser.add_argument("--apply", action="store_true", help="həqiqətən yaz (defolt: dry-run)")

    def handle(self, *args, **options):
        apply = bool(options["apply"])
        exam_ids = _ids(options["exam"])
        pairs = _pairs(options["pairs"])
        self.counts: Counter = Counter({"pairs": len(pairs)})
        moved: list = []
        try:
            with rls_worker_atomic(), bypass_rls():
                organization = Organization.objects.filter(slug=str(options["org"]).strip()).first()
                if organization is None:
                    raise CommandError("organization_not_found")
                exams = list(
                    Exam.objects.filter(organization=organization, pk__in=exam_ids).values_list("pk", flat=True)
                )
                if len(exams) != len(exam_ids):
                    raise CommandError("exam_not_found")
                try:
                    with transaction.atomic():
                        for duplicate_id, keep_id in pairs:
                            moved += self._pair(organization, exams, duplicate_id, keep_id)
                        if moved and apply:
                            audit_service.log_action(
                                action=AuditAction.UPDATE,
                                user=None,
                                organization=organization,
                                new_values={"attempts": moved},
                                reason="move_duplicate_exam_attempts_20261210",
                                resource_type="exams.duplicate_attempt_move",
                                resource_id="20261210",
                                resource_repr="20261210",
                            )
                        if not apply:
                            raise _DryRun
                except _DryRun:
                    pass
        except CommandError:
            raise
        except Exception as exc:  # prod-data-ops traceback-i gizlədir — kod görünsün
            raise CommandError(f"dup_attempts_failed_{type(exc).__name__.lower()}") from exc
        self.stdout.write(f"{PREFIX} mode {'apply' if apply else 'dry_run'}=1")
        self.stdout.write(
            f"{PREFIX} totals " + " ".join(f"{key}={value}" for key, value in sorted(self.counts.items()))
        )

    def _pair(self, organization, exams, duplicate_id, keep_id) -> list:
        User = get_user_model()
        duplicate = User.objects.filter(pk=duplicate_id).first()
        keep = User.objects.filter(pk=keep_id).first()
        if duplicate is None or keep is None:
            self.counts["skip_user_missing"] += 1
            return []
        if duplicate.is_active:
            self.counts["skip_duplicate_active"] += 1
            return []
        is_student = Membership.objects.filter(
            organization=organization, user=keep, role__name="student", is_active=True
        ).exists()
        if not keep.is_active or not is_student:
            self.counts["skip_keep_not_active_student"] += 1
            return []
        moved = []
        attempts = ExamAttempt.objects.filter(user=duplicate, exam_id__in=exams).select_for_update(of=("self",))
        for attempt in attempts.order_by("pk"):
            self.counts["found"] += 1
            if ExamAttempt.objects.filter(user=keep, exam_id=attempt.exam_id).exists():
                self.counts["conflict"] += 1
                continue
            ExamAttempt.objects.filter(pk=attempt.pk).update(user_id=keep.pk)
            moved.append({"attempt": attempt.pk, "from": duplicate.pk, "to": keep.pk})
            self.counts["moved"] += 1
        return moved
