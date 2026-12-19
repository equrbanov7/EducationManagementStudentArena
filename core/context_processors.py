"""
Core context processors.

``seo_context`` exposes a single ``seo`` dictionary to every template so the
shared ``partials/_seo_head.html`` head fragment can render correct meta
tags, canonical URLs, Open Graph / Twitter cards, hreflang links and
JSON-LD structured data without each view having to pass SEO data manually.

Per-page overrides
------------------
Any view may override individual values by adding ``seo_*`` keys to its own
template context, e.g.::

    return render(request, "blog/about.html", {
        "seo_title": "Haqqımızda — Qərbi Kaspi Universiteti",
        "seo_description": "Universitet və missiyamız.",
    })

The processor merges those overrides on top of the site-wide defaults, so a
view only needs to specify what differs.  It performs **no** database
queries — everything is derived from ``settings`` and the ``request``.
"""

from __future__ import annotations

from django.conf import settings
from django.templatetags.static import static
from django.utils.translation import pgettext, pgettext_lazy

from core.jsi18n import jsi18n_url

# Registered as a literal so makemessages extracts the default brand name into
# the "brand" context; the runtime pgettext(...) below then resolves the active
# translation for the configured SITE_BRAND_NAME (az/en/ru/tr).
_DEFAULT_BRAND_TRANSLATABLE = pgettext_lazy("brand", "Qərbi Kaspi Universiteti")

# Canonical origin from SITE_URL (no trailing slash).
SITE_ORIGIN = getattr(settings, "SITE_URL", "https://127.0.0.1").rstrip("/")

# Brand / organization name reused across structured data + page titles.
# White-labelled per deployment via settings.SITE_BRAND_NAME (default: the
# Western Caspian University). Kept as a module attribute for backwards compat.
ORG_NAME = getattr(settings, "SITE_BRAND_NAME", "Qərbi Kaspi Universiteti")
# Deployment brand drives the SEO description — no hardcoded vendor name.
ORG_DESCRIPTION_AZ = (
    f"{ORG_NAME} — universitetlər, məktəblər, kurs mərkəzləri və müəllimlər üçün "
    "LMS, onlayn imtahan, elektron jurnal, qiymətləndirmə və analitika platforması."
)
ORG_DESCRIPTION_EN = (
    f"{ORG_NAME} is a modern LMS, education management and online exam platform "
    "for universities, schools, training centers, teachers and students."
)

# Default meta description per active language.
DEFAULT_DESCRIPTIONS = {
    "az": ORG_DESCRIPTION_AZ,
    "en": ORG_DESCRIPTION_EN,
    "ru": (
        f"{ORG_NAME} — современная платформа LMS, управления образованием и "
        "онлайн-экзаменов для университетов, школ и учебных центров."
    ),
    "tr": (f"{ORG_NAME}; üniversiteler, okullar ve kurs merkezleri için LMS, online sınav ve e-günlük platformudur."),
    # 2026-10-13 (gecə): alman dili.
    "de": (
        f"{ORG_NAME} — moderne Plattform für LMS, Bildungsverwaltung und Online-Prüfungen "
        "für Universitäten, Schulen und Bildungszentren."
    ),
}

DEFAULT_KEYWORDS = (
    f"{ORG_NAME}, LMS Azərbaycan, təhsil idarəetmə sistemi, onlayn imtahan "
    "sistemi, elektron jurnal, EdTech Azərbaycan, universitet idarəetmə "
    "sistemi, məktəb idarəetmə sistemi, kurs mərkəzi platforması"
)

# Official social profiles.  Leave empty until real, verified accounts
# exist — Google ignores (and may distrust) broken sameAs links.
SOCIAL_PROFILES: list[str] = []

# URL path prefixes that are tenant-scoped / private and must NOT be
# indexed.  Any request whose path starts with one of these gets a
# "noindex, nofollow" robots default (a stronger guarantee than robots.txt
# alone, which only discourages crawling, not indexing of linked URLs).
# A view under one of these prefixes can still opt back in by passing
# ``seo_robots="index, follow"`` in its render context.
NOINDEX_PREFIXES = (
    "/admin/",
    "/manage/",
    "/dashboard/",
    "/teacher/",
    "/student/",
    "/organization/",
    "/organizations/",
    "/api/",
    "/exams/",
    "/courses/",
    "/assignments/",
    "/projects/",
    "/labs/",
    "/notifications/",
    "/audit/",
    "/accounts/dashboard/",
    "/accounts/profile/",
    "/accounts/manage-roles/",
    "/accounts/superadmin/",
    "/i18n/",
    "/jurnal/",
    "/live/",
)


def _practical_exams_enabled() -> bool:
    # core app modullarını import etmir (shared-kernel) — açar core-dadır, apps.exams.features da onu oxuyur.
    from core import runtime_settings
    from core.runtime_settings_coding import KEY_PRACTICAL_ENABLED

    return runtime_settings.get_bool(KEY_PRACTICAL_ENABLED)


def _abs(path: str) -> str:
    """Return an absolute URL for a root-relative path or pass through an
    already-absolute URL unchanged."""
    if path.startswith(("http://", "https://")):
        return path
    return f"{SITE_ORIGIN}/{path.lstrip('/')}"


