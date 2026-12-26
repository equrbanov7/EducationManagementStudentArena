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


class PersonalSignatureError(DigitalSignatureError):
    """Şəxsi imza əməliyyatı rədd edildi. ``str()`` — istifadəçiyə göstərilən mətn, ``code`` — sabit açar.

    Açarın birinci hissəsi növdür: ``permission``, ``limit``, ``conflict``, ``field``, ``not_found``, ``setup``.
    """

    def __init__(self, code: str, message: str):
        super().__init__(code, message)
        self.code = code
        self.message = message

    def __str__(self) -> str:
        return str(self.message)
