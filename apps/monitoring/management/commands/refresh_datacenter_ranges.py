"""Data mərkəzi (bulud/hostinq) IP diapazonlarını rəsmi mənbələrdən yenilə — ``shield/data/datacenter_ranges.txt``.

    manage.py refresh_datacenter_ranges                 # hamısı; fayl yenidən yazılır
    manage.py refresh_datacenter_ranges --dry-run       # yalnız say göstər, fayla yazma
    manage.py refresh_datacenter_ranges --only AWS --only "Google Cloud"

Mənbələr və səbəbləri: ``apps/monitoring/shield/datacenter_sources.py``. Bir mənbə alınmasa, həmin provayderin
mövcud fayldakı sətirləri saxlanılır (``--drop-failed`` ilə atılır) — yeniləmə heç vaxt örtüyü səssizcə kiçiltmir.
Əl ilə işlədilir (şəbəkə tələb edir); nəticə fayl repoya commit olunur, tətbiq onu deploy ilə alır.
"""

from __future__ import annotations

import os
import tempfile
from collections import OrderedDict
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from apps.monitoring.shield import datacenter
from apps.monitoring.shield.datacenter_sources import AZURE_DETAILS_URL, SOURCES, azure_json_url

USER_AGENT = "Mozilla/5.0 (compatible; EMSArena-datacenter-ranges/1.0)"


class Command(BaseCommand):
    help = "Bulud/hostinq provayderlərinin rəsmi IP siyahılarını endir və datacenter_ranges.txt-ni yenidən yaz."

    def add_arguments(self, parser):
        parser.add_argument("--output", default=str(datacenter.DATA_FILE))
        parser.add_argument("--timeout", type=int, default=90)
        parser.add_argument("--only", action="append", default=[], help="yalnız bu provayder(lər)")
        parser.add_argument("--dry-run", action="store_true")
        parser.add_argument("--drop-failed", action="store_true", help="alınmayan mənbənin köhnə sətirlərini atma")

    def handle(self, *args, **options):
        output = Path(options["output"])
        previous = self._previous(output)
        only = {name.lower() for name in options["only"]}
        results: OrderedDict[str, list[str]] = OrderedDict()
        notes: dict[str, str] = {}
        failures = []
        for source in SOURCES:
            if only and source.provider.lower() not in only:
                self._put(results, notes, source.provider, previous.get(source.provider, []), "dəyişmədi (--only)")
                continue
            try:
                cidrs = self._fetch(source, options["timeout"])
                if not cidrs:
                    raise ValueError("boş siyahı")
            except Exception as exc:  # noqa: BLE001 — bir mənbənin xətası digərlərini dayandırmır
                failures.append(source.provider)
                kept = [] if options["drop_failed"] else previous.get(source.provider, [])
                note = f"ALINMADI ({type(exc).__name__}: {str(exc)[:120]}); köhnə {len(kept)} saxlanıldı"
                self._put(results, notes, source.provider, kept, note)
                self.stderr.write(f"✗ {source.provider}: {notes[source.provider]}")
                continue
            self._put(results, notes, source.provider, cidrs, source.note)
            self.stdout.write(f"✓ {source.provider}: {len(cidrs)} diapazon ({source.note})")

        total = sum(len(items) for items in results.values())
        if total == 0:
            raise CommandError("Heç bir diapazon alınmadı — fayl dəyişdirilmədi.")
        if options["dry_run"]:
            self.stdout.write(f"--dry-run: {total} diapazon, fayla yazılmadı.")
            return
        self._write(output, results, notes)
        datacenter.cache_clear()
        summary = f"{output}: {total} diapazon yazıldı"
        if failures:
            summary += f"; alınmayan mənbələr: {', '.join(failures)}"
        self.stdout.write(self.style.SUCCESS(summary))

    @staticmethod
    def _put(results, notes, provider: str, cidrs: list[str], note: str) -> None:
        """Eyni provayderin bir neçə mənbəyi (məs. Google Cloud: cloud.json + ASN) bir siyahıda birləşir."""
        if provider in results:
            results[provider] = list(dict.fromkeys(results[provider] + list(cidrs)))
            notes[provider] = f"{notes[provider]} + {note}"
        else:
            results[provider] = list(cidrs)
            notes[provider] = note

    @staticmethod
    def _get(url: str, timeout: int) -> str:
        import requests

        response = requests.get(url, timeout=timeout, headers={"User-Agent": USER_AGENT})
        response.raise_for_status()
        return response.text

    def _fetch(self, source, timeout: int) -> list[str]:
        cidrs: list[str] = []
        for url in source.urls:
            if url == AZURE_DETAILS_URL:
                json_url = azure_json_url(self._get(url, timeout))
                if not json_url:
                    raise ValueError("Azure Service Tags JSON linki səhifədə tapılmadı")
                url = json_url
            cidrs += source.parse(self._get(url, timeout))
        return list(dict.fromkeys(cidrs))

    @staticmethod
    def _previous(path: Path) -> dict[str, list[str]]:
        grouped: dict[str, list[str]] = {}
        if not path.exists():
            return grouped
        with open(path, encoding="utf-8") as handle:
            for network, provider in datacenter.parse_lines(handle):
                grouped.setdefault(provider, []).append(str(network))
        return grouped

    @staticmethod
    def _write(path: Path, results, notes) -> None:
        lines = [
            "# Data mərkəzi (bulud/hostinq) IP diapazonları — apps/monitoring/shield/datacenter.py",
            "# ƏL İLƏ REDAKTƏ ETMƏYİN: python manage.py refresh_datacenter_ranges ilə yenilənir.",
            f"# Yaradılıb: {timezone.now().strftime('%Y-%m-%d %H:%M UTC')}",
            "# Format: CIDR<TAB>Provayder. Cloudflare və Google istehlakçı/Googlebot ünvanları DAXİL DEYİL.",
        ]
        lines += [f"#   {provider}: {len(cidrs)} — {notes.get(provider, '')}" for provider, cidrs in results.items()]
        for provider, cidrs in results.items():
            lines += [f"{cidr}\t{provider}" for cidr in cidrs]
        path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".datacenter_ranges.", suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                handle.write("\n".join(lines) + "\n")
            os.chmod(tmp, 0o644)  # mkstemp 0600 verir — konteynerdəki tətbiq istifadəçisi oxuya bilsin
            os.replace(tmp, path)
        except BaseException:
            if os.path.exists(tmp):
                os.unlink(tmp)
            raise
