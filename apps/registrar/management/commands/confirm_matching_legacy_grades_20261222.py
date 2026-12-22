"""``confirm_matching_legacy_grades_20261222`` — canlı balı köhnə balla eyni olan növbə sətirlərini təsdiqlə.

Sahibin qərarı 2026-12-22. Qayda və mexanizm: ``apps/registrar/legacy_grade_auto_confirm.py``.

* DEFOLT ÖNİZLƏMƏ (heç nə yazmır): növbənin təsnifatı (official / own / other + toxunulmayan siniflər),
  kateqoriya üzrə bölgü, artıq qərarı olanlar (atlanır) və 20 mənbə istinadı (cədvəl:pk).
* ``--apply`` — hər uyğun sətrə bir «Təsdiqlənib» qərarı (rəyçi — təşkilatın sahibi), paket audit sətri;
  ``batch=amlg-…`` çap olunur. Bal DƏYİŞMİR. Təkrar işə salmaq təhlükəsizdir (qərarı olan atlanır).
* ``--undo [amlg-…|latest]`` — paketin hələ son qərar olan avtomatik təsdiqlərinin üstünə «geri alındı»
  qərarı yazılır (append-only); ``--apply``-siz önizləmədir.

Stdout-a YALNIZ ``legacy_auto_confirm: açar=dəyər`` sətirləri (saylar, kateqoriya kodları, mənbə istinadları —
şəxs məlumatı yoxdur).

    manage.py confirm_matching_legacy_grades_20261222 [--org qku] [--apply] [--undo [BATCH]] [--chunk-size 500]
"""

from __future__ import annotations

from django.apps import apps as django_apps
from django.core.management.base import BaseCommand, CommandError

from apps.registrar import legacy_grade_auto_confirm as auto
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "legacy_auto_confirm:"


class Command(BaseCommand):
    help = "Köçürülmüş nəticələr növbəsi: canlı balı köhnə balla eyni olan sətirləri təsdiqlə (defolt önizləmə)."

    def add_arguments(self, parser):
        parser.add_argument("--org", default="qku")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: önizləmə)")
        parser.add_argument(
            "--undo",
            nargs="?",
            const="latest",
            default="",
            help="Paketi geri al: amlg-… və ya boş/latest = ən son açıq paket",
        )
        parser.add_argument("--chunk-size", type=int, default=auto.DEFAULT_CHUNK)

    def handle(self, *args, **options):
        with bypass_rls():
            organization = (
                django_apps.get_model("organizations", "Organization")
                .objects.select_related("owner")
                .filter(slug=options["org"])
                .first()
            )
        if organization is None:
            raise CommandError("organization_not_found")
        try:
            owner = auto.resolve_owner(organization)
            context = {
                "organization": organization,
                "owner": owner,
                "apply": bool(options["apply"]),
                "chunk_size": max(1, int(options["chunk_size"])),
            }
            if options["undo"]:
                self._undo(str(options["undo"]), **context)
            else:
                self._confirm(**context)
        except auto.AutoConfirmError as exc:
            raise CommandError(str(exc)) from exc

    def _line(self, **values) -> None:
        self.stdout.write(f"{PREFIX} " + " ".join(f"{key}={value}" for key, value in values.items()))

    # ── təsdiq ─────────────────────────────────────────────────────────────
    def _confirm(self, *, organization, owner, apply, chunk_size):
        with rls_worker_atomic(), bypass_rls():
            plan = auto.build_plan(organization)
            self._report(plan, mode="apply" if apply else "dry_run")
            if not apply:
                return
            batch = auto.new_batch()
            counts = auto.apply_plan(plan, organization=organization, owner=owner, batch=batch, chunk_size=chunk_size)
        written = {key: counts.get(key, 0) for key in ("written", *auto.MATCH_CLASSES)}
        skipped = {key: counts.get(key, 0) for key in ("skipped_reviewed", "skipped_changed", "skipped_left_queue")}
        self._line(mode="apply_done", batch=batch, **written, **skipped)

    def _report(self, plan, *, mode):
        self._line(
            mode=mode,
            queue=plan.queue_total,
            **{key: plan.classes.get(key, 0) for key in auto.ALL_CLASSES},
        )
        self._line(
            kind="eligible",
            total=len(plan.eligible),
            **{key: sum(1 for _pk, m in plan.eligible if m.klass == key) for key in auto.MATCH_CLASSES},
        )
        self._line(
            kind="already_reviewed",
            total=sum(plan.already_reviewed.values()),
            **{key: plan.already_reviewed.get(key, 0) for key in auto.MATCH_CLASSES},
        )
        for code, counter in plan.per_category.items():
            self._line(
                category=code,
                queue=counter.get("queue", 0),
                eligible=counter.get("eligible", 0),
                **{key: counter.get(key, 0) for key in auto.MATCH_CLASSES},
            )
        for ref, klass, live in plan.samples:
            self._line(sample=ref, klass=klass, live=live)

    # ── geri alma ──────────────────────────────────────────────────────────
    def _undo(self, batch, *, organization, owner, apply, chunk_size):
        with rls_worker_atomic(), bypass_rls():
            batch = auto.resolve_undo_batch(organization, batch)
            open_reviews, total = auto.open_auto_reviews(organization, batch)
            self._line(
                mode="undo_apply" if apply else "undo_dry_run",
                batch=batch,
                batch_rows=total,
                to_withdraw=len(open_reviews),
                superseded=total - len(open_reviews),
            )
            if not apply:
                return
            counts = auto.withdraw_batch(
                open_reviews, organization=organization, owner=owner, batch=batch, chunk_size=chunk_size
            )
        self._line(
            mode="undo_done",
            batch=batch,
            withdrawn=counts.get("withdrawn", 0),
            skipped_superseded=counts.get("skipped_superseded", 0),
        )
