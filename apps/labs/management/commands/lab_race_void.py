"""Laboratoriya yarışında saxta (skriptlə yığılmış) xalı ləğv edir. ``--apply`` olmadan yalnız göstərir."""

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.labs.models import RacePlayer
from apps.labs.race.awards import void_player
from apps.organizations.public import create_audit_log
from core.constants import AuditAction
from core.rls import bypass_rls
from core.rls_pooling import rls_worker_atomic


class Command(BaseCommand):
    help = "Bir iştirakçının yarış xalını və «ilk tapan» yerlərini ləğv edir (auditlə)."

    def add_arguments(self, parser):
        parser.add_argument("player", help="RacePlayer id-si")
        parser.add_argument("--reason", required=True)
        parser.add_argument("--apply", action="store_true")

    def handle(self, *args, **options):
        with rls_worker_atomic(), bypass_rls(), transaction.atomic():
            player = RacePlayer.objects.select_related("organization").filter(pk=options["player"]).first()
            if player is None:
                raise CommandError("Belə iştirakçı yoxdur.")
            if not options["apply"]:
                self.stdout.write(f"SINAQ: {player.pk} — {player.points} xal ləğv olunacaq (--apply ilə).")
                return
            old = void_player(player.pk, player.organization)
            create_audit_log(
                None,
                player.organization,
                AuditAction.UPDATE,
                resource_type="RacePlayer",
                resource_id=str(player.pk),
                resource_repr="Laboratoriya yarışı",
                old_values=old,
                new_values={"points": 0, "places": []},
                reason=options["reason"],
            )
            self.stdout.write(f"LƏĞV: {player.pk} — {old['points']} xal, {len(old['places'])} yer.")
