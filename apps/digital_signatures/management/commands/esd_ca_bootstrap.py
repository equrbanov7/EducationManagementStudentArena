"""Təşkilatın imza mərkəzini qurur: kök, buraxan mərkəz, qurumun elektron möhürü.

    manage.py esd_ca_bootstrap --organization qku --root-key-out /media/usb/wcu-root.pem

Kökün gizli açarı YALNIZ göstərilən faylda (soruşulan parolla şifrlənmiş) qalır; bazaya və loga düşmür. Fayl
dərhal oflayn USB-yə köçürülməli, serverdən silinməlidir — o itsə buraxan mərkəz yenilənə bilməz.
"""

from __future__ import annotations

from pathlib import Path

from ...services import authority
from ...services.root_key import encrypt_root_key, write_new_file
from ._base import SignatureCentreCommand, add_base_url_argument, ask_passphrase


class Command(SignatureCentreCommand):
    help = "Təşkilatın imza mərkəzini (kök + buraxan mərkəz + elektron möhür) bir dəfə qurur."

    def add_arguments(self, parser):
        super().add_arguments(parser)
        parser.add_argument("--root-key-out", required=True, help="Kök açarın yazılacağı YENİ fayl (USB-yə köçürün)")
        add_base_url_argument(parser)

    def run(self, organization, options):
        target = Path(options["root_key_out"])
        written = []

        def store_root_key(key):
            passphrase = ask_passphrase("Kök açarın parolu", confirm=True)
            content = encrypt_root_key(key, passphrase)
            write_new_file(target, content)
            written.append(target)

        try:
            result = authority.bootstrap(
                organization=organization, store_root_key=store_root_key, base_url=options["public_base_url"]
            )
        except BaseException:
            for path in written:  # baza geri qayıtdı — sahibsiz kök açar faylı qalmasın
                path.unlink(missing_ok=True)
            raise
        self.ok(f"İmza mərkəzi quruldu: {organization.name}")
        self.stdout.write(f"  Kök:            {result.root.serial} — {result.root.not_after:%d.%m.%Y} tarixinədək")
        self.stdout.write(f"  Kökün izi:      {result.root.public_key_fingerprint}")
        self.stdout.write(
            f"  Buraxan mərkəz: {result.issuing.serial} — {result.issuing.not_after:%d.%m.%Y} tarixinədək"
        )
        self.stdout.write(f"  Möhür:          {result.seal.serial} — {result.seal.not_after:%d.%m.%Y} tarixinədək")
        self.stdout.write(
            self.style.WARNING(f"Kök açar faylını ({target}) oflayn daşıyıcıya köçürün və serverdən silin.")
        )
