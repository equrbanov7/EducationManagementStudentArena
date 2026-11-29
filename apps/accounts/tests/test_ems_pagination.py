"""Vahid səhifələmə komponenti (sahib 2026-11-29) və FAQ-ın «Daha N sual göstər» sayğacı."""

from django.core.paginator import Paginator
from django.template.loader import render_to_string
from django.test import SimpleTestCase

from apps.accounts.templatetags.ems_pagination import page_items
from apps.accounts.views.profile.faq import PAGE_SIZE, faq_page
from apps.accounts.views.profile.sections_api import SECTION_PARTIALS


def _numbers(page):
    return ["…" if item["gap"] else item["number"] for item in page_items(page)]


class PageItemsTests(SimpleTestCase):
    def test_elided_range_marks_current_and_edges(self):
        page = Paginator(range(270), 10).page(5)
        self.assertEqual(_numbers(page), [1, "…", 4, 5, 6, "…", 27])
        items = page_items(page)
        self.assertEqual([i["number"] for i in items if i["current"]], [5])
        self.assertEqual([i["number"] for i in items if i["edge"]], [1, 5, 27])

    def test_short_range_is_not_elided(self):
        self.assertEqual(_numbers(Paginator(range(40), 10).page(2)), [1, 2, 3, 4])


class PaginationPartialTests(SimpleTestCase):
    def render(self, **context):
        return render_to_string("partials/_pagination.html", context)

    def test_single_page_renders_nothing(self):
        self.assertEqual(self.render(page_obj=Paginator(range(5), 10).page(1)).strip(), "")

    def test_keeps_page_param_extra_query_and_link_attr(self):
        html = self.render(
            page_obj=Paginator(range(100), 10).page(3),
            page_param="sr_page",
            extra_query="section=student-registry&q=ab",
            base_url="/accounts/profile/",
            link_attr="data-faq-page",
        )
        self.assertIn("data-ems-pager", html)
        self.assertIn('href="/accounts/profile/?section=student-registry&amp;q=ab&amp;sr_page=2" rel="prev"', html)
        self.assertIn('href="/accounts/profile/?section=student-registry&amp;q=ab&amp;sr_page=4" rel="next"', html)
        self.assertIn('aria-current="page">3<', html)
        self.assertIn(" data-faq-page>", html)
        self.assertIn("100 nəticədən 21–30", html)
        # Bootstrap-ın .pagination / .page-link class-ları artıq istifadə olunmur.
        self.assertNotIn("page-link", html)

    def test_first_page_disables_previous_and_can_hide_summary(self):
        html = self.render(page_obj=Paginator(range(30), 10).page(1), hide_summary=True)
        self.assertIn('<span class="ems-pager__btn" aria-disabled="true"><i class="fas fa-chevron-left"', html)
        self.assertIn('href="?page=2" rel="next"', html)
        self.assertNotIn("ems-pager__summary", html)


class FaqLoadMoreTests(SimpleTestCase):
    sections = set(SECTION_PARTIALS)
    caps = {"is_student": True, "can_view_student_assignments": True}

    def test_appended_page_counts_from_one(self):
        regular = faq_page({"faq_page": "2"}, self.sections, self.caps)
        appended = faq_page({"faq_page": "2", "faq_more": "1"}, self.sections, self.caps)
        self.assertEqual(regular["first_index"], PAGE_SIZE + 1)
        self.assertEqual(appended["first_index"], 1)
        total = appended["page"].paginator.count
        self.assertEqual(appended["remaining"], max(total - 2 * PAGE_SIZE, 0))
        self.assertEqual(appended["next_batch"], min(PAGE_SIZE, appended["remaining"]))

    def test_pagination_query_keeps_search_and_topic(self):
        data = faq_page({"faq_q": "şifrə", "faq_topic": "faq"}, self.sections, self.caps)
        self.assertEqual(data["pagination_query"], "section=faq&faq_topic=faq&faq_q=%C5%9Fifr%C9%99")
