"""QA 2026-12-19 (agent I): «—» ilə təmizlənmiş xananın gördüyü dəyər (I/B2) və hesab dəyişəndə autosave (I/B5)."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import Mock

from django.test import RequestFactory, SimpleTestCase

from apps.registrar import journal_autosave
from apps.registrar.journal_mark_version import matches, matches_any


class ClearedCellVersionTest(SimpleTestCase):
    def test_clear_expectation_matches_an_empty_cell_only(self):
        self.assertTrue(matches(None, "clear|"))
        self.assertFalse(matches(SimpleNamespace(status="present", score=None), "clear|"))
        # Cavabı itən «təmizlə» göndərişinin təkrarı: bazada xana artıq boşdur → toqquşma deyil.
        self.assertTrue(matches_any(None, "present|5", "clear|"))


class WrongUserAutosaveTest(SimpleTestCase):
    def _request(self, page_user, user_pk=7, autosave=True):
        data = {"page_user": page_user}
        if autosave:
            data["autosave"] = "1"
        request = RequestFactory().post("/jurnal/x/", data)
        request.user = SimpleNamespace(pk=user_pk)
        return request

    def test_other_account_is_refused(self):
        response = journal_autosave.wrong_user(self._request("3"))
        self.assertIsNotNone(response)
        self.assertEqual(response.status_code, 409)

    def test_same_account_or_no_marker_passes(self):
        self.assertIsNone(journal_autosave.wrong_user(self._request("7")))
        self.assertIsNone(journal_autosave.wrong_user(self._request("")))

    def test_plain_form_of_another_account_is_refused_with_a_message(self):
        """2026-12-26: adi forma da başqa hesabın adına yazmır — bildiriş + profil səhifəsi, mesaj bir dəfə."""
        request = self._request("3", autosave=False)
        request._messages = Mock()
        self.assertEqual(journal_autosave.wrong_user(request).status_code, 302)
        self.assertEqual(journal_autosave.wrong_user(request).status_code, 302)
        request._messages.add.assert_called_once()
