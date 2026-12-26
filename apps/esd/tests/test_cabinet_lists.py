"""Kabinet bölməsi: menyu, tab-lar və saylar, reyestr süzgəcləri, səhifələmə, view-as, sorğu büdcəsi, analitika maskası."""

import datetime
import re

from django.core.cache import cache
from django.db import connection
from django.test import Client, RequestFactory
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone

from apps.accounts import profile_hooks
from apps.esd.cabinet import links, menu, panel
from apps.esd.models import Document, DocumentKind, DocumentVersion
from apps.esd.services import listing, workflow
from apps.organizations.models import Membership
from core.rls import bypass_rls

from .factories import EsdTestCase, make_org, make_user

PROFILE = "/accounts/profile/"


class CabinetTestCase(EsdTestCase):
    def setUp(self):
        super().setUp()
        cache.clear()
        self.addCleanup(cache.clear)
        DocumentKind.objects.filter(organization=self.org).update(requires_signature=False)

    def client_for(self, user):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def page(self, user, **params):
        response = self.client_for(user).get(links.cabinet_url(**params))
        self.assertEqual(response.status_code, 200)
        return response.content.decode()

    def panel(self, user, *, view_as=False, search="", **params):
        """Panelin məlumatı şablonsuz — middleware-siz."""
        request = RequestFactory().get(links.cabinet_url(**params))
        request.user = type(user).objects.get(pk=user.pk)
        request.organization = self.org
        request.is_view_as = view_as
        request.session = {panel.SEARCH_SESSION_KEY: search}
        return panel.build(request)

    def subjects(self, user, **params):
        return [row["shown"]["subject"] for row in self.panel(user, **params)["rows"]]


def aside(html):
    start = html.index('<aside class="profile-sidebar"')
    return html[start : html.index("</aside>", start)]


class MenuTest(CabinetTestCase):
    def visible(self, user, permissions=(), privileged=False):
        user.__dict__.pop("_esd_has_step", None)  # hər çağırış ayrıca sorğu kimidir
        return menu.section_visible(user, self.org, list(permissions), privileged=privileged)

    def test_any_esd_permission_opens_the_section(self):
        for permission in ("esd.create", "esd.register", "esd.view_all", "esd.view_confidential", "esd.manage", "*"):
            self.assertTrue(self.visible(self.approver, [permission]), permission)
        self.assertTrue(self.visible(self.approver, privileged=True))
        self.assertFalse(self.visible(self.approver, ["schedule.view"]))
        self.assertFalse(menu.section_visible(self.approver, None, ["*"], privileged=True))

    def test_assigned_person_sees_the_section_only_after_submission(self):
        document = self.draft()
        self.route(document, (1, "approve", self.approver))
        self.assertFalse(self.visible(self.approver))
        self.submit(document)
        self.assertTrue(self.visible(self.approver))

    def test_student_costs_no_query(self):
        student = self.person("student", [], level=10)
        memberships = list(Membership.objects.filter(user=student).select_related("role"))
        student._active_organization, student._active_org_memberships = self.org, memberships
        with self.assertNumQueries(0):
            self.assertFalse(self.visible(student))

    def test_step_lookup_runs_once_per_request(self):
        with self.assertNumQueries(1):
            for _ in range(2):
                self.assertFalse(menu.section_visible(self.approver, self.org, [], privileged=False))

    def test_hooks_are_registered(self):
        self.submitted((1, "approve", self.approver))
        self.assertEqual(profile_hooks.documents_waiting_count(self.approver, self.org), 1)
        self.assertEqual(profile_hooks.documents_waiting_count(self.approver, None), 0)

    def test_menu_entry_and_counter_on_the_page(self):
        self.assertNotIn('data-section="esd-documents"', aside(self.page(self.approver)))
        self.submitted((1, "approve", self.approver))
        cache.clear()
        menu_html = aside(self.page(self.approver))
        self.assertIn('data-section="esd-documents"', menu_html)
        self.assertRegex(menu_html, r'data-badge-key="esd_waiting_count">1<')

    def test_counter_counts_documents_not_steps(self):
        self.submitted((1, "approve", self.approver), (1, "acknowledge", self.approver))
        self.assertEqual(menu.waiting_count(self.approver, self.org), 1)

    def test_badge_api_follows_the_decision(self):
        document = self.submitted((1, "approve", self.approver), (2, "acknowledge", self.second))
        client = self.client_for(self.approver)

        def badge():
            return client.get(reverse("accounts:profile_badges_api")).json()["badges"]["esd_waiting_count"]

        self.assertEqual(badge(), 1)
        with self.captureOnCommitCallbacks(execute=True):
            self.decide(document, self.approver, workflow.approve_step)
        self.assertEqual(badge(), 0)


