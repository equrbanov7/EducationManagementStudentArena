"""MR-001036: ``fin_holder_lookup_20261201`` — FİN-in sha256-sı ilə daşıyıcı hesab (yalnız oxu).

Kilidlənən qaydalar:

* hash ``normalize_fin`` ilə hesablanır (NFKC, boşluqsuz, BÖYÜK hərf) — profil tamamlamanın yazdığı forma;
* uyğun hesab üçün id / istifadəçi adı / vəziyyət / təşkilat slug-ı çap olunur; FİN, ad, e-poçt HEÇ VAXT;
* uyğunluq yoxdursa ``matches=0``; ``--compare-users`` ``shared_fin.same_person`` ilə ``same_name_as`` verir;
* prod-data-ops: YALNIZ OXU (apply rədd), ``batch`` = 64 hex, ``teacher`` = id siyahısı, ``fin_holder:`` süzgəci.
"""

from __future__ import annotations

import hashlib
import pathlib
import re
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, TestCase

from apps.accounts.management.commands.fin_holder_lookup_20261201 import fin_sha256
from apps.accounts.models import UserProfile
from apps.organizations.models import Membership, Organization, Role
from core.constants import OrganizationType, RoleScopeType

User = get_user_model()
FIN = "7MNS0A1"
WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"


def _sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


class FinHolderLookupTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user("fh_owner", "fh_owner@qku.edu.az", "pw")
        cls.org = Organization.objects.create(
            name="FH Univ", slug="fh-univ", org_type=OrganizationType.UNIVERSITY, owner=cls.owner, status="active"
        )
        cls.roles = {}
        for name, level in (("student", 10), ("teacher", 50)):
            cls.roles[name], _ = Role.objects.update_or_create(
                organization=cls.org,
                name=name,
                defaults={
                    "display_name": name,
                    "level": level,
                    "scope_type": RoleScopeType.ORGANIZATION,
                    "permissions": [],
                    "is_active": True,
                },
            )
        # Müəllim (FİN-i yaza bilmir), onun arxiv tələbə hesabı (FİN-siz) və FİN-i daşıyan üzvlüksüz hesab.
        cls.teacher = cls._user("mensure.abdullayeva2", "Mənsurə", "Abdullayeva", fin=None, role="teacher")
        cls.archived = cls._user("mensure.abdullayeva", "Mansura", "Abdullayeva", fin=None, role="student")
        cls.holder = cls._user("m.abdullayeva.old", "Mənsurə", "Abdullayeva", fin=FIN, role=None)
        cls.stranger = cls._user("leyla.quliyeva", "Leyla", "Quliyeva", fin="5ABC12D", role="student")

    @classmethod
    def _user(cls, username, first, last, *, fin, role):
        user = User.objects.create_user(username, f"{username.replace('.', '_')}@gmail.com", "pw")
        user.first_name, user.last_name = first, last
        user.save(update_fields=["first_name", "last_name"])
        profile = user.profile
        profile.fin = fin
        profile.save(update_fields=["fin", "updated_at"])
        if role:
            Membership.objects.create(
                user=user, organization=cls.org, role=cls.roles[role], is_primary=True, is_active=True
            )
        return user

    def _call(self, *args) -> list:
        out = StringIO()
        call_command("fin_holder_lookup_20261201", *args, stdout=out)
        return out.getvalue().splitlines()

    def test_hash_uses_profile_completion_normalisation(self):
        self.assertEqual(fin_sha256(" 7mns 0a1\n"), _sha(FIN))
        self.assertEqual(fin_sha256(FIN), _sha(FIN))

    def test_match_prints_ids_and_username_never_fin_or_names(self):
        UserProfile.objects.filter(user=self.holder).update(access_state="archived", is_deleted=True)
        lines = self._call(f"--fin-sha256={_sha(FIN)}")
        self.assertEqual(len(lines), 2, lines)
        line = lines[0]
        self.assertTrue(line.startswith("fin_holder: "))
        self.assertIn(f"user_id={self.holder.pk} username=m.abdullayeva.old ", line)
        for part in (
            "is_active=true",
            "is_deleted=true",
            "access_state=archived",
            "fin_shared_with=none",
            "families=none",
            "orgs=none",
            "memberships_inactive=0",
            "last_login=never",
            "same_name_as=none",
        ):
            self.assertIn(part, line)
        self.assertRegex(line, r"date_joined=\d{4}-\d{2}-\d{2}")
        self.assertEqual(lines[1], "fin_holder: matches=1 scanned=2 compare_missing=0")
        blob = "\n".join(lines)
        for secret in (FIN, FIN.lower(), "Mənsurə", "Mansura", "Abdullayeva", "@gmail.com", "5ABC12D"):
            self.assertNotIn(secret, blob)
        pattern = re.compile(r"^fin_holder: [a-z_]+=[A-Za-z0-9._,|-]+( [a-z_]+=[A-Za-z0-9._,|-]+)*$")
        for item in lines:
            self.assertRegex(item, pattern)

    def test_families_and_orgs_for_member_holder(self):
        lines = self._call(f"--fin-sha256={_sha('5ABC12D').upper()}")
        self.assertIn(f"user_id={self.stranger.pk} ", lines[0])
        self.assertIn("families=student", lines[0])
        self.assertIn("orgs=fh-univ", lines[0])
        self.assertEqual(lines[-1], "fin_holder: matches=1 scanned=2 compare_missing=0")

    def test_no_match(self):
        lines = self._call(f"--fin-sha256={_sha('0000000')}")
        self.assertEqual(lines, ["fin_holder: matches=0 scanned=2 compare_missing=0"])

    def test_compare_users_same_person(self):
        ids = f"{self.teacher.pk},{self.archived.pk},{self.stranger.pk},999999"
        lines = self._call(f"--fin-sha256={_sha(FIN)}", f"--compare-users={ids}")
        expected = ",".join(str(pk) for pk in sorted((self.teacher.pk, self.archived.pk)))
        self.assertIn(f"same_name_as={expected}", lines[0])
        self.assertEqual(lines[1], "fin_holder: matches=1 scanned=2 compare_missing=1")

    def test_invalid_inputs_refused(self):
        with self.assertRaisesMessage(CommandError, "fin_holder_hash_invalid"):
            self._call("--fin-sha256=7MNS0A1")
        with self.assertRaisesMessage(CommandError, "fin_holder_compare_users_invalid"):
            self._call(f"--fin-sha256={_sha(FIN)}", "--compare-users=11598;drop")

    def test_read_only(self):
        before = list(UserProfile.objects.order_by("pk").values_list("pk", "fin", "updated_at"))
        self._call(f"--fin-sha256={_sha(FIN)}", f"--compare-users={self.teacher.pk}")
        self.assertEqual(before, list(UserProfile.objects.order_by("pk").values_list("pk", "fin", "updated_at")))


