"""Sahib 2026-12-03 — «Məmnuniyyət sorğusu»: cədvəl sualı, məxfi açar, gündəlik iştirak, qrup bölgüsü.

* Cədvəl sualı (meyarlar × 1–5 + «İstifadə etmirəm»): qurucuda sətirlər, formada hər meyar ayrıca radio
  qrupu, məcburi sualda hər meyar tələb olunur, nəticədə meyar üzrə orta / faizlər.
* Məxfi açar: bayrağı yalnız sahib hesabı görür və qoyur (başqasının POST-u nəzərə alınmır, audit-ə
  düşmür); cavabda möhür saxlanılır; «Şəxsi görünüş» və «Gizlilik keçidi» YALNIZ sahibə render olunur.
* Gündəlik iştirak, qrup filtri, «Bölgü» seçimi (``sv_by=group``), seed əmri.
"""

from __future__ import annotations

import io

from django.core.management import call_command
from django.test import override_settings
from django.urls import reverse

from apps.audit.models import AuditLog
from apps.surveys.constants import QuestionKind
from apps.surveys.models import Survey, SurveyParticipation, SurveyPendingSubmission, SurveySubmission
from apps.surveys.services import questions as editor
from apps.surveys.services import survey_builder as builder
from apps.surveys.services.survey_buffer import flush
from apps.surveys.services.survey_identity import daily_participation
from apps.surveys.services.survey_results import question_results
from apps.surveys.services.survey_seal import is_identity_owner, unseal
from core.rls import bypass_rls

from .builder_world import answer_payload, make_survey, questions_of
from .factories import client_for, member
from .test_survey_breakdown_2026_12_03 import PROFILE, BreakdownWorld

OWNER = "svst_owner"
MATRIX = ((QuestionKind.MATRIX, "Kitabxananı qiymətləndirin"), (QuestionKind.LIKERT5, "Ümumi razılıq"))


def matrix_payload(survey, *, score="4", na_last=True, skip_last=False):
    data = answer_payload(survey)
    for question in questions_of(survey):
        if question.kind != QuestionKind.MATRIX:
            continue
        rows = question.options["rows"]
        for index, row in enumerate(rows):
            last = index == len(rows) - 1
            if last and skip_last:
                continue
            data[f"q_{question.code}__{row['key']}"] = "na" if (last and na_last) else score
    return data


def add_matrix_rows(survey):
    question = next(q for q in questions_of(survey) if q.kind == QuestionKind.MATRIX)
    with bypass_rls():
        editor.update_question(
            survey,
            question,
            {
                "text": question.text,
                "kind": "matrix",
                "required": "1",
                "rows_text": "Fond\nWi-Fi\nYemək",
                "matrix_na": "1",
            },
        )
    return question


@override_settings(SURVEY_IDENTITY_OWNER_USERNAMES=[OWNER])
class SatisfactionWorld(BreakdownWorld):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.owner = member(cls.w["org"], OWNER, "ikt_rehber")

    def draft(self, **extra):
        survey = make_survey(self.w, kinds=MATRIX, k=3, publish=False, **extra)
        add_matrix_rows(survey)
        return survey

    def answer_all(self, survey, count=4, **kwargs):
        for student in self.w["students"][:count]:
            response = client_for(self.w["org"], student).post(
                reverse("surveys:take", args=[survey.pk]), matrix_payload(survey, **kwargs)
            )
            self.assertEqual(response.status_code, 302, response.content[:300])


