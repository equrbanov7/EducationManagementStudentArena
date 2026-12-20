"""ExamForm — «Test + Yazılı» imtahanın yazılı sual sayı (sahib 2026-12-20).

``random_question_count`` ÜMUMİ saydır; müəllim onun içindən neçəsinin yazılı olacağını yazır, qalanı testdir və
yazılı suallar tələbəyə sonda verilir. Ümumi say 0-dırsa («hamısı») bölgü sual bankından gəlir — sahə nəzərə alınmır.
"""

from django import forms
from django.utils.translation import pgettext, pgettext_lazy

from apps.exams.domain.question_kinds import MIXED_EXAM_TYPE, exam_has_written_questions

#: Yeni «Test + Yazılı» imtahanda təklif olunan yazılı sual sayı.
DEFAULT_WRITTEN_COUNT = 5


class MixedExamFieldsMixin(forms.Form):
    written_question_count = forms.IntegerField(
        required=False,
        min_value=0,
        initial=DEFAULT_WRITTEN_COUNT,
        label=pgettext_lazy("exams.form.exam.label", "Onlardan yazılı sual sayı"),
        help_text=pgettext_lazy(
            "exams.form.exam.help", "Qalan suallar test olacaq; yazılı suallar tələbəyə imtahanın sonunda verilir."
        ),
        widget=forms.NumberInput(attrs={"class": "form-control", "min": "1", "data-written-count": ""}),
    )

    def _clean_mixed_counts(self, cleaned_data):
        """Yazılı say: başqa formatda 0; «Test + Yazılı»da 1 ≤ yazılı < ümumi."""
        if cleaned_data.get("exam_type") != MIXED_EXAM_TYPE:
            cleaned_data["written_question_count"] = 0
            return
        if "written_question_count" in self.errors:
            return
        written = cleaned_data.get("written_question_count")
        if written is None:
            stored = self.instance.written_question_count if self.instance.pk else 0
            written = stored or DEFAULT_WRITTEN_COUNT
        cleaned_data["written_question_count"] = written
        total = cleaned_data.get("random_question_count") or 0
        if total <= 0:
            return
        if not 1 <= written < total:
            self.add_error(
                "written_question_count",
                pgettext(
                    "exams.form.exam.error",
                    "Yazılı sual sayı ən azı 1 və ümumi sual sayından (%(total)s) az olmalıdır.",
                )
                % {"total": total},
            )

    @staticmethod
    def paint_allowed(exam_type) -> bool:
        return exam_has_written_questions(exam_type)


__all__ = ["DEFAULT_WRITTEN_COUNT", "MixedExamFieldsMixin"]
