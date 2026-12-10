"""Sahib 2026-12-10 — «testuserlərin sorğu yazmasını aktivləşdir».

2026-12-06 auditoriya təmizliyi quiz test hesablarını (``core.quiz_account_domains``) həm iştirak hədəfindən, həm
qapı / inbox yoxlamasından çıxarmışdı — test hesabı sorğunu heç görmürdü. İndi:

* test hesabı «Sorğular» inbox-unda açıq sorğunu görür və doldurur (qəbz yazılır — ikinci dəfə doldurmur);
* cavabın MƏZMUNU yazılmır (nə bufer, nə ``SurveySubmission``) — real tələbə nəticəsi / hesabatı dəyişmir;
* hədəf (iştirak faizinin məxrəci), iştirak faizi, gündəlik iştirak və iştirakçı siyahısı test hesabını saymır;
* real olmayan digər hesablar (qrupsuz, köhnə sistem bölməsi) əvvəlki kimi kənardadır.
"""

from __future__ import annotations

import io

from django.core.management import call_command
from django.urls import reverse

from apps.surveys.models import SurveyParticipation, SurveyPendingSubmission, SurveySubmission
from apps.surveys.services.audience import audience_user_ids
from apps.surveys.services.survey_identity import daily_participation, participants
from apps.surveys.services.survey_results import participation
from core.rls import bypass_rls

from .builder_world import answer_payload, make_survey
from .factories import client_for
from .test_survey_breakdown_2026_12_03 import KINDS
from .test_survey_interim_report_2026_12_06 import InterimWorld

PROFILE = "/accounts/profile/"


class TestAccountTakesSurveyTest(InterimWorld):
    def take(self, user, survey):
        client = client_for(self.w["org"], user)
        inbox = client.get(PROFILE + "?section=surveys-inbox")
        response = client.post(reverse("surveys:take", args=[survey.pk]), answer_payload(survey))
        return inbox, response

    def assert_counts_untouched(self, survey):
        with bypass_rls():
            self.assertNotIn(self.quiz.pk, audience_user_ids(survey))
            self.assertEqual(participation(survey, exact=True)["completed"], 0)
            self.assertEqual(sum(row["count"] for row in daily_participation(survey, exact=True)["rows"]), 0)
            self.assertEqual(participants(survey), [])
            self.assertFalse(SurveySubmission.objects.filter(survey=survey).exists())
            self.assertFalse(SurveyPendingSubmission.objects.filter(survey=survey).exists())

    def test_anonymous_survey_listed_and_taken_without_answers(self):
        survey = make_survey(self.w, kinds=KINDS, anonymous=True)
        inbox, response = self.take(self.quiz, survey)
        self.assertContains(inbox, survey.title)
        self.assertContains(inbox, reverse("surveys:take", args=[survey.pk]))
        self.assertEqual(response.status_code, 302)
        with bypass_rls():
            self.assertTrue(SurveyParticipation.objects.filter(survey=survey, user=self.quiz).exists())
        self.assert_counts_untouched(survey)
        # İkinci dəfə doldurmur.
        _inbox, _again = self.take(self.quiz, survey)
        with bypass_rls():
            self.assertEqual(SurveyParticipation.objects.filter(survey=survey, user=self.quiz).count(), 1)

    def test_personal_survey_answers_not_stored(self):
        survey = make_survey(self.w, kinds=KINDS, anonymous=False)
        _inbox, _response = self.take(self.quiz, survey)
        with bypass_rls():
            self.assertTrue(SurveyParticipation.objects.filter(survey=survey, user=self.quiz).exists())
        self.assert_counts_untouched(survey)

    def test_real_student_still_counted(self):
        survey = make_survey(self.w, kinds=KINDS, anonymous=False)
        student = self.w["students"][0]
        self.take(student, survey)
        self.take(self.quiz, survey)
        with bypass_rls():
            self.assertEqual(SurveySubmission.objects.filter(survey=survey).count(), 1)
            self.assertEqual(participation(survey, exact=True)["completed"], 1)
            self.assertEqual([row["user_id"] for row in participants(survey)], [student.pk])

    def test_non_real_students_still_hidden(self):
        survey = make_survey(self.w, kinds=KINDS)
        for user in (self.old_student, self.w["students"][5]):
            inbox = client_for(self.w["org"], user).get(PROFILE + "?section=surveys-inbox")
            self.assertNotContains(inbox, reverse("surveys:take", args=[survey.pk]))


class ProbeCommandTest(InterimWorld):
    def test_probe_reports_counts_only(self):
        make_survey(self.w, kinds=KINDS)
        out = io.StringIO()
        call_command("surveys_test_account_probe", "--org", self.w["org"].slug, stdout=out)
        line = out.getvalue().strip()
        self.assertEqual(
            line,
            "survey_test_probe: accounts=1 accounts_seeing_open=1 open_surveys_seen=1 visible_total=1 in_targets=0",
        )
        self.assertNotIn(self.quiz.username, line)
