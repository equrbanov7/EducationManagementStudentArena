"""accounts auth view paketi — login."""

from urllib.parse import urlencode, urlsplit

from django.conf import settings
from django.contrib.auth.views import LoginView, PasswordResetConfirmView, PasswordResetView
from django.db import transaction
from django.shortcuts import redirect, render
from django.urls import reverse, reverse_lazy
from django.utils.translation import pgettext
from django.views.generic.edit import FormView

from apps.accounts.models import EmailOTP, ProfileRole
from core.rate_limit import clear_rate_limit, is_rate_limited, normalize_rate_identity, record_rate_limit_hit
from core.security_metrics import record_security_event
from core.utils import get_auth_otp_expiry_minutes, get_auth_otp_expiry_seconds, get_client_ip

from ... import new_device_notice
from ...forms import CustomLoginForm, CustomPasswordResetForm, OTPPasswordResetCodeForm, OTPPasswordResetConfirmForm
from ...middleware import POST_LOGIN_REDIRECT_GUARD_SESSION_KEY
from ...services import get_otp_timer_context
from ...services.account_block_notice import blocked_login_notice
from ...session_policy import apply_remember, pop_ended_notice, remember_offered
from ...tokens import password_reset_token_generator
from ._shared import (
    _clear_login_rate_limits_after_password_reset,
    _ensure_auth_device_cookie,
    _get_auth_device_id,
    _ip_rate_limited_and_recorded,
    _login_limit_keys,
    _note_failed_login_ip,
    _sanitize_auth_redirect_target,
    _superadmin_escape_under_login_limit,
)
from .constants import (
    AUTH_RATE_LIMIT_MESSAGE,
    LOGIN_LIMIT_SCOPE_DEVICE,
    OTP_SEND_IP_LIMIT_SCOPE,
    OTP_VERIFY_IP_LIMIT_SCOPE,
    PASSWORD_RESET_EMAIL_SESSION_KEY,
    logger,
    otp_send_ip_rate_limit,
    otp_verify_ip_rate_limit,
)

LOGIN_AUDIENCE_STUDENT = "student"
LOGIN_AUDIENCE_STAFF = "staff"

# Portal siniflənməsi: tələbə rolları vs əməkdaş (level >= moderator).
# Tələbə (10) / lead_student (aşağı) yalnız TƏLƏBƏ portalına; müəllim (50),
# imtahan mərkəzi (85), admin, owner və s. ƏMƏKDAŞ portalına düşür.
# ``alumni`` (arxiv, level 5) burada QAPI kimi deyil, yalnız TƏSNİFAT üçün var:
# siyahıda olmasaydı, son fallback onu ƏMƏKDAŞ portalına yazardı. Arxiv hesabın
# GİRİŞİ ``UserProfile.access_state='archived'`` ilə bağlanır (identity.py) —
# portal təsnifatı heç vaxt təhlükəsizlik qapısı deyil.
STUDENT_PORTAL_ROLE_NAMES = {"student", "lead_student", "alumni"}
STAFF_PORTAL_MIN_LEVEL = 40


def _membership_role_pairs(memberships):
    """``(normalizə olunmuş rol adı, level)`` cütləri — rolsuz sətirlər atılır."""
    pairs = []
    for membership in memberships:
        role = getattr(membership, "role", None)
        if role is None:
            continue
        name = ProfileRole.normalize_membership_role_name(role.name)
        pairs.append((name, getattr(role, "level", 0) or 0))
    return pairs


def _portal_role_pairs(user):
    """Portal təsnifatı üçün rol cütləri: əvvəlcə AKTİV, sonra bütün üzvlüklər.

    Deaktiv üzvlük GİRİŞ HÜQUQU vermir (o, ayrıca qapılarla yoxlanılır) — burada
    yalnız hesabın KİMLİYİ soruşulur: «bu, tələbədir, yoxsa əməkdaş?». Aktiv
    üzvlük yoxdursa deaktiv iz oxunur, çünki əks halda soft-delete/bərpa dövrü
    keçmiş TƏLƏBƏ rolsuz görünür və köhnə fallback onu ƏMƏKDAŞ portalına
    buraxırdı (QA Y-1, «Əlavə 2»).
    """
    from apps.organizations.models import Membership
    from apps.organizations.public import get_active_memberships
    from core.rls import bypass_rls

    with bypass_rls():
        pairs = _membership_role_pairs(get_active_memberships(user))
        if pairs:
            return pairs
        return _membership_role_pairs(
            Membership.objects.filter(user=user).select_related("role").order_by("-is_primary", "-role__level", "id")
        )


