"""Hücum qalxanı — təcili əməliyyatlar (SOC runbook, docs/security/SOC_RUNBOOK.md).

    manage.py security_shield list
    manage.py security_shield block 203.0.113.7 --duration 24h --reason "parol təxmini"
    manage.py security_shield unblock 203.0.113.7          # əl ilə qaydanı da, avtomatik bloku da açır
    manage.py security_shield revoke-sessions <istifadəçi adı>   # hesab ələ keçirilibsə: bütün sessiyaları bitir

UI-dan fərqli olaraq «öz IP-ni bloklama» yoxlaması yoxdur (konsolda sorğu IP-si yoxdur); qalan qoruma
qaydaları (konteyner şəbəkəsi, /16-dan geniş, universitet şəbəkəsində yalnız tək ünvan) eynidir.
"""

from __future__ import annotations

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from core.rls_pooling import rls_worker_atomic


class Command(BaseCommand):
    help = "IP bloklarını göstər / əlavə et / aç; hesabın bütün sessiyalarını bitir."

    def add_arguments(self, parser):
        sub = parser.add_subparsers(dest="action", required=True)
        sub.add_parser("list")
        block = sub.add_parser("block")
        block.add_argument("target")
        block.add_argument("--duration", default="24h", choices=["1h", "6h", "24h", "7d", "30d", "permanent"])
        block.add_argument("--reason", required=True)
        unblock = sub.add_parser("unblock")
        unblock.add_argument("target")
        revoke = sub.add_parser("revoke-sessions")
        revoke.add_argument("username")

    def handle(self, *args, **options):
        handler = getattr(self, "_" + options["action"].replace("-", "_"))
        with rls_worker_atomic():
            handler(options)

    def _list(self, options):
        from apps.monitoring.ip_block_models import IpBlockRule
        from apps.monitoring.shield import blocklist

        now = timezone.now()
        rules = [rule for rule in IpBlockRule.objects.filter(revoked_at__isnull=True) if rule.is_active(now)]
        self.stdout.write(f"Əl ilə bloklar: {len(rules)}")
        for rule in rules:
            until = "daimi" if rule.expires_at is None else rule.expires_at.isoformat(timespec="minutes")
            self.stdout.write(f"  #{rule.pk} {rule.network} → {until} — {rule.reason}")
        blocks = blocklist.active_blocks()
        self.stdout.write(f"Avtomatik bloklar: {len(blocks)}")
        for block in blocks:
            self.stdout.write(
                f"  {block.ip} — {block.seconds_left // 60} dəq qalıb, {block.level}-ci dəfə — {block.reason}"
            )

    def _block(self, options):
        from apps.monitoring.ip_block_models import IpBlockRule
        from apps.monitoring.shield import allow, manual

        try:
            target = manual.validate_target(
                options["target"], actor_ip=None, internal_networks=getattr(settings, "INTERNAL_NETWORKS", [])
            )
            expires_at = manual.expires_for(options["duration"])
            allow.refuse_block(target)
        except manual.BlockRuleError as error:
            raise CommandError(str(error)) from error
        rule = IpBlockRule.objects.create(network=target, reason=options["reason"][:300], expires_at=expires_at)
        manual.invalidate()
        self.stdout.write(self.style.SUCCESS(f"Bloklandı: #{rule.pk} {target} ({options['duration']})"))

    def _unblock(self, options):
        from apps.monitoring.ip_block_models import IpBlockRule
        from apps.monitoring.shield import blocklist, manual

        try:
            target = str(manual.parse_network(options["target"]))
        except manual.BlockRuleError as error:
            raise CommandError(str(error)) from error
        single = target.split("/")[0] if target.endswith(("/32", "/128")) else target
        revoked = IpBlockRule.objects.filter(network__in={target, single}, revoked_at__isnull=True).update(
            revoked_at=timezone.now()
        )
        manual.invalidate()
        auto = blocklist.unblock_ip(single)
        self.stdout.write(
            self.style.SUCCESS(f"Açıldı: əl qaydası {revoked}, avtomatik blok {'var idi' if auto else 'yox idi'}")
        )

    def _revoke_sessions(self, options):
        from django.contrib.sessions.models import Session
        from django.utils.module_loading import import_string

        user = get_user_model().objects.filter(username=options["username"]).first()
        if user is None:
            raise CommandError("İstifadəçi tapılmadı.")
        store_class = import_string(settings.SESSION_ENGINE + ".SessionStore")
        ended = 0
        for session in Session.objects.filter(expire_date__gt=timezone.now()).iterator(chunk_size=2000):
            data = session.get_decoded()
            if str(data.get("_auth_user_id")) == str(user.pk):
                store_class(session_key=session.session_key).delete()
                ended += 1
        self.stdout.write(self.style.SUCCESS(f"{user.username}: {ended} sessiya bitirildi. Parolu da dəyişdirin."))
