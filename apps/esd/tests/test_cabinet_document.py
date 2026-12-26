"""Kabinet: yeni sənəd forması, sənədin səhifəsi, düymələrin mənbəyi, imza dialoqu, bildiriş keçidi, analitika maskası."""

import json
import re
from pathlib import Path
from urllib.parse import unquote

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.accounts import totp
from apps.accounts.totp_models import TOTPDevice
from apps.esd.cabinet import links, panel
from apps.esd.services import workflow
from apps.notifications.models import InAppNotification

from .factories import key, pdf
from .test_api import ApiTestCase
from .test_cabinet_lists import CabinetTestCase

APP = Path(panel.__file__).resolve().parent.parent


class FormTest(CabinetTestCase):
    def test_new_form_only_for_those_who_can_create(self):
        self.assertEqual(self.panel(self.author, new="1")["view"], "form")
        self.assertEqual(self.panel(self.author, view_as=True, new="1")["view"], "list")
        self.assertEqual(self.panel(self.approver, new="1")["view"], "list")
        html = self.page(self.author, new="1")
        self.assertIn("data-esd-document-form", html)
        self.assertIn(f'data-placeholder-id="{links.PLACEHOLDER_ID}"', html)

    def test_edit_form_keeps_the_saved_state(self):
        document = self.draft(summary="Qısa məzmun")
        self.route(document, (1, "approve", self.approver), (1, "approve", self.second), (2, "sign", self.signer))
        state = self.panel(self.author, doc=str(document.pk), edit="1")["state"]
        self.assertEqual([step["order"] for step in state["steps"]], [1, 1, 2])
        self.assertEqual(state["main_file"]["content_type"], "application/pdf")
        self.assertIn("Qısa məzmun", self.page(self.author, doc=str(document.pk), edit="1"))
        self.submit(document)
        self.assertEqual(self.panel(self.author, doc=str(document.pk), edit="1")["view"], "document")

    def test_invisible_or_wrong_document(self):
        document = self.draft()
        for user, value in ((self.approver, str(document.pk)), (self.author, "abc"), (self.author, "0" * 32)):
            self.assertEqual(self.panel(user, doc=value, edit="1")["view"], "missing")
        self.assertIn("Sənəd tapılmadı", self.page(self.author, doc="abc"))