def seo_context(request):
    """Inject the ``seo`` dict consumed by ``partials/_seo_head.html``."""
    lang = getattr(request, "LANGUAGE_CODE", None) or settings.LANGUAGE_CODE
    lang = (lang or "az").split("-")[0]

    # Absolute canonical URL of the current page, without query string.
    # Crawlers should treat ?q=, ?page= etc. as the same canonical page.
    canonical = _abs(request.path)

    default_description = DEFAULT_DESCRIPTIONS.get(lang, ORG_DESCRIPTION_AZ)

    # Private/tenant pages default to noindex; public pages default to index.
    path = request.path
    is_private = any(path.startswith(p) for p in NOINDEX_PREFIXES)
    # Daxil olmuş istifadəçinin gördüyü HƏR səhifə şəxsidir (jurnal, kabinet) — ictimai yol kimi görünsə də
    # indekslənmir (QA-1 F17). Görünüşün ``seo_robots`` ilə açıq seçimi bundan üstündür.
    user = getattr(request, "user", None)
    if not is_private and user is not None and getattr(user, "is_authenticated", False):
        is_private = True
    default_robots = "noindex, nofollow" if is_private else "index, follow"

    # hreflang alternates.  The project serves all languages on the SAME
    # URLs (language is selected via cookie / Accept-Language), so every
    # alternate points at the current path.  x-default falls back to it too.
    languages = [code for code, _name in getattr(settings, "LANGUAGES", [])]
    hreflang = [(code, canonical) for code in languages]
    hreflang.append(("x-default", canonical))

    seo = {
        "site_name": ORG_NAME,
        "site_origin": SITE_ORIGIN,
        "lang": lang,
        "canonical": canonical,
        "title": ORG_NAME,
        "description": default_description,
        "keywords": DEFAULT_KEYWORDS,
        "robots": default_robots,
        "og_type": "website",
        "og_image": _abs(static("brand/og-image.jpg")),
        "twitter_card": "summary_large_image",
        "theme_color": "#0f766e",
        "hreflang": hreflang,
        "logo_url": _abs(static("brand/favicon-512x512.png")),
        "social_profiles": SOCIAL_PROFILES,
        # Per-page JSON-LD breadcrumb: list of (name, absolute_url) tuples.
        "breadcrumbs": [],
        # Whether to emit the homepage-only Organization/WebSite/Software
        # structured data.  Set True only on the home view.
        "is_home": False,
    }

    # Per-view overrides: a context processor cannot see a view's render()
    # context, so ``partials/_seo_head.html`` resolves ``seo_title`` /
    # ``seo_description`` / ``seo_breadcrumbs`` etc. itself, falling back to
    # the ``seo`` defaults provided here.
    return {
        "seo": seo,
        "SEO_ABS_ORIGIN": SITE_ORIGIN,
    }


def feature_flags(request):
    """Expose lightweight feature flags to templates."""
    from django.utils.functional import SimpleLazyObject

    from core import academic_rules

    return {
        # Sahib 2026-10-10: sərbəst iş / midterm 30 / 5+5 / «Aktivləşdir» / AI düyməsi — RİM tənzimləmələrindən.
        # Tənbəl: yalnız şablon oxuyanda hesablanır (runtime_settings keşli; testlərdə bazaya sorğu yoxdur).
        "academic_rules": SimpleLazyObject(academic_rules.snapshot),
        "exam_supervision_enabled": bool(getattr(settings, "EXAM_SUPERVISION_ENABLED", True)),
        "microsoft_clarity_project_id": getattr(settings, "MICROSOFT_CLARITY_PROJECT_ID", ""),
        # 2026-09-13 (Codex audit §11): session-replay YALNIZ anonim səhifələrdə;
        # kabinet (PII/qiymət/sənəd) yalnız MICROSOFT_CLARITY_AUTHENTICATED=true
        # ilə izlənir. Şablon (`partials/_microsoft_clarity.html`) bu bayrağa baxır.
        # 2026-09-25: anonim sorğu səhifələrində (/sorgu/) HEÇ VAXT — session-replay anonim formanı
        # daxil olmuş tələbənin kimliyi ilə yan-yana yazardı (təhlükəsizlik yoxlaması, info).
        "microsoft_clarity_enabled": bool(getattr(settings, "MICROSOFT_CLARITY_PROJECT_ID", ""))
        and not (getattr(request, "path", "") or "").startswith("/sorgu/")
        and (
            not getattr(getattr(request, "user", None), "is_authenticated", False)
            or bool(getattr(settings, "MICROSOFT_CLARITY_AUTHENTICATED", False))
        ),
        # 2026-12-19: «Sistem tənzimləmələri» açarı (söndür/yandır) — tək oxu nöqtəsi features-dədir.
        "practical_exams_enabled": _practical_exams_enabled(),
        # White-label brand + university (cabinet-only) mode for templates.
        # The brand name is run through pgettext so the same deployment shows the
        # university's name in the active language (az/en/ru/tr) when a
        # translation for the configured SITE_BRAND_NAME exists in the catalog;
        # otherwise it falls back to the configured (canonical) value.
        "site_brand_name": pgettext("brand", getattr(settings, "SITE_BRAND_NAME", "Qərbi Kaspi Universiteti")),
        "site_brand_short": getattr(settings, "SITE_BRAND_SHORT", "QKU"),
        "university_mode": bool(getattr(settings, "UNIVERSITY_MODE", True)),
        # Deployment contact addresses (footer / contact page) — env-configurable,
        # brand-neutral fallback. Avoids hardcoding a vendor inbox in templates.
        "contact_public_email": getattr(settings, "CONTACT_PUBLIC_EMAIL", ""),
        "contact_support_email": getattr(settings, "CONTACT_SUPPORT_EMAIL", ""),
        # Perf 2026-10-07: dil + kataloq hash-i ilə versiyalı `/jsi18n/` (1 il immutable).
        "jsi18n_src": jsi18n_url(),
    }
