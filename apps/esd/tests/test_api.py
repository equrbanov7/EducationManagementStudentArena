"""HTTP qatı: tam axın, 404 / 403 qapıları, yükləmə auditi, imzada yenidən təsdiq və sürət həddi."""

import json
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.storage import default_storage
from django.test import RequestFactory
from django.urls import reverse
from django.utils import timezone

from apps.accounts import totp
from apps.accounts.totp_models import TOTPDevice
from apps.audit.models import AuditLog
from apps.esd import views
from apps.esd.services import workflow
from apps.organizations.models import Membership, Role
from core.constants import AuditAction

from .factories import PASSWORD, PDF, EsdTestCase, key, make_user, pdf


class ApiTestCase(EsdTestCase):
    def setUp(self):
        super().setUp()
        cache.clear()
        self.addCleanup(cache.clear)

    def call(self, user, name, *args, data=None, files=None, method="post", view_as=False):
        """View-u aktiv təşkilat konteksti ilə çağırır (middleware zənciri öz testlərində yoxlanılır)."""
        url, factory = reverse(f"esd:{name}", args=args), RequestFactory()
        if method == "get":
            request = factory.get(url, data or {})
        elif files:
            request = factory.post(url, files)
        else:
            request = factory.post(url, json.dumps(data or {}), content_type="application/json")
        # Sorğu istifadəçini hər dəfə təzə oxuyur — üzvlük keşi testlər arası daşınmasın.
        request.user = get_user_model().objects.get(pk=user.pk)
        request.organization = self.org
        request.is_view_as = view_as
        request.session = {}
        from django.urls import resolve

        match = resolve(url)
        return match.func(request, *match.args, **match.kwargs)

    def json(self, response, status=200):
        self.assertEqual(response.status_code, status, response.content)
        return json.loads(response.content)

    def audit(self, action):
        return AuditLog.objects.filter(action=action, organization=self.org)


class FlowTest(ApiTestCase):
    def test_whole_flow_over_http(self):
        data = {"kind": str(self.kind().pk), "subject": "Avadanlıq", "due_date": "2027-01-31"}
        document = self.json(self.call(self.author, "create", data=data), 201)["document"]
        pk = document["id"]
        self.json(self.call(self.author, "main_file", pk, files={"file": pdf()}))
        steps = [
            {"order": 1, "action": "sign", "assignee": str(self.signer.pk)},
            {"order": 2, "action": "register", "assignee": str(self.registrar.pk)},
        ]
        self.json(self.call(self.author, "route", pk, data={"steps": steps}))
        document = self.json(self.call(self.author, "submit", pk))["document"]
        first, second = (step["id"] for step in document["steps"])
        waiting = self.json(self.call(self.signer, "list", data={"tab": "waiting"}, method="get"))
        self.assertEqual([row["id"] for row in waiting["documents"]], [pk])
        self.json(
            self.call(
                self.signer,
                "step_decide",
                first,
                data={"decision": "sign", "idempotency_key": key(), "password": PASSWORD},
            )
        )
        document = self.json(
            self.call(self.registrar, "step_decide", second, data={"decision": "register", "idempotency_key": key()})
        )["document"]
        self.assertEqual(document["status"]["value"], "registered")
        self.assertEqual(document["number"], f"XY-{timezone.localdate().year}-000001")
        self.assertNotIn("esd/", json.dumps(document["versions"]).replace("sened-dovriyyesi", ""))

    def test_bad_input_is_400_not_500(self):
        document = self.draft()
        for name, args, data in (
            ("create", (), {"kind": "x", "subject": "Mövzu"}),
            ("create", (), {"kind": str(self.kind().pk), "subject": "Mövzu", "due_date": "2026-13-45"}),
            ("route", (document.pk,), {"steps": "x"}),
            ("route", (document.pk,), {"steps": [{"order": "1", "action": "sign", "assignee": "abc"}]}),
            ("route", (document.pk,), {"steps": [{"order": 1, "action": "sign", "assignee": "999999999"}]}),
            ("main_file", (document.pk,), {}),
        ):
            with self.subTest(name=name, data=data):
                self.json(self.call(self.author, name, *args, data=data), 400)

    def test_unreadable_characters_are_400(self):
        document = self.draft()
        for bad in ("\x00", "\ud800"):
            for name, args, data in (
                ("create", (), {"kind": str(self.kind().pk), "subject": f"Mövzu {bad} x"}),
                ("update", (document.pk,), {"summary": f"a{bad}"}),
                ("cancel", (document.pk,), {"reason": f"Səbəb {bad}"}),
                ("search", (), {"q": bad}),
                ("route", (document.pk,), {"steps": [{"order": 1, "action": bad, "assignee": str(self.signer.pk)}]}),
            ):
                with self.subTest(name=name, bad=ascii(bad)):
                    self.json(self.call(self.author, name, *args, data=data), 400)
        for name in ("list", "people"):
            self.json(self.call(self.author, name, data={"q": "a\x00b"}, method="get"), 400)

    def test_route_answer_does_not_tell_whether_an_account_exists(self):
        document, sent = self.draft(), self.submitted((1, "sign", self.signer))
        foreign, student = make_user("foreignperson"), self.person("tələbə", [], level=10)
        answers = set()
        for person in (str(foreign.pk), str(student.pk), "999999999"):
            steps = [{"order": 1, "action": "sign", "assignee": person}]
            answers.add(self.call(self.author, "route", document.pk, data={"steps": steps}).content)
            data = {"assignee": person, "reason": "Məzuniyyətdədir"}
            step = self.step(sent, self.signer).pk
            answers.add(self.call(self.author, "step_reassign", step, data=data).content)
        self.assertEqual(len(answers), 1, answers)

    def test_people_search_lists_staff_only(self):
        self.person("signerstudent", [], level=10)
        found = self.json(self.call(self.author, "people", data={"q": "signer"}, method="get"))["people"]
        self.assertEqual([row["id"] for row in found], [str(self.signer.pk)])
        self.json(self.call(self.signer, "people", data={"q": "signer"}, method="get"), 403)


