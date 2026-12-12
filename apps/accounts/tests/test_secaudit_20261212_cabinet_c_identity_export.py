"""Security audit 2026-12-12 (cabinet, part C) — REGRESSION tests (C01, C02 fixed; C03 left for a follow-up).

CAB-C01  An enrolled student renames himself (first/last name) from «Profil redaktə» — no lock for
         university members, and the audit row stores neither the old nor the new name.
CAB-C02  «Tələbə reyestri» CSV export (≤10 000 rows, incl. tuition fee) writes NO audit row and is
         not blocked in view-as, unlike every sibling export (HR analytics, accounting, contracts,
         subgroup students).
CAB-C03  Lead student (starosta, `member.view` scoped to own group) sees the admin card (e-mail, role,
         scope unit, join date) of ANY staff member's public profile — key-only check.
"""

from django.contrib.auth import get_user_model
from django.test import Client
from django.urls import reverse

from apps.audit.models import AuditLog
from core.constants import AuditAction
from core.roles import ProfileRole

from .test_student_services_sections import StudentServicesBase

User = get_user_model()


class CabC01StudentSelfRenameTest(StudentServicesBase):
    def test_student_cannot_rename_self(self):
        pupil = self.pupil
        pupil.first_name, pupil.last_name = "Original", "Telebe"
        pupil.save(update_fields=["first_name", "last_name"])
        profile = pupil.profile
        profile.organization = self.org  # real university member (academics locked)
        profile.role = ProfileRole.STUDENT
        profile.save(update_fields=["organization", "role", "updated_at"])
        client = Client()
        client.force_login(pupil)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()

        response = client.post(
            reverse("accounts:profile") + "?section=edit-profile",
            data={
                "profile_form": "edit-profile",
                "section": "edit-profile",
                "first_name": "Kamran",
                "last_name": "Rektorov",
                "email": pupil.email,
                "phone": "",
                "phone_secondary": "",
                "bio": "",
                "location": "",
            },
        )
        self.assertEqual(response.status_code, 302)
        pupil.refresh_from_db()
        self.assertEqual((pupil.first_name, pupil.last_name), ("Original", "Telebe"))


class CabC02RegistryExportUnauditedTest(StudentServicesBase):
    def test_registry_csv_export_writes_audit_row(self):
        before_exports = AuditLog.objects.filter(action=AuditAction.EXPORT).count()
        response = self._client("student_services").get(reverse("accounts:student_registry_export"))
        self.assertEqual(response.status_code, 200)
        body = response.content.decode("utf-8-sig")
        self.assertIn("QA-DS3 101", body)  # student rows present
        exports = AuditLog.objects.filter(action=AuditAction.EXPORT, resource_type="accounts.student_registry")
        self.assertEqual(AuditLog.objects.filter(action=AuditAction.EXPORT).count(), before_exports + 1)
        self.assertGreater(exports.get().new_values["rows"], 0)
