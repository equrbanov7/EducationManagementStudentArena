"""digital_signatures modulunun PUBLIC API fasadı — başqa app-lar YALNIZ buradan import edir.

* ``seal_pdf(pdf_bytes, *, organization, reason, actor=None, signing_time=None) -> bytes`` — qurumun möhürü; istifadəçinin
  yüklədiyi fayl əvvəlcə ``inspect_pdf``-dən keçməlidir (``seal_pdf`` faylı bu prosesdə oxuyur);
* ``has_active_seal(organization) -> bool`` — möhür vurmaq mümkündürmü;
* ``has_certificate_centre(organization) -> bool`` — imza mərkəzi ümumiyyətlə qurulubmu;
* ``inspect_pdf(pdf_bytes, *, organization, pool=Pool.STAFF) -> PdfInspection`` — fayldakı imzaların yoxlanması (istisna
  atmır; ayrıca limitli prosesdə). Girişsiz səhifələr ``Pool.PUBLIC`` verir. ``Verdict.BUSY`` — «sonra yoxlayın»;
* ``Verdict`` — yekun nəticənin açarları; ``SealingError`` / ``NoActiveSealError`` / ``DigitalSignatureError``.

Bu daxili imza universitetin öz qaydaları ilə qüvvədədir, dövlət tərəfindən tanınan gücləndirilmiş imza DEYİL —
istifadəçi mətnində əksini yazmayın.

İşçinin ŞƏXSİ imzası (açar brauzerdə yaranır, server onu və imza parolunu görmür) iki addımdır:

1. ``prepare_person_signature(pdf_bytes=, organization=, user=, reference=, proof=, reason="", request=None)`` →
   ``PreparedSignature``; ``.for_browser()`` JSON kimi brauzerə verilir. ``proof`` — ``SigningProof``: çağıran hesab
   parolunu VƏ Authenticator kodunu məhz bu istifadəçi və bu ``reference`` üçün indicə yoxlayıb (2 dəqiqə). Hazır
   yoxlama: ``confirm_identity(request, user=, organization=, reference=, password=, code=)``.
2. Brauzer: ``EMSPersonalSign.sign({prepared, password})`` → ``{signature}``
   (``digital_signatures/js/personal_sign.js``).
3. ``complete_person_signature(transaction_id=, pdf_bytes=, organization=, user=, reference=, signature=)`` →
   ``CompletedSignature`` (``pdf_bytes``, ``reference`` = ``esign:<uuid>``, ``sha256``, ``signed_at`` …).
   ``pdf_bytes`` — 1-ci addımdakı EYNİ baytlar. Nəticə olduğu kimi saxlanmalı, növbəti imzaya və sondakı möhürə
   giriş kimi məhz o verilməlidir; faylı yenidən yaratmaq əvvəlki imzaları itirir.

Rədd ``PersonalSignatureError`` ilə gəlir: ``str(exc)`` — istifadəçi mətni, ``exc.code`` — sabit açar.
``own_section_visible`` / ``centre_section_visible`` — kabinet menyusu; ``can_person_sign(user, organization)`` — düyməni göstərmək üçün; ``register_identity_checks`` — accounts üçündür.

Asılılıq istiqaməti: verification → digital_signatures → organizations (əksinə YOX).
"""

from .services.errors import DigitalSignatureError, NoActiveSealError, PersonalSignatureError, SealingError
from .services.identity import IdentityChecks, SigningProof, confirm_identity, register_identity_checks
from .services.inspection import PdfInspection, SignatureReport, Verdict, inspect_pdf
from .services.pdf_sandbox import Pool
from .services.personal_signing import (
    CompletedSignature,
    PreparedSignature,
    can_person_sign,
    complete_person_signature,
    prepare_person_signature,
)
from .services.sealing import has_active_seal, has_certificate_centre, seal_pdf
from .services.sections import centre_section_visible, own_section_visible

__all__ = [
    "CompletedSignature",
    "DigitalSignatureError",
    "IdentityChecks",
    "NoActiveSealError",
    "PdfInspection",
    "PersonalSignatureError",
    "Pool",
    "PreparedSignature",
    "SealingError",
    "SignatureReport",
    "SigningProof",
    "Verdict",
    "can_person_sign",
    "centre_section_visible",
    "complete_person_signature",
    "confirm_identity",
    "has_active_seal",
    "has_certificate_centre",
    "inspect_pdf",
    "own_section_visible",
    "prepare_person_signature",
    "register_identity_checks",
    "seal_pdf",
]
