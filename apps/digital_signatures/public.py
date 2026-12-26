"""digital_signatures modulunun PUBLIC API fasadı — başqa app-lar YALNIZ buradan import edir.

* ``seal_pdf(pdf_bytes, *, organization, reason, actor=None, signing_time=None) -> bytes`` — qurumun möhürü;
* ``has_active_seal(organization) -> bool`` — möhür vurmaq mümkündürmü;
* ``inspect_pdf(pdf_bytes, *, organization) -> PdfInspection`` — fayldakı imzaların yoxlanması (istisna atmır);
* ``Verdict`` — yekun nəticənin açarları; ``SealingError`` / ``NoActiveSealError`` / ``DigitalSignatureError``.

Bu daxili imza universitetin öz qaydaları ilə qüvvədədir, dövlət tərəfindən tanınan gücləndirilmiş imza DEYİL —
istifadəçi mətnində əksini yazmayın.

Növbəti mərhələ bura iki funksiya ƏLAVƏ edəcək (mövcud imzalar dəyişmir): ``prepare_person_signature(...)`` —
faylı hazırlayıb brauzerdə imzalanacaq məlumatı qaytarır, ``complete_person_signature(...)`` — brauzerdən gələn
imzanı fayla yerləşdirir (``services.sealing`` şərhi). Model tərəfi hazırdır: ``SigningCertificate.kind="person"``,
``owner``, ``key_wrap="passphrase"`` + ``key_params``.

Asılılıq istiqaməti: verification → digital_signatures (əksinə YOX).
"""

from .services.errors import DigitalSignatureError, NoActiveSealError, SealingError
from .services.inspection import PdfInspection, SignatureReport, Verdict, inspect_pdf
from .services.sealing import has_active_seal, seal_pdf

__all__ = [
    "DigitalSignatureError",
    "NoActiveSealError",
    "PdfInspection",
    "SealingError",
    "SignatureReport",
    "Verdict",
    "has_active_seal",
    "inspect_pdf",
    "seal_pdf",
]
