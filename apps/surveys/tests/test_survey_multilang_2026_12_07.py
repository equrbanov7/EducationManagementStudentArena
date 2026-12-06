"""Çoxdilli sorğu (sahib 2026-12-07): «eyni sualları bir neçə dildə yaradaq; səhifənin dili en-dirsə
sorğu en-cə görünsün».

Yoxlanılır: dillər + tərcümələr saxlanır; en lokalında cavab səhifəsi en mətni göstərir; sorğunun
dili olmayan lokalda (ru) və boş tərcümədə az mətn göstərilir; cavab hansı dildə verilsə də EYNİ
açarlara yazılır və nəticələr az mətnlə qalır; kilidli sorğuda tərcümə düzəlir, struktur yox.
"""

from __future__ import annotations

from django.conf import settings
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from apps.surveys.constants import QuestionKind
from apps.surveys.models import Survey, SurveyPage, SurveyParticipation, SurveyQuestion, SurveySubmissionAnswer
from apps.surveys.services import questions as editor
from apps.surveys.services import survey_builder as builder
from apps.surveys.services.survey_results import question_results
from core.rls import bypass_rls

from .builder_world import answer_payload, make_survey, manager, questions_of
from .factories import build_world, client_for

KINDS = (
    (QuestionKind.SINGLE, "Ən çox hansı kitabxananı istifadə edirsiniz?"),
    (QuestionKind.LIKERT5, "Xidmətdən razıyam"),
)


def _client(world, user, language):
    client = client_for(world["org"], user)
    client.cookies[settings.LANGUAGE_COOKIE_NAME] = language
    return client


class MultilangBuilderTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svlang", students=2)
        cls.qc_head = manager(cls.w)

    def setUp(self):
        self.survey = make_survey(self.w, kinds=KINDS, publish=False, anonymous=False)
        self.client = client_for(self.w["org"], self.qc_head)
        self.single = next(q for q in questions_of(self.survey) if q.kind == QuestionKind.SINGLE)

    def _settings(self, **extra):
        data = {"title": self.survey.title, "description": "", "languages_form": "1", "closes_on": ""}
        data["closes_on"] = self.survey.closes_on.isoformat()
        data.update(extra)
        return self.client.post(reverse("surveys:builder_update", args=[self.survey.pk]), data)

    def _update_question(self, question, **extra):
        data = {"op": "update_question", "question": str(question.pk), "text": question.text, "kind": question.kind}
        data["required"] = "1"
        if question.kind in (QuestionKind.SINGLE, QuestionKind.MULTI):
            data["choices_text"] = "\n".join(c["label"] for c in question.options["choices"])
        data.update(extra)
        return self.client.post(
            reverse("surveys:builder_questions", args=[self.survey.pk]),
            data,
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
            HTTP_ACCEPT="application/json",
        )

    def test_languages_and_title_translation_are_saved(self):
        self._settings(languages=["ru", "en", "xx", "az"], tr_en_title="Library survey", tr_ru_title="")
        with bypass_rls():
            survey = Survey.objects.get(pk=self.survey.pk)
        self.assertEqual(survey.languages, ["en", "ru"])  # sabit sıra, az/naməlum atılır
        self.assertEqual(survey.translations, {"en": {"title": "Library survey"}})
        # İşarəsiz köhnə forma dilləri silmir.
        self.client.post(
            reverse("surveys:builder_update", args=[self.survey.pk]),
            {"title": survey.title, "closes_on": survey.closes_on.isoformat()},
        )
        with bypass_rls():
            self.assertEqual(Survey.objects.get(pk=self.survey.pk).languages, ["en", "ru"])

    def test_question_translation_is_keyed_by_choice_keys(self):
        self._settings(languages=["en"])
        self.survey.refresh_from_db()
        keys = [c["key"] for c in self.single.options["choices"]]
        response = self._update_question(
            self.single,
            tr_en_text="Which library do you use most?",
            tr_en_help="Pick one",
            **{
                f"tr_en_choice_{keys[0]}": "Central",
                f"tr_en_choice_{keys[1]}": " ",
                f"tr_en_choice_{keys[2]}": "Online",
            },
        )
        self.assertEqual(response.status_code, 200, response.content)
        html = response.json()["html"]
        self.assertIn('name="tr_en_text"', html)
        self.assertIn(f'name="tr_en_choice_{keys[1]}"', html)
        self.assertIn("data-svt-lang", html)
        self.assertNotIn("data-svb-lang-block", html)  # sual paneli gizlədilmir (yalnız «Ayarlar»da)
        self.assertIn("Which library do you use most?", html)
        with bypass_rls():
            question = SurveyQuestion.objects.get(pk=self.single.pk)
        self.assertEqual(
            question.translations,
            {
                "en": {
                    "text": "Which library do you use most?",
                    "help": "Pick one",
                    "choices": {keys[0]: "Central", keys[2]: "Online"},
                }
            },
        )
        # az mətn və açarlar dəyişməyib.
        self.assertEqual([c["label"] for c in question.options["choices"]], ["Mərkəzi", "Fakültə", "Onlayn"])

    def test_missing_choice_field_keeps_old_translation_and_long_value_is_rejected(self):
        self._settings(languages=["en"])
        self.survey.refresh_from_db()
        key = self.single.options["choices"][0]["key"]
        self._update_question(self.single, tr_en_text="Q", **{f"tr_en_choice_{key}": "Central"})
        self._update_question(self.single, tr_en_text="Q2")  # variant sahəsi formada yoxdur
        with bypass_rls():
            self.assertEqual(
                SurveyQuestion.objects.get(pk=self.single.pk).translations["en"]["choices"], {key: "Central"}
            )
        response = self._update_question(self.single, tr_en_text="Q3", **{f"tr_en_choice_{key}": "x" * 300})
        self.assertEqual(response.status_code, 400)

    def test_likert_labels_are_translatable(self):
        self._settings(languages=["en"])
        self.survey.refresh_from_db()
        likert = next(q for q in questions_of(self.survey) if q.kind == QuestionKind.LIKERT5)
        response = self._update_question(
            likert, tr_en_text="I am satisfied", tr_en_label_0="Not at all", tr_en_label_4="Fully"
        )
        self.assertEqual(response.status_code, 200, response.content)
        html = response.json()["html"]
        self.assertIn('name="tr_en_label_2"', html)
        self.assertIn("Qismən razıyam", html)  # az mənbə sütunu
        with bypass_rls():
            question = SurveyQuestion.objects.get(pk=likert.pk)
        self.assertEqual(question.translations["en"]["labels"], ["Not at all", "", "", "", "Fully"])

    def test_locked_survey_accepts_translation_but_not_structure(self):
        self._settings(languages=["en"])
        with bypass_rls():
            builder.publish(self.survey)
            SurveyParticipation.objects.create(
                organization=self.w["org"],
                survey=self.survey,
                user=self.w["students"][0],
                completed_on=timezone.localdate(),
            )
            self.survey.refresh_from_db()
            self.assertTrue(editor.is_locked(self.survey))
        response = self._update_question(
            self.single, tr_en_text="A totally different English wording", kind=QuestionKind.MULTI
        )
        self.assertEqual(response.status_code, 200, response.content)
        with bypass_rls():
            question = SurveyQuestion.objects.get(pk=self.single.pk)
        self.assertEqual(question.kind, QuestionKind.SINGLE)  # struktur kilidli
        self.assertEqual(question.translations["en"]["text"], "A totally different English wording")
        self.assertEqual(len(question.history), 1)  # köhnə (boş) tərcümə versiyaya yazılıb

    def test_page_translation_and_duplicate_copy_translations(self):
        self._settings(languages=["en"], tr_en_title="Library survey")
        self.survey.refresh_from_db()
        with bypass_rls():
            page = SurveyPage.objects.filter(template_id=self.survey.template_id).first()
        self.client.post(
            reverse("surveys:builder_questions", args=[self.survey.pk]),
            {"op": "update_page", "page_id": str(page.pk), "title": "Ümumi", "tr_en_title": "General"},
        )
        self._update_question(self.single, tr_en_text="Which library?")
        with bypass_rls():
            page.refresh_from_db()
            self.assertEqual(page.translations, {"en": {"title": "General"}})
            clone = builder.duplicate(Survey.objects.get(pk=self.survey.pk))
            self.assertEqual(clone.languages, ["en"])
            self.assertEqual(clone.translations, {"en": {"title": "Library survey"}})
            copied = SurveyQuestion.objects.get(template_id=clone.template_id, code=self.single.code)
            self.assertEqual(copied.translations["en"]["text"], "Which library?")
            self.assertEqual(
                SurveyPage.objects.get(template_id=clone.template_id).translations["en"]["title"], "General"
            )

    def test_settings_tab_renders_language_picker(self):
        page = self.client.get(
            "/accounts/profile/" + f"?section=surveys-builder&survey={self.survey.pk}&tab=settings"
        ).content.decode()
        self.assertIn('name="languages" value="en"', page)
        self.assertIn('name="tr_en_title"', page)
        self.assertIn("builder_langs.js", page)


class MultilangRespondTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svlangr", students=3)

    def setUp(self):
        self.survey = make_survey(self.w, kinds=KINDS, anonymous=False)
        self.single = next(q for q in questions_of(self.survey) if q.kind == QuestionKind.SINGLE)
        self.likert = next(q for q in questions_of(self.survey) if q.kind == QuestionKind.LIKERT5)
        keys = [c["key"] for c in self.single.options["choices"]]
        self.keys = keys
        with bypass_rls():
            Survey.objects.filter(pk=self.survey.pk).update(
                languages=["en"], translations={"en": {"title": "Library survey"}}
            )
            SurveyQuestion.objects.filter(pk=self.single.pk).update(
                translations={
                    "en": {"text": "Which library do you use most?", "choices": {keys[0]: "Central", keys[2]: "Online"}}
                }
            )
            # likert sualının en tərcüməsi YOXDUR — az mətnə düşməlidir.

    def test_english_page_shows_english_with_az_fallback(self):
        page = _client(self.w, self.w["students"][0], "en").get(reverse("surveys:take", args=[self.survey.pk]))
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "Library survey")
        self.assertContains(page, "Which library do you use most?")
        self.assertContains(page, "Central")
        self.assertContains(page, "Online")
        self.assertContains(page, "Fakültə")  # tərcüməsiz variant — az
        self.assertContains(page, "Xidmətdən razıyam")  # tərcüməsiz sual — az
        self.assertNotContains(page, "Ən çox hansı kitabxananı istifadə edirsiniz?")
        self.assertContains(page, f'value="{self.keys[0]}"')  # açar dəyişmir

    def test_english_likert_uses_translated_then_default_labels(self):
        with bypass_rls():
            SurveyQuestion.objects.filter(pk=self.likert.pk).update(
                translations={"en": {"text": "I am satisfied", "labels": ["Not at all", "", "", "", ""]}}
            )
        page = _client(self.w, self.w["students"][0], "en").get(reverse("surveys:take", args=[self.survey.pk]))
        self.assertContains(page, "I am satisfied")
        self.assertContains(page, "Not at all")
        self.assertContains(page, "Disagree")  # tərcüməsiz etiket — standart (kataloq, en)
        self.assertNotContains(page, "Tamamilə razı deyiləm")

    def test_language_outside_survey_languages_falls_back_to_az(self):
        page = _client(self.w, self.w["students"][0], "ru").get(reverse("surveys:take", args=[self.survey.pk]))
        self.assertContains(page, "Ən çox hansı kitabxananı istifadə edirsiniz?")
        self.assertContains(page, "Mərkəzi")
        self.assertNotContains(page, "Which library do you use most?")
        self.assertNotContains(page, "Library survey")

    def test_answers_use_same_keys_and_results_stay_az(self):
        payload = answer_payload(self.survey, likert="5", pick=0)
        for student, language in zip(self.w["students"][:2], ("en", "az"), strict=True):
            response = _client(self.w, student, language).post(reverse("surveys:take", args=[self.survey.pk]), payload)
            self.assertEqual(response.status_code, 302)
        with bypass_rls():
            choices = list(
                SurveySubmissionAnswer.objects.filter(question=self.single).values_list("choices", flat=True)
            )
            self.assertEqual(choices, [[self.keys[0]], [self.keys[0]]])
            self.survey.refresh_from_db()
            data = question_results(self.survey)
        card = next(card for card in data["questions"] if card["question"].pk == self.single.pk)
        self.assertEqual(card["question"].display_text, "Ən çox hansı kitabxananı istifadə edirsiniz?")
        self.assertNotIn("Central", repr(card))

    def test_inbox_and_display_title_follow_language(self):
        from django.utils import translation

        with bypass_rls():
            survey = Survey.objects.get(pk=self.survey.pk)
        with translation.override("en"):
            self.assertEqual(survey.display_title, "Library survey")
        with translation.override("de"):
            self.assertEqual(survey.display_title, survey.title)
        with translation.override("az"):
            self.assertEqual(survey.display_title, survey.title)
