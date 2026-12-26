#!/usr/bin/env python3
"""Elektron sənəd dövriyyəsi və imza mərkəzinin yoxlanması (canlı serverdə və bərpa məşqində).

    docker compose -f docker-compose.prod.yml run --rm app python scripts/ops/esd_health_check.py --organization qku

Dörd yoxlama: (1) şifrli fayllar hazırkı açarla açılır və SHA-256 uyğundur; (2) mərkəzin və möhürün açarları açılır;
(3) sənədlərin tarixçə zənciri bütövdür; (4) audit jurnalındakı günlük həşlər yenidən hesablananla eynidir.
Heç nə yazmır. ``--sample-out FAYL`` əlavə olaraq nümunə PDF-ə möhür vurub yoxlayır və fayla yazır (möhürün hər
istifadəsi kimi, audit jurnalında bir qeyd qalır). Açar, fayl məzmunu və sənəd adı ekrana çıxmır.

Çıxış kodu: 0 — hər şey qaydasındadır, 1 — ən azı bir problem var. Təlimat: docs/operations/ESD_IMZA_MERKEZI.md
"""

from __future__ import annotations

import argparse
import datetime as dt
import os
import sys
from pathlib import Path


def check_files(organization, limit: int) -> tuple[int, list[str]]:
    from apps.esd.models import DocumentAttachment, DocumentVersion
    from apps.esd.services import vault

    checked, problems = 0, []
    for model in (DocumentVersion, DocumentAttachment):
        rows = model.objects.filter(organization=organization).order_by("-created_at")
        for row in rows[:limit] if limit else rows.iterator():
            checked += 1
            try:
                vault.load(row.storage_name, sha256=row.sha256)
            except vault.VaultError as exc:
                problems.append(f"{model._meta.model_name} {row.pk}: {exc}")
    return checked, problems


def check_keys(organization) -> tuple[int, list[str]]:
    from apps.digital_signatures.models import CertificateAuthority, SigningCertificate
    from apps.digital_signatures.public import DigitalSignatureError
    from apps.digital_signatures.services import keyvault

    checked, problems = 0, []
    for model in (CertificateAuthority, SigningCertificate):
        for row in model.objects.filter(organization=organization, key_wrap="server"):
            checked += 1
            try:
                keyvault.load_private_key(row)
            except DigitalSignatureError as exc:
                problems.append(f"{model._meta.model_name} {row.serial}: {exc}")
    return checked, problems


def check_history(organization) -> tuple[int, list[str]]:
    from apps.esd.models import Document
    from apps.esd.services.history import verify_chain

    checked, problems = 0, []
    for document in Document.objects.filter(organization=organization).iterator():
        checked += 1
        report = verify_chain(document)
        if not report.ok:
            problems.append(f"sənəd {document.pk}: {report.broken_sequence}-ci hadisə, səbəb «{report.reason}»")
    return checked, problems


def check_digests(organization) -> tuple[int, list[str]]:
    from django.apps import apps as django_apps

    from apps.esd.services.history import daily_digest
    from apps.esd.tasks import AUDIT_RESOURCE

    checked, problems = 0, []
    rows = django_apps.get_model("audit", "AuditLog").objects.filter(
        organization=organization, resource_type=AUDIT_RESOURCE
    )
    for day, values in rows.order_by("resource_id").values_list("resource_id", "new_values"):
        checked += 1
        if daily_digest(organization, dt.date.fromisoformat(day)).digest != (values or {}).get("sha256"):
            problems.append(f"{day}: günlük həş uyğun gəlmir")
    return checked, problems


def write_sample(organization, target: Path) -> tuple[int, list[str]]:
    import fitz

    from apps.digital_signatures.public import DigitalSignatureError, inspect_pdf, seal_pdf

    document = fitz.open()
    document.new_page().insert_text((72, 72), "WCU E-Universitet - elektron mohur numunesi")
    try:
        sealed = seal_pdf(document.tobytes(), organization=organization, reason="Möhürün yoxlanması")
    except DigitalSignatureError as exc:
        return 1, [str(exc)]
    verdict = inspect_pdf(sealed, organization=organization).verdict.value
    problems = [] if verdict == "valid" else [f"möhürlənmiş nümunənin nəticəsi: {verdict}"]
    changed = sealed.replace(b"%%EOF", b"%%EOF\n% deyisdirilib", 1)
    if inspect_pdf(changed, organization=organization).is_valid:
        problems.append("dəyişdirilmiş nümunə «etibarlı» göründü")
    try:
        with open(target, "xb") as handle:
            handle.write(sealed)
    except OSError as exc:
        problems.append(f"{target} yazılmadı: {exc.strerror}")
    return 1, problems


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="ESD və imza mərkəzinin yoxlanması (yalnız oxuyur).")
    parser.add_argument("--organization", required=True, help="Təşkilatın slug-ı (məs. qku)")
    parser.add_argument("--limit", type=int, default=0, help="Hər növdən ən yeni N fayl (defolt: hamısı)")
    parser.add_argument("--sample-out", type=Path, help="Nümunə PDF-ə möhür vur, yoxla və bu YENİ fayla yaz")
    options = parser.parse_args(argv)

    from django.apps import apps as django_apps

    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    failed = False
    with rls_worker_atomic(), bypass_rls():  # bütün sorğular ``organization`` ilə açıq süzülür
        organization = django_apps.get_model("organizations", "Organization").objects.filter(slug=options.organization)
        organization = organization.first()
        if organization is None:
            print(f"XƏTA: təşkilat tapılmadı: {options.organization}", file=sys.stderr)
            return 1
        checks = [
            ("Şifrli fayllar", lambda: check_files(organization, max(options.limit, 0))),
            ("Mərkəzin və möhürün açarları", lambda: check_keys(organization)),
            ("Tarixçə zənciri", lambda: check_history(organization)),
            ("Günlük həşlər", lambda: check_digests(organization)),
        ]
        if options.sample_out:
            checks.append(("Nümunə möhür", lambda: write_sample(organization, options.sample_out)))
        for title, check in checks:
            checked, problems = check()
            state = "PROBLEM" if problems else ("OK" if checked else "yoxlanacaq heç nə yoxdur")
            print(f"{title}: {checked} yoxlandı — {state}")
            for problem in problems[:20]:
                print(f"  - {problem}")
            if len(problems) > 20:
                print(f"  … və daha {len(problems) - 20} problem")
            failed = failed or bool(problems)
    print("NƏTİCƏ: PROBLEM VAR" if failed else "NƏTİCƏ: hər şey qaydasındadır")
    return int(failed)


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.production")
    import django

    django.setup()
    sys.exit(main())
