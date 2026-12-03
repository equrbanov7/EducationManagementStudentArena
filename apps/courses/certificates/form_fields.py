"""Kurs formasında «Sertifikatlı kurs» sahələri (sahib 2026-12-03).

``CourseForm`` bu sahələri YALNIZ ``allow_certificate=True`` olanda saxlayır (``course_certificate.manage`` açarı —
bu gün RİM); açarı olmayanda sahələr formadan çıxarılır və kursun mövcud dəyərləri dəyişmir (ModelForm
yalnız formadakı sahələri yazır). ``forms.py`` ölçü büdcəsindədir — məntiq buradadır.

* yaradılışda: «Sertifikatlı kurs» açarı + istiqamət + sertifikatın adı + minimum faiz;
* redaktədə əlavə olaraq **sertifikat imtahanı** (kursun silinməmiş TEST imtahanları).
"""

from __future__ import annotations

from django import forms
from django.utils.translation import pgettext_lazy

from apps.courses.models import Course

_CTX = "courses.certificate"

CERTIFICATE_FIELDS = (
    "certificate_enabled",
    "certificate_track",
    "certificate_title",
    "certificate_pass_percent",
    "certificate_exam",
)


def _track_choices():
    return [("", pgettext_lazy(_CTX, "İstiqaməti seçin"))] + [
        (value, label) for value, label in Course.CERTIFICATE_TRACK_CHOICES
    ]


def setup_certificate_fields(form, *, allow: bool, exam_queryset=None) -> None:
    """Sahələri qurur və ya (icazə yoxdursa) çıxarır."""
    if not allow:
        for name in CERTIFICATE_FIELDS:
            form.fields.pop(name, None)
        return
    fields = form.fields
    fields["certificate_enabled"].required = False
    fields["certificate_enabled"].label = pgettext_lazy(_CTX, "Sertifikatlı kurs")
    fields["certificate_enabled"].widget = forms.CheckboxInput(
        attrs={"class": "ems-cc-switch__input", "data-ems-cc-cert-toggle": "", "role": "switch"}
    )

    track = fields["certificate_track"]
    track.required = False
    track.label = pgettext_lazy(_CTX, "Sertifikat istiqaməti")
    track.choices = _track_choices()
    track.widget.attrs.update(
        {
            "class": "ems-select bootstrap-single-select__native",
            "data-bootstrap-select": "",
            "data-ems-cc-cert-track": "",
        }
    )

    title = fields["certificate_title"]
    title.required = False
    title.label = pgettext_lazy(_CTX, "Sertifikatda yazılacaq ad")
    title.widget = forms.TextInput(
        attrs={
            "class": "form-control",
            "maxlength": "120",
            "placeholder": pgettext_lazy(_CTX, "məs. Frontend Developer (React)"),
        }
    )

    percent = fields["certificate_pass_percent"]
    percent.required = False
    percent.label = pgettext_lazy(_CTX, "Minimum nəticə (%)")
    percent.min_value, percent.max_value = Course.CERTIFICATE_PASS_MIN, 100
    percent.widget = forms.NumberInput(
        attrs={"class": "form-control", "min": str(Course.CERTIFICATE_PASS_MIN), "max": "100", "step": "1"}
    )

    if exam_queryset is None:
        fields.pop("certificate_exam", None)
    else:
        exam = fields["certificate_exam"]
        exam.required = False
        exam.queryset = exam_queryset
        exam.label = pgettext_lazy(_CTX, "Sertifikat imtahanı")
        exam.empty_label = pgettext_lazy(_CTX, "İmtahan seçilməyib")
        exam.widget.attrs.update({"class": "ems-select bootstrap-single-select__native", "data-bootstrap-select": ""})


def clean_certificate_fields(form, cleaned: dict) -> None:
    if "certificate_enabled" not in form.fields:
        return
    percent = cleaned.get("certificate_pass_percent")
    if percent in (None, ""):
        current = getattr(form.instance, "certificate_pass_percent", None)
        cleaned["certificate_pass_percent"] = current or Course.CERTIFICATE_PASS_DEFAULT
    cleaned["certificate_title"] = " ".join(str(cleaned.get("certificate_title") or "").split())
    if not Course.CERTIFICATE_PASS_MIN <= int(cleaned["certificate_pass_percent"]) <= 100:
        form.add_error(
            "certificate_pass_percent",
            pgettext_lazy(_CTX, "Minimum nəticə 70 ilə 100 arasında olmalıdır."),
        )
    if not cleaned.get("certificate_enabled"):
        return
    if not cleaned.get("certificate_track"):
        form.add_error("certificate_track", pgettext_lazy(_CTX, "Sertifikatın istiqamətini seçin."))
    if cleaned.get("certificate_track") == "other" and not (cleaned.get("certificate_title") or "").strip():
        form.add_error("certificate_title", pgettext_lazy(_CTX, "«Digər» istiqamətdə sertifikatın adını yazın."))


def certificate_exam_queryset(course):
    """Redaktə formasının seçimləri: kursun silinməmiş TEST imtahanları."""
    from apps.exams.models import Exam

    return Exam.objects.filter(course=course, is_deleted=False, exam_type="test").order_by("-created_at")


__all__ = [
    "CERTIFICATE_FIELDS",
    "certificate_exam_queryset",
    "clean_certificate_fields",
    "setup_certificate_fields",
]