def classify_user_portal(user):
    """Autentifikasiya olunmuş istifadəçini "student"/"staff" portalına ayırır.

    KONTEKST-AZAD: aktiv-təşkilat konteksti login POST-unda hələ bağlanmadığı üçün
    üzvlüklər birbaşa (RLS bypass ilə) oxunur — yalnız istifadəçinin ÖZ üzvlükləri.
    Qayda: hər hansı ƏMƏKDAŞ-səviyyəli rol (>= moderator) → staff; yalnız tələbə
    rolları → student; rol yoxdursa / yalnız "member" → staff ("digərləri").
    """
    if not user or not getattr(user, "is_authenticated", False):
        return None
    if getattr(user, "is_superuser", False):
        return LOGIN_AUDIENCE_STAFF
    profile = getattr(user, "profile", None)
    if getattr(profile, "role", None) == ProfileRole.SUPERADMIN:
        return LOGIN_AUDIENCE_STAFF

    try:
        role_pairs = _portal_role_pairs(user)
    except Exception:  # noqa: BLE001 — siniflənmə heç vaxt login-i sındırmamalıdır.
        role_pairs = []

    staff_level = max(
        (level for (name, level) in role_pairs if name not in STUDENT_PORTAL_ROLE_NAMES),
        default=0,
    )
    if staff_level >= STAFF_PORTAL_MIN_LEVEL:
        return LOGIN_AUDIENCE_STAFF
    if any(name in STUDENT_PORTAL_ROLE_NAMES for (name, _level) in role_pairs):
        return LOGIN_AUDIENCE_STUDENT
    return LOGIN_AUDIENCE_STAFF


def _login_url_with_next(url_name, next_url):
    base = reverse(url_name)
    if next_url:
        return f"{base}?{urlencode({'next': next_url})}"
    return base


def _normalized_path(value):
    path = urlsplit(str(value or "")).path or "/"
    return f"{path.rstrip('/')}/"


