from django.apps import AppConfig


class WorkloadConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.workload"
    verbose_name = "Dərs yükü"

    def ready(self):
        from apps.registrar.public import (
            register_history_restore_actions,
            register_joint_journal_candidates,
            register_passive_targets,
            register_teacher_journal_assignments,
            register_teacher_journal_group_hours,
            register_teacher_journal_plan_hours,
        )
        from core.group_identity import register_alias_provider

        from .services.group_aliases import verified_aliases
        from .services.joint_journals import joint_journal_candidates
        from .services.journal_assignments import (
            teacher_journal_assignments,
            teacher_journal_group_hours,
            teacher_journal_plan_hours,
        )

        register_alias_provider(verified_aliases)
        from .services.history_teacher_restore import attach as attach_history_restore

        register_history_restore_actions(attach_history_restore)
        register_teacher_journal_assignments(teacher_journal_assignments)
        register_teacher_journal_plan_hours(teacher_journal_plan_hours)
        register_teacher_journal_group_hours(teacher_journal_group_hours)  # növ üzrə saat həddi (2026-12-23)
        register_joint_journal_candidates(joint_journal_candidates)
        from .services.passive_targets import passive_targets

        register_passive_targets(passive_targets)  # sahib 2026-12-05: rəsmi saata qədər passiv avto-doldurma
