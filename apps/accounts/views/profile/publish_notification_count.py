"""«Bildiriş göndər»: seçilən alıcı qruplarında neçə nəfər var (sahib 2026-12-19).

Yalnız oxuyur; qapı göndərişlə eynidir — bölmə (`publish-notification`) icazəsi yoxdursa 404, hər hədəf
`resolve_notification_recipients` ilə (icazəsiz hədəf 0) həll olunur.

Sahib 2026-12-22: «Bir nəfərə» rejiminin şəxs axtarışı da buradadır — eyni qapı, nəticə yalnız aktorun
bildiriş göndərə biləcəyi şəxslərdir (``services/notification_person.py``).
"""

from django.contrib.auth.decorators import login_required
from django.http import Http404, JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from ...models import UserProfile
from ...services.notification_person import search_people
from ...services.profile_actions import count_notification_recipients
from .._helpers import _role_capabilities


@login_required
@require_GET
def publish_notification_recipient_count(request):
    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    capabilities = _role_capabilities(request.user, profile)
    if "publish-notification" not in capabilities["allowed_sections"]:
        raise Http404
    targets = [t.strip() for t in request.GET.getlist("t") if t.strip()]
    return JsonResponse({"count": count_notification_recipients(request, capabilities, targets)})


@never_cache
@login_required
@require_GET
def publish_notification_person_search(request):
    from core.tenancy import get_request_organization

    profile, _ = UserProfile.objects.get_or_create(user=request.user)
    capabilities = _role_capabilities(request.user, profile)
    if "publish-notification" not in capabilities["allowed_sections"]:
        raise Http404
    query = (request.GET.get("q") or "").strip()[:100]
    results = search_people(request.user, capabilities, get_request_organization(request), query)
    return JsonResponse({"results": results})