class CustomLoginView(LoginView):
    """Login view with custom form and suspended-organization checks.

    ``audience`` (URL-dən ``as_view(audience=...)`` ilə təyin olunur) portalı
    müəyyən edir: "staff" (müəllim/əməkdaş) və ya "student" (tələbə). Təyin
    olunubsa, YANLIŞ portala düşən istifadəçi düzgün parol yazsa belə GİRƏ
    BİLMİR (form_valid-də bloklanır). ``None`` = neytral (köhnə uyğunluq).
    """

    template_name = "accounts/login.html"
    authentication_form = CustomLoginForm
    redirect_authenticated_user = True
    audience = None

    def get_context_data(self, **kwargs):
        """Inject brand-aware SEO metadata (no hard-coded product name).

        The login page is indexable and carries brand keywords; the title/
        description are built from the configured ``SITE_BRAND_NAME`` so the
        rebrand (Qərbi Kaspi Universiteti) flows through automatically.
        """
        context = super().get_context_data(**kwargs)
        brand = getattr(settings, "SITE_BRAND_NAME", "")
        next_url = context.get(self.redirect_field_name, "")
        student_cabinet_url = reverse("accounts:student_cabinet")
        staff_cabinet_url = reverse("accounts:staff_cabinet")
        audience = self.audience or self._resolve_login_audience(next_url, student_cabinet_url, staff_cabinet_url)
        context.setdefault("seo_title", f"Daxil ol | {brand}".strip(" |"))
        context.setdefault(
            "seo_description",
            f"{brand} hesabınıza daxil olun və kabinet, imtahan, kurs və "
            "idarəetmə bölmələrindən istifadə edin.".strip(),
        )
        context.update(
            {
                "login_audience": audience,
                "login_portal_message": self._audience_message(audience),
                # Sahib 2026-10-27: sessiya fəaliyyətsizlik / bağlı brauzer qaydası ilə bitibsə — səbəb bir dəfə.
                "session_ended_notice": pop_ended_notice(self.request) if self.request.method == "GET" else "",
                # Sahib 2026-12-08: «Məni yadda saxla» qutusu — açar söndürülübsə / portal əhatədə deyilsə gizli.
                "remember_me_offered": remember_offered(audience),
            }
        )
        # Sahib 2026-10-01: blok zamanı geri sayım. POST-da ``post()`` hesablayır; GET-də (səhifə
        # yeniləndi) cihaz/İP vedrəsi hələ doludursa sayğac yenə görünür.
        lockout = getattr(self, "lockout_seconds", None)
        if lockout is None and self.request.method == "GET":
            # Yalnız cihaz/İP vedrələri — istifadəçi adı ("") üzrə hesab vedrəsi hamıya aid olardı.
            device_keys = [key for key in _login_limit_keys(self.request, "") if key[1] == LOGIN_LIMIT_SCOPE_DEVICE]
            lockout = _lockout_seconds(device_keys)
        if lockout:
            context["lockout_seconds"] = lockout
            context["lockout_clock"] = "%02d:%02d" % divmod(lockout, 60)
        return context

    def _resolve_login_audience(self, next_url, student_cabinet_url, staff_cabinet_url):
        next_path = _normalized_path(next_url)
        student_paths = {
            _normalized_path(student_cabinet_url),
            _normalized_path(reverse("accounts:student_dashboard")),
        }
        staff_paths = {
            _normalized_path(staff_cabinet_url),
            _normalized_path(reverse("accounts:teacher_dashboard")),
            _normalized_path(reverse("accounts:cabinet")),
            _normalized_path(reverse("accounts:dashboard")),
        }
        if next_path in student_paths:
            return LOGIN_AUDIENCE_STUDENT
        if next_path in staff_paths:
            return LOGIN_AUDIENCE_STAFF
        return LOGIN_AUDIENCE_STAFF

    def _audience_message(self, audience):
        if audience == LOGIN_AUDIENCE_STUDENT:
            return pgettext(
                "accounts.login.audience",
                "Tələbə kabinetinə daxil olmaq üçün universitet hesabınızla giriş edin.",
            )
        return pgettext(
            "accounts.login.audience",
            "Müəllim və əməkdaş kabinetinə daxil olmaq üçün universitet hesabınızla giriş edin.",
        )

    def dispatch(self, request, *args, **kwargs):
        response = super().dispatch(request, *args, **kwargs)
        return _ensure_auth_device_cookie(request, response)

    def get_redirect_url(self):
        redirect_to = self.request.POST.get(
            self.redirect_field_name,
            self.request.GET.get(self.redirect_field_name),
        )
        return _sanitize_auth_redirect_target(self.request, redirect_to)

    # No ``get_success_url`` override: with no safe ``next``, login falls back to
    # ``LOGIN_REDIRECT_URL`` = the canonical ``/kabinet/`` entry, which then
    # role-routes on that follow-up request (where the org role context is bound)
    # — teaching staff → teacher cabinet, everyone else → the unified profile
    # cabinet. Resolving the role here (mid-login-POST) is unreliable because the
    # active-organization context is bound for the *previously anonymous* request.

    def post(self, request, *args, **kwargs):
        form = self.get_form()
        username = request.POST.get("username", "")
        password = request.POST.get("password", "")
        limit_keys = _login_limit_keys(request, username)

        for rate_spec, scope, *key_parts in limit_keys:
            is_limited, retry_after = is_rate_limited(scope, rate_spec, *key_parts)
            if is_limited:
                self.lockout_seconds = _lockout_seconds(limit_keys) or int(retry_after or 0) or None
                # F-01 (2026-09-13): qaçış yolu ayrıca dar vedrəyə bağlıdır və
                # uğursuz cəhdlər normal limiterdə də sayılır — bax _shared.py.
                superadmin_user = _superadmin_escape_under_login_limit(request, username, password, limit_keys)
                if superadmin_user is not None:
                    for _reset_rate, reset_scope, *reset_key_parts in limit_keys:
                        clear_rate_limit(reset_scope, *reset_key_parts)
                    form.user_cache = superadmin_user
                    logger.warning(
                        "Cleared login rate limit after successful superadmin authentication",
                        extra={
                            "username": normalize_rate_identity(username),
                            "auth_device": _get_auth_device_id(request),
                            "client_ip": get_client_ip(request) or "unknown",
                        },
                    )
                    return self.form_valid(form)

                form.add_error(None, AUTH_RATE_LIMIT_MESSAGE)
                record_security_event("login_locked")
                response = self.render_to_response(self.get_context_data(form=form), status=429)
                if retry_after:
                    response.headers["Retry-After"] = str(retry_after)
                return response

        if form.is_valid():
            for _rate_spec, scope, *key_parts in limit_keys:
                clear_rate_limit(scope, *key_parts)
            return self.form_valid(form)

        # 2026-10-03 (sahib): parol DOĞRUDUR, amma hesab dayandırılıb → sessiya AÇILMIR, yalnız səbəb və
        # «blokdan çıxmaq üçün kimə yaxınlaşmalı» göstərilir (parol səhvdirsə adi xəta qalır).
        notice = blocked_login_notice(username, password)
        if notice is not None:
            context = {"notice": notice, "login_url": request.path}
            return render(request, "accounts/account_blocked.html", context, status=403)

        for rate_spec, scope, *key_parts in limit_keys:
            record_rate_limit_hit(scope, rate_spec, *key_parts)
        _note_failed_login_ip(request, username)
        record_security_event("login_failed")
        # Bu cəhd limiti doldurdusa geri sayım DƏRHAL görünsün (növbəti cəhdi gözləmədən). Status
        # dəyişmir (200) — növbəti cəhd əvvəlki kimi 429 alır.
        self.lockout_seconds = _lockout_seconds(limit_keys)
        return self.form_invalid(form)

    def _wrong_portal_message(self):
        if self.effective_audience() == LOGIN_AUDIENCE_STUDENT:
            return pgettext(
                "accounts.login.gate",
                "Bu giriş yalnız tələbələr üçündür. Müəllim və əməkdaşlar müəllim giriş "
                "səhifəsindən istifadə etməlidir.",
            )
        return pgettext(
            "accounts.login.gate",
            "Bu giriş müəllim və əməkdaşlar üçündür. Tələbələr tələbə giriş səhifəsindən " "istifadə etməlidir.",
        )

    def effective_audience(self):
        """Qapının müqayisə edəcəyi portal — HEÇ VAXT ``None`` deyil.

        2026-09-02 audit (P1-1): qapı əvvəllər yalnız ``self.audience`` təyin
        olunanda işləyirdi.  Neytral ``POST /accounts/login/`` (``login_portal``
        → ``audience=None``) isə hər hesabı — TƏLƏBƏ də daxil — buraxırdı, yəni
        tələbə/əməkdaş ayrımı server tərəfdə DEYİL, sadəcə UI konvensiyası idi.

        İndi neytral endpoint FAIL-CLOSED-dur: portal təyin olunmayıbsa
        ƏMƏKDAŞ portalı fərz edilir, ona görə tələbə hesabı bu yoldan GİRƏ
        BİLMİR və düzgün portala yönləndirilir.  Legacy əməkdaş klientləri
        işləməyə davam edir.
        """
        return self.audience or LOGIN_AUDIENCE_STAFF

    def form_valid(self, form):
        # Portal qapısı: doğru parol yazılsa da, yanlış portala düşən istifadəçi
        # LOGIN OLUNMADAN geri qaytarılır (form_invalid) — səhv + düzgün portal ipucu ilə.
        audience = self.effective_audience()
        portal = classify_user_portal(form.get_user())
        if portal and portal != audience:
            form.add_error(None, self._wrong_portal_message())
            return self.form_invalid(form)
        response = super().form_valid(form)
        self.request.session[POST_LOGIN_REDIRECT_GUARD_SESSION_KEY] = True
        # Sahib 2026-12-08: «Məni yadda saxla» — ``login()`` sessiyanı yenilədikdən SONRA; ilk giriş / admin OTP
        # addımları eyni sessiyada gedir, qeyd onlardan keçir. Superadmin qaçış yolunda ``cleaned_data`` yoxdur.
        apply_remember(self.request, form.get_user(), bool(getattr(form, "cleaned_data", {}).get("remember_me")))
        # Sahib 2026-12-22: tanınmayan cihazdan girişdə hesab sahibinə sistem bildirişi (``new_device_notice``).
        new_device_notice.on_login(self.request, form.get_user(), device_id=_get_auth_device_id(self.request))
        return response