class PageTest(CabinetTestCase):
    def data(self, user, document, **options):
        return self.panel(user, doc=str(document.pk), **options)

    def decisions(self, user, document, **options):
        return [row.get("decision", "sign") for row in self.data(user, document, **options)["buttons"]]

    def dialogs(self, user, document):
        return {row.key for row in self.data(user, document)["dialogs"]}

    def test_buttons_follow_the_turn(self):
        document = self.submitted(
            (1, "approve", self.approver), (2, "sign", self.signer), (3, "register", self.registrar)
        )
        self.assertEqual(self.decisions(self.approver, document), ["approve", "return", "reject"])
        self.assertEqual(self.decisions(self.approver, document, view_as=True), [])
        self.assertEqual(self.decisions(self.signer, document), [])
        self.assertEqual(self.dialogs(self.signer, document), set())
        self.assertEqual(self.dialogs(self.author, document), {"reassign"})
        self.assertEqual(self.dialogs(self.registrar, document), {"reassign", "cancel"})
        self.decide(document, self.approver, workflow.approve_step)
        data = self.data(self.signer, document)
        self.assertEqual([bool(row.get("sign")) for row in data["buttons"]], [True, False, False])
        self.assertEqual((data["sign"], data["sign_code"]), (True, False))
        self.decide(document, self.signer, workflow.sign_step)
        self.assertEqual(self.decisions(self.registrar, document), ["register", "return", "reject"])

    def test_two_steps_of_one_person_are_told_apart(self):
        document = self.submitted((1, "approve", self.approver), (1, "acknowledge", self.approver))
        labels = [row["detail"] for row in self.data(self.approver, document)["buttons"]]
        self.assertEqual(labels, ["Razılaşdırma"] * 3 + ["Tanışlıq"])

    def test_document_actions(self):
        draft = self.draft()
        self.route(draft, (1, "approve", self.approver))
        data = self.data(self.author, draft)
        self.assertEqual({row.key for row in data["dialogs"]}, {"submit", "cancel"})
        self.assertTrue(data["edit_url"])
        self.assertEqual(data["first_people"], [f"Razılaşdırma: {self.approver.get_full_name()}"])
        self.submit(draft)
        self.assertEqual(self.data(self.author, draft)["edit_url"], "")
        self.decide(draft, self.approver, workflow.approve_step)
        self.assertEqual(self.dialogs(self.registrar, draft), {"document-register", "cancel"})
        workflow.register_document(
            document_id=draft.pk, organization=self.org, actor=self.registrar, idempotency_key=key()
        )
        self.assertEqual(self.dialogs(self.registrar, draft), {"close", "cancel"})

    def test_page_shows_the_document(self):
        document = self.submitted((1, "approve", self.approver), (2, "sign", self.signer), summary="Məzmun burada")
        html = self.page(self.approver, doc=str(document.pk))
        for text in ("Məzmun burada", "Növbə sizdədir", "Marşruta göndərildi", document.current_version.original_name):
            self.assertIn(text, html)
        self.assertIn("?view=1", html)
        self.assertNotIn(document.subject, re.search(r"<title>(.*?)</title>", html, re.S).group(1))

    def test_past_participant_is_told_about_the_limit(self):
        document = self.submitted((1, "approve", self.approver), (2, "sign", self.signer), subject="Köhnə mövzu")
        self.decide(document, self.approver, workflow.return_step, comment="Düzəliş lazımdır")
        self.route(document, (1, "sign", self.signer))
        self.submit(document)
        data = self.data(self.approver, document)
        self.assertEqual((data["partial"], data["older"], data["buttons"]), (True, [], []))
        self.assertIn("əvvəlki versiyasında iştirak", self.page(self.approver, doc=str(document.pk)))

    def test_code_field_only_with_a_confirmed_device(self):
        document = self.submitted((1, "sign", self.signer))
        url = {"doc": str(document.pk)}
        html = self.page(self.signer, **url)
        self.assertIn('id="esdSignDialog"', html)
        self.assertNotIn('id="esdSignCode"', html)
        TOTPDevice.objects.create(
            user=self.signer,
            secret_encrypted=totp.encrypt_secret(totp.generate_secret()),
            confirmed_at=timezone.now(),
        )
        self.assertIn('id="esdSignCode"', self.page(self.signer, **url))

    def test_query_count_does_not_grow_with_steps(self):
        few = self.submitted((1, "approve", self.approver))
        many = self.submitted(*[(n, "approve", self.approver) for n in range(1, 9)])
        counts = []
        for document in (few, many):
            with CaptureQueriesContext(connection) as captured:
                self.data(self.approver, document)
            counts.append(len(captured))
        self.assertEqual(counts[0], counts[1])
        self.assertLessEqual(counts[0], 30)


