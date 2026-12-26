"""Bildirişlər: kimə, nə vaxt, neçə dəfə, hansı keçidlə — və mətnə nə düşmür."""

from __future__ import annotations

import datetime as dt
from unittest import mock

from django.core.management import call_command
from django.db import connection, transaction
from django.utils import timezone
from django.utils.translation import override

import pytest

from apps.digital_signatures import tasks
from apps.digital_signatures.models import PersonalSignatureRequest
from apps.digital_signatures.services import approval, enrolment, labels, notify
from apps.notifications.i18n import localize_notification
from apps.notifications.models import InAppNotification
from apps.organizations.models import Membership
from core.constants import RoleScopeType
from core.rls import bypass_rls

from .people import CENTRE_REASON, add_member, issue_signature, request_signature
from .test_personal_enrolment import PersonalCase
from .world import make_centre, make_organization


class NotificationCase(PersonalCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.rector = add_member(cls.organization, "dsigpe_star", permissions=["*"], level=100)

    def committed(self, action, *args, **kwargs):
        with self.captureOnCommitCallbacks(execute=True):
            return action(*args, **kwargs)

    def requested(self, person=None):
        """Bildirişsiz hazırlıq: callback-lər icra olunmur."""
        return request_signature(person or self.person, self.organization)[0]

    def sent(self, event) -> dict:
        rows = InAppNotification.objects.filter(metadata__event=event).select_related("recipient")
        result = {row.recipient: row for row in rows}
        self.assertEqual(len(result), rows.count(), "eyni adama iki dəfə")
        return result


class CentreTest(NotificationCase):
    def test_new_request_goes_to_the_named_checkers_only(self):
        whole_module = add_member(self.organization, "dsigpe_module", permissions=["esign.*"])
        add_member(self.organization, "dsigpe_unit", permissions=["esign.issue"], scope=RoleScopeType.UNIT)
        left = add_member(self.organization, "dsigpe_left", permissions=["esign.issue"])
        Membership.objects.filter(user=left).update(is_active=False)
        blocked = add_member(self.organization, "dsigpe_blocked", permissions=["esign.issue"])
        blocked.is_active = False
        blocked.save(update_fields=["is_active"])
        add_member(make_organization("dsigpx", "Başqa Universitet"), "dsigpe_foreign", permissions=["esign.issue"])

        self.committed(request_signature, self.person, self.organization)
        sent = self.sent("esign_request")
        self.assertEqual(set(sent), {self.checker, whole_module})
        row = sent[self.checker]
        self.assertIn("Aysel Məmmədova", row.message)
        self.assertIn("section%3Design-centre", row.link)
        self.assertIn("esign_tab%3Dwaiting", row.link)
        self.assertEqual(row.organization_id, self.organization.pk)

    def test_everything_holders_are_the_fallback(self):
        Membership.objects.filter(user=self.checker).update(is_active=False)
        self.committed(request_signature, self.person, self.organization)
        self.assertEqual(set(self.sent("esign_request")), {self.rector})

    def test_the_applicant_is_not_told_about_the_own_request(self):
        self.committed(request_signature, self.checker, self.organization)
        self.assertEqual(set(self.sent("esign_request")), {self.rector})

    def test_after_the_first_check_the_other_approvers_are_told(self):
        both = add_member(self.organization, "dsigpe_both", permissions=["esign.issue", "esign.approve"])
        self.committed(self.confirm, self.requested(), both)
        sent = self.sent("esign_identity_checked")
        self.assertEqual(set(sent), {self.approver})
        self.assertIn("esign_tab%3Dwaiting", sent[self.approver].link)

    def test_own_suspension_goes_to_the_revokers(self):
        certificate, _key = self.issued()
        self.committed(enrolment.suspend_own, user=self.person, organization=self.organization, cause="misuse")
        sent = self.sent("esign_suspended")
        self.assertEqual(set(sent), {self.revoker})
        self.assertIn("Başqası istifadə edə bilərdi", sent[self.revoker].message)
        self.assertIn("esign_tab%3Dsuspended", sent[self.revoker].link)
        self.assertNotIn(certificate.serial, sent[self.revoker].message)

    def test_the_reader_sees_the_text_and_the_cause_in_the_own_language(self):
        self.issued()
        self.committed(enrolment.suspend_own, user=self.person, organization=self.organization, cause="misuse")
        row = self.sent("esign_suspended")[self.revoker]
        with override("en"):
            localize_notification(row)
            cause = str(labels.cause_label("misuse"))
        self.assertNotEqual(cause, "Başqası istifadə edə bilərdi")
        self.assertEqual(row.title, "An employee has suspended their own electronic signature")
        self.assertIn(f"Aysel Məmmədova. Reason: {cause}.", row.message)


class PersonTest(NotificationCase):
    def only_the_person(self, event):
        sent = self.sent(event)
        self.assertEqual(set(sent), {self.person})
        self.assertIn("section%3Dmy-esign", sent[self.person].link)
        return sent[self.person]

    def test_issued(self):
        row = self.requested()
        self.confirm(row)
        row = self.committed(self.approve, row)
        message = self.only_the_person("esign_issued").message
        self.assertIn(f"{timezone.localtime(row.certificate.not_after):%d.%m.%Y}", message)

    def test_refused_with_the_reason(self):
        reason = "Vəsiqədəki ad 100% uyğun gəlmir, %(name)s."
        self.committed(
            approval.refuse_request,
            organization=self.organization,
            request_id=self.requested().pk,
            actor=self.checker,
            reason=reason,
        )
        self.assertIn(reason, self.only_the_person("esign_refused").message)

    def test_revoked_tells_the_cause_but_not_the_internal_note(self):
        certificate, _key = self.issued()
        self.committed(self.revoke, certificate, "left")
        message = self.only_the_person("esign_revoked").message
        self.assertIn("İşdən ayrılıb", message)
        self.assertNotIn(CENTRE_REASON, message)

    def test_revoked_from_the_server_command(self):
        certificate, _key = self.issued()
        with self.captureOnCommitCallbacks(execute=True):
            call_command(
                "esd_ca_revoke",
                organization=self.organization.slug,
                serial=certificate.serial,
                reason=CENTRE_REASON,
                verbosity=0,
            )
        self.only_the_person("esign_revoked")

    def test_a_replacement_is_not_reported_as_a_revocation(self):
        self.issued()
        enrolment.suspend_own(user=self.person, organization=self.organization, cause="password_lost")
        self.committed(self.issued)
        self.assertEqual(self.sent("esign_revoked"), {})
        self.only_the_person("esign_issued")


class SafetyTest(NotificationCase):
    def test_no_text_carries_key_data(self):
        with self.captureOnCommitCallbacks(execute=True):
            certificate, _key = self.issued()
            self.revoke(certificate, "left")
        request = PersonalSignatureRequest.objects.get(certificate=certificate)
        rows = InAppNotification.objects.filter(metadata__event__startswith="esign_")
        self.assertEqual(rows.count(), 4)
        secrets = (certificate.serial, request.public_key_fingerprint, request.compare_code)
        for row in rows:
            for secret in secrets:
                self.assertNotIn(secret, f"{row.title} {row.message} {row.link} {row.metadata}")

    def test_a_rolled_back_request_tells_nobody(self):
        with self.captureOnCommitCallbacks(execute=True), self.assertRaises(RuntimeError):
            with transaction.atomic():
                request_signature(self.person, self.organization)
                raise RuntimeError("geri")
        self.assertEqual(self.sent("esign_request"), {})

    def test_a_failed_notification_does_not_undo_the_request(self):
        with (
            mock.patch.object(notify, "create_notification_for_users", side_effect=RuntimeError("sındı")),
            self.assertLogs(notify.logger, "ERROR"),
        ):
            row, _key = self.committed(request_signature, self.person, self.organization)
        self.assertTrue(PersonalSignatureRequest.objects.filter(pk=row.pk, status="pending").exists())


class ExpiryTest(NotificationCase):
    def expiring(self, person=None, days=20):
        certificate, _key = self.issued(person)
        moment = certificate.not_after - dt.timedelta(days=days)
        patcher = mock.patch.object(tasks.timezone, "now", return_value=moment)
        patcher.start()
        self.addCleanup(patcher.stop)
        return certificate

    def test_told_once_per_certificate(self):
        certificate = self.expiring()
        self.assertEqual(tasks.remind_personal_expiry(), {"organizations": 1, "done": 1, "failed": []})
        self.assertEqual(tasks.remind_personal_expiry()["done"], 0)
        row = self.sent(notify.EXPIRY_EVENT)[self.person]
        self.assertIn(f"{timezone.localtime(certificate.not_after):%d.%m.%Y}", row.message)
        self.assertIn("section%3Dmy-esign", row.link)

    def test_silent_while_more_than_thirty_days_remain(self):
        self.expiring(days=31)
        self.assertEqual(tasks.remind_personal_expiry()["done"], 0)

    def test_silent_after_the_end(self):
        self.expiring(days=-1)
        self.assertEqual(tasks.remind_personal_expiry()["done"], 0)

    def test_silent_for_suspended_waiting_and_former_staff(self):
        waiting, former = (add_member(self.organization, f"dsigpe_{name}") for name in ("waiting", "former"))
        self.issued(waiting)
        self.issued(former)
        self.expiring()
        enrolment.suspend_own(user=self.person, organization=self.organization, cause="password_lost")
        Membership.objects.filter(user=former).update(is_active=False)
        PersonalSignatureRequest.objects.create(
            organization=self.organization, applicant=waiting, full_name="A", public_key=b"1", key_blob=b"1"
        )
        self.assertEqual(tasks.remind_personal_expiry()["done"], 0)

    def test_an_open_request_of_a_deleted_account_does_not_silence_the_rest(self):
        PersonalSignatureRequest.objects.create(
            organization=self.organization, applicant=None, full_name="A", public_key=b"1", key_blob=b"1"
        )
        self.expiring()
        self.assertEqual(tasks.remind_personal_expiry()["done"], 1)


@pytest.mark.postgres
class RestrictedRoleTest(PersonalCase):
    """Production tətbiq rolu RLS-i keçmir."""

    def test_recipients_and_reminder_under_the_application_role(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL tələb olunur")
        organization = make_organization("dsigpr", "RLS Universiteti")
        make_centre(organization, days_ago=30)
        person, checker, approver = (
            add_member(organization, f"dsigpr_{name}", permissions=permissions)
            for name, permissions in (("p", []), ("c", ["esign.issue"]), ("a", ["esign.approve"]))
        )
        certificate, _key = issue_signature(person, organization, checker, approver)
        row = PersonalSignatureRequest.objects.get(certificate=certificate)
        moment = certificate.not_after - dt.timedelta(days=5)
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SELECT set_config('app.bypass_rls', 'off', true)")
            cursor.execute("SELECT set_config('app.current_org_id', '', true)")
            cursor.execute("SET LOCAL ROLE rls_app_role")
            with mock.patch.object(tasks.timezone, "now", return_value=moment):
                reminder = tasks.remind_personal_expiry()
            with self.captureOnCommitCallbacks(execute=True):
                notify.request_submitted(row)
            cursor.execute("RESET ROLE")
        self.assertEqual((reminder["done"], reminder["failed"]), (1, []))
        with bypass_rls():
            events = InAppNotification.objects.filter(organization=organization)
            told = set(events.values_list("metadata__event", "recipient__username"))
        self.assertEqual(told, {("esign_request", "dsigpr_c"), (notify.EXPIRY_EVENT, "dsigpr_p")})