def _lockout_seconds(limit_keys):
    """Dolmuş vedrələrdən ƏN UZUN gözləmə (saniyə) — heç biri dolmayıbsa ``None``."""
    waits = []
    for rate_spec, scope, *key_parts in limit_keys:
        limited, retry_after = is_rate_limited(scope, rate_spec, *key_parts)
        if limited:
            waits.append(max(1, int(retry_after or 60)))
    return max(waits) if waits else None


def login_portal(request):
    """Generic ``/accounts/login/`` — GET portal SEÇİMİ (tələbə vs müəllim/əməkdaş).

    Artıq birbaşa login forması göstərmir; iki ayrı portala yönləndirir. POST
    (legacy klientlər) hələ qəbul olunur, amma ARTIQ ROL QAPILIDIR: audience
    təyin olunmadığından ``CustomLoginView.effective_audience()`` əməkdaş
    portalını fərz edir, yəni TƏLƏBƏ hesabı bu yoldan girə bilmir
    (2026-09-02 audit, P1-1). ``next`` hər iki portala ötürülür.
    """
    if request.method == "POST":
        return CustomLoginView.as_view()(request)
    next_url = _sanitize_auth_redirect_target(request, request.GET.get("next")) or ""
    if request.user.is_authenticated:
        from apps.accounts.views.dashboard import resolve_cabinet_url

        # QA 2026-12-19 (J/B3): sessiya bitəndən sonra başqa tabda yenidən daxil olan istifadəçi «Yenidən daxil ol»
        # ilə gələndə kabinetin ana səhifəsinə yox, işlədiyi səhifəyə (təhlükəsiz ``next``) qayıtsın.
        return redirect(next_url or resolve_cabinet_url(request.user))
    context = {
        "next": next_url,
        "session_ended_notice": pop_ended_notice(request),
        "staff_login_url": _login_url_with_next("accounts:staff_login", next_url),
        "student_login_url": _login_url_with_next("accounts:student_login", next_url),
    }
    response = render(request, "accounts/login_portal.html", context)
    # Cihaz kukisi login-öncəsi (portal seçimi) mərhələsində qurulsun ki, sonrakı
    # login POST-unda rate-limit/cihaz izləməsi üçün əlçatan olsun.
    return _ensure_auth_device_cookie(request, response)


