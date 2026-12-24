"""ExamForm — fənn dəyişikliyi təsdiq bloku üçün şablon məlumatı (sahib 2026-10-25).

Qərarı view verir (``services.exam_subject_change.decide`` — server avtoritetdir); bu mixin yalnız sehrbazın
«Əsaslar» addımında fənn sahəsinin altındakı təsdiq blokunu (``_exam_subject_change_guard.html``) qidalandırır:

* redaktə olunan midtermdə tələbə nəticəsi/cəhdi varsa blok gizli render olunur; fənn dəyişən kimi
  ``subject_select.js`` onu göstərir (köhnə → yeni fənn, tələbə sayı);
* server təsdiq tələb edib (409) — ``subject_change_state`` view tərəfindən doldurulur, blok açıq gəlir.

Orijinal fənn ``__init__``-də götürülür — ``is_valid()`` instansı (``instance.subject``) dəyişdirir.
"""

from __future__ import annotations

from django import forms
from django.utils.translation import pgettext


def _category_kind(category) -> str:
    """Balın hara yazıldığı: ``midterm`` / ``final`` xanası və ya ``other`` (jurnala yazılmır)."""
    value = str(category or "").strip()
    return value if value in ("midterm", "final") else "other"


class SubjectChangeGuardMixin:
    #: View 409 cavabında doldurur: ``{"required", "error", "reason", "confirm", "students", "new_subject"}``.
    subject_change_state = None

    def _init_subject_change_guard(self):
        instance = getattr(self, "instance", None)
        self._guard_original = None
        if instance is not None and getattr(instance, "pk", None):
            from apps.exams.services import exam_subject_change, final_journal_move

            self._guard_original = {
                "subject_id": instance.subject_id,
                "subject_label": exam_subject_change.subject_label(instance.subject if instance.subject_id else None),
                "category": str(instance.exam_type_extended or ""),
                "guarded": instance.exam_type_extended == "midterm" or final_journal_move.applies_to(instance),
            }

    def _check_category_change(self, value):
        """2026-12-24: tələbə yazmış imtahan final / midterm / digər arasında keçə bilməz.

        Bal kateqoriyaya görə fərqli xanaya yazılır; sonradan dəyişmə nəticəni səssizcə yanlış xanada və ya
        jurnalsız qoyurdu. Cəhdsiz (və yalnız sınaq cəhdli) imtahanda dəyişiklik sərbəstdir."""
        original = getattr(self, "_guard_original", None)
        if original is None or _category_kind(original["category"]) == _category_kind(value):
            return
        from apps.exams.services import exam_subject_change

        if exam_subject_change.result_students(self.instance):
            raise forms.ValidationError(
                pgettext(
                    "exams.form.exam.error",
                    "Bu imtahanı artıq tələbələr yazıb — kateqoriyanı final, midterm və digər növlər arasında "
                    "dəyişmək olmaz. Lazımdırsa, düzgün kateqoriya ilə yeni imtahan yaradın.",
                )
            )

    def subject_change_info(self):
        """Şablon üçün blok məlumatı və ya ``None`` (yaratma / nəticəsiz / final və midterm olmayan imtahan)."""
        cached = getattr(self, "_guard_info_cache", False)
        if cached is not False:
            return cached
        info = None
        original = getattr(self, "_guard_original", None)
        state = self.subject_change_state or {}
        if original is not None and (state.get("required") or original["guarded"]):
            from apps.exams.services import exam_subject_change

            students = state.get("students") or exam_subject_change.result_students(self.instance)
            if students:
                info = {
                    "students": students,
                    "old_subject_id": original["subject_id"] or "",
                    "old_subject": original["subject_label"],
                    "new_subject": state.get("new_subject") or "",
                    "required": bool(state.get("required")),
                    "error": state.get("error") or "",
                    "reason": state.get("reason") or "",
                    "confirm": bool(state.get("confirm")),
                    "min_length": exam_subject_change.REASON_MIN_LENGTH,
                    "max_length": exam_subject_change.REASON_MAX_LENGTH,
                }
        self._guard_info_cache = info
        return info


__all__ = ["SubjectChangeGuardMixin"]
