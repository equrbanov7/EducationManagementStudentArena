from django.apps import AppConfig


class AccountsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.accounts"

    def ready(self):
        # ✅ accounts/signals.py yüklənsin
        # ✅ Import models to register UserProfile signals
        from apps.accounts import models  # noqa
        from apps.accounts import roles  # noqa - Attach role properties to User model
        from apps.accounts import signals  # noqa

        # M3 (2026-07-02): admin 2FA OTP hook-larını core.auth_otp-a qoş
        # (core→accounts kənarını kəsən fail-closed registry).
        from core import auth_otp

        from .services import issue_email_otp, verify_otp_code

        auth_otp.register("issue_email_otp", lambda user, *, purpose: issue_email_otp(user, purpose=purpose))
        auth_otp.register(
            "verify_otp_code", lambda user, *, code, purpose: verify_otp_code(user, code, purpose=purpose)
        )

        # 2026-10-01: köhnə `/organizations/<slug>/{,members/,roles/}` səhifələri kabinet
        # bölmələrinə yönləndirir — bölmə qapısı accounts-dadır (organizations → accounts
        # importu qadağandır), ona görə həlledici burada qeydiyyatdan keçir (fail-closed).
        from apps.organizations.public import register_cabinet_section_resolver

        def _cabinet_section_allowed(request, section):
            from .views._helpers.cabinet_sections import cabinet_section_allowed

            return cabinet_section_allowed(request, section)

        register_cabinet_section_resolver(_cabinet_section_allowed)

        # 2026-10-23: «Dərs yükü faylı» — müəllim adı → hesab / FİN-siz yeni hesab (workload → accounts importu
        # modul dövrü yaradır; həlledici workload-a buradan qeydiyyatdan keçir).
        from apps.workload.public import register_chair_teacher_resolver

        from .services.teacher_roster.chair_teachers import ChairTeacherResolver

        register_chair_teacher_resolver(ChairTeacherResolver)

        # 2026-11-26: jurnalın «Tələbəni bərpa et» pəncərəsi 08.11 aktivlik dondurulmasını tanıyır və geri qaytarır
        # (hesab + audit izi accounts-dadır; registrar → accounts importu modul dövrü yaradardı).
        from apps.registrar.public import register_inactive_freeze_provider

        from .services import inactive_students_2026_11_08 as inactive_freeze

        register_inactive_freeze_provider(inactive_freeze)

        # 2026-12-27: şəxsi elektron imza — hesab parolu + Authenticator yoxlaması (digital_signatures → accounts
        # importu modul dövrü yaradardı; qeydiyyat olmasa imza bağlıdır).
        from apps.digital_signatures.public import IdentityChecks, register_identity_checks

        from . import public_exports as exports

        register_identity_checks(
            IdentityChecks(
                confirmed_device=exports.confirmed_device,
                check_device_code=exports.check_device_code,
                rate_limited=exports.reauth_rate_limited,
                record_failure=exports.record_reauth_failure,
                clear_failures=exports.clear_reauth_failures,
            )
        )

        # 2026-10-01: «Akademik fəaliyyət» qoşmaları — məxfi media prefiksinin
        # icazə siyasəti (core deny-by-default-dur) + qeyd silinəndə faylların
        # təmizlənməsi (istifadəçi kaskadı da daxil).
        from django.db.models.signals import post_delete

        from core.media_policies import register_media_policy

        from .academic_models import ACADEMIC_ATTACHMENT_PREFIX, AcademicProfileItem
        from .services.academic_attachments import check_attachment_media_access, cleanup_files_on_item_delete

        register_media_policy(ACADEMIC_ATTACHMENT_PREFIX, check_attachment_media_access)
        post_delete.connect(
            cleanup_files_on_item_delete,
            sender=AcademicProfileItem,
            dispatch_uid="accounts.academic_item_attachment_cleanup",
        )