class TabsTest(CabinetTestCase):
    def test_tabs_split_the_documents(self):
        self.draft(subject="Qaralama sənəd")
        waiting = self.submitted((1, "approve", self.approver), subject="Gedən sənəd")
        done = self.submitted((1, "approve", self.approver), subject="Rədd olunan")
        self.decide(done, self.approver, workflow.reject_step, comment="uyğun deyil")

        self.assertEqual(self.subjects(self.author, tab="drafts"), ["Qaralama sənəd"])
        self.assertCountEqual(self.subjects(self.author, tab="mine"), ["Gedən sənəd", "Rədd olunan"])
        self.assertEqual(self.subjects(self.author, tab="finished"), ["Rədd olunan"])
        self.assertEqual(self.subjects(self.approver, tab="waiting"), [waiting.subject])
        self.assertEqual(self.subjects(self.approver, tab="finished"), ["Rədd olunan"])
        self.assertCountEqual(self.subjects(self.registrar, tab="registry"), ["Gedən sənəd", "Rədd olunan"])
        counts = listing.tab_counts(self.author, self.org)
        self.assertEqual(counts, {"waiting": 0, "mine": 2, "drafts": 1, "finished": 1})

    def test_waiting_is_the_default_when_not_empty(self):
        self.submitted((1, "approve", self.approver))
        self.assertEqual(self.panel(self.approver)["tab"], "waiting")
        self.assertEqual(self.panel(self.author)["tab"], "mine")
        self.assertEqual(self.panel(self.registrar)["tab"], "registry")
        self.assertEqual(self.panel(self.second)["tab"], "waiting")

    def test_registry_is_closed_without_permission(self):
        self.submitted((1, "approve", self.approver))
        data = self.panel(self.approver, tab="registry")
        self.assertEqual(data["tab"], "waiting")
        self.assertNotIn("registry", [tab["key"] for tab in data["tabs"]])
        self.assertFalse(listing.documents(self.approver, self.org, tab="registry").exists())

    def test_confidential_document_is_not_in_the_registry(self):
        self.submitted((1, "approve", self.approver), confidentiality="confidential", subject="Gizli iş")
        self.assertEqual(self.subjects(self.registrar, tab="registry"), [])
        self.assertEqual(self.subjects(self.approver, tab="waiting"), ["Gizli iş"])
        self.assertEqual(self.panel(self.approver, tab="waiting", view_as=True)["rows"], [])

    def test_row_says_what_is_expected(self):
        self.submitted((1, "sign", self.signer))
        html = self.page(self.signer)
        self.assertIn("Sizdən: İmza", html)
        self.assertIn('data-esd-tab="waiting" aria-current="page"', html)

    def test_other_organization_is_invisible(self):
        self.submitted((1, "approve", self.approver))
        other = make_org("esd-b")
        self.assertEqual(sum(listing.tab_counts(self.approver, other).values()), 0)
        self.assertFalse(listing.documents(make_user("stranger"), self.org).exists())


class RegistryFilterTest(CabinetTestCase):
    def setUp(self):
        super().setUp()
        self.first = self.submitted((1, "register", self.registrar), subject="Şəbəkə avadanlığı")
        self.decide(self.first, self.registrar, workflow.register_step)
        self.second_document = self.submitted(
            (1, "approve", self.approver),
            subject="Nazirliyə məktub",
            direction="outgoing",
            correspondent="Elm və Təhsil Nazirliyi",
        )

    def found(self, **params):
        return self.subjects(self.registrar, tab="registry", **params)

    def test_search_by_number_subject_and_correspondent(self):
        self.assertEqual(self.found(s="1", search=self.first.registration_number), ["Şəbəkə avadanlığı"])
        self.assertEqual(self.found(s="1", search="sebeke"), ["Şəbəkə avadanlığı"])
        self.assertEqual(self.found(s="1", search="təhsil"), ["Nazirliyə məktub"])
        self.assertEqual(self.found(s="1", search="yoxdur belə"), [])

    def test_select_and_date_filters(self):
        self.assertEqual(self.found(direction="outgoing"), ["Nazirliyə məktub"])
        self.assertEqual(self.found(status="registered"), ["Şəbəkə avadanlığı"])
        self.assertEqual(len(self.found(kind=str(self.kind().pk))), 2)
        today = timezone.localdate()
        self.assertEqual(len(self.found(**{"from": today.isoformat(), "to": today.isoformat()})), 2)
        self.assertEqual(self.found(to=(today - datetime.timedelta(days=1)).isoformat()), [])

    def test_wrong_values_do_not_break_the_list(self):
        self.assertEqual(len(self.found(kind="x", status="<b>", direction="1", to="2026-99-99")), 2)

    def test_paging_keeps_the_filters(self):
        now = timezone.now()
        source = Document.objects.get(pk=self.second_document.pk)
        fields = {
            name: getattr(source, name)
            for name in ("organization", "kind", "direction", "author", "author_name", "scope_path", "status")
        }
        rows = Document.objects.bulk_create(Document(subject=f"Sənəd {n}", created_at=now, **fields) for n in range(30))
        file = {"storage_name": "x", "original_name": "x.pdf", "size": 1, "content_type": "x", "sha256": "0" * 64}
        DocumentVersion.objects.bulk_create(
            DocumentVersion(
                organization=self.org,
                document=row,
                number=1,
                created_by=self.author,
                frozen_at=now,
                submitted_fields={"subject": row.subject},
                **file,
            )
            for row in rows
        )
        data = self.panel(self.registrar, tab="registry", direction="outgoing", page="2")
        self.assertEqual((data["page"].number, len(data["rows"])), (2, 6))
        self.assertIn("esd_direction=outgoing", data["pager_query"])
        self.assertIn("esd_tab=registry", data["pager_query"])