class MatrixQuestionTest(SatisfactionWorld):
    def test_builder_stores_rows_and_na(self):
        survey = self.draft()
        question = next(q for q in questions_of(survey) if q.kind == QuestionKind.MATRIX)
        self.assertEqual([row["label"] for row in question.options["rows"]], ["Fond", "Wi-Fi", "Yemək"])
        self.assertTrue(question.options["na"])
        self.assertEqual(len({row["key"] for row in question.options["rows"]}), 3)

    def test_form_renders_matrix_table(self):
        survey = self.draft()
        with bypass_rls():
            builder.publish(survey)
        html = client_for(self.w["org"], self.w["students"][0]).get(reverse("surveys:take", args=[survey.pk]))
        content = html.content.decode()
        self.assertIn("data-svr-matrix", content)
        self.assertEqual(content.count("data-svr-row"), 3)
        self.assertIn("İstifadə etmirəm", content)
        self.assertIn("respond_matrix.css", content)

    def test_required_matrix_needs_every_row(self):
        survey = self.draft()
        with bypass_rls():
            builder.publish(survey)
        response = client_for(self.w["org"], self.w["students"][0]).post(
            reverse("surveys:take", args=[survey.pk]), matrix_payload(survey, skip_last=True)
        )
        self.assertEqual(response.status_code, 400)
        self.assertContains(response, "Hər meyar üzrə bir cavab seçin.", status_code=400)
        with bypass_rls():
            self.assertFalse(SurveyParticipation.objects.filter(survey=survey).exists())

    def test_results_per_row_average_and_na(self):
        survey = self.draft()
        with bypass_rls():
            builder.publish(survey)
        self.answer_all(survey, count=4, score="4")
        with bypass_rls():
            builder.close(survey)
            survey.refresh_from_db()
            card = next(c for c in question_results(survey)["questions"] if c["kind"] == QuestionKind.MATRIX)
        rows = {row["label"]: row for row in card["matrix"]}
        self.assertEqual(rows["Fond"]["avg"], 4.0)
        self.assertEqual(rows["Fond"]["na_pct"], 0)
        self.assertTrue(rows["Yemək"]["hidden"])  # hamısı «İstifadə etmirəm» — balla cavab 0 < k
        self.assertEqual(card["avg"], 4.0)


class ConfidentialTest(SatisfactionWorld):
    def test_owner_check_is_username_only(self):
        self.assertTrue(is_identity_owner(self.owner))
        self.assertFalse(is_identity_owner(self.qc))
        self.assertFalse(is_identity_owner(self.rim))  # eyni rol, başqa hesab

    def test_only_owner_sees_and_sets_flag(self):
        survey = self.draft()
        settings_url = PROFILE + f"?section=surveys-builder&survey={survey.pk}&tab=settings"
        self.assertNotContains(self.page(self.qc, settings_url), 'name="confidential"')
        self.assertContains(self.page(self.owner, settings_url), 'name="confidential"')
        update = reverse("surveys:builder_update", args=[survey.pk])
        form = {"title": survey.title, "anonymous": "1", "closes_on": survey.closes_on.isoformat(), "confidential": "1"}
        client_for(self.w["org"], self.qc).post(update, form)
        survey.refresh_from_db()
        self.assertFalse(survey.confidential)
        client_for(self.w["org"], self.owner).post(update, form)
        survey.refresh_from_db()
        self.assertTrue(survey.confidential)
        with bypass_rls():
            logs = list(AuditLog.objects.filter(resource_id=str(survey.pk)).values_list("changes", flat=True))
        self.assertFalse(any("confidential" in str(changes) for changes in logs))

    def _confidential_closed(self):
        survey = self.draft()
        with bypass_rls():
            Survey.objects.filter(pk=survey.pk).update(confidential=True)
            survey.refresh_from_db()
            builder.publish(survey)
        self.answer_all(survey, count=4)
        return survey

    def test_seal_travels_through_buffer(self):
        survey = self._confidential_closed()
        with bypass_rls():
            self.assertEqual(SurveyPendingSubmission.objects.filter(survey=survey).count(), 4)
            flush(survey.pk)  # testdə on_commit işləmir — köçürməni əl ilə
            self.assertFalse(SurveyPendingSubmission.objects.filter(survey=survey).exists())
            sealed = list(SurveySubmission.objects.filter(survey=survey).values_list("sealed", "respondent_id"))
        self.assertEqual(len(sealed), 4)
        self.assertTrue(all(token and respondent is None for token, respondent in sealed))
        ids = {unseal(token) for token, _r in sealed}
        self.assertEqual(ids, {student.pk for student in self.w["students"][:4]})

    def test_owner_panel_only_for_owner(self):
        survey = self._confidential_closed()
        with bypass_rls():
            builder.close(survey)
        url = PROFILE + f"?section=surveys-builder&survey={survey.pk}&tab=results&sv_reveal=1"
        other = self.page(self.qc, url).content.decode()
        rim = self.page(self.rim, url).content.decode()
        for content in (other, rim):
            self.assertNotIn("data-svb-owner", content)
            self.assertNotIn("Gizlilik keçidi", content)
            self.assertNotIn("data-svb-revealed", content)
        owner = self.page(self.owner, url).content.decode()
        self.assertIn("data-svb-owner", owner)
        self.assertIn("data-svb-revealed", owner)
        student = self.w["students"][0]
        self.assertIn(student.username, owner)
        self.assertIn("data-svb-daily", other)  # gündəlik iştirak hamıya

    def test_respondent_sees_confidential_notice(self):
        survey = self.draft()
        with bypass_rls():
            Survey.objects.filter(pk=survey.pk).update(confidential=True)
            builder.publish(survey)
        page = client_for(self.w["org"], self.w["students"][0]).get(reverse("surveys:take", args=[survey.pk]))
        self.assertContains(page, "Anonim sorğu")  # sahib 2026-12-03: nişan «Anonim»
        self.assertContains(page, "istisna hallarda cavabın sahibi müəyyən edilə bilər")  # açıqlama sətri qalır


