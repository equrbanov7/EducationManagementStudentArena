"""J/L3 (QA 2026-12-19): cavabı itmiş yazının təkrarı ziddiyyətli iki mesaj vermir.

Birinci POST balı yazır, amma brauzer cavabı (302) almır — «1 bal yazıldı.» sessiyada hələ göstərilməyib. Eyni POST
təkrar göndəriləndə heç nə dəyişmir; əvvəl səhifədə «1 bal yazıldı.» + «Dəyişiklik yoxdur — heç bir bal
yenilənmədi.» birlikdə çıxırdı. İndi yalnız birincisi qalır. Mesaj əvvəlcədən göstərilibsə «Dəyişiklik yoxdur» əvvəlki
kimi çıxır.
"""

from django.contrib.messages import get_messages
from django.test import TestCase, override_settings
from django.urls import reverse

from apps.accounts.tests import test_exam_score_entry_section as fixtures

NO_CHANGE = "Dəyişiklik yoxdur — heç bir bal yenilənmədi."


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=fixtures._MEDIA)
class ResendMessageTest(TestCase):
    _client = fixtures.ExamScoreEntrySectionTest._client

    @classmethod
    def setUpTestData(cls):
        fixtures.ExamScoreEntrySectionTest.setUpTestData.__func__(cls)

    def _save(self, client):
        payload = {
            "action": "save_scores",
            "offering_id": str(self.offering.id),
            f"score__{self.enrollment.id}": "45",
        }
        return client.post(reverse("accounts:exam_score_entry"), payload)

    def test_lost_response_resend_keeps_only_the_written_message(self):
        client = self._client(self.center)
        self.assertEqual(self._save(client).status_code, 302)  # cavab «itir» — mesaj göstərilmir
        resp = self._save(client)
        texts = [str(message) for message in get_messages(resp.wsgi_request)]
        self.assertTrue(any("bal yazıldı" in text for text in texts), texts)
        self.assertNotIn(NO_CHANGE, texts)

    def test_no_change_message_still_shown_when_nothing_is_pending(self):
        client = self._client(self.center)
        self._save(client)
        client.get(reverse("accounts:profile"), {"section": "exam-score-entry"})  # mesaj göstərildi
        resp = self._save(client)
        texts = [str(message) for message in get_messages(resp.wsgi_request)]
        self.assertIn(NO_CHANGE, texts)
