"""Praktiki (kod) imtahanları yandır / söndür / vəziyyət (sahib 2026-12-19: «söndürüb yandırmaq olsun»).

    manage.py coding_exams --status   # açar, aktiv kod imtahanı cəhdləri
    manage.py coding_exams --on       # «Sistem tənzimləmələri» → «Praktiki (kod) imtahanlar» = yanılı
    manage.py coding_exams --off      # söndürülü; aktiv cəhd varsa --force olmadan RƏDD edilir
    manage.py coding_exams --smoke    # 4 dildə qısa proqramı tətbiqin öz yolu ilə (qapı + Piston) işlət

Açar ``core.runtime_settings_coding.KEY_PRACTICAL_ENABLED`` — RİM rəhbərinin ekranındakı ilə eyni yazı yolu
(``runtime_settings_admin.save_values``): audit jurnalına düşür, keş dərhal silinir. Kod icra serverinin
konteynerini «🧑‍💻 Kod icra serveri» workflow-u idarə edir və bu komandanı özü çağırır.
"""

import time

from django.core.management.base import BaseCommand, CommandError

from apps.exams.features import PRACTICAL_EXAM_TYPE, practical_exams_enabled
from apps.exams.models import ExamAttempt
from apps.exams.services.coding_runtime import execute_code
from core import runtime_settings
from core.audit import log_action
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic
from core.runtime_settings_coding import KEY_PRACTICAL_ENABLED

SMOKE_PROGRAMS = {
    "python": ("main.py", "print(sum(range(10)))\n"),
    "javascript": ("main.js", "console.log([...Array(10).keys()].reduce((a, b) => a + b, 0));\n"),
    "cpp": ("main.cpp", "#include <iostream>\nint main(){int s=0;for(int i=0;i<10;i++)s+=i;std::cout<<s;}\n"),
    "java": ("Main.java", "public class Main{public static void main(String[] a){System.out.println(45);}}\n"),
}


def active_coding_attempts() -> int:
    return ExamAttempt.objects.filter(
        exam__exam_type=PRACTICAL_EXAM_TYPE, status__in=("draft", "in_progress"), is_trial=False
    ).count()


def _write_switch(enabled: bool) -> None:
    """«Sistem tənzimləmələri» ekranının yazısı ilə eyni nəticə: defolta bərabərdirsə sətir silinir, audit yazılır.

    ``accounts.RuntimeSetting`` modeli ``get_model`` ilə — exams → accounts statik asılılığı yaranmasın.
    """
    from django.apps import apps as django_apps

    from core.constants import AuditAction

    runtime_setting = django_apps.get_model("accounts", "RuntimeSetting")
    spec = runtime_settings.SPECS[KEY_PRACTICAL_ENABLED]
    old = practical_exams_enabled()
    if enabled == bool(spec.default()):
        runtime_setting.objects.filter(key=KEY_PRACTICAL_ENABLED).delete()
    else:
        runtime_setting.objects.update_or_create(key=KEY_PRACTICAL_ENABLED, defaults={"value": enabled})
    runtime_settings.invalidate()
    if old != enabled:
        log_action(
            AuditAction.UPDATE,
            resource_type="core.runtime_settings",
            resource_id="system",
            resource_repr="Sistem tənzimləmələri",
            reason="runtime settings changed",
            changes={"changed": [{"key": KEY_PRACTICAL_ENABLED, "old": old, "new": enabled, "source": "command"}]},
        )


class Command(BaseCommand):
    help = "Praktiki (kod) imtahanlar: --on / --off / --status / --smoke"

    def add_arguments(self, parser):
        group = parser.add_mutually_exclusive_group(required=True)
        group.add_argument("--on", action="store_true")
        group.add_argument("--off", action="store_true")
        group.add_argument("--status", action="store_true")
        group.add_argument("--smoke", action="store_true")
        parser.add_argument("--force", action="store_true", help="--off: aktiv cəhd olsa belə söndür")

    def handle(self, *args, **options):
        if options["smoke"]:
            self._smoke()
            return
        with rls_worker_atomic(), bypass_rls():
            active = active_coding_attempts()
            if options["off"] and active and not options["force"]:
                raise CommandError(f"{active} aktiv kod imtahanı cəhdi var — söndürmək üçün --force.")
            if options["on"] or options["off"]:
                _write_switch(bool(options["on"]))
            self.stdout.write(f"practical_exams_enabled={practical_exams_enabled()}")
            self.stdout.write(f"active_coding_attempts={active}")

    def _smoke(self):
        failed = []
        for language, (name, code) in SMOKE_PROGRAMS.items():
            start = time.perf_counter()
            result = execute_code(
                language=language,
                files=[{"name": name, "content": code, "is_main": True}],
                stdin="",
                time_limit_seconds=2,
                memory_limit_mb=128,
            )
            elapsed = int((time.perf_counter() - start) * 1000)
            ok = result.status == "success" and (result.output or "").strip() == "45"
            self.stdout.write(f"smoke {language}: {result.status} {elapsed} ms output={result.output!r:.40}")
            if not ok:
                failed.append(language)
        if failed:
            raise CommandError(f"smoke uğursuz: {', '.join(failed)}")
