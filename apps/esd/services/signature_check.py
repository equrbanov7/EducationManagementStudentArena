"""«İmzaları yoxla» — imzalanmış nüsxədəki imzaların indiki nəticəsi (yalnız istəklə: hər yoxlama ayrıca prosesdir)."""

from __future__ import annotations

from django.utils import timezone
from django.utils.translation import pgettext, pgettext_lazy

from cryptography import x509
from cryptography.x509.oid import NameOID

from apps.digital_signatures.public import Verdict, inspect_pdf
from core.rate_limit import record_rate_limit_hit

from ..constants import CopyKind
from ..errors import EsdError
from . import signed_copies, vault

RATE = "30/10m"
#: nəticə → (nişanın rəngi, mətn)
VERDICTS = {
    Verdict.VALID: ("success", pgettext_lazy("esd.check", "Etibarlıdır")),
    Verdict.MODIFIED: ("danger", pgettext_lazy("esd.check", "İmzadan sonra dəyişdirilib")),
    Verdict.REVOKED: ("danger", pgettext_lazy("esd.check", "İmza ləğv edilib")),
    Verdict.EXPIRED: ("warning", pgettext_lazy("esd.check", "İmza müddətindən kənarda atılıb")),
    Verdict.UNKNOWN_SIGNER: ("warning", pgettext_lazy("esd.check", "Bu universitetin imzası deyil")),
    Verdict.NO_SIGNATURE: ("warning", pgettext_lazy("esd.check", "Faylda imza yoxdur")),
    Verdict.UNREADABLE: ("danger", pgettext_lazy("esd.check", "Fayl oxunmur")),
}
_KINDS = {"org_seal": CopyKind.SEAL.label, "person": CopyKind.SIGNATURE.label}


def _verdict(value) -> dict:
    tone, label = VERDICTS[value]
    return {"value": value.value, "tone": tone, "label": str(label)}


def _name(subject: str) -> str:
    """«CN=Nigar Həsənova,O=…» → «Nigar Həsənova»; başqa formatda olan ad olduğu kimi qalır."""
    try:
        names = x509.Name.from_rfc4514_string(subject).get_attributes_for_oid(NameOID.COMMON_NAME)
    except ValueError:
        return subject
    return str(names[0].value) if names else subject


def _moment(value) -> dict:
    label = timezone.localtime(value).strftime("%d.%m.%Y %H:%M") if value else ""
    return {"signed_at": value.isoformat() if value else None, "signed_label": label}


def check(version, *, organization, user) -> dict:
    """Versiyanın son imzalanmış nüsxəsinin nəticəsi; ``version`` baxanın gördüyü versiya olmalıdır."""
    copies = version.signed_copies.count()
    if not copies:
        raise EsdError("conflict.unsigned", pgettext("esd.error", "Bu versiyada elektron imza yoxdur."))
    limited, _retry = record_rate_limit_hit("esd_signature_check", RATE, user.pk)
    busy = EsdError(
        "limit.busy", pgettext("esd.error", "Hazırda çox sayda fayl yoxlanılır. Bir az sonra yenidən yoxlayın.")
    )
    if limited:
        raise busy
    try:
        source = signed_copies.current_input(version)
    except vault.VaultError as exc:
        raise EsdError(
            "file.damaged", pgettext("esd.error", "Fayl açılmadı: bütövlük yoxlaması uğursuzdur. RİM-ə bildirin.")
        ) from exc
    report = inspect_pdf(source.data, organization=organization)
    if report.verdict is Verdict.BUSY:
        raise busy
    #: Fayl yüklənəndə içində olan imzalar əvvəldə gəlir.
    earlier = len(report.signatures) - copies
    return {
        "verdict": _verdict(report.verdict),
        "signatures": [
            {
                "signer": _name(row.signer),
                "kind": str(_KINDS.get(str(row.kind), "")),
                **_moment(row.recorded_time or row.claimed_time),
                "verdict": _verdict(row.verdict),
                "earlier": index < earlier,
            }
            for index, row in enumerate(report.signatures)
        ],
    }


__all__ = ["check"]
