"""``archive_test_accounts_20261222`` — bizim test üçün yaratdığımız hesabları arxivlə (sahib 2026-12-22).

Sahib: «test üçün yaratdığımız bütün profilləri arxivlə, testuser1, testuser2 və testteacher-dən başqa; giriş edə
bilməsinlər. Sonra siləcəyik». Qayda və mexanizm: ``apps/accounts/services/test_account_archive.py``.

* DEFOLT ÖNİZLƏMƏ (heç nə yazmır): dəstlər üzrə saylar, arxivlənəcək hesabların TAM siyahısı, saxlanılan üç hesabın
  vəziyyəti, artıq bloklanmışlar və «şübhəli, toxunulmadı» hesablar (geniş nümunə — yalnız hesabat).
* ``--apply`` — hər hesab mövcud «Hesabı dayandır» ilə bloklanır (data silinmir), açıq sessiyaları bitirilir,
  paket audit sətri yazılır (``batch=testarch-…`` çap olunur).
* ``--undo [--batch testarch-…]`` — paketin hesabları əvvəlki vəziyyətinə qaytarılır (boş = ən son açıq paket);
  ``--apply``-siz önizləmədir. Başqasının sonradan açdığı / yenidən blokladığı hesaba toxunulmur.

Stdout-a YALNIZ ``test_archive: açar=dəyər`` sətirləri (istifadəçi adları test hesablarınındır; parol / e-poçt yox).

    manage.py archive_test_accounts_20261222 --org qku --actor <superadmin> [--apply] [--undo [--batch ID]]
"""

from __future__ import annotations

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.services import test_account_archive as archive
from core.rls import apply_rls_request_context, bypass_rls
from core.rls_pooling import rls_worker_atomic

PREFIX = "test_archive:"


def _flag(value) -> int:
    return 1 if value else 0


def _blocked(user) -> int:
    return _flag(user is not None and not user.is_active)


class Command(BaseCommand):
    help = "Test hesablarını arxivlə (testuser1/2 + testteacher qalır): defolt önizləmə, --apply, --undo."

    def add_arguments(self, parser):
        parser.add_argument("--org", default="qku")
        parser.add_argument("--actor", required=True, help="Aktiv superadmin istifadəçi adı (audit müəllifi)")
        parser.add_argument("--apply", action="store_true", help="Faktiki yaz (defolt: önizləmə)")
        parser.add_argument("--undo", action="store_true", help="Paketi geri qaytar")
        parser.add_argument("--batch", default="", help="--undo üçün paket (testarch-…); boş = ən son açıq paket")

    def handle(self, *args, **options):
        if options["batch"] and not options["undo"]:
            raise CommandError("batch_requires_undo")
        with bypass_rls():
            organization = (
                django_apps.get_model("organizations", "Organization").objects.filter(slug=options["org"]).first()
            )
            actor = get_user_model().objects.filter(username=options["actor"], is_active=True).first()
        if organization is None:
            raise CommandError("organization_not_found")
        if actor is None or not actor.is_superuser:
            raise CommandError("actor_must_be_active_superuser")
        context = {"organization": organization, "actor": actor, "apply": bool(options["apply"])}
        try:
            if options["undo"]:
                self._undo(str(options["batch"] or "").strip(), **context)
            else:
                self._archive(**context)
        except archive.ArchiveError as exc:
            raise CommandError(str(exc)) from exc

    def _line(self, **values) -> None:
        self.stdout.write(f"{PREFIX} " + " ".join(f"{key}={value}" for key, value in values.items()))

    # ── arxiv ──────────────────────────────────────────────────────────────
    def _archive(self, *, organization, actor, apply):
        batch = archive.new_batch()
        with rls_worker_atomic(), bypass_rls():
            plan = archive.build_plan()
            self._report(plan, mode="apply" if apply else "dry_run")
            if not apply:
                return
            with transaction.atomic():
                apply_rls_request_context(user_id=actor.pk, org_id=organization.pk, bypass=True)
                counts, archived_ids = archive.archive_accounts(
                    plan, organization=organization, actor=actor, batch=batch
                )
            counts["sessions_ended"] = archive.end_sessions(archived_ids)
        self._line(mode="apply", **dict(sorted(counts.items())))
        self._line(batch=batch)

    def _report(self, plan, *, mode):
        self._line(
            mode=mode,
            to_archive=len(plan.archive),
            already_blocked=len(plan.already_blocked),
            kept=len(plan.kept),
            suspicious=plan.suspicious_total,
        )
        for key in archive.SET_KEYS:
            self._line(set=key, **plan.per_set[key])
        for username, user in plan.kept:
            self._line(
                kind="kept",
                user=username,
                exists=_flag(user),
                active=_flag(user is not None and user.is_active),
                blocked=_blocked(user),
            )
        for key, user in plan.archive:
            self._line(kind="archive", set=key, id=user.pk, user=user.username)
        for key, user in plan.already_blocked:
            self._line(kind="already_blocked", set=key, id=user.pk, user=user.username)
        for user in plan.suspicious:
            self._line(kind="suspicious", id=user.pk, user=user.username, active=_flag(user.is_active))
        if plan.suspicious_total > len(plan.suspicious):
            self._line(kind="suspicious_truncated", shown=len(plan.suspicious), total=plan.suspicious_total)

    # ── geri qaytarma ──────────────────────────────────────────────────────
    def _undo(self, batch, *, organization, actor, apply):
        with rls_worker_atomic(), bypass_rls():
            batch, entries = archive.resolve_undo_batch(batch)
            restore, counts = archive.undo_plan(batch, entries)
            self._line(mode="undo_apply" if apply else "undo_dry_run", batch=batch, **dict(sorted(counts.items())))
            for entry, _user in restore:
                self._line(kind="restore", id=entry.get("id"), user=entry.get("username", ""))
            if not apply:
                return
            with transaction.atomic():
                apply_rls_request_context(user_id=actor.pk, org_id=organization.pk, bypass=True)
                done = archive.undo_accounts(batch, restore, organization=organization, actor=actor)
        self._line(mode="undo_apply", batch=batch, **dict(sorted(done.items())))
