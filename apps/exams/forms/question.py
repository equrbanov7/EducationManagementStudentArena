"""
Question-level forms (teacher-facing).
"""

import re

from django import forms
from django.utils.translation import pgettext, pgettext_lazy

from apps.exams.constants import DEFAULT_EXAM_LANGUAGE
from apps.exams.domain.question_kinds import ANSWER_MODE_WRITTEN, MIXED_EXAM_TYPE, exam_has_written_questions
from apps.exams.models import ExamQuestion, ExamQuestionOption, QuestionBlock
from core.upload_security import IMAGE_ALLOWED_EXTENSIONS, randomize_uploaded_filename, validate_uploaded_file


class ExamQuestionCreateForm(forms.ModelForm):
    """
    Bu forma test sualları üçün dinamik sayda variant yaratmaq/edit etmək üçündür.
    """

    MIN_TEST_OPTIONS = 2
    FREE_TEXT_EXAM_TYPES = {"written", "coding"}

    points = forms.IntegerField(
        label=pgettext_lazy("exams.template.exam_statistics", "table_max_points"),
        min_value=1,
        required=False,
        widget=forms.NumberInput(attrs={"class": "form-control", "min": 1, "step": 1}),
    )

    # ---- Variant field-ləri ----
    option1_text = forms.CharField(
        label=pgettext_lazy("exams.form.question.label", "option_1"),
        required=False,
        widget=forms.TextInput(attrs={"class": "form-control"}),
    )
    option1_is_correct = forms.BooleanField(
        label=pgettext_lazy("exams.form.question.label", "option_correct"),
        required=False,
        widget=forms.CheckboxInput(attrs={"class": "form-check-input"}),
    )

    option2_text = forms.CharField(
        label=pgettext_lazy("exams.form.question.label", "option_2"),
        required=False,
        widget=forms.TextInput(attrs={"class": "form-control"}),
    )
    option2_is_correct = forms.BooleanField(
        label=pgettext_lazy("exams.form.question.label", "option_correct"),
        required=False,
        widget=forms.CheckboxInput(attrs={"class": "form-check-input"}),
    )

    option3_text = forms.CharField(
        label=pgettext_lazy("exams.form.question.label", "option_3"),
        required=False,
        widget=forms.TextInput(attrs={"class": "form-control"}),
    )
    option3_is_correct = forms.BooleanField(
        label=pgettext_lazy("exams.form.question.label", "option_correct"),
        required=False,
        widget=forms.CheckboxInput(attrs={"class": "form-check-input"}),
    )

    option4_text = forms.CharField(
        label=pgettext_lazy("exams.form.question.label", "option_4"),
        required=False,
        widget=forms.TextInput(attrs={"class": "form-control"}),
    )
    option4_is_correct = forms.BooleanField(
        label=pgettext_lazy("exams.form.question.label", "option_correct"),
        required=False,
        widget=forms.CheckboxInput(attrs={"class": "form-check-input"}),
    )

    class Meta:
        model = ExamQuestion
        fields = [
            "text",
            "points",
            "block",
            "language",
            "answer_mode",
            "time_limit_seconds",
            "correct_answer",
            "auto_grade_text",
            "image",
            "video",
            "enable_paint",
        ]
        widgets = {
            "language": forms.Select(
                attrs={
                    "class": "form-select bootstrap-single-select__native js-bootstrap-single-select",
                    "data-bootstrap-select": "",
                }
            ),
            "text": forms.Textarea(
                attrs={
                    "class": "form-control",
                    "rows": 3,
                    "placeholder": pgettext_lazy("exams.form.question.placeholder", "text"),
                }
            ),
            "block": forms.Select(
                attrs={
                    "class": "form-select bootstrap-single-select__native js-bootstrap-single-select",
                    "data-bootstrap-select": "",
                }
            ),
            # 2026-09-14 (W3 `w3sweep`, sahibin qaydası 2026-09-09): «cavab rejimi»
            # test sual formunda YEGANƏ çılpaq native `<select>` idi — `block` /
            # `difficulty` / `language` kimi layihə komponentinə keçirildi.
            "answer_mode": forms.Select(
                attrs={
                    "class": "form-select bootstrap-single-select__native js-bootstrap-single-select",
                    "data-bootstrap-select": "",
                }
            ),
            "time_limit_seconds": forms.NumberInput(
                attrs={
                    "class": "form-control",
                    "placeholder": pgettext_lazy(
                        "exams.form.question.placeholder",
                        "time_limit_seconds",
                    ),
                }
            ),
            "correct_answer": forms.Textarea(
                attrs={
                    "class": "form-control",
                    "rows": 3,
                    "placeholder": pgettext_lazy("exams.form.question.placeholder", "correct_answer"),
                }
            ),
            "auto_grade_text": forms.CheckboxInput(attrs={"class": "qf-switch__input", "data-qf-auto-grade": ""}),
            "image": forms.ClearableFileInput(attrs={"class": "form-control", "accept": "image/*"}),
            "video": forms.ClearableFileInput(
                attrs={
                    "class": "form-control",
                    "accept": "video/mp4,video/webm,video/quicktime",
                }
            ),
        }
        labels = {
            "text": pgettext_lazy("exams.form.question.label", "text"),
            "block": pgettext_lazy("exams.form.question.label", "block"),
            "answer_mode": pgettext_lazy("exams.form.question.label", "answer_mode"),
            "time_limit_seconds": pgettext_lazy("exams.form.question.label", "time_limit_seconds"),
            "correct_answer": pgettext_lazy("exams.form.question.label", "correct_answer"),
            "image": pgettext_lazy("exams.form.question.label", "image"),
            "video": pgettext_lazy("exams.form.question.label", "video"),
        }

    def __init__(self, *args, exam_type=None, subject_blocks=None, exam=None, **kwargs):
        """
        exam_type (test / written) view-dən ötürülür.
        """
        self.exam_type = exam_type
        self.exam = exam
        data = args[0] if args else None
        instance = kwargs.get("instance")
        self.option_indexes = self._resolve_option_indexes(data=data, instance=instance)
        super().__init__(*args, **kwargs)

        self._ensure_option_fields_exist()

        # Sahib 2026-12-03: yeni sualda bal boş göstərilir — boş qalsa seçilmiş bölmənin balı
        # (yoxdursa 1) götürülür (``_apply_block_default_points``).
        if not self.is_bound and not (instance and getattr(instance, "pk", None)):
            self.initial["points"] = None
            self.fields["points"].widget.attrs["placeholder"] = pgettext_lazy(
                "exams.form.question.placeholder", "Boş: bölmənin balı (yoxdursa 1)"
            )

        self.fields["language"].required = False

        # Rəsm cavabı yalnız yazılı sualı olan imtahanda; «konkret cavab» və yazılı rejim yalnız «Test + Yazılı»da.
        if not exam_has_written_questions(self.exam_type):
            self.fields.pop("enable_paint", None)
        if self.exam_type == MIXED_EXAM_TYPE:
            self.fields["answer_mode"].label = pgettext_lazy("exams.form.question.label", "Sualın növü")
            self.fields["answer_mode"].choices = [
                ("single", pgettext_lazy("exams.form.question.choice", "Test — bir düzgün cavab")),
                ("multiple", pgettext_lazy("exams.form.question.choice", "Test — bir neçə düzgün cavab")),
                (ANSWER_MODE_WRITTEN, pgettext_lazy("exams.form.question.choice", "Yazılı cavab")),
            ]
        else:
            self.fields.pop("auto_grade_text", None)
            self.fields["answer_mode"].choices = [
                choice for choice in self.fields["answer_mode"].choices if choice[0] != ANSWER_MODE_WRITTEN
            ]

        # Blokları dropdown-a doldururuq
        if subject_blocks is not None:
            self.fields["block"].queryset = subject_blocks
        else:
            self.fields["block"].queryset = QuestionBlock.objects.none()

        block_widget_attrs = self.fields["block"].widget.attrs
        block_widget_attrs["class"] = "form-select bootstrap-single-select__native js-bootstrap-single-select"
        block_widget_attrs["data-bootstrap-select"] = ""

        # Yazılı/praktiki imtahanlarda answer_mode-u məcburi etməyək
        if self.exam_type in self.FREE_TEXT_EXAM_TYPES:
            self.fields["answer_mode"].required = False
            self.fields["block"].required = True
            self.fields["block"].empty_label = None
            block_widget_attrs["required"] = "required"
            block_widget_attrs["aria-required"] = "true"
            if "enable_paint" in self.fields and not self.is_bound:
                if instance and getattr(instance, "pk", None):
                    self.initial["enable_paint"] = instance.paint_enabled_effective
                elif self.exam is not None:
                    self.initial["enable_paint"] = bool(self.exam.enable_paint)
        else:
            self.fields["block"].empty_label = pgettext_lazy("exams.form.question.select", "block_empty")

        # Yeni sual üçün dilin ilkin dəyəri: imtahanın tək aktiv variantına uyğun
        # (tək-dilli imtahan), çoxdilli imtahanda model default ('az') qalır.
        if "language" in self.fields and not self.is_bound and not (instance and getattr(instance, "pk", None)):
            if self.exam is not None:
                variant_langs = list(
                    self.exam.language_variants.filter(is_active=True).values_list("language", flat=True)
                )
                if len(variant_langs) == 1:
                    self.initial["language"] = variant_langs[0]

        # Dil seçimini imtahanın MÖVCUD aktiv variantları ilə məhdudlaşdır. Əks halda
        # müəllim təsadüfən imtahanda olmayan dili seçib ona aktiv variant yaradır
        # (ensure_default_variant), və tələbənin dil seçimində "olmayan" dil görünür.
        # Yeni dil variantı yalnız dil menecerindən (languages.add_variant) əlavə edilir.
        if "language" in self.fields and self.exam is not None:
            allowed = list(
                dict.fromkeys(self.exam.language_variants.filter(is_active=True).values_list("language", flat=True))
            )
            # Redaktə: mövcud sualın dili həmişə seçimlərdə qalsın (data itməsin).
            edit_instance = getattr(self, "instance", None)
            if edit_instance and getattr(edit_instance, "pk", None) and edit_instance.language:
                if edit_instance.language not in allowed:
                    allowed.append(edit_instance.language)
            if not allowed:
                allowed = [DEFAULT_EXAM_LANGUAGE]
            label_map = dict(self.fields["language"].choices)
            self.fields["language"].choices = [(code, label_map.get(code, code)) for code in allowed]

        # Edit zamanı mövcud variantları inputlara doldur
        instance = getattr(self, "instance", None)
        if instance and instance.pk:
            options = list(instance.options.all().order_by("id"))
            for idx, opt in enumerate(options, start=1):
                # 2026-11-11: göndərilən formada variant sayı azaldılıbsa (5 → 3) artıq sahə yoxdur — əvvəl
                # burada KeyError (500) olurdu; bağlı formada ilkin dəyər onsuz da lazım deyil.
                if f"option{idx}_text" not in self.fields:
                    continue
                self.fields[f"option{idx}_text"].initial = opt.text
                self.fields[f"option{idx}_is_correct"].initial = opt.is_correct

        self.option_fields = self._build_option_fields()

    def _fallback_language(self):
        instance = getattr(self, "instance", None)
        if instance and getattr(instance, "pk", None) and instance.language:
            return instance.language

        if self.exam is not None:
            variant_langs = list(self.exam.language_variants.filter(is_active=True).values_list("language", flat=True))
            if len(variant_langs) == 1:
                return variant_langs[0]

        return DEFAULT_EXAM_LANGUAGE

    def _resolve_option_indexes(self, *, data=None, instance=None):
        max_index = self.MIN_TEST_OPTIONS

        if data is not None:
            for key in data.keys():
                match = re.match(r"^option(\d+)_(text|is_correct)$", key)
                if match:
                    max_index = max(max_index, int(match.group(1)))
        elif instance is not None and getattr(instance, "pk", None):
            max_index = max(max_index, instance.options.count())

        return list(range(1, max_index + 1))

    def _option_label(self, index):
        # 2026-10-08 (E2): AZ sıra şəkilçisi («1-ci variant») ingilis UI-da da görünürdü.
        return pgettext("exams.form.question.label", "Variant %(n)s") % {"n": index}

    def _ensure_option_fields_exist(self):
        for index in self.option_indexes:
            text_name = f"option{index}_text"
            correct_name = f"option{index}_is_correct"
            label = self._option_label(index)

            if text_name not in self.fields:
                self.fields[text_name] = forms.CharField(
                    label=label,
                    required=False,
                    widget=forms.TextInput(attrs={"class": "form-control"}),
                )
            else:
                self.fields[text_name].label = label

            if correct_name not in self.fields:
                self.fields[correct_name] = forms.BooleanField(
                    label=pgettext_lazy("exams.form.question.label", "option_correct"),
                    required=False,
                    widget=forms.CheckboxInput(attrs={"class": "form-check-input"}),
                )

    def _build_option_fields(self):
        option_fields = []
        for index in self.option_indexes:
            option_fields.append(
                {
                    "index": index,
                    "label": self._option_label(index),
                    "text_field": self[f"option{index}_text"],
                    "is_correct_field": self[f"option{index}_is_correct"],
                }
            )
        return option_fields

    def _get_cleaned_options(self, cleaned_data):
        options = []
        for index in self.option_indexes:
            text = (cleaned_data.get(f"option{index}_text") or "").strip()
            is_correct = bool(cleaned_data.get(f"option{index}_is_correct"))
            if text:
                options.append(
                    {
                        "index": index,
                        "text": text,
                        "is_correct": is_correct,
                    }
                )
        return options

    def clean_points(self):
        # Older modal clients omit this field; preserve the saved ceiling on edit.
        value = self.cleaned_data.get("points")
        return value if value is not None else (self.instance.points or 1)

    def _apply_block_default_points(self, cleaned_data):
        """Sahib 2026-12-03: bal boş göndərilibsə və seçilmiş bölmənin balı varsa sual o balı alır.

        Yalnız yeni sualda və ya sual başqa bölməyə köçürüləndə — redaktədə boş dəyər
        sualın öz balını saxlayır (``clean_points``).
        """
        block = cleaned_data.get("block")
        if block is None or not block.points:
            return
        raw_points = str(self.data.get(self.add_prefix("points")) or "").strip()
        if raw_points:
            return
        if self.instance.pk is None or self.instance.block_id != block.pk:
            cleaned_data["points"] = block.points

    def clean_language(self):
        return self.cleaned_data.get("language") or self._fallback_language()

    def clean(self):
        cleaned_data = super().clean()
        self._apply_block_default_points(cleaned_data)
        answer_mode = cleaned_data.get("answer_mode")
        image = cleaned_data.get("image")
        video = cleaned_data.get("video")

        if image and not getattr(image, "_committed", False):
            validate_uploaded_file(
                image,
                allowed_extensions=IMAGE_ALLOWED_EXTENSIONS,
                max_size_mb=10,
                allowed_mime_types=set(),
                allowed_mime_prefixes=("image/",),
            )
            randomize_uploaded_filename(image)

        if video and not getattr(video, "_committed", False):
            validate_uploaded_file(
                video,
                allowed_extensions={".mp4", ".webm", ".mov"},
                max_size_mb=30,
                allowed_mime_types={"video/mp4", "video/webm", "video/quicktime", "application/octet-stream"},
                allowed_mime_prefixes=("video/",),
            )
            randomize_uploaded_filename(video)

        # Yazılı/praktiki imtahanda options validasiyasını skip edirik
        if self.exam_type in self.FREE_TEXT_EXAM_TYPES:
            if not cleaned_data.get("block"):
                self.add_error(
                    "block",
                    forms.ValidationError(pgettext_lazy("exams.form.question", "Sual üçün mövzu bloku seçilməlidir.")),
                )
            return cleaned_data

        if self.exam_type == MIXED_EXAM_TYPE and answer_mode == ANSWER_MODE_WRITTEN:
            return self._clean_mixed_written(cleaned_data)
        if "auto_grade_text" in self.fields:
            cleaned_data["auto_grade_text"] = False  # variantlı sualda mənası yoxdur

        # TEST üçün variant validasiyası
        opts = self._get_cleaned_options(cleaned_data)

        if answer_mode in ("single", "multiple") and not opts:
            raise forms.ValidationError(pgettext_lazy("exams.form.question.error", "options_required"))

        if answer_mode in ("single", "multiple") and len(opts) < self.MIN_TEST_OPTIONS:
            raise forms.ValidationError(pgettext_lazy("exams.form.question.error", "minimum_two_options"))

        if answer_mode == "single":
            correct_count = sum(1 for option in opts if option["is_correct"])
            if correct_count == 0:
                raise forms.ValidationError(pgettext_lazy("exams.form.question.error", "single_requires_one_correct"))
            if correct_count > 1:
                raise forms.ValidationError(pgettext_lazy("exams.form.question.error", "single_only_one_correct"))

        return cleaned_data

    def _clean_mixed_written(self, cleaned_data):
        """«Test + Yazılı»nın yazılı sualı: «konkret cavab» seçilibsə ən azı bir qəbul olunan cavab lazımdır."""
        from apps.exams.services.mixed_grading import accepted_text_answers

        if cleaned_data.get("auto_grade_text") and not accepted_text_answers(cleaned_data.get("correct_answer")):
            self.add_error(
                "correct_answer",
                pgettext("exams.form.question.error", "Avtomatik yoxlama üçün düzgün cavabı yazın."),
            )
        return cleaned_data

    @property
    def is_mixed(self):
        return self.exam_type == MIXED_EXAM_TYPE

    @property
    def is_written_mode(self):
        """Forma hazırda yazılı rejimdədirmi (şablon ilkin görünüşü bundan götürür)."""
        return self.is_mixed and self["answer_mode"].value() == ANSWER_MODE_WRITTEN

    def create_options(self, question_instance: ExamQuestion):
        """
        Yeni sual yaradılanda variantları yarat
        """
        labels = ["A", "B", "C", "D", "E"]
        for position, option in enumerate(self._get_cleaned_options(self.cleaned_data)):
            ExamQuestionOption.objects.create(
                question=question_instance,
                label=labels[position] if position < len(labels) else None,
                text=option["text"],
                is_correct=option["is_correct"],
            )

    def save(self, commit=True):
        instance = super().save(commit=False)
        if "image" in self.changed_data:
            # Manual replace/clear source-render semantikasını daşımır.
            instance.image_replaces_text = False
        if commit:
            instance.save()
            self.save_m2m()
        return instance

    def save_options(self, question_instance: ExamQuestion):
        """
        Edit zamanı mövcud variant media-sını qoruyaraq sahələri yenilə.
        """
        existing = list(question_instance.options.all().order_by("id"))
        retained_ids = set()
        labels = ["A", "B", "C", "D", "E"]
        for position, option in enumerate(self._get_cleaned_options(self.cleaned_data)):
            source_index = option["index"] - 1
            current = existing[source_index] if source_index < len(existing) else None
            if current is None:
                current = ExamQuestionOption(question=question_instance)
            current.label = labels[position] if position < len(labels) else None
            current.text = option["text"]
            current.is_correct = option["is_correct"]
            current.save()
            retained_ids.add(current.pk)
        question_instance.options.exclude(pk__in=retained_ids).delete()
