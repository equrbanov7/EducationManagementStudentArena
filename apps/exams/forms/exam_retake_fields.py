"""ExamForm — «Təkrar imtahan (25%)» növü (sahib 2026-12-22).

Kateqoriya seçimində virtual ``retake_25`` dəyəri var; bazada ``final`` + ``Exam.is_retake`` kimi saxlanır. Bu növdə
alıcılar «Kimlər üçün» addımının qrup / tələbə sahələrindən deyil, fəndən kəsilənlər siyahısından (``retake_students``)
gəlir; qrup təyinatı, hamıya açıq giriş və cəhd sayı serverdə sıfırlanır (klient bu blokları onsuz da gizlədir).

Növ sonradan dəyişmir: 25% imtahanı finala, final isə 25%-ə çevrilsəydi, verilmiş şanslar və yazılmış ballar başqa
xanaya aid olardı. Tələbə seçilmiş imtahanın fənni də eyni səbəbdən dəyişmir.
"""

from __future__ import annotations

from django import forms
from django.contrib.auth import get_user_model
from django.utils.translation import pgettext, pgettext_lazy

from apps.exams.domain.exam_definition import RETAKE_EXAM_LABEL
from apps.exams.services import retake_exam
from apps.exams.services.access_policy import FINAL_EXAM_CATEGORY

_CTX = "exams.form.exam.error"
FIELD = "retake_students"


class StudentIdsField(forms.Field):
    """Təkrarlanan ``retake_students`` POST dəyərləri → tələbə id-ləri (tenant yoxlaması ``validate_selection``-dadır)."""

    widget = forms.MultipleHiddenInput

    def to_python(self, value):
        ids = []
        for raw in value or ():
            text = str(raw).strip()
            if not text.isdigit():
                raise forms.ValidationError(pgettext(_CTX, "Tələbə seçimi düzgün deyil."))
            if int(text) not in ids:
                ids.append(int(text))
        return ids


class RetakeExamFieldsMixin(forms.Form):
    retake_students = StudentIdsField(
        required=False, label=pgettext_lazy("exams.form.exam.label", "Fəndən kəsilən tələbələr")
    )

    #: Saxlamada istifadə olunur (``views…retake_students.apply``): yeni seçilmiş tələbələrin siyahı sətirləri.
    retake_new_rows = ()

    def _init_retake(self):
        """Kateqoriya seçimləri qurulandan SONRA çağırılır (``ExamForm.__init__``)."""
        self._saved_is_retake = bool(self.instance.pk and self.instance.is_retake)
        field = self.fields.get("exam_type_extended")
        if field is None:
            return
        option = (retake_exam.RETAKE_CATEGORY, RETAKE_EXAM_LABEL)
        if self._saved_is_retake:
            field.choices = [option]
            self.initial["exam_type_extended"] = retake_exam.RETAKE_CATEGORY
        elif self._can_manage_final_exams and not self.instance.pk:
            field.choices = [*field.choices, option]

    @property
    def is_retake(self) -> bool:
        """25% növü seçilib / redaktə olunur (şablon + view)."""
        if "exam_type_extended" not in self.fields:
            return False
        return self["exam_type_extended"].value() == retake_exam.RETAKE_CATEGORY

    @property
    def can_choose_retake(self) -> bool:
        choices = getattr(self.fields.get("exam_type_extended"), "choices", ())
        return any(value == retake_exam.RETAKE_CATEGORY for value, _label in choices)

    @property
    def retake_selected_ids(self) -> list:
        """Şablonun işarəli göstərəcəyi tələbələr: göndərilən və ya saxlanmış seçim."""
        if self.is_bound:
            return [str(value) for value in self[FIELD].value() or ()]
        return [str(pk) for pk in sorted(retake_exam.selected_ids(self.instance))] if self._saved_is_retake else []

    def _split_retake_category(self, value):
        """``retake_25`` → ``final``; bayraq ``_retake_submitted``-də qalır."""
        self._retake_submitted = value == retake_exam.RETAKE_CATEGORY
        return FINAL_EXAM_CATEGORY if self._retake_submitted else value

    def _clean_retake(self, cleaned_data):
        submitted = getattr(self, "_retake_submitted", False)
        if self._saved_is_retake and not submitted:
            return  # sahənin öz xətası (seçimdə yalnız 25% var) artıq yazılıb
        self.instance.is_retake = submitted
        if not submitted:
            return
        cleaned_data["is_public"] = False
        cleaned_data["max_attempts_per_user"] = 1
        cleaned_data["access_code"] = ""
        for name in ("excluded_users", "allowed_groups"):
            cleaned_data[name] = self.fields[name].queryset.none()
        # ``save_m2m`` mövcud alıcılara toxunmur — fərqi (şans / geri alma) ``retake_exam.apply_selection`` yazır.
        saved = retake_exam.selected_ids(self.instance)
        cleaned_data["allowed_users"] = get_user_model().objects.filter(pk__in=saved)
        subject = cleaned_data.get("subject")
        organization = self._organization or cleaned_data.get("organization")
        if subject is None or organization is None or FIELD in self.errors:
            return
        original = getattr(self, "_guard_original", None) or {}
        if saved and str(original.get("subject_id") or "") != str(subject.pk):
            self.add_error("subject", pgettext(_CTX, "Tələbələrə şans verilib — 25% imtahanının fənni dəyişdirilmir."))
            return
        rows, error = retake_exam.validate_selection(
            organization,
            subject.pk,
            cleaned_data.get(FIELD) or [],
            exam=self.instance if self.instance.pk else None,
        )
        if error:
            self.add_error(FIELD, error)
        self.retake_new_rows = rows


__all__ = ["FIELD", "RetakeExamFieldsMixin", "StudentIdsField"]