class SearchPrivacyTest(CabinetTestCase):
    def test_search_text_stays_in_the_session(self):
        self.submitted((1, "approve", self.approver), subject="Avadanlıq")
        self.submitted((1, "approve", self.approver), subject="Məzuniyyət")
        client = self.client_for(self.approver)
        reply = client.post(reverse("esd:search"), {"q": "Avadanlıq"}, content_type="application/json")
        self.assertEqual(reply.json(), {"ok": True, "active": True})
        rows = client.get(links.cabinet_url(tab="waiting", s="1")).content.decode()
        self.assertIn("Avadanlıq", rows)
        self.assertNotIn("Məzuniyyət", rows)
        self.assertIn("Məzuniyyət", client.get(links.cabinet_url(tab="waiting")).content.decode())

    def test_links_and_title_carry_no_document_text(self):
        self.submitted((1, "approve", self.approver), subject="Gizliadimiz")
        html = self.page(self.approver)
        self.assertNotIn("Gizliadimiz", re.search(r"<title>(.*?)</title>", html, re.S).group(1))
        found = [url for url in re.findall(r'(?:href|data-[a-z-]*url)="([^"]*)"', html) if "Gizliadimiz" in url]
        self.assertEqual(found, [])


class PageTest(CabinetTestCase):
    def test_section_is_masked_for_session_recording(self):
        html = self.page(self.author)
        self.assertRegex(html, r'data-esd-root data-clarity-mask="True"')
        self.assertRegex(html, r'data-profile-section-panel="esd-documents" data-clarity-mask="True"')
        self.assertNotIn("data-clarity-unmask", html)

    def test_no_inline_code_in_the_templates(self):
        from pathlib import Path

        folder = Path(panel.__file__).resolve().parent.parent / "templates"
        for path in folder.rglob("*.html"):
            source = path.read_text(encoding="utf-8")
            self.assertIsNone(re.search(r"<style|\sstyle=|\son[a-z]+=", source), path.name)

    def test_closed_section_without_access(self):
        self.assertNotIn("data-esd-root", self.page(self.approver))

    def test_query_count_does_not_grow_with_rows(self):
        def measure():
            with CaptureQueriesContext(connection) as captured:
                data = self.panel(self.approver, tab="waiting")
                for row in data["rows"]:
                    self.assertTrue(row["document"].kind.name and row["document"].author_unit.name)
            return len(captured), len(data["rows"])

        self.submitted((1, "approve", self.approver))
        few, rows = measure()
        self.assertEqual(rows, 1)
        for _ in range(6):
            self.submitted((1, "approve", self.approver))
        many, rows = measure()
        self.assertEqual(rows, 7)
        self.assertEqual(few, many)
        self.assertLessEqual(many, 16)

    def test_fragment_endpoint(self):
        with bypass_rls():
            self.submitted((1, "approve", self.approver), subject="Fraqment sənədi")
        url = reverse("accounts:profile_section_fragment", args=["esd-documents"])
        response = self.client_for(self.approver).get(url, {"section": "esd-documents"})
        self.assertEqual(response.status_code, 200)
        self.assertIn("Fraqment sənədi", response.json()["html"])
