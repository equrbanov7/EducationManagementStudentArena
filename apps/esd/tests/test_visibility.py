"""Kim sənədin hansı hissəsini görür: köhnə iştirakçı, göndərilməmiş düzəliş, keçmiş əməkdaş, bütün səthlərdə eyni."""

import json
from types import SimpleNamespace

from apps.esd import access, viewpoint
from apps.esd.cabinet import menu
from apps.esd.public import document_for_user
from apps.esd.services import drafts, listing, workflow
from apps.esd.services.reassign import reassign_step
from apps.organizations.models import Membership

from .factories import join, pdf
from .test_api import ApiTestCase


class VersionScopeTest(ApiTestCase):
    """v1-də razılaşdıran v2-nin marşrutundan çıxarılır, v2 məxfidir."""

    def setUp(self):
        super().setUp()
        self.document = self.submitted((1, "approve", self.approver), (2, "sign", self.signer), subject="Birinci mövzu")
        self.first = self.document.current_version
        self.decide(self.document, self.approver, workflow.return_step, comment="Düzəliş lazımdır")
        self.author_call = {"document_id": self.document.pk, "organization": self.org, "actor": self.author}

    def edit(self):
        drafts.update_draft(**self.author_call, confidentiality="confidential", subject="GIZLI yeni")
        drafts.replace_main_file(**self.author_call, uploaded=pdf(extra=b"SECRET-V2"))
        drafts.add_attachment(**self.author_call, uploaded=pdf("gizli-elave.pdf"))

    def resubmit(self, *steps):
        self.route(self.document, *steps)
        self.submit(self.document)
        self.document.refresh_from_db()

    def detail(self, user, status=200):
        return self.json(self.call(user, "detail", self.document.pk, method="get"), status).get("document")

    def download(self, user, version):
        return self.call(user, "version_download", self.document.pk, version.pk, method="get")

    def assertOnlyFirst(self, user):
        data = self.detail(user)
        self.assertEqual([row["id"] for row in data["versions"]], [str(self.first.pk)])
        self.assertEqual(data["current_version"], str(self.first.pk))
        self.assertEqual({row["version"] for row in data["steps"]}, {str(self.first.pk)})
        self.assertEqual((data["subject"], data["confidentiality"]["value"]), ("Birinci mövzu", "normal"))
        self.assertNotIn("GIZLI", json.dumps(data, ensure_ascii=False))
        self.assertNotIn("gizli-elave", json.dumps(data))
        self.assertEqual(self.download(user, self.first).status_code, 200)
        self.assertEqual(self.download(user, self.document.current_version).status_code, 404)
        attachment = self.document.current_version.attachments.get()
        reply = self.call(user, "attachment_download", self.document.pk, attachment.pk, method="get")
        self.assertEqual(reply.status_code, 404)
        self.assertEqual(document_for_user(user, self.org, self.document.pk)["sha256"], self.first.sha256)
        rows = list(listing.documents(user, self.org))
        self.assertEqual([viewpoint.fields(row)["subject"] for row in rows], ["Birinci mövzu"])
        for text, found in (("GIZLI", 0), ("Birinci", 1)):
            filters = listing.Filters(q=text)
            self.assertEqual(listing.documents(user, self.org, filters=filters).count(), found, text)

    def test_unsent_edit_is_visible_only_to_the_author(self):
        self.edit()
        self.document.refresh_from_db()
        for user in (self.approver, self.signer):
            with self.subTest(user=user.username):
                self.assertOnlyFirst(user)
                kinds = [row["kind"]["value"] for row in self.detail(user)["events"]]
                self.assertEqual(kinds[-1], "returned")
        self.assertEqual(self.detail(self.registrar, 404), None)  # yeni dərəcə məxfidir
        mine = self.detail(self.author)
        self.assertEqual((mine["subject"], len(mine["versions"])), ("GIZLI yeni", 2))

    def test_unsent_edit_of_a_normal_document_is_hidden_from_the_overview(self):
        drafts.update_draft(**self.author_call, subject="Hələ göndərilməyib")
        drafts.replace_main_file(**self.author_call, uploaded=pdf(extra=b"v2"))
        data = self.detail(self.registrar)
        self.assertEqual((data["subject"], len(data["versions"])), ("Birinci mövzu", 1))
        self.assertEqual(listing.documents(self.registrar, self.org, filters=listing.Filters(q="Hələ")).count(), 0)

    def test_dropped_participant_keeps_only_the_old_version(self):
        self.edit()
        self.resubmit((1, "sign", self.signer))
        self.assertOnlyFirst(self.approver)
        kinds = {row["kind"]["value"] for row in self.detail(self.approver)["events"]}
        self.assertEqual(kinds, {"submitted", "step_activated", "returned"})
        now = self.detail(self.signer)
        self.assertEqual((now["subject"], len(now["versions"])), ("GIZLI yeni", 2))
        self.assertEqual(self.download(self.signer, self.document.current_version).status_code, 200)

    def test_confidential_once_sent_stays_confidential_for_the_overview(self):
        self.edit()
        self.resubmit((1, "sign", self.signer))
        self.decide(self.document, self.signer, workflow.return_step, comment="Yenə düzəliş")
        drafts.update_draft(**self.author_call, confidentiality="normal")
        self.detail(self.registrar, 404)
        self.resubmit((1, "sign", self.signer))
        self.detail(self.registrar, 404)
        request = SimpleNamespace(is_view_as=True)
        self.assertFalse(access.visible_documents(self.signer, self.org, request).exists())

    def test_replaced_before_deciding_loses_everything(self):
        self.resubmit((1, "approve", self.approver), (2, "sign", self.signer))
        step = self.step(self.document, self.signer)
        reassign_step(
            step_id=step.pk, organization=self.org, actor=self.author, assignee=self.second, reason="Məzuniyyətdədir"
        )
        self.detail(self.signer, 404)
        self.assertEqual(len(self.detail(self.second)["versions"]), 2)
        self.assertEqual(sum(listing.tab_counts(self.signer, self.org).values()), 0)

    def test_old_participant_cannot_manage_the_later_document(self):
        reader = self.person("reg-old", ["esd.register"])
        document = self.submitted((1, "approve", reader), (2, "sign", self.signer), confidentiality="confidential")
        self.decide(document, reader, workflow.return_step, comment="Düzəliş lazımdır")
        self.route(document, (1, "sign", self.signer))
        self.submit(document)
        self.fails(
            "permission.denied",
            workflow.cancel_document,
            document_id=document.pk,
            organization=self.org,
            actor=reader,
            reason="Səbəb var",
        )

    def test_never_sent_cancelled_draft_belongs_to_the_author(self):
        draft = self.draft()
        workflow.cancel_document(document_id=draft.pk, organization=self.org, actor=self.author)
        self.assertFalse(access.visible_documents(self.registrar, self.org).filter(pk=draft.pk).exists())
        self.assertTrue(access.visible_documents(self.author, self.org).filter(pk=draft.pk).exists())