class FinHolderWorkflowTest(SimpleTestCase):
    def test_workflow_wiring(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - fin_holder_lookup_20261201\n", text)
        branch = text.split("            fin_holder_lookup_20261201)\n", 1)[1].split("              ;;\n", 1)[0]
        self.assertIn('test "$APPLY" != "true"', branch)
        self.assertIn("match \"$BATCH\" '^[0-9a-f]{64}$'", branch)
        self.assertIn("match \"$TEACHER\" '^[0-9]{1,9}(,[0-9]{1,9}){0,9}$'", branch)
        self.assertIn('args=("--fin-sha256=$BATCH")', branch)
        self.assertIn('args+=("--compare-users=$TEACHER")', branch)
        self.assertNotIn("superadmin_actor", branch)
        self.assertIn('[ "$COMMAND" = "fin_holder_lookup_20261201" ]; then', text)
        self.assertIn('[ "$COMMAND" = "recover_mr230_lessons" ]; then', text)
        pattern = re.search(r"grep -E '(\^fin_holder: [^']+)'", text).group(1)
        self.assertRegex(
            "fin_holder: user_id=11 username=a.b is_active=true is_deleted=false access_state=active "
            "fin_shared_with=none families=staff|student profile_org=qku orgs=qku,x-y memberships_inactive=2 "
            "last_login=2026-11-30 date_joined=2026-09-01 same_name_as=11598,5045",
            pattern,
        )
        self.assertRegex("fin_holder: matches=0 scanned=15000 compare_missing=0", pattern)
        self.assertNotRegex("fin_holder: fin=7MNS0A1 name=Mənsurə", pattern)
