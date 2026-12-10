"""Sahib 2026-12-10: «jurnal dar olmasın deyə soldakı hissəni sidebar kimi açılıb-bağlanan et».

«TƏQVİM PLANI — MÖVZULAR» panelində açıb-bağlama düyməsi var; vəziyyət istifadəçiyə görə
localStorage açarındadır (journal_topics_sidebar.js), görünüş journal_topics_sidebar.css-dədir.
"""

from __future__ import annotations

from types import SimpleNamespace

from django.template.loader import render_to_string
from django.test import RequestFactory, SimpleTestCase


class JournalTopicsSidebarTest(SimpleTestCase):
    def _render(self, **extra):
        context = {"calendar_plan": [], "journal": {"lessons": []}}
        context.update(extra)
        return render_to_string("registrar/partials/_jd_grid.html", context)

    def test_toggle_is_rendered_inside_topics_panel(self):
        html = self._render()
        panel = html.split('class="jd2-topics"')[1].split('class="jd2-gridcol"')[0]
        self.assertIn("data-jd-topics-toggle", panel)
        self.assertIn('aria-controls="jd-topics-list"', panel)
        self.assertIn('aria-expanded="true"', panel)
        self.assertIn('id="jd-topics-list"', panel)
        self.assertIn("data-label-expand=", panel)

    def test_state_store_is_per_user(self):
        request = RequestFactory().get("/")
        request.user = SimpleNamespace(pk=4321)
        html = self._render(request=request)
        self.assertIn('data-jd-topics-store="ems.jd.topics.collapsed.4321"', html)
        self.assertIn('data-jd-topics-store="ems.jd.topics.collapsed.anon"', self._render())
