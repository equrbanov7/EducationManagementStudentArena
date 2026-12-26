"""Yalnız-oxu: q/b və ya üq xanasında BAL qalmış sətirlərin sayı (QA 2026-12-26).

RİM-in sənədli davamiyyət düzəlişi əvvəl balı silmirdi — bal giriş balına düşməyə davam edirdi. Yeni düzəlişlər artıq
belə sətir yaratmır; bu komanda KÖHNƏ sətirləri yalnız sayır, heç nəyi dəyişmir. Tələbə / müəllim adı çıxarılmır:
yalnız jurnalın kodu (fənn kodu + jurnalın identifikatoru) və say.

    python manage.py count_absent_scored_marks
"""

from __future__ import annotations

from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models import Count, Q

from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

from ...models import AttendanceStatus, LessonMark


class Command(BaseCommand):
    help = "Read-only: count absent/excused lesson marks that still carry a score, per journal (no names)."

    def handle(self, *args, **options):
        with rls_worker_atomic(), bypass_rls(), transaction.atomic():
            rows = list(
                LessonMark.objects.filter(
                    status__in=(AttendanceStatus.ABSENT, AttendanceStatus.EXCUSED), score__isnull=False
                )
                .order_by()
                .values("lesson__offering__subject__code", "lesson__offering_id")
                .annotate(
                    absent=Count("id", filter=Q(status=AttendanceStatus.ABSENT)),
                    excused=Count("id", filter=Q(status=AttendanceStatus.EXCUSED)),
                )
                .order_by("lesson__offering__subject__code", "lesson__offering_id")
            )
        for row in rows:
            self.stdout.write(
                f"{row['lesson__offering__subject__code']} {row['lesson__offering_id']}: "
                f"absent={row['absent']} excused={row['excused']}"
            )
        absent, excused = sum(row["absent"] for row in rows), sum(row["excused"] for row in rows)
        self.stdout.write(f"TOTAL: {absent + excused} (absent={absent} excused={excused} journals={len(rows)})")
