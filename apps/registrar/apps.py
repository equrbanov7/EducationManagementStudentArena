from django.apps import AppConfig


class RegistrarConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.registrar"
    verbose_name = "Registrar (curriculum)"

    def ready(self):
        from apps.organizations.public import (
            register_student_extra_group,
            register_student_group_removal,
            register_student_transfer,
        )

        register_student_transfer(_transfer_student_group)
        register_student_extra_group(_add_extra_group_member, _extra_group_members)
        register_student_group_removal(_remove_student_from_group, _remove_extra_group_member)
        _register_self_conflict()
        _register_retake_media()
        _register_off_schedule_reevaluation()
        _register_lesson_author_freeze()
        _register_syllabus_carry()
        _register_enrollment_events()
        _register_passive_autofill()
        _register_final_results_touch()


def _register_final_results_touch():
    """2026-12-09: bal yazısı «Yekun imtahan nəticələri» dəstində yalnız öz açılışını yeniləsin (tam qurulma yox)."""
    from .final_results_store import register_signals

    register_signals()


def _register_passive_autofill():
    """Sahib 2026-12-05: müəllim yük saatını yazıb bitirəndə rəsmi saata qədər «Passiv» dərslər (``passive_autofill``)."""
    from django.db.models.signals import post_save

    from .models import Lesson
    from .passive_autofill import lesson_changed

    post_save.connect(lesson_changed, sender=Lesson, dispatch_uid="registrar_passive_autofill_lesson_saved")


def _register_enrollment_events():
    """Sahib 2026-11-16: tələbə jurnala yazılanda bitmiş imtahan nəticəsi ora da düşsün (``enrollment_events``)."""
    from django.db.models.signals import post_save

    from .enrollment_events import enrollment_saved
    from .models import Enrollment

    post_save.connect(enrollment_saved, sender=Enrollment, dispatch_uid="registrar_enrollment_events_saved")


def _register_self_conflict():
    """Tələbə + heyət rolu qapısının «öz əhatə» resolver-i (sahib 2026-11-08, ``self_conflict``)."""
    from apps.organizations.public import register_own_scope_resolver

    from .self_conflict import resolve_own_scope

    register_own_scope_resolver(resolve_own_scope)


def _register_syllabus_carry():
    """Sahib 2026-11-08: təsdiqlənmiş sillabus müəllimin başqa (boş) qrup jurnalına da — təsdiqdə və müəllim təyinində."""
    from django.db.models.signals import post_save

    from apps.syllabus.public import register_approval_hook

    from .models import CourseOffering
    from .syllabus_carry import carry_for_syllabus, offering_saved

    register_approval_hook(carry_for_syllabus)
    # Sahib 2026-11-15: jurnalın cari müəllimi (pay / yük bölgüsü) bağlı açılışın sillabusunu redaktə edir.
    from apps.syllabus.public import register_journal_teacher_resolver

    from .syllabus_journal_teacher import is_current_journal_teacher

    register_journal_teacher_resolver(is_current_journal_teacher)
    post_save.connect(offering_saved, sender=CourseOffering, dispatch_uid="registrar_syllabus_carry_offering_saved")


def _register_lesson_author_freeze():
    """Sahib 2026-11-13: jurnal sahibi ``save()`` ilə dəyişəndə keçilmiş dərslər köhnə müəllimdə qalır."""
    from django.db.models.signals import pre_save

    from .lesson_author_freeze import offering_pre_save
    from .models import CourseOffering

    pre_save.connect(offering_pre_save, sender=CourseOffering, dispatch_uid="registrar_lesson_author_freeze")


def _register_off_schedule_reevaluation():
    """Slot yarananda / düzələndə həmin açılışın «cədvəldən kənar» işarələri yenidən yoxlanır (2026-11-03)."""
    from django.db.models.signals import post_save

    from .models import ScheduleSlot
    from .off_schedule_flags import slot_saved

    post_save.connect(slot_saved, sender=ScheduleSlot, dispatch_uid="registrar_off_schedule_slot_saved")


def _register_retake_media():
    """25% qəbzləri və alt qrup sənədləri — qorunan media (default DENY, ``retake_media`` checker-ləri)."""
    from core.media_policies import register_media_policy

    from .models.retake import RETAKE_DOCUMENT_PREFIX, RETAKE_RECEIPT_PREFIX
    from .models.retake_log import EXAM_CHANCE_DOCUMENT_PREFIX
    from .retake_media import check_chance_document_access, check_document_access, check_receipt_access

    register_media_policy(RETAKE_RECEIPT_PREFIX, check_receipt_access)
    register_media_policy(RETAKE_DOCUMENT_PREFIX, check_document_access)
    register_media_policy(EXAM_CHANCE_DOCUMENT_PREFIX, check_chance_document_access)

    # «Xarici nəticənin tanınması» sənədi (2026-10-25) — tələbə + açarlı heyət (struktur əhatəsi).
    from .credit_recognition import check_document_access as check_recognition_document_access
    from .models.external_recognition import RECOGNITION_DOCUMENT_PREFIX

    register_media_policy(RECOGNITION_DOCUMENT_PREFIX, check_recognition_document_access)


def _transfer_student_group(**kwargs):
    # Resolve the owning service at call time; tests and overrides keep working.
    from .transfer import transfer_student_group

    return transfer_student_group(**kwargs)


def _add_extra_group_member(**kwargs):
    """Sahib 2026-11-18: əcnəbi tələbə öz qrupunda qalaraq ikinci qrupun jurnallarına (``group_extra_member``)."""
    from .group_extra_member import add_extra_group_member

    return add_extra_group_member(**kwargs)


def _remove_student_from_group(**kwargs):
    """Sahib 2026-11-25: «Qrupdan çıxar» — rəsmi sübutlu qrup → qrupsuz keçidi (``group_removal``)."""
    from .group_removal import remove_student_from_group

    return remove_student_from_group(**kwargs)


def _remove_extra_group_member(**kwargs):
    from .group_removal import remove_extra_group_member

    return remove_extra_group_member(**kwargs)


def _extra_group_members(**kwargs):
    from .group_extra_member import extra_group_members

    return extra_group_members(**kwargs)
