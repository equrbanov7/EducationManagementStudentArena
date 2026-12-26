"""Modulun xətaları — mesajlarda açar, parol və ya sənəd məzmunu OLMUR."""


class DigitalSignatureError(Exception):
    """Modulun bütün gözlənilən xətalarının kökü."""


class KeyProtectionError(DigitalSignatureError):
    """Server açar dəsti yoxdur / yanlışdır və ya şifrlənmiş açar açılmır."""


class AuthorityError(DigitalSignatureError):
    """Sertifikat mərkəzi əməliyyatı mümkün deyil (artıq qurulub, qurulmayıb, səbəb yoxdur …)."""


class SealingError(DigitalSignatureError):
    """PDF-ə möhür vurmaq alınmadı."""


class NoActiveSealError(SealingError):
    """Təşkilatın işlək möhür sertifikatı yoxdur."""
