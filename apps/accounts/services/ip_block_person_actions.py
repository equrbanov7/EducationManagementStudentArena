"""«IP blokları → Riskli hesablar» sətir əməlləri (sahib 2026-12-22).

Monitorinq tətbiqi buraya ``apps.accounts.public`` fasadı ilə gəlir — yeni hüquq yaranmır:

* «Xəbərdarlıq göndər» — «Bildiriş göndər»in «Bir nəfərə» yolunun eynisidir (``profile_actions.send_to_person``):
  aktorun «Bildiriş göndər» bölməsi olmalıdır, şəxs onun göndəriş əhatəsində olmalıdır
  (``notification_person.resolve_person``), göndəriş audit jurnalına düşür, bildiriş «xəbərdarlıq» işarəlidir;
* «Hesabı dayandır» — yeni axın YOXDUR: mövcud «RİM mərkəzi» kartına keçid (``?rim_q=<istifadəçi adı>`` axtarışı
  dolu açır), yalnız aktorun ``user.block`` səlahiyyəti varsa.
"""

from __future__ import annotations

from django.urls import reverse

TITLE_MAX = 200
MESSAGE_MAX = 4000
WARNING_KIND = "ip_block_manual_warning"


class PersonWarningError(Exception):
    """İstifadəçiyə göstərilən (texniki olmayan) səbəb ilə rədd."""


def _capabilities(user):
    from ..models import UserProfile
    from ..views._helpers import _role_capabilities

    profile, _ = UserProfile.objects.get_or_create(user=user)
    return _role_capabilities(user, profile)


def can_warn_person(request) -> bool:
    try:
        return "publish-notification" in _capabilities(request.user)["allowed_sections"]
    except Exception:  # pragma: no cover - düymə görünməsin, səhifə yıxılmasın
        return False


def send_person_warning(request, *, person_id, title: str, message: str):
    """Bir nəfərə xəbərdarlıq bildirişi; uğurda alıcını qaytarır, əks halda ``PersonWarningError``."""
    from core.tenancy import get_request_organization

    from .notification_person import SEVERITY_WARNING, resolve_person
    from .profile_actions import send_to_person

    capabilities = _capabilities(request.user)
    if "publish-notification" not in capabilities["allowed_sections"]:
        raise PersonWarningError("Bildiriş göndərmək üçün icazəniz yoxdur.")
    title = (title or "").strip()[:TITLE_MAX]
    message = (message or "").strip()[:MESSAGE_MAX]
    if not title or not message:
        raise PersonWarningError("Başlığı və mətni yazın.")
    organization = get_request_organization(request)
    person = resolve_person(request.user, capabilities, organization, person_id)
    if person is None:
        raise PersonWarningError("Bu şəxsə bildiriş göndərə bilməzsiniz.")
    send_to_person(
        request,
        organization,
        person,
        title=title,
        message=message,
        metadata={"severity": SEVERITY_WARNING, "kind": WARNING_KIND},
    )
    return person


def account_block_url(request) -> str:
    """Mövcud «Hesabı dayandır» axınına keçidin əsası (sonuna istifadəçi adı əlavə olunur); hüquq yoxdursa ``""``."""
    try:
        from .rim import PERM_BLOCK, resolve_actor
        from .rim.activation import QUERY_PARAM

        if not resolve_actor(request).has(PERM_BLOCK):
            return ""
        return f"{reverse('accounts:profile')}?section=rim-center&{QUERY_PARAM}="
    except Exception:  # pragma: no cover
        return ""


__all__ = ["PersonWarningError", "account_block_url", "can_warn_person", "send_person_warning"]