def _rate_limited_form_response(view, retry_after):
    """Form səhifəsini 429 + ``Retry-After`` ilə göstər (login ilə eyni mesaj)."""
    form = view.get_form()
    form.add_error(None, AUTH_RATE_LIMIT_MESSAGE)
    response = view.render_to_response(view.get_context_data(form=form), status=429)
    if retry_after:
        response.headers["Retry-After"] = str(retry_after)
    return response


class NamespacedPasswordResetView(PasswordResetView):
    """Password reset view that sends an OTP and keeps the reset on-site."""

    template_name = "accounts/password_reset.html"
    form_class = CustomPasswordResetForm
    subject_template_name = "accounts/password_reset_subject.txt"
    email_template_name = "accounts/password_reset_email.txt"
    html_email_template_name = "accounts/password_reset_email.html"
    success_url = reverse_lazy("accounts:password_reset_done")
    # 2026-10-25: linkin ömrü = OTP ömrü (``apps/accounts/tokens.py``); əvvəl mühitin 300 saniyəsi idi.
    token_generator = password_reset_token_generator

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        context["otp_expiry_minutes"] = get_auth_otp_expiry_minutes()
        return context

    def post(self, request, *args, **kwargs):
        # F-09 (2026-09-13): parol-bərpa OTP göndərişi üçün İP qapısı — e-poçt
        # üzrə saatlıq hədd bir İP-dən fərqli ünvanlara «spray»-i dayandırmırdı.
        limited, retry_after = _ip_rate_limited_and_recorded(request, OTP_SEND_IP_LIMIT_SCOPE, otp_send_ip_rate_limit())
        if limited:
            return _rate_limited_form_response(self, retry_after)
        return super().post(request, *args, **kwargs)

    def form_valid(self, form):
        response = super().form_valid(form)
        if getattr(form, "delivery_failed", False):
            # SMTP məktubu qəbul etmədi — «göndərdik» səhifəsinə aparmırıq (kod da silinib, təkrar cəhd dərhal
            # yeni məktub verir). Bu cavab yalnız real SMTP nasazlığında fərqlənir; hücumçu onu yarada bilmir.
            self.request.session.pop(PASSWORD_RESET_EMAIL_SESSION_KEY, None)
            form.add_error(None, form.delivery_failed_message)
            return self.form_invalid(form)
        reset_users = getattr(form, "password_reset_users", [])
        if reset_users:
            reset_email = EmailOTP.normalize_email(form.cleaned_data["email"])
            self.request.session[PASSWORD_RESET_EMAIL_SESSION_KEY] = reset_email
        else:
            self.request.session.pop(PASSWORD_RESET_EMAIL_SESSION_KEY, None)
        return response


