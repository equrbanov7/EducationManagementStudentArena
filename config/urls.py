# config/urls.py
import re

from django.conf import settings
from django.contrib import admin
from django.shortcuts import redirect
from django.urls import include, path, re_path, reverse_lazy

from apps.monitoring.views_security_txt import security_txt
from core.jsi18n import javascript_catalog
from core.media_views import protected_media
from core.seo_views import (
    GOOGLE_SITE_VERIFICATION_FILENAME,
    ROOT_ASSET_MAP,
    google_site_verification,
    robots_txt,
    root_asset,
    site_webmanifest,
    sitemap_xml,
)
from core.views import handler400 as handler400  # noqa: F401
from core.views import handler403 as handler403  # noqa: F401
from core.views import handler404 as handler404  # noqa: F401
from core.views import handler500 as handler500  # noqa: F401
from core.views import health_check, license_beacon, metrics_view, ping, test_error

admin.site.site_url = reverse_lazy("home")


# URL auditi WP9a (2026-10-10): ölü marşrutlar silindi — `blog/` köhnə ləqəbləri (A1) və `api/v1/` canlı
# imtahan sarğısı (A4). `exmas/` yazı səhvi yönləndirməsi QALIR: 2026-07-06 imtahan zalında tələbələr
# «/exmas/final» yazırdı (bax test_final_exam_center_page).


def legacy_exmas_redirect(request, path=""):
    suffix = path.strip("/")
    target = "/exams/"
    if suffix:
        target = f"/exams/{suffix}/"
    query_string = request.META.get("QUERY_STRING")
    if query_string:
        target = f"{target}?{query_string}"
    return redirect(target)


# Allow the admin URL to be relocated away from the default /admin/ path via
# the ADMIN_URL_PREFIX setting (e.g. set to "manage/" in production to avoid
# exposing the well-known endpoint).
_admin_prefix = getattr(settings, "ADMIN_URL_PREFIX", "admin/").lstrip("/")

# Well-known root-path SEO files.  Crawlers and browsers request these at
# the site root; the views below either serve generated content (robots.txt,
# sitemap.xml, the web manifest) or 301-redirect to the cache-busted static
# brand asset (favicon.ico, logo.png, og-image.jpg, ...).
_seo_urlpatterns = [
    path(GOOGLE_SITE_VERIFICATION_FILENAME, google_site_verification, name="google_site_verification"),
    path("robots.txt", robots_txt, name="robots_txt"),
    # SOC 2026-12-15: RFC 9116 (SECURITY_TXT_CONTACT boşdursa 404).
    path(".well-known/security.txt", security_txt, name="security_txt"),
    path("sitemap.xml", sitemap_xml, name="sitemap_xml"),
    path("site.webmanifest", site_webmanifest, name="site_webmanifest"),
] + [
    path(asset_name, root_asset, {"asset_name": asset_name}, name=f"root_asset_{asset_name}")
    for asset_name in ROOT_ASSET_MAP
]