class ApiExtrasTest(ApiTestCase):
    def test_detail_payload_tells_what_is_allowed(self):
        document = self.submitted((1, "approve", self.approver), (2, "sign", self.signer))
        data = self.json(self.call(self.approver, "detail", document.pk, method="get"))["document"]
        self.assertEqual(data["steps"][0]["decisions"], ["approve", "return", "reject"])
        self.assertEqual((data["steps"][1]["decisions"], data["steps"][0]["can_reassign"]), ([], False))
        self.assertEqual({name for name, value in data["can"].items() if value}, set())
        data = self.json(self.call(self.author, "detail", document.pk, method="get"))["document"]
        self.assertEqual([step["can_reassign"] for step in data["steps"]], [True, True])

    def test_people_pages_for_the_picker(self):
        for _ in range(3):
            self.person("axtarılan", [])

        def ask(**data):
            with CaptureQueriesContext(connection) as captured:
                reply = self.json(self.call(self.author, "people", data={"q": "axtar", **data}, method="get"))
            return reply, len(captured)

        first, few = ask(limit=1)
        self.assertEqual((len(first["results"]), first["has_more"]), (1, True))
        self.assertTrue(first["results"][0]["text"].endswith(" — Vəzifə"))
        rest, many = ask(limit=2, offset=1)
        self.assertEqual((len(rest["results"]), rest["has_more"], few), (2, False, many))

    def test_only_a_real_pdf_opens_in_the_browser(self):
        document = self.submitted((1, "sign", self.signer))
        args = ("version_download", document.pk, document.current_version_id)
        reply = self.call(self.signer, *args, data={"view": "1"}, method="get")
        self.assertTrue(reply["Content-Disposition"].startswith("inline"))
        self.assertEqual(reply["X-Content-Type-Options"], "nosniff")
        self.assertIn("no-store", reply["Cache-Control"])
        from .test_workflow import word_file

        word = self.submitted((1, "acknowledge", self.signer), code="daxil-olan-mektub", upload=word_file())
        args = ("version_download", word.pk, word.current_version_id)
        reply = self.call(self.signer, *args, data={"view": "1"}, method="get")
        self.assertTrue(reply["Content-Disposition"].startswith("attachment"))

    def test_notification_opens_the_document(self):
        with self.captureOnCommitCallbacks(execute=True):
            document = self.submitted((1, "sign", self.signer), upload=pdf("Məxfi ad.pdf"))
        note = InAppNotification.objects.get(recipient=self.signer)
        # Bildiriş qatı ünvanı təşkilat keçidinə sarıyır (`next`) — başqa təşkilatda olan şəxs də düz yerə düşür.
        self.assertTrue(unquote(note.link).endswith(links.document_url(document.pk)), note.link)


class MaskTest(CabinetTestCase):
    """Sənədin məzmunu səhifə yazan xidmətə getmir: panel və hər dialoq maskalıdır, paneldən kənara ad çıxmır."""

    def test_panel_and_every_dialog_carry_the_mask(self):
        root = re.compile(r"<div[^>]*data-esd-root[^>]*>")
        overlay = re.compile(r"<div[^>]*ems-overlay[^>]*>")
        found = 0
        for path in (APP / "templates").rglob("*.html"):
            source = path.read_text(encoding="utf-8")
            for tag in [*root.findall(source), *overlay.findall(source)]:
                found += 1
                self.assertIn('data-clarity-mask="True"', tag, path.name)
            self.assertNotIn("clarity-unmask", source)
        self.assertGreaterEqual(found, 4)

    def test_scripts_do_not_send_or_show_content_outside_the_panel(self):
        for path in (APP / "static").rglob("*.js"):
            source = path.read_text(encoding="utf-8")
            for banned in ("clarity", "EMSConfirm", "document.title", "localStorage", "sessionStorage", "console."):
                self.assertNotIn(banned, source, path.name)
            for argument in re.findall(r"EMSToast\.show\(([^;]*?), \"", source):
                self.assertRegex(
                    argument, r"^(text\(\"[a-z]+\"\)|errorText\(error\)|form\.getAttribute\(\"data-text-done\"\))$"
                )

    def test_forms_never_put_their_fields_into_the_address(self):
        """Skript gec qoşulsa da brauzer sahələri ünvan sətrinə yazmamalıdır."""
        for name in ("_form.html", "_list.html", "_decision_dialog.html", "_sign_dialog.html"):
            source = (APP / "templates/esd/cabinet" / name).read_text(encoding="utf-8")
            for tag in re.findall(r"<form[^>]*>", source):
                self.assertIn('method="post"', tag, name)
        html = self.page(self.author, new="1")
        for name in ("data-esd-save", "data-esd-send"):
            self.assertRegex(html, rf"<button[^>]*{name} disabled>")

    def test_password_is_not_in_the_page(self):
        document = self.submitted((1, "sign", self.signer))
        html = self.page(self.signer, doc=str(document.pk))
        field = re.search(r'<input[^>]*id="esdSignPassword"[^>]*>', html).group(0)
        self.assertNotIn("value=", field)
        self.assertIn('autocomplete="current-password"', field)

    def test_state_block_is_plain_json(self):
        document = self.draft(subject="</script><b>x")
        html = self.page(self.author, doc=str(document.pk), edit="1")
        block = re.search(r'<script id="esdFormState" type="application/json">(.*?)</script>', html, re.S).group(1)
        self.assertEqual(json.loads(block)["steps"], [])
        self.assertNotIn("</script><b>x", html)