class NamespacedPasswordResetDoneView(FormView):
    template_name = "accounts/password_reset_done.html"
    form_class = OTPPasswordResetCodeForm
    success_url = reverse_lazy("accounts:password_reset_complete")

    def get_reset_email(self):
        return EmailOTP.normalize_email(self.request.session.get(PASSWORD_RESET_EMAIL_SESSION_KEY, ""))

    def get_form_kwargs(self):
        kwargs = super().get_form_kwargs()
        kwargs["email"] = self.get_reset_email()
        return kwargs

    def post(self, request, *args, **kwargs):
        # F-09 (2026-09-13): kod yoxlaması üçün İP qapısı (OTP başına 5 cəhd
        # hədd-i qalır; bu, çoxlu e-poçt üzrə paralel təxmini dayandırır).
        limited, retry_after = _ip_rate_limited_and_recorded(
            request, OTP_VERIFY_IP_LIMIT_SCOPE, otp_verify_ip_rate_limit()
        )
        if limited:
            return _rate_limited_form_response(self, retry_after)
        return super().post(request, *args, **kwargs)

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        reset_email = self.get_reset_email()
        if reset_email:
            context.update(get_otp_timer_context(email=reset_email, purpose=EmailOTP.Purpose.PASSWORD_RESET))
        else:
            context["otp_expires_at"] = None
            context["otp_expiry_seconds"] = get_auth_otp_expiry_seconds()
        context["otp_expiry_minutes"] = get_auth_otp_expiry_minutes()
        context["password_reset_email"] = reset_email
        return context

    def form_valid(self, form):
        # Audit 2026-09-13 backend F-07 (2026-09-14): parol + `mark_self_service_password_set`
        # + OTP «istifadə olundu» işarələri bir tranzaksiyada — yarımçıq halda OTP
        # təkrar işlənə və ya parol dəyişməmiş qalıb OTP «yanmış» ola bilərdi.
        with transaction.atomic():
            user = form.save()
        _clear_login_rate_limits_after_password_reset(self.request, user)
        self.request.session.pop(PASSWORD_RESET_EMAIL_SESSION_KEY, None)
        return super().form_valid(form)


class NamespacedPasswordResetConfirmView(PasswordResetConfirmView):
    """Password reset confirm view with namespaced completion redirect."""

    template_name = "accounts/password_reset_confirm.html"
    form_class = OTPPasswordResetConfirmForm
    token_generator = password_reset_token_generator
    success_url = reverse_lazy("accounts:password_reset_complete")

    def get_context_data(self, **kwargs):
        context = super().get_context_data(**kwargs)
        if getattr(self, "user", None) is not None and getattr(self.user, "is_authenticated", False):
            context.update(get_otp_timer_context(self.user, purpose=EmailOTP.Purpose.PASSWORD_RESET))
        else:
            context["otp_expires_at"] = None
            context["otp_expiry_minutes"] = get_auth_otp_expiry_minutes()
            context["otp_expiry_seconds"] = get_auth_otp_expiry_seconds()
        return context

    def form_valid(self, form):
        response = super().form_valid(form)
        user = getattr(form, "user", None) or getattr(self, "user", None)
        if user is not None:
            _clear_login_rate_limits_after_password_reset(self.request, user)
        self.request.session.pop(PASSWORD_RESET_EMAIL_SESSION_KEY, None)
        return response