class GateTest(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.document = self.submitted((1, "sign", self.signer), confidentiality="confidential")

    def test_outsider_gets_404_everywhere(self):
        version, step = self.document.current_version_id, self.step(self.document, self.signer).pk
        for name, args, method in (
            ("detail", (self.document.pk,), "get"),
            ("version_download", (self.document.pk, version), "get"),
            ("submit", (self.document.pk,), "post"),
            ("cancel", (self.document.pk,), "post"),
            ("register", (self.document.pk,), "post"),
            ("step_decide", (step,), "post"),
        ):
            for outsider in (self.approver, self.registrar):  # icmal açarı məxfini göstərmir
                with self.subTest(name=name):
                    self.json(self.call(outsider, name, *args, method=method), 404)
        self.assertFalse(self.audit(AuditAction.EXPORT).exists())

    def test_view_as_cannot_write(self):
        step = self.step(self.document, self.signer).pk
        data = {"decision": "sign", "idempotency_key": key(), "password": PASSWORD}
        self.json(self.call(self.signer, "step_decide", step, data=data, view_as=True), 403)
        self.json(self.call(self.author, "create", data={}, view_as=True), 403)
        self.json(self.call(self.signer, "detail", self.document.pk, method="get", view_as=True), 404)

    def test_every_write_view_uses_the_guard(self):
        reads = {
            "document_list", "document_view", "kind_list", "people_search", "digest_view",
            "document_verify", "version_download", "attachment_download", "search_remember",
            "signed_download", "version_signatures",
        }  # fmt: skip
        for name in set(views.__all__) - reads:
            request = RequestFactory().post("/")
            request.user, request.organization, request.is_view_as = self.author, self.org, True
            with self.subTest(name=name):
                self.assertEqual(getattr(views, name)(request).status_code, 403)

    def test_verify_and_digest_need_manage(self):
        manager = self.person("manager", ["esd.manage", "esd.view_all", "esd.view_confidential"])
        self.assertTrue(self.json(self.call(manager, "verify", self.document.pk, method="get"))["chain"]["ok"])
        self.json(self.call(self.author, "verify", self.document.pk, method="get"), 403)
        self.assertEqual(self.json(self.call(manager, "digest", method="get"))["documents"], 1)
        self.json(self.call(self.author, "digest", method="get"), 403)

    def test_anonymous_client(self):
        self.assertIn(self.client.get(reverse("esd:list")).status_code, (302, 401, 403))


class TrusteeTest(ApiTestCase):
    """Real «trustee» rol şablonu ilə: qeydiyyatlı adi sənədi oxuyur, qalanı bağlıdır."""

    def setUp(self):
        super().setUp()
        self.trustee = make_user("trustee-user")
        role = Role.objects.get(organization=self.org, name="trustee")
        Membership.objects.create(organization=self.org, user=self.trustee, role=role, is_active=True)

    def registered(self, **options):
        document = self.submitted((1, "sign", self.signer), (2, "register", self.registrar), **options)
        self.decide(document, self.signer, workflow.sign_step)
        self.decide(document, self.registrar, workflow.register_step)
        self.assertEqual(document.status, "registered")
        return document

    def test_reads_and_downloads_a_registered_document(self):
        document = self.registered()
        self.json(self.call(self.trustee, "detail", document.pk, method="get"))
        response = self.call(self.trustee, "version_download", document.pk, document.current_version_id, method="get")
        self.assertEqual(b"".join(response.streaming_content), PDF)
        self.assertEqual(self.audit(AuditAction.EXPORT).get().user_id, self.trustee.pk)

    def test_drafts_and_confidential_documents_are_404(self):
        for document in (self.draft(), self.registered(confidentiality="confidential")):
            with self.subTest(status=document.status):
                self.json(self.call(self.trustee, "detail", document.pk, method="get"), 404)
                args = ("version_download", document.pk, document.current_version_id)
                self.json(self.call(self.trustee, *args, method="get"), 404)
        self.assertFalse(self.audit(AuditAction.EXPORT).exists())

    def test_no_write_action_passes(self):
        document = self.registered()
        document_events = document.event_count
        unknown = "00000000-0000-0000-0000-000000000000"
        step = self.step(document, self.signer).pk
        self.json(self.call(self.trustee, "create", data={"kind": str(self.kind().pk), "subject": "Mövzu"}), 403)
        steps = [{"order": 1, "action": "sign", "assignee": str(self.signer.pk)}]
        for name, args, options in (
            ("update", (), {"data": {"subject": "Başqa mövzu"}}),
            ("main_file", (), {"files": {"file": pdf()}}),
            ("attachment_add", (), {"files": {"file": pdf()}}),
            ("attachment_remove", (unknown,), {}),
            ("route", (), {"data": {"steps": steps}}),
            ("submit", (), {}),
            ("register", (), {"data": {"idempotency_key": key()}}),
            ("close", (), {}),
            ("cancel", (), {"data": {"reason": "Səbəb var"}}),
        ):
            with self.subTest(name=name):
                self.json(self.call(self.trustee, name, document.pk, *args, **options), 403)
        data = {"decision": "sign", "idempotency_key": key(), "password": PASSWORD}
        self.json(self.call(self.trustee, "step_decide", step, data=data), 403)
        self.json(self.call(self.trustee, "verify", document.pk, method="get"), 403)
        document.refresh_from_db()
        self.assertEqual((document.status, document.event_count), ("registered", document_events))

    def test_decides_only_its_own_step(self):
        document = self.submitted((1, "sign", self.signer), (2, "acknowledge", self.trustee))
        self.decide(document, self.signer, workflow.sign_step)
        data = {"decision": "acknowledge", "idempotency_key": key()}
        step = self.step(document, self.trustee).pk
        self.json(self.call(self.trustee, "step_decide", step, data=data))
        self.assertEqual(self.step(document, self.trustee).status, "done")


class DownloadTest(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.document = self.submitted((1, "sign", self.signer))
        self.args = ("version_download", self.document.pk, self.document.current_version_id)

    def test_participant_gets_plaintext_and_it_is_logged(self):
        response = self.call(self.signer, *self.args, method="get")
        self.assertEqual(b"".join(response.streaming_content), PDF)
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")
        self.assertTrue(response["Content-Disposition"].startswith("attachment"))
        self.assertEqual(self.audit(AuditAction.EXPORT).get().user_id, self.signer.pk)

    def test_damaged_file_is_refused(self):
        name = self.document.current_version.storage_name
        with open(default_storage.path(name), "r+b") as handle:
            handle.seek(-1, 2)
            handle.write(b"\x00")
            handle.seek(-2, 2)
            handle.write(b"\x00")
        self.json(self.call(self.signer, *self.args, method="get"), 500)
        self.assertFalse(self.audit(AuditAction.EXPORT).exists())

    def test_version_of_another_document(self):
        other = self.submitted((1, "sign", self.approver))
        self.json(
            self.call(self.signer, "version_download", self.document.pk, other.current_version_id, method="get"), 404
        )


class SignReauthTest(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.document = self.submitted((1, "sign", self.signer))

    def sign(self, status=200, **data):
        step = self.step(self.document, self.signer)
        data = {"decision": "sign", "idempotency_key": key(), "password": PASSWORD, **data}
        return self.json(self.call(self.signer, "step_decide", step.pk, data=data), status)

    def device(self):
        secret = totp.generate_secret()
        TOTPDevice.objects.create(
            user=self.signer, secret_encrypted=totp.encrypt_secret(secret), confirmed_at=timezone.now()
        )
        return secret

    def denials(self):
        return sorted(self.audit(AuditAction.DENY).values_list("reason", flat=True))

    def test_wrong_password_is_refused_and_audited(self):
        self.sign(403, password="yanlis")
        self.sign(403, password="")
        self.assertEqual(self.denials(), ["esd_sign_bad_password"] * 2)
        self.assertEqual(self.step(self.document, self.signer).status, "active")

    def test_device_owner_never_passes_with_password_only(self):
        secret = self.device()
        self.sign(403)
        self.sign(403, code="000000")
        self.assertEqual(self.denials(), ["esd_sign_bad_code"] * 2)
        self.sign(200, code=totp.code_at(secret))
        payload = self.document.events.get(kind="signed").payload
        self.assertEqual(payload["method"], "password+totp")

    def test_wrong_password_does_not_consume_the_code(self):
        secret = self.device()
        code = totp.code_at(secret)
        self.sign(403, password="yanlis", code=code)
        self.assertIsNone(TOTPDevice.objects.get(user=self.signer).last_used_step)
        self.sign(200, code=code)

    def test_failures_are_rate_limited_per_user_without_touching_login(self):
        with self.settings(OTP_VERIFY_RATE_LIMIT="3/10m"):
            for _ in range(3):
                self.sign(403, password="yanlis")
            self.sign(429)  # düz parol da gözləməlidir
            self.assertEqual(self.denials(), ["esd_sign_bad_password"] * 3 + ["esd_sign_rate_limited"])
            from apps.accounts.public import reauth_rate_limited

            request = RequestFactory().get("/")
            self.assertFalse(reauth_rate_limited(request, self.signer))
            request.user = self.author
            self.assertFalse(reauth_rate_limited(request, self.author, "esd_sign_reauth", "esd_sign_reauth_user"))

    def test_user_limit_holds_across_addresses(self):
        with (
            self.settings(OTP_VERIFY_RATE_LIMIT="100/10m", TOTP_USER_RATE_LIMIT="3/1h"),
            mock.patch(
                "apps.accounts.views.auth.totp.get_client_ip", side_effect=[f"10.0.0.{n}" for n in range(1, 30)]
            ),
        ):
            for _ in range(3):
                self.sign(403, password="yanlis")
            self.sign(429)

    def test_repeat_request_needs_no_second_code(self):
        secret, same = self.device(), key()
        self.sign(200, code=totp.code_at(secret), idempotency_key=same)
        self.sign(200, code="", password="", idempotency_key=same)

    def test_foreign_step_is_refused_before_the_password(self):
        step = self.step(self.document, self.signer)
        data = {"decision": "sign", "idempotency_key": key(), "password": "yanlis"}
        self.json(self.call(self.author, "step_decide", step.pk, data=data), 403)
        self.assertEqual(self.denials(), [])