class StatsTest(SatisfactionWorld):
    def test_daily_participation_counts(self):
        survey = self.draft(anonymous=False)
        with bypass_rls():
            builder.publish(survey)
        self.answer_all(survey, count=3)
        with bypass_rls():
            daily = daily_participation(survey, exact=True)
        today = daily["rows"][0]
        self.assertTrue(today["is_today"])
        self.assertEqual((today["count"], today["total"]), (3, 3))

    def test_group_breakdown_selector(self):
        survey = self.draft(anonymous=False)
        with bypass_rls():
            builder.publish(survey)
        self.answer_all(survey, count=4)
        with bypass_rls():
            builder.close(survey)
        url = PROFILE + f"?section=surveys-builder&survey={survey.pk}&tab=results&sv_by=group"
        content = self.page(self.qc, url).content.decode()
        self.assertIn('data-svb-breakdown-table="group"', content)
        self.assertNotIn('data-svb-breakdown-table="program"', content)
        self.assertIn(self.g3.name, content)
        filtered = self.page(self.qc, url + f"&sv_group={self.w['group'].pk}").content.decode()
        self.assertIn('name="sv_group"', filtered)


class SeedCommandTest(SatisfactionWorld):
    def test_seed_creates_draft_once(self):
        out = io.StringIO()
        call_command("surveys_seed_satisfaction", "--org", self.w["org"].slug, "--apply", stdout=out)
        call_command("surveys_seed_satisfaction", "--org", self.w["org"].slug, "--apply", stdout=out)
        with bypass_rls():
            surveys = list(Survey.objects.filter(organization=self.w["org"], title="Tələbə məmnuniyyəti sorğusu"))
            self.assertEqual(len(surveys), 1)
            survey = surveys[0]
            kinds = [q.kind for q in questions_of(survey)]
        self.assertTrue(survey.anonymous and survey.confidential)
        self.assertEqual(survey.status, "draft")
        self.assertEqual(kinds.count(QuestionKind.MATRIX), 12)
        self.assertEqual(len(kinds), 16)
        self.assertIn("artıq var", out.getvalue())


class PreviewAndUnsavedTest(SatisfactionWorld):
    """Sahib 2026-12-04: idarəçi formanı tələbə kimi görür (qaralama da); dərc əvvəli saxlanmamış dəyişiklik qoruyucusu."""

    def test_manager_previews_draft_without_side_effects(self):
        survey = self.draft()
        url = reverse("surveys:preview", args=[survey.pk])
        page = self.page(self.qc, url)
        self.assertEqual(page.status_code, 200)
        content = page.content.decode()
        self.assertIn("data-svr-preview", content)
        self.assertIn("data-svr-matrix", content)
        self.assertIn('data-storage-key=""', content)
        self.assertIn('data-draft-url=""', content)
        response = client_for(self.w["org"], self.qc).post(url, matrix_payload(survey))
        self.assertEqual(response.status_code, 405)
        with bypass_rls():
            self.assertFalse(SurveyParticipation.objects.filter(survey=survey).exists())

    def test_preview_is_manager_only(self):
        survey = self.draft()
        url = reverse("surveys:preview", args=[survey.pk])
        self.assertEqual(self.page(self.w["students"][0], url).status_code, 404)
        self.assertEqual(self.page(self.chair, url).status_code, 404)

    def test_editor_links_preview_and_loads_guard(self):
        survey = self.draft()
        content = self.page(self.qc, PROFILE + f"?section=surveys-builder&survey={survey.pk}").content.decode()
        self.assertIn(reverse("surveys:preview", args=[survey.pk]), content)
        self.assertIn("data-svb-unsaved=", content)
        self.assertIn("builder_unsaved.js", content)
        self.assertIn("data-svb-guard", content)
