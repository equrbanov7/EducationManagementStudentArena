"""«Bildiriş göndər»: seçilən alıcı qruplarında neçə nəfər var (sahib 2026-12-19).

Yalnız oxuyur; qapı göndərişlə eynidir — bölmə (`publish-notification`) icazəsi yoxdursa 404, hər hədəf
`resolve_notification_recipients` ilə (icazəsiz hədəf 0) həll olunur.
"""

from django.contrib.auth.decorators import login_required
from django.http import Http404, JsonResponse
from django.views.decorators.http import require_GET

from ...models import UserProfile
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