urlpatterns = [
    path(_admin_prefix, admin.site.urls),
    path("i18n/", include("django.conf.urls.i18n")),
    # Perf auditi 2026-09-13 F-11: `/jsi18n/` hər səhifədə dinamik render
    # olunurdu (83 KB, `Cache-Control` yox → brauzer hər dəfə yenidən yükləyir).
    # Parametrsiz sorğu: `private, max-age=1h` + `Vary: Cookie, Accept-Language`.
    # Redis-də `cache_page` QƏSDƏN yoxdur (`Vary: Cookie` ilə açar hər sessiyaya
    # ayrı olardı → Redis DB1 dolardı). 2026-10-07: şablonlar `?l=<dil>&v=<kataloq
    # hash-i>` verir — həmin URL 1 il `immutable`, proses daxilində bir dəfə qurulur
    # (bax core/jsi18n.py).
    path("jsi18n/", javascript_catalog, name="javascript-catalog"),
    *_seo_urlpatterns,
    # Public contact page (registered before catch-all blog urls so /contact/ resolves first)
    path("", include("apps.contact.urls")),
    # Sənəd yoxlaması (2026-10-18): publik /yoxla/<kod>/ + əməkdaş /sened-yoxlamasi/ (blog catch-all-dan ƏVVƏL).
    path("", include("apps.verification.urls")),
    # Trial-exam ("sınaq imtahanı") request — login-required student form.
    # Registered before the catch-all blog urls so /trial-exam/ resolves first.
    path("", include(("apps.trial_exams.urls", "trial_exams"), namespace="trial_exams")),
    # Anonim müəllim qiymətləndirmə sorğusu (tələbə səthi + kampaniya idarəsi POST-u).
    path("sorgu/", include(("apps.surveys.urls", "surveys"), namespace="surveys")),
    path("", include("apps.blog.urls")),
    path("", include("apps.live_exam.urls")),
    path("courses/", include("apps.courses.urls")),
    path("assignments/", include("apps.assignments.urls")),
    path("projects/", include("apps.projects.urls")),
    path("labs/", include("apps.labs.urls")),
    # accounts
    path("accounts/", include(("apps.accounts.urls", "accounts"), namespace="accounts")),
    # registrar — elektron jurnal (müəllim üzü)
    path("jurnal/", include(("apps.registrar.urls", "registrar"), namespace="registrar")),
    # 25% təkrar imtahan / alt qrup müraciəti (2026-10-18) — /jurnal/ xaricində: tələbə evdən də müraciət edir
    path("tekrar-imtahan/", include(("apps.registrar.retake_urls", "retake"), namespace="retake")),
    # exams
    re_path(r"^exmas/?$", legacy_exmas_redirect, name="legacy_exmas_redirect"),
    re_path(r"^exmas/(?P<path>.*)$", legacy_exmas_redirect, name="legacy_exmas_path_redirect"),
    path("exams/", include(("apps.exams.urls", "exams"), namespace="exams")),
    # dərs yükü (tədris tapşırığı) — profil bölmələrinin JSON səthi
    path("ders-yuku/", include(("apps.workload.urls", "workload"), namespace="workload")),
    # avtomatik dərs cədvəli generatoru (schedule.manage) — müstəqil səhifələr + JSON
    path("cedvel-generatoru/", include(("apps.timetable.urls", "timetable"), namespace="timetable")),
    # fənn qovluğu — yalnız icazə qapılı fayl endirmələri (ekranlar profil bölmələridir)
    path("fenn-qovlugu/", include(("apps.subject_folder.urls", "subject_folder"), namespace="subject_folder")),
    # appeals (imtahan apellyasiyaları)
    path("appeals/", include(("apps.appeals.urls", "appeals"), namespace="appeals")),
    # müraciətlər (Müraciətlər paneli — JSON/fayl endpoint-ləri; ekran profil bölməsidir)
    path("muracietler/", include(("apps.applications.urls", "applications"), namespace="applications")),
    # Elektron sənəd dövriyyəsi və daxili elektron imza mərkəzi (2026-12-27).
    path("sened-dovriyyesi/", include(("apps.esd.urls", "esd"), namespace="esd")),
    path(
        "elektron-imza/",
        include(("apps.digital_signatures.urls", "digital_signatures"), namespace="digital_signatures"),
    ),
    # elanlar (2026-10-06) — JSON uçları + idarə səhifələri; istifadəçi ekranı kabinet bölməsidir
    path("elanlar/", include(("apps.announcements.urls", "announcements"), namespace="announcements")),
    # əmək müqavilələri (2026-10-19) — JSON uçları + Excel; ekranlar kabinet bölmələridir
    path("kadrlar/muqavileler/", include(("apps.hr_contracts.urls", "hr_contracts"), namespace="hr_contracts")),
    # organizations
    path(
        "organizations/",
        include(("apps.organizations.urls", "organizations"), namespace="organizations"),
    ),
    # audit
    path("audit/", include(("apps.audit.urls", "audit"), namespace="audit")),
    # notifications
    path(
        "notifications/",
        include(("apps.notifications.urls", "notifications"), namespace="notifications"),
    ),
    # Mobil tətbiq: bildiriş qutusu JSON + push cihaz qeydiyyatı (2026-10-25, docs/api/PUSH_NOTIFICATIONS.md)
    path(
        "api/notifications/",
        include(("apps.notifications.api_urls", "notifications_api"), namespace="notifications_api"),
    ),
    # AI assistant API
    path("api/ai-assistant/", include(("apps.ai_assistant.urls", "ai_assistant"), namespace="ai_assistant")),
    # Sistem Monitorinqi (superadmin-only; server-side icazə + audit).
    path("api/superadmin/monitoring/", include(("apps.monitoring.urls", "monitoring"), namespace="monitoring")),
    path("health/", health_check, name="health_check"),
    path("ping/", ping, name="ping"),
    path("metrics/", metrics_view, name="metrics"),
    # Lisenziya canary qəbulu — icazəsiz nüsxələr buraya siqnal verir (core.license_gate).
    path("sistem/lisenziya-siqnali/", license_beacon, name="license_beacon"),
]

if settings.DEBUG:
    # Only expose this endpoint in development.  In production, triggering a
    # Sentry test error must not be possible by unauthenticated third parties.
    urlpatterns += [
        path("test-error/", test_error, name="test_error"),
    ]

# Always register the protected_media view so that Django can enforce
# authentication and return X-Accel-Redirect headers for authorised requests.
#
# In DEBUG mode or when SERVE_MEDIA=True (simple/staging), Django serves
# media files directly via FileResponse as a fallback.
#
# In production with MEDIA_ACCEL_REDIRECT_URL configured, the protected_media
# view performs auth checks and delegates actual file delivery to nginx via an
# X-Accel-Redirect header (the /internal_media/ internal location).  Nginx
# proxies /media/<private_path> to Django; if auth fails, Django returns
# 403/404; if auth passes, nginx serves the file at high performance without
# the response body passing through Python.
media_prefix = settings.MEDIA_URL.lstrip("/")
if media_prefix and not media_prefix.endswith("/"):
    media_prefix += "/"
urlpatterns += [
    re_path(
        rf"^{re.escape(media_prefix)}(?P<path>.*)$",
        protected_media,
        name="protected_media",
    )
]

# Django looks for these module-level names in ROOT_URLCONF when DEBUG=False
# to dispatch 4xx/5xx responses.  The aliased imports above ensure the names
# exist at module scope explicitly.  See Django docs: "Customizing error views".
