"""Məxfi anonim sorğu (sahib 2026-12-03): respondent möhürü və onu aça bilən YEGANƏ hesab.

Sahibin tələbi: «hamıda anonim kimi görsün … gizlilik keçidinə vurduqdan sonra o cavabı kim verib görmək
mümkün olsun … tək məndə olacaq». Ona görə:

* ``Survey.confidential`` olan anonim sorğuda cavabın yanında (bufer ``payload["profile"]["seal"]`` →
  ``SurveySubmission.sealed``) respondentin id-si Fernet ilə şifrələnmiş saxlanılır. Açar ``SECRET_KEY``-dən
  törədilir (imtahan PIN-ləri ilə eyni tradeoff — açar fırlansa möhür açılmaz, cavab isə qalır).
* Möhürü açmaq, bayrağı görmək / qoymaq, iştirakçı adlarını görmək — YALNIZ :func:`is_identity_owner`.
  Rol, ``*`` icazəsi, superadmin, view-as BƏS DEYİL (FAIL-CLOSED).
* Digər bütün görünüşlər (idarəçi, nəticə baxanlar, ixrac) bu sorğunu adi anonim sorğu kimi görür:
  k-həddi, faizlər, şəxssiz ixrac — dəyişmir. Bu səthlərdə «məxfi» bayrağı da göstərilmir.
"""

from __future__ import annotations

from base64 import urlsafe_b64encode
from hashlib import sha256

from django.conf import settings

from cryptography.fernet import Fernet, InvalidToken

from ..constants import IDENTITY_OWNER_USERNAMES


def _fernet() -> Fernet:
    key = urlsafe_b64encode(sha256(f"survey-respondent-seal:{settings.SECRET_KEY}".encode()).digest())
    return Fernet(key)


def owner_usernames() -> tuple:
    configured = getattr(settings, "SURVEY_IDENTITY_OWNER_USERNAMES", None)
    names = configured if configured else IDENTITY_OWNER_USERNAMES
    return tuple(str(name).strip().casefold() for name in names if str(name).strip())


def is_identity_owner(user, request=None) -> bool:
    """Möhürü aça bilən hesabdırmı — yalnız siyahıdakı istifadəçi adı, view-as altında heç vaxt."""
    if user is None or not getattr(user, "is_authenticated", False) or not getattr(user, "is_active", True):
        return False
    if request is not None and getattr(request, "is_view_as", False):
        return False
    username = str(getattr(user, user.USERNAME_FIELD, "") or "").strip().casefold()
    return bool(username) and username in owner_usernames()


def seal(user_id) -> str:
    if not user_id:
        return ""
    return _fernet().encrypt(str(user_id).encode()).decode()


def unseal(token) -> int | None:
    if not token:
        return None
    try:
        raw = _fernet().decrypt(str(token).encode()).decode()
    except (InvalidToken, ValueError):
        return None
    try:
        return int(raw)
    except ValueError:
        return None


def seal_for(survey, user) -> str:
    """Göndəriş anında möhür — yalnız məxfi ANONİM sorğuda (şəxsli sorğuda respondent onsuz da var)."""
    if not (survey.anonymous and getattr(survey, "confidential", False)):
        return ""
    return seal(getattr(user, "pk", None))
