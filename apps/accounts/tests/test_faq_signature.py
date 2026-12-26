"""Elektron imza təlimatları və öz filmi olmayan bölmələrin başlığı."""

from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse

from apps.accounts.views.profile.faq import faq_page
from apps.accounts.views.profile.faq_catalog import GUIDES
from apps.accounts.views.profile.faq_signature import SECTIONS_WITHOUT_FILM, SIGNATURE_ROWS
from apps.accounts.views.profile.faq_tours import tour_catalog
from apps.subject_folder.tests import factories as f

from .test_faq_media import _client

MINE = {"section-my-esign", "esign-forgotten-password", "esign-someone-else", "esign-where-valid"}
CENTRE = {"section-esign-centre", "esign-centre-revoke"}


def keys(sections, **params):
    return {guide.key for guide in faq_page(params, set(sections), {})["page"].paginator.object_list}


class SignatureGuidesTests(SimpleTestCase):
    def test_each_section_shows_only_its_own_questions(self):
        self.assertEqual({row[0] for row in SIGNATURE_ROWS}, MINE | CENTRE)
        self.assertEqual(keys(["faq", "my-esign"]) & (MINE | CENTRE), MINE)
        self.assertEqual(keys(["faq", "esign-centre"]) & (MINE | CENTRE), CENTRE)
        self.assertEqual(keys(["faq", "my-esign", "esign-centre"], faq_topic="my-esign"), MINE)

    def test_everyday_words_find_the_answer(self):
        for query, key in (
            ("imza parolunu unutmuşam", "esign-forgotten-password"),
            ("elektron imza almaq", "section-my-esign"),
            ("imzamı başqası işlədə bilər", "esign-someone-else"),
        ):
            with self.subTest(query=query):
                found = faq_page({"faq_q": query}, {"faq", "my-esign"}, {})["page"].paginator.object_list
                self.assertEqual(found[0].key, key)

    def test_the_text_never_promises_state_recognition(self):
        text = " ".join(step for row in SIGNATURE_ROWS for step in row[6])
        self.assertIn("rektorun əmri ilə", text)
        for word in ("hash", "PKCS", "CRL", "token", "tanınan"):
            self.assertNotIn(word, text)

    def test_a_borrowed_film_is_not_offered(self):
        for guide in GUIDES:
            self.assertEqual(guide.shows_film, guide.section not in SECTIONS_WITHOUT_FILM, guide.key)

    def test_the_list_is_right_no_role_film_covers_these_sections(self):
        for role, tour in tour_catalog().items():
            self.assertFalse(set(SECTIONS_WITHOUT_FILM) & set(tour["sections"]), role)


@override_settings(UNIVERSITY_MODE=True)
class SectionHeadingTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = f.make_org()
        cls.head = f.make_user("rim-head")
        cls.org.roles.get(name="ikt_rehber").memberships.create(user=cls.head, organization=cls.org, is_active=True)

    def tag(self, html, attribute):
        start = html.rindex("<a ", 0, html.index(attribute))
        return html[start : html.index("</a>", start)]

    def test_video_button_is_hidden_only_where_no_film_exists(self):
        client = _client(self.head, self.org)
        for section, hidden in (("my-esign", True), ("esd-documents", True), ("notifications", False)):
            with self.subTest(section=section):
                response = client.get(reverse("accounts:profile"), {"section": section})
                self.assertEqual(response.context["active_section"], section)
                html = response.content.decode()
                video = self.tag(html, "data-cabinet-section-help")
                self.assertEqual(" hidden>" in video, hidden)
                self.assertIn(f'data-no-film="{" ".join(SECTIONS_WITHOUT_FILM)}"', video)
                self.assertNotIn(" hidden>", self.tag(html, "data-cabinet-section-steps"))

    def test_faq_card_offers_the_steps_without_a_foreign_film(self):
        response = _client(self.head, self.org).get(
            reverse("accounts:profile"), {"section": "faq", "faq_guide": "section-my-esign"}
        )
        self.assertContains(response, 'data-faq-guide="section-my-esign"')
        self.assertNotContains(response, 'data-guide-key="section-my-esign"')
