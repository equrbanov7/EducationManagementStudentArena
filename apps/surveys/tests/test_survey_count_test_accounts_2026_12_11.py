"""Sahib 2026-12-11 — «testuserlər … onların nəticəsi hesabata düşməlidir … sistemi check etmək üçün lazımdı».

«Sistem tənzimləmələri» → «Sorğular» → ``surveys.count_test_accounts`` yanılı olanda test hesabının cavabı adi
cavab kimi yazılır və hədəf, iştirak, gündəlik iştirak, iştirakçı siyahısı onu sayır. Sönülü — 2026-12-10 davranışı
(``test_survey_test_accounts_2026_12_10``).
"""

from __future__ import annotations

from unittest import mock

from django.urls import reverse

from apps.surveys.models import SurveyPendingSubmission, SurveySubmission
from apps.surveys.services.audience import audience_user_ids
from apps.surveys.services.survey_identity import daily_participation, participants
from apps.surveys.services.survey_results import participation
from core import runtime_settings
from core.rls import bypass_rls
from core.runtime_settings_surveys import KEY_COUNT_TEST_ACCOUNTS

from .builder_world import answer_payload, make_survey
from .factories import client_for
from .test_survey_breakdown_2026_12_03 import KINDS
from .test_survey_interim_report_2026_12_06 import InterimWorld

PATCH = "apps.surveys.services.anonymity.runtime_settings.get_bool"


def _counted(key):
    return key == KEY_COUNT_TEST_ACCOUNTS


class CountTestAccountsTest(InterimWorld):
    def take(self, user, survey):
        client = client_for(self.w["org"], user)
        return client.post(reverse("surveys:take", args=[survey.pk]), answer_payload(survey))

    def test_spec_registered_default_off(self):
        self.assertIn(KEY_COUNT_TEST_ACCOUNTS, runtime_settings.SPECS)
        self.assertEqual(runtime_settings.SPECS[KEY_COUNT_TEST_ACCOUNTS].kind, "bool")

    def test_personal_survey_counts_test_answer_when_on(self):
        survey = make_survey(self.w, kinds=KINDS, anonymous=False)
        with mock.patch(PATCH, side_effect=_counted):
            self.assertEqual(self.take(self.quiz, survey).status_code, 302)
            with bypass_rls():
                self.assertIn(self.quiz.pk, audience_user_ids(survey))
                self.assertEqual(SurveySubmission.objects.filter(survey=survey, respondent=self.quiz).count(), 1)
                self.assertEqual(participation(survey, exact=True)["completed"], 1)
                self.assertEqual(sum(row["count"] for row in daily_participation(survey, exact=True)["rows"]), 1)
                self.assertEqual([row["user_id"] for row in participants(survey)], [self.quiz.pk])

    def test_anonymous_survey_buffers_test_answer_when_on(self):
        survey = make_survey(self.w, kinds=KINDS, anonymous=True)
        with mock.patch(PATCH, side_effect=_counted):
            self.take(self.quiz, survey)
        with bypass_rls():
            stored = (
                SurveyPendingSubmission.objects.filter(survey=survey).count()
                + SurveySubmission.objects.filter(survey=survey).count()
            )
        self.assertEqual(stored, 1)

    def test_off_keeps_test_answer_out(self):
        survey = make_survey(self.w, kinds=KINDS, anonymous=False)
        self.take(self.quiz, survey)
        with bypass_rls():
            self.assertFalse(SurveySubmission.objects.filter(survey=survey).exists())
            self.assertNotIn(self.quiz.pk, audience_user_ids(survey))
