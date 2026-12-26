"""Addımın başqa şəxsə keçirilməsi: səlahiyyət, qaydalar, tarixçə, görünüş, yarış."""

import tempfile
import threading

from django.db import DatabaseError, connection, transaction
from django.test import TransactionTestCase

import pytest

from apps.esd import access
from apps.esd.errors import EsdError
from apps.esd.models import Document
from apps.esd.services import workflow
from apps.esd.services.history import verify_chain
from apps.esd.services.reassign import reassign_step
from apps.notifications.models import InAppNotification
from apps.organizations.models import Membership
from core.rls import bypass_rls

from .factories import EsdTestCase, key, make_org, make_user
from .test_api import ApiTestCase

REASON = "Məzuniyyətdədir"


class ReassignTest(EsdTestCase):
    def setUp(self):
        super().setUp()
        self.document = self.submitted(
            (1, "approve", self.approver), (2, "sign", self.signer), (3, "register", self.registrar)
        )

    def move(self, old, new, *, actor=None, reason=REASON, document=None):
        step = self.step(document or self.document, old)
        return reassign_step(
            step_id=step.pk, organization=self.org, actor=actor or self.author, assignee=new, reason=reason
        )

    def test_author_replaces_active_and_pending_steps(self):
        with self.captureOnCommitCallbacks(execute=True):
            active = self.move(self.approver, self.second)
            pending = self.move(self.signer, self.executor)
        self.assertEqual((active.status, active.assignee_id), ("active", self.second.pk))
        self.assertEqual((pending.status, pending.assignee_id), ("pending", self.executor.pk))
        self.assertTrue(active.assignee_name.startswith("Second"))
        self.assertEqual(active.assignee_position, "Vəzifə")
        event = self.document.events.filter(kind="step_reassigned").first()
        self.assertEqual(event.payload["from"]["id"], str(self.approver.pk))
        self.assertEqual(event.payload["to"]["id"], str(self.second.pk))
        self.assertEqual(event.payload["reason"], REASON)
        self.assertEqual(event.actor_id, self.author.pk)
        self.assertTrue(verify_chain(self.document).ok)
        for user in (self.second, self.executor):
            self.assertEqual(InAppNotification.objects.filter(recipient=user).count(), 1)
        self.assertFalse(InAppNotification.objects.filter(recipient=self.author).exists())
        self.decide(self.document, self.second, workflow.approve_step)
        self.decide(self.document, self.executor, workflow.sign_step)
        self.assertEqual(self.document.status, "signed")

    def test_registrar_replaces_and_author_is_told(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.move(self.signer, self.second, actor=self.registrar)
        self.assertEqual(InAppNotification.objects.filter(recipient=self.author).count(), 1)
        self.assertEqual(InAppNotification.objects.filter(recipient=self.second).count(), 1)

    def test_who_may(self):
        inside = self.person("reg-in", ["esd.register", "esd.view_all"], unit=self.faculty)
        outside = self.person("reg-out", ["esd.register", "esd.view_all"], unit=self.other_faculty)
        viewer = self.person("viewer", ["esd.view_all", "esd.create"])
        for actor in (outside, viewer, self.approver, self.signer):
            code = "not_found" if actor is outside else "permission.denied"  # əhatəsindən kənar sənədi görmür
            with self.subTest(actor=actor.username):
                self.fails(code, self.move, self.signer, self.second, actor=actor)
        self.move(self.signer, self.second, actor=inside)

    def test_author_who_left_may_not(self):
        Membership.objects.filter(user=self.author).update(is_active=False)
        self.author.refresh_from_db()
        self.author.__dict__.pop("_active_org_memberships", None)
        self.fails("not_found", self.move, self.signer, self.second)

    def test_no_self_approval_or_self_signature(self):
        self.fails("permission.self", self.move, self.approver, self.author)
        self.fails("permission.self", self.move, self.signer, self.registrar, actor=self.registrar)
        document = self.submitted((1, "acknowledge", self.approver), (2, "sign", self.signer))
        self.move(self.approver, self.author, document=document)

    def test_new_person_follows_route_rules(self):
        student = self.person("stud", [], level=10)
        foreign = make_user("foreign-person")
        for person in (student, foreign, self.approver):
            with self.subTest(person=person.username):
                self.fails("route.invalid", self.move, self.approver, person)
        self.fails("route.invalid", self.move, self.registrar, self.second)
        self.move(self.registrar, self.person("reg2", ["esd.register"]))
        document = self.submitted((1, "approve", self.approver), (1, "approve", self.second), (2, "sign", self.signer))
        self.fails("route.invalid", self.move, self.approver, self.second, document=document)

    def test_other_people_who_left_do_not_block_the_change(self):
        Membership.objects.filter(user__in=[self.approver, self.signer]).update(is_active=False)
        self.move(self.approver, self.second)
        self.move(self.signer, self.executor)

    def test_reason_is_mandatory(self):
        self.fails("comment.required", self.move, self.signer, self.second, reason=" ")

    def test_finished_step_and_stopped_document(self):
        self.decide(self.document, self.approver, workflow.approve_step)
        self.fails("conflict.decided", self.move, self.approver, self.second)
        step = self.step(self.document, self.approver)
        with self.assertRaises(DatabaseError), transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("UPDATE esd_routestep SET assignee_id = %s WHERE id = %s", [self.second.pk, step.pk])
        self.decide(self.document, self.signer, workflow.return_step, comment="Düzəliş lazımdır")
        self.fails("conflict.decided", self.move, self.registrar, self.second)
        draft = self.draft()
        self.route(draft, (1, "sign", self.signer))
        self.fails("conflict.not_running", self.move, self.signer, self.second, document=draft)

    def test_execution_step_after_registration(self):
        document = self.submitted(
            (1, "sign", self.signer), (2, "register", self.registrar), (3, "execute", self.second)
        )
        self.decide(document, self.signer, workflow.sign_step)
        self.decide(document, self.registrar, workflow.register_step)
        self.assertEqual(document.status, "in_execution")
        self.move(self.second, self.executor, document=document)
        self.decide(document, self.executor, workflow.execute_step)
        self.assertEqual(document.status, "closed")

    def test_old_person_loses_access_even_through_an_older_version(self):
        document = self.submitted(
            (1, "approve", self.approver), (2, "sign", self.signer), confidentiality="confidential"
        )

        def sees(user):
            return access.visible_documents(user, self.org).filter(pk=document.pk).exists()

        self.decide(document, self.approver, workflow.return_step, comment="Düzəliş lazımdır")
        self.submit(document)
        self.assertTrue(sees(self.signer))
        self.move(self.signer, self.second, document=document)
        self.assertFalse(sees(self.signer))
        self.assertTrue(sees(self.second))
        # Qərar vermiş şəxs öz qərarını görməyə davam edir.
        self.move(self.approver, self.executor, document=document)
        self.assertTrue(sees(self.approver))
        self.fails(
            "permission.denied",
            workflow.sign_step,
            step_id=self.step(document, self.second).pk,
            organization=self.org,
            actor=self.signer,
            idempotency_key=key(),
            proof=None,
        )


class ReassignApiTest(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.document = self.submitted((1, "sign", self.signer), confidentiality="confidential")
        self.url_args = ("step_reassign", self.step(self.document, self.signer).pk)

    def test_endpoint(self):
        data = {"assignee": str(self.second.pk), "reason": REASON}
        document = self.json(self.call(self.author, *self.url_args, data=data))["document"]
        self.assertEqual(document["steps"][0]["assignee"]["id"], str(self.second.pk))
        self.assertEqual(document["events"][-1]["kind"]["value"], "step_reassigned")
        self.assertTrue(document["events"][-1]["change"]["to"].startswith("Second"))
        self.json(self.call(self.signer, "detail", self.document.pk, method="get"), 404)

    def test_scope_and_bad_input(self):
        data = {"assignee": str(self.second.pk), "reason": REASON}
        # Məxfi sənədi görməyən qeydiyyatçı üçün addım yoxdur.
        self.json(self.call(self.registrar, *self.url_args, data=data), 404)
        self.json(self.call(self.signer, *self.url_args, data=data), 403)
        self.json(self.call(self.author, *self.url_args, data=data, view_as=True), 403)
        for wrong in ("", "abc", "99999999", None):
            with self.subTest(value=wrong):
                self.json(self.call(self.author, *self.url_args, data={**data, "assignee": wrong}), 400)

    def test_registrar_who_saw_it_only_through_the_step(self):
        document = self.submitted(
            (1, "sign", self.signer), (2, "register", self.registrar), confidentiality="confidential"
        )
        data = {"assignee": str(self.person("reg2", ["esd.register"]).pk), "reason": REASON}
        step = self.step(document, self.registrar).pk
        self.assertIsNone(self.json(self.call(self.registrar, "step_reassign", step, data=data))["document"])

    def test_registrar_without_create_may_search_people(self):
        found = self.json(self.call(self.registrar, "people", data={"q": "second"}, method="get"))["people"]
        self.assertEqual([row["id"] for row in found], [str(self.second.pk)])


@pytest.mark.postgres
class ReassignRaceTest(TransactionTestCase):
    """Qərar və əvəzetmə eyni anda: yalnız biri keçir, vəziyyət ziddiyyətsiz qalır."""

    def test_decide_against_reassign(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        with self.settings(MEDIA_ROOT=folder.name), bypass_rls():
            scene = EsdTestCase("setUp")
            scene.org = make_org("esd-reassign-race")
            from apps.esd.services import kinds

            kinds.seed_document_kinds(scene.org)
            scene.author = scene.person("author", ["esd.create"])
            old, new = scene.person("old", []), scene.person("new", [])
            for _round in range(4):
                document = scene.submitted((1, "acknowledge", old), code="daxil-olan-mektub")
                self._race(scene, document, old, new)

    def _race(self, scene, document, old, new):
        step = scene.step(document, old)
        results, unexpected, start = [], [], threading.Barrier(2)

        def run(name, function, **options):
            try:
                with bypass_rls():
                    start.wait(10)
                    function(step_id=step.pk, organization=scene.org, **options)
                results.append(name)
            except EsdError as exc:
                results.append(exc.code)
            except Exception as exc:  # noqa: BLE001
                unexpected.append(exc)
            finally:
                connection.close()

        threads = [
            threading.Thread(
                target=run,
                args=("decided", workflow.acknowledge_step),
                kwargs={"actor": old, "idempotency_key": key()},
            ),
            threading.Thread(
                target=run,
                args=("moved", reassign_step),
                kwargs={"actor": scene.author, "assignee": new, "reason": REASON},
            ),
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(30)
        self.assertEqual(unexpected, [])
        step.refresh_from_db()
        if "decided" in results:
            self.assertEqual(sorted(results), ["conflict.decided", "decided"])
            self.assertEqual((step.assignee_id, step.status), (old.pk, "done"))
        else:
            self.assertEqual(sorted(results), ["moved", "permission.denied"])
            self.assertEqual((step.assignee_id, step.status), (new.pk, "active"))
        self.assertTrue(verify_chain(Document.objects.get(pk=document.pk)).ok)
