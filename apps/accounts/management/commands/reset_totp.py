"""``reset_totp <username>`` — hesabın Authenticator (TOTP) qoşulmasını sıfırlamaq (sərtləşdirmə 2026-12-19).

Təcili hal: telefon itib / dəyişib və hesab sahibi kənardan girə bilmir. Sıfırlanandan sonra hesab yenidən qoşulur
(superadmin — yalnız universitet şəbəkəsindən; RİM rəhbəri — daxildən və ya kənardan e-poçt kodu + QR).
DEFOLT DRY-RUN; ``--apply`` ilə yazılır. Audit: ``accounts.outside_totp`` / ``totp_reset``. Sirr və kod çap olunmur —
stdout-a yalnız vəziyyət.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts import two_step
from apps.accounts.totp_models import TOTPDevice
from apps.audit.public import log_action
from core.constants import AuditAction
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic
from core.security_metrics import record_security_event

PREFIX = "reset_totp:"


class Command(BaseCommand):
    help = "Hesabın iki addımlı təsdiq (Authenticator) qoşulmasını sıfırlayır (defolt: dry-run)."

    def add_arguments(self, parser):
        parser.add_argument("username")
        parser.add_argument("--apply", action="store_true", help="Faktiki sil (defolt: dry-run)")
        parser.add_argument("--reason", default="", help="Səbəb (audit üçün)")

    def handle(self, *args, **options):
        username = str(options["username"]).strip()
        with rls_worker_atomic(), bypass_rls(), transaction.atomic():
            user = get_user_model().objects.filter(username=username).first()
            if user is None:
                raise CommandError("reset_totp_user_unknown")
            device = TOTPDevice.objects.select_for_update().filter(user_id=user.pk).first()
            voluntary = two_step.preference(user) is not None
            if device is None and not voluntary:
                state = "no_device"
            else:
                state = "reset" if options["apply"] else "would_reset"
                if options["apply"]:
                    was_confirmed = device is not None and device.is_confirmed
                    two_step.clear(user)
                    if device is not None:
                        device.delete()
                    log_action(
                        action=AuditAction.DELETE,
                        user=None,
                        organization=None,
                        changes={"operation": "totp_reset", "was_confirmed": was_confirmed},
                        reason=f"totp_reset: {options['reason']}".strip().rstrip(":"),
                        resource_type="accounts.outside_totp",
                        resource_id=str(user.pk),
                        resource_repr=user.username,
                    )
        ended = 0
        if state == "reset":
            record_security_event("totp_reset")
            # Review 2026-12-19 #5: əvvəl TOTP ilə təsdiqlənmiş sessiyalar («məni xatırla») qalmasın — hamısı bitir.
            ended = _end_user_sessions(user.pk)
        self.stdout.write(
            f"{PREFIX} mode={'apply' if options['apply'] else 'dry_run'} state={state} sessions_ended={ended}"
        )


def _end_user_sessions(user_pk) -> int:
    """İstifadəçinin bütün aktiv sessiyaları bitir — RİM kartının «Sıfırla» düyməsi ilə eyni funksiya (2026-12-22)."""
    from apps.accounts.services.rim.two_step import end_user_sessions

    return end_user_sessions(user_pk)