class FormerStaffTest(ApiTestCase):
    def test_former_staff_member_who_is_a_student_now(self):
        document = self.submitted((1, "approve", self.approver), (2, "sign", self.signer))
        for user in (self.approver, self.author):
            Membership.objects.filter(user=user).update(is_active=False)
            join(self.org, user, ["esd.create"], level=10)
            fresh = type(user).objects.get(pk=user.pk)
            with self.subTest(user=user.username):
                self.json(self.call(user, "detail", document.pk, method="get"), 404)
                args = ("version_download", document.pk, document.current_version_id)
                self.json(self.call(user, *args, method="get"), 404)
                self.assertEqual(sum(listing.tab_counts(fresh, self.org).values()), 0)
                self.assertEqual(menu.waiting_count(fresh, self.org), 0)
                self.assertFalse(menu.section_visible(fresh, self.org, [], privileged=False))
                self.assertFalse(access.can_create(fresh, self.org))


class ServiceVisibilityTest(ApiTestCase):
    def test_services_do_not_reveal_invisible_documents(self):
        document = self.submitted((1, "sign", self.signer), confidentiality="confidential")
        call = {"document_id": document.pk, "organization": self.org, "actor": self.registrar}
        self.fails("not_found", workflow.register_document, **call, idempotency_key="k" * 12)
        self.fails("not_found", workflow.close_document, **call)
        self.fails("not_found", workflow.cancel_document, **call, reason="Səbəb var")
        self.fails(
            "not_found",
            reassign_step,
            step_id=self.step(document, self.signer).pk,
            organization=self.org,
            actor=self.registrar,
            assignee=self.second,
            reason="Səbəb var",
        )
