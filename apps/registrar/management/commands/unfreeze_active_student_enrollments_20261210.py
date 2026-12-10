"""Akademik qeydi «Oxuyur» olan tələbənin SƏHVƏN dondurulmuş (``suspended``) jurnal sətrini qaytar (sahib 2026-12-10).

Hal: dublikat hesab əsas hesaba birləşdiriləndən sonra dublikatın qeydi «Akademik məzuniyyət»ə keçirilib; əsas
hesabın cari dövr sətirləri də «Dondurulub» qalıb. Tələbə oxuyur, midterm verib, nəticə jurnala düşmür
(``audit_exam_results_20261116``: ``reason=dropped`` / suspended). Jurnalın «Tələbəni bərpa et» pəncərəsi bu sətri
qaytarmır («qrup reyestrində Bərpa et»), reyestrdə isə qeyd onsuz da «Oxuyur»dur — bərpa yolu yoxdur.

Sahib: «o 3 tələbəni də yaz, statusu bərpa et», «birləşdir hesabları, nəticə əsas hesaba düşsün».

Qapılar (hamısı): YALNIZ ``--students`` siyahısındakı hesablar; sətir ``suspended``; açılış aktivdir və dövrü imtahan körpüsünün cari dövrüdür;
tələbənin aktiv ``enrolled`` akademik qeydi var; həmin fənn + dövr üzrə başqa ``enrolled`` sətri yoxdur. Qaytarılan
sətir üçün jurnal tarixçəsinə «bərpa» yazılır. DEFOLT DRY-RUN (bir tranzaksiyada qaçıb geri alınır); stdout-a YALNIZ
saylar (ad / FİN yoxdur). Balı yazmaq ayrıca addımdır — ``audit_exam_results_20261116`` (mövcud xana).

    manage.py unfreeze_active_student_enrollments_20261210 --org qku --actor <superadmin> --students 9323,9352 [--apply]
"""

from __future__ import annotations

from collections import Counter

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.organizations.models import Organization
from apps.registrar import exam_journal_link, journal_removal
from apps.registrar.models import AcademicStatus, Enrollment, StudentAcademicRecord
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "unfreeze:"
MAX_STUDENTS = 20
NOTE = (
    "Sahib 2026-12-10: tələbənin akademik qeydi «Oxuyur»dur — dondurma dublikat hesaba aid idi; sətir jurnala "
    "qaytarıldı (midterm nəticəsi görünsün)."
)


class _DryRun(Exception):
    pass


def _parse_students(raw: str) -> list:
    ids = []
    for chunk in (part.strip() for part in str(raw or "").split(",")):
        if not chunk:
            continue
        if not chunk.isdigit():
            raise CommandError("students_format")
        ids.append(int(chunk))
    if not ids or len(ids) > MAX_STUDENTS:
        raise CommandError("students_count")
    return sorted(set(ids))


class Command(BaseCommand):
    help = "«Oxuyur» tələbənin səhvən dondurulmuş jurnal sətrini qaytarır (yalnız verilən hesablar) — dry-run defolt."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True)
        parser.add_argument("--actor", required=True, help="aktiv superadmin istifadəçi adı")
        parser.add_argument("--students", required=True, help="hesab id-ləri, vergüllə (ən çox 20)")
        parser.add_argument("--apply", action="store_true", help="həqiqətən yaz (defolt: dry-run)")

    def handle(self, *args, **options):
        apply = bool(options["apply"])
        students = _parse_students(options["students"])
        self.counts: Counter = Counter()
        try:
            with rls_worker_atomic(), bypass_rls():
                organization = Organization.objects.filter(slug=str(options["org"]).strip()).first()
                if organization is None:
                    raise CommandError("organization_not_found")
                actor = get_user_model().objects.filter(username=options["actor"], is_active=True).first()
                if actor is None or not actor.is_superuser:
                    raise CommandError("actor_must_be_active_superuser")
                period = exam_journal_link.current_period(organization)  # imtahan körpüsü ilə EYNİ dövr
                if period is None:
                    raise CommandError("current_period_missing")
                try:
                    with transaction.atomic():
                        for student_id in students:
                            self._student(organization, period, student_id, actor)
                        if not apply:
                            raise _DryRun
                except _DryRun:
                    pass
        except CommandError:
            raise
        except Exception as exc:  # prod-data-ops traceback-i gizlədir — kod görünsün
            raise CommandError(f"unfreeze_failed_{type(exc).__name__.lower()}") from exc
        self.stdout.write(f"{PREFIX} mode {'apply' if apply else 'dry_run'}=1")
        self.counts["requested"] = len(students)
        self.stdout.write(
            f"{PREFIX} totals " + " ".join(f"{key}={value}" for key, value in sorted(self.counts.items()))
        )

    def _student(self, organization, period, student_id, actor) -> None:
        active = StudentAcademicRecord.objects.filter(
            organization=organization, student_id=student_id, is_active=True, status=AcademicStatus.ENROLLED
        ).exists()
        if not active:
            self.counts["skip_no_enrolled_record"] += 1
            return
        rows = list(
            Enrollment.objects.filter(
                organization=organization,
                student_id=student_id,
                status=Enrollment.Status.SUSPENDED,
                offering__is_active=True,
                offering__period=period,
            )
            .select_related("offering")
            .select_for_update(of=("self",))
            .order_by("pk")
        )
        self.counts["students"] += 1
        for row in rows:
            elsewhere = (
                Enrollment.objects.filter(
                    organization=organization,
                    student_id=student_id,
                    offering__period_id=row.offering.period_id,
                    offering__subject_id=row.offering.subject_id,
                    status=Enrollment.Status.ENROLLED,
                )
                .exclude(pk=row.pk)
                .exists()
            )
            if elsewhere:
                self.counts["skip_active_elsewhere"] += 1
                continue
            row.status = Enrollment.Status.ENROLLED
            row.save(update_fields=["status", "updated_at"])
            journal_removal.record_restore(
                enrollment=row, actor=actor, note=NOTE, action=journal_removal.HISTORY_ACTION_HYGIENE
            )
            self.counts["restored"] += 1
