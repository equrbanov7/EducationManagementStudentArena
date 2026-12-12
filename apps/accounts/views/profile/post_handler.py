"""
POST-form handling for the profile page.

``user_profile`` is a GET-oriented context builder; this module isolates the
``request.method == "POST"`` branch. ``handle_profile_post`` returns either:

* an ``HttpResponse`` — the caller must return it immediately (redirect/JSON),
* or a ``dict`` of state overrides the caller merges before building the GET
  context (``active_section`` and the ``category_management_*`` forms).

Behavior is identical to the original inline block — this is a pure extraction.
"""

from django.contrib import messages
from django.contrib.auth import get_user_model, update_session_auth_hash
from django.core.exceptions import ValidationError
from django.shortcuts import redirect
from django.urls import reverse
from django.utils.translation import gettext as _
from django.utils.translation import pgettext_lazy

from apps.audit.public import log_action
from core import phone as phone_lib
from core.moderation.enforcement import screen_names
from core.upload_security import randomize_uploaded_filename

from ... import profile_hooks
from ...models import ProfileRole
from ...services.profile_actions import publish_system_notification
from .._helpers import _user_has_any_role

User = get_user_model()


def _resolve_phone(request, name, current):
    """Formada ``name`` göndərilməyibsə mövcud dəyər qalır; göndərilibsə ölkəyə görə yoxlanıb E.164 olur."""
    if name not in request.POST:
        return current
    return phone_lib.resolve_phone_update(request.POST, name, current)


def _log_password_change(request, *, method):
    """Şifrə dəyişməsini audit jurnalına yazır (təhlükəsizlik izi)."""
    from core.constants import AuditAction

    log_action(
        action=AuditAction.UPDATE,
        user=request.user,
        reason=f"Password changed via {method}",
        request=request,
        resource_type="UserPassword",
        resource_id=str(request.user.pk),
        resource_repr=request.user.username,
    )


