"""Görünüş matrisi: kim hansı sənədi görür."""

from types import SimpleNamespace

from apps.esd import access
from apps.esd.public import document_for_user
from apps.esd.services import workflow

from .factories import EsdTestCase, join, make_org, make_user


class VisibilityTest(EsdTestCase):
    def setUp(self):
        super().setUp()
        self.normal = self.submitted((1, "sign", self.signer))
        self.secret = self.submitted((1, "sign", self.signer), confidentiality="confidential")
        self.unsent = self.draft()
        self.route(self.unsent, (1, "sign", self.signer))

    def sees(self, user, *, organization=None, view_as=False):
        request = SimpleNamespace(is_view_as=view_as)
        found = set(access.visible_documents(user, organization or self.org, request).values_list("pk", flat=True))
        names = {self.normal.pk: "normal", self.secret.pk: "secret", self.unsent.pk: "draft"}
        return {names[pk] for pk in found}

    def test_author_and_participant(self):
        self.assertEqual(self.sees(self.author), {"normal", "secret", "draft"})
        self.assertEqual(self.sees(self.signer), {"normal", "secret"})

    def test_role_without_any_key_sees_and_acts_on_its_step(self):
        self.assertFalse(access.can_create(self.signer, self.org))
        self.decide(self.normal, self.signer, workflow.sign_step)
        self.assertEqual(self.normal.status, "signed")

    def test_outsiders_see_nothing(self):
        self.assertEqual(self.sees(self.approver), set())
        self.assertEqual(self.sees(self.person("creator", ["esd.create", "esd.register"])), set())

    def test_overview_follows_the_scope(self):
        self.assertEqual(self.sees(self.person("org", ["esd.view_all"])), {"normal"})
        self.assertEqual(self.sees(self.person("dean", ["esd.view_all"], unit=self.faculty)), {"normal"})
        self.assertEqual(self.sees(self.person("dean2", ["esd.view_all"], unit=self.other_faculty)), set())

    def test_confidential_overview_needs_both_keys_in_scope(self):
        both = ["esd.view_all", "esd.view_confidential"]
        self.assertEqual(self.sees(self.person("both", both)), {"normal", "secret"})
        self.assertEqual(self.sees(self.person("only", ["esd.view_confidential"])), set())
        mixed = self.person("mixed", ["esd.view_all"])
        join(self.org, mixed, ["esd.view_confidential"], unit=self.other_faculty)
        self.assertEqual(self.sees(mixed), {"normal"})

    def test_other_organization(self):
        other = make_org("esd-b")
        user = make_user("esd-b-boss")
        join(other, user, ["esd.view_all", "esd.view_confidential"])
        self.assertEqual(self.sees(user, organization=other), set())
        self.assertEqual(self.sees(user), set())
        self.assertIsNone(document_for_user(user, other, self.normal.pk))

    def test_view_as_hides_confidential(self):
        self.assertEqual(self.sees(self.signer, view_as=True), {"normal"})

    def test_inactive_and_anonymous(self):
        self.author.is_active = False
        self.assertEqual(self.sees(self.author), set())
        self.assertEqual(self.sees(None), set())

    def test_public_lookup(self):
        self.assertEqual(document_for_user(self.signer, self.org, self.normal.pk)["subject"], self.normal.subject)
        self.assertIsNone(document_for_user(self.approver, self.org, self.normal.pk))
