"""Kurs sertifikatlarının ümumi açarı (sahib 2026-12-09: «sertifikat verilməsini dayandır, mövcudlardan da götür»).

YEGANƏ oxu nöqtəsi: «Sistem tənzimləmələri» → «Kurslar» → ``courses.certificates_enabled``
(:mod:`core.runtime_settings_courses`). Söndürüləndə:

* yeni sertifikat verilmir (``eligibility`` → ``STATE_DISABLED``, ``issue_certificate`` rədd edir);
* «Sertifikat proqramına qoşul» gizlənir, endpoint rədd edir;
* kurs kartları / paneli / kataloq süzgəci / «Sertifikatlarım» / açıq profil — sertifikat elementləri hamıdan gizlənir;
* sertifikat səhifəsi, PDF, nümunə və mətn redaktoru 404 verir;
* kurs formasında sertifikat sahələri göstərilmir (mövcud dəyərlər toxunulmaz qalır).

Kursun ``certificate_*`` sahələri və ``CourseCertificate`` qeydləri SİLİNMİR. Publik ``/yoxla/<kod>/`` səhifəsi
(``apps.verification``) bu açardan asılı deyil — verilmiş rəsmi sənəd yoxlanıla bilir.
"""

from __future__ import annotations

import logging

from core.runtime_settings_courses import KEY_CERTIFICATES_ENABLED, default_certificates_enabled

logger = logging.getLogger("courses")


def certificates_enabled() -> bool:
    """Kurslarda sertifikat funksiyası yanılıdırmı (oxunmasa — defolt; heç vaxt istisna atmır)."""
    try:
        from core import runtime_settings

        return runtime_settings.get_bool(KEY_CERTIFICATES_ENABLED)
    except Exception:  # noqa: BLE001 — tənzimləmə oxunmasa səhifə sınmasın
        logger.warning("courses.certificates_enabled oxunmadı; defolt işlənir", exc_info=True)
        return default_certificates_enabled()


def course_offers_certificate(course) -> bool:
    """Kurs sertifikat verirmi — kursun öz bayrağı VƏ ümumi açar."""
    return bool(getattr(course, "certificate_enabled", False)) and certificates_enabled()


__all__ = ["certificates_enabled", "course_offers_certificate"]