def handle_profile_post(
    request,
    *,
    profile,
    capabilities,
    allowed_sections,
    active_section,
    password_change_form,
    validate_avatar_upload,
):
    """
    Process the POST branch of ``user_profile``.

    Returns a dict with keys:
      * ``response``: an HttpResponse to return immediately, or ``None``.
      * ``active_section``: the (possibly updated) active section.
      * ``password_change_form``: the (possibly rebound) password form.
      * ``category_management_create_form``: bound create form or ``None``.
      * ``category_management_edit_form``: bound edit form or ``None``.
      * ``category_management_edit_item``: the category being edited or ``None``.
    """
    from ...forms import CustomPasswordChangeForm, OTPPasswordResetConfirmForm

    category_management_create_form = None
    category_management_edit_form = None
    category_management_edit_item = None
    password_otp_form = None

    def _result(response=None):
        return {
            "response": response,
            "active_section": active_section,
            "password_change_form": password_change_form,
            "password_otp_form": password_otp_form,
            "category_management_create_form": category_management_create_form,
            "category_management_edit_form": category_management_edit_form,
            "category_management_edit_item": category_management_edit_item,
        }

    submitted_form = (request.POST.get("profile_form") or "").strip()

    if submitted_form == "update-avatar":
        uploaded_avatar = request.FILES.get("avatar")
        avatar_error = validate_avatar_upload(uploaded_avatar)
        if avatar_error:
            messages.error(request, avatar_error)
            return _result(redirect(f"{reverse('accounts:profile')}?section=profile-info"))

        # 2026-10-01: köhnə fayl da silinir (servis — JSON API ilə eyni yol).
        from ...services.profile_avatar import replace_avatar

        replace_avatar(profile, uploaded_avatar)
        messages.success(request, _("Profil şəkli uğurla yeniləndi."))
        return _result(redirect(f"{reverse('accounts:profile')}?section=profile-info"))

    if submitted_form == "change-password":
        password_change_form = CustomPasswordChangeForm(request.user, request.POST)
        if password_change_form.is_valid():
            user = password_change_form.save()
            update_session_auth_hash(request, user)
            _log_password_change(request, method="current-password")
            messages.success(request, _("Şifrə uğurla yeniləndi."))
            return _result(redirect(f"{reverse('accounts:profile')}?section=change-password"))

        messages.error(request, _("Şifrə yenilənmədi. Zəhmət olmasa formadakı xətaları düzəldin."))
        active_section = "change-password"
    elif submitted_form == "change-password-otp":
        # «Mövcud şifrəni unutdum» axını: emailə göndərilən OTP + yeni şifrə.
        # Kod PASSWORD_RESET məqsədli EmailOTP ilə yoxlanılır (bax password_otp.py).
        password_otp_form = OTPPasswordResetConfirmForm(request.user, request.POST)
        if password_otp_form.is_valid():
            user = password_otp_form.save()
            update_session_auth_hash(request, user)
            _log_password_change(request, method="email-otp")
            messages.success(request, _("Şifrə uğurla yeniləndi."))
            return _result(redirect(f"{reverse('accounts:profile')}?section=change-password"))

        messages.error(request, _("Şifrə yenilənmədi. Zəhmət olmasa formadakı xətaları düzəldin."))
        active_section = "change-password"
    elif submitted_form == "change-username":
        # Sahib 2026-10-20: öz istifadəçi adını dəyişmək — qayda, kilid, audit və bildiriş servisdədir.
        from ...services.username_change import UsernameChangeError, change_own_username, success_message

        try:
            result = change_own_username(
                user=request.user,
                new_username=request.POST.get("new_username"),
                password=request.POST.get("current_password"),
                request=request,
            )
        except UsernameChangeError as exc:
            messages.error(request, exc.message)
        else:
            messages.success(request, success_message(result))
        return _result(redirect(f"{reverse('accounts:profile')}?section=edit-profile"))
    elif submitted_form == "publish-notification":
        if "publish-notification" not in allowed_sections:
            messages.error(request, _("Bu əməliyyatı yerinə yetirmək üçün icazəniz yoxdur."))
            return _result(redirect(f"{reverse('accounts:profile')}?section=profile-info"))
        # Validation + fan-out lives in services.profile_actions (FAZA 8).
        ok, message_key = publish_system_notification(request=request, capabilities=capabilities)
        if ok:
            messages.success(request, _(message_key))
        else:
            messages.error(request, _(message_key))
        return _result(redirect(f"{reverse('accounts:profile')}?section=publish-notification"))
    else:
        # M2 (2026-07-02): kateqoriya CRUD budağı blog-a köçüb —
        # profile_hooks.category_post_actions (apps/blog/profile_sections.py).
        # None = bu POST kateqoriyalara aid deyil → köhnə generic fallback.
        _category_result = profile_hooks.category_post_actions(
            request, submitted_form=submitted_form, allowed_sections=allowed_sections
        )
        if _category_result is not None:
            if _category_result["response"] is not None:
                return _result(_category_result["response"])
            active_section = _category_result["active_section"]
            category_management_create_form = _category_result["create_form"]
            category_management_edit_form = _category_result["edit_form"]
            category_management_edit_item = _category_result["edit_item"]
        elif submitted_form != "edit-profile":
            target_section = request.GET.get("section") or request.POST.get("section") or active_section
            if target_section not in allowed_sections:
                target_section = "profile-info"
            return _result(redirect(f"{reverse('accounts:profile')}?section={target_section}"))

    if submitted_form == "edit-profile":
        allowed_user_fields = ["first_name", "last_name", "email"]
        # Təhlükəsizlik auditi 2026-12-12 (CAB-C01): qurum tələbəsinin adı rəsmi sənədlərə düşür — özü dəyişə bilməz.
        names_locked = bool(profile.is_academics_locked and capabilities.get("is_student"))
        old_names = {"first_name": request.user.first_name, "last_name": request.user.last_name}
        user_update_payload = {
            "first_name": (
                request.user.first_name if names_locked else request.POST.get("first_name", request.user.first_name)
            )
            or "",
            "last_name": (
                request.user.last_name if names_locked else request.POST.get("last_name", request.user.last_name)
            )
            or "",
            "email": (request.POST.get("email", request.user.email) or "").strip().lower(),
        }
        user_update_payload["first_name"] = user_update_payload["first_name"].strip()
        user_update_payload["last_name"] = user_update_payload["last_name"].strip()
        first_name = user_update_payload["first_name"]
        last_name = user_update_payload["last_name"]
        new_email = user_update_payload["email"]

        if not first_name or not last_name or not new_email:
            messages.error(request, pgettext_lazy("accounts.profile_edit.message", "required_fields_missing"))
            return _result(redirect(f"{reverse('accounts:profile')}?section=edit-profile"))

        if new_email and User.objects.exclude(pk=request.user.pk).filter(email__iexact=new_email).exists():
            messages.error(request, pgettext_lazy("accounts.profile_edit.message", "email_already_in_use"))
            return _result(redirect(f"{reverse('accounts:profile')}?section=edit-profile"))

        # Sahib 2026-10-25: telefon ölkəyə görə yoxlanır və E.164-ə gətirilir (``core.phone``); dəyişməyibsə
        # köhnə (oxunmayan) dəyər bloklamır. Xəta varsa heç nə saxlanmır.
        try:
            new_phone = _resolve_phone(request, "phone", profile.phone)
            new_phone_secondary = _resolve_phone(request, "phone_secondary", profile.phone_secondary)
        except ValidationError as exc:
            messages.error(request, exc.messages[0])
            return _result(redirect(f"{reverse('accounts:profile')}?section=edit-profile"))

        # Sahib 2026-09-30: DƏYİŞƏN ad/soyadda nalayiq ifadə → rədd + audit (IP, vaxt, sahə).
        name_rejection = screen_names(
            request,
            {
                f"accounts.profile.{field}": value
                for field, value in (("first_name", first_name), ("last_name", last_name))
                if value != (getattr(request.user, field, "") or "")
            },
            target=request.user,
        )
        if name_rejection is not None:
            messages.error(request, name_rejection.message)
            return _result(redirect(f"{reverse('accounts:profile')}?section=edit-profile"))

        # 2026-09-30: e-poçt dəyişibsə «təsdiqli» sayılmır (RİM redaktəsi ilə eyni qayda) — növbəti
        # məcburi parol dəyişməsində (operator sıfırlaması) yeni ünvan OTP ilə təsdiqlənəcək.
        if (request.user.email or "").strip().lower() != new_email:
            profile.email_verified = False

        # Update profile. Uzunluqlar model max_length-ə server tərəfdə kəsilir —
        # maxlength yalnız client atributudur, birbaşa POST DataError verərdi.
        profile.phone = new_phone
        profile.phone_secondary = new_phone_secondary
        profile.bio = (request.POST.get("bio", profile.bio) or "").strip()
        profile.location = (request.POST.get("location", profile.location) or "").strip()[:100]

        # Qurum üzvünün akademik strukturu (təşkilat/fakültə/ixtisas/qrup)
        # universitet tərəfindən idarə olunur — formdan gələn dəyərlər qəbul
        # edilmir. Fərdi istifadəçi (təşkilatsız və ya şəxsi INDIVIDUAL org)
        # öz təhsil müəssisəsi və ixtisas mətnini redaktə edə bilər.
        has_org = profile.is_academics_locked
        if not has_org:
            profile.student_university_name = (
                request.POST.get("student_university_name", profile.student_university_name) or ""
            ).strip()
            profile.student_specialization = (
                request.POST.get("student_specialization", profile.student_specialization) or ""
            ).strip()

        # Elmi ad / dərəcə — tələbə olmayan rollar üçün, yalnız etibarlı seçimlər.
        if not capabilities.get("is_student"):
            title_value = (request.POST.get("academic_title") or "").strip()
            degree_value = (request.POST.get("academic_degree") or "").strip()
            valid_titles = {choice[0] for choice in profile.AcademicTitle.choices}
            valid_degrees = {choice[0] for choice in profile.AcademicDegree.choices}
            if title_value in valid_titles or title_value == "":
                profile.academic_title = title_value
            if degree_value in valid_degrees or degree_value == "":
                profile.academic_degree = degree_value

        # Sahib 2026-10-11: «Vəzifə» (staff_position) — YALNIZ RİM redaktə hüququ olan özünə yazır; başqaları
        # üçün sahə formda yoxdur və POST-dan gələn dəyər nəzərə alınmır.
        if "staff_position" in request.POST:
            from ...services.rim.profile_edit import can_edit_own_position, normalize_position

            if can_edit_own_position(request):
                profile.staff_position = normalize_position(request.POST.get("staff_position"))

        # Handle avatar upload
        uploaded_avatar = request.FILES.get("avatar")
        replaced_avatar = None
        if uploaded_avatar is not None:
            avatar_error = validate_avatar_upload(uploaded_avatar)
            if avatar_error:
                messages.error(request, avatar_error)
                return _result(redirect(f"{reverse('accounts:profile')}?section=edit-profile"))
            from ...services.avatar_image import AvatarImageError, normalize_avatar_upload

            try:
                uploaded_avatar = normalize_avatar_upload(uploaded_avatar)  # PERF-2 H5: ≤512 px WebP
            except AvatarImageError as exc:
                messages.error(request, str(exc))
                return _result(redirect(f"{reverse('accounts:profile')}?section=edit-profile"))
            randomize_uploaded_filename(uploaded_avatar)
            replaced_avatar = (profile.avatar.storage, str(profile.avatar.name or "")) if profile.avatar else None
            profile.avatar = uploaded_avatar

        # Only admins can change supervisor_code
        if getattr(request.user, "is_admin_level", False):
            profile.supervisor_code = request.POST.get("supervisor_code", "")

        if (
            not has_org
            and _user_has_any_role(request.user, {ProfileRole.STUDENT, ProfileRole.LEAD_STUDENT})
            and not (profile.student_university_name or profile.student_school_identifier)
        ):
            messages.error(
                request,
                pgettext_lazy("accounts.profile_edit.message", "student_university_or_school_required"),
            )
            return _result(redirect(f"{reverse('accounts:profile')}?section=edit-profile"))

        # Hesab sahələri BÜTÜN yoxlamalardan sonra yazılır (CAB-C01: əvvəl xəta yolunda ad auditsiz saxlanırdı).
        for field_name, field_value in user_update_payload.items():
            setattr(request.user, field_name, field_value)
        request.user.save(update_fields=allowed_user_fields)
        profile.save()
        if replaced_avatar is not None:
            # 2026-10-01: dəyişdirilən köhnə şəkil faylı commit-dən sonra silinir.
            from ...services.profile_avatar import schedule_file_delete

            schedule_file_delete(*replaced_avatar, keep=profile.avatar.name)

        # Audit log for profile update
        from core.constants import AuditAction

        log_action(
            action=AuditAction.UPDATE,
            user=request.user,
            obj=profile,
            reason="Profile updated by user",
            request=request,
            old_values={key: value for key, value in old_names.items() if value != user_update_payload[key]} or None,
            new_values={
                key: user_update_payload[key] for key in old_names if old_names[key] != user_update_payload[key]
            }
            or None,
            resource_type="UserProfile",
            resource_id=str(profile.pk),
            resource_repr=f"{request.user.username}",
        )

        messages.success(request, pgettext_lazy("accounts.profile_edit.message", "profile_updated_successfully"))
        return _result(redirect("accounts:profile"))

    return _result(None)
