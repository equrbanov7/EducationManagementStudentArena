"""MR-001036: ``fin_holder_lookup_20261201`` — hədəf istifadəçinin eyni adlı digər hesabları (yalnız oxu).

Kilidlənən qaydalar:

* giriş yalnız istifadəçi id-sidir (repo açıqdır — FİN / hash qəbul olunmur);
* ad + soyad dözümlü müqayisə (ə→e / ə→a, ı→i, ö→o, ü→u, ğ→g, ş→s, ç→c, böyük/kiçik), BÜTÜN hesablar
  (üzvlüksüz, silinmiş, arxiv daxil);
* hər namizəd üçün YALNIZ id + vəziyyət; istifadəçi adı, ad, e-poçt, FİN HEÇ VAXT;
* ``fin_equal_to_target`` yalnız hədəfin FİN-i varsa, əks halda ``na``; yekun ``target_has_fin=… candidates=N``;
* prod-data-ops: YALNIZ OXU (apply rədd), ``teacher`` = tək id, ``fin_holder:`` süzgəci.
"""

from __future__ import annotations

import pathlib
import re
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, TestCase

from apps.accounts.management.commands.fin_holder_lookup_20261201 import tolerant_same_person
from apps.accounts.models import UserProfile
from apps.organizations.models import Membership, Organization, Role
from core.constants import OrganizationType, RoleScopeType

User = get_user_model()
FIN = "7MNS0A1"
WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
LINE = re.compile(r"^fin_holder: [a-z_]+=[a-z0-9_,|-]+( [a-z_]+=[a-z0-9_,|-]+)*$")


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
        # Hədəf müəllim (FİN-siz), onun arxiv tələbə hesabı (latın yazılış) və FİN-i daşıyan üzvlüksüz silinmiş hesab.
        cls.teacher = cls._user("mensure.abdullayeva2", "Mənsurə", "Abdullayeva", fin=None, role="teacher")
        cls.archived = cls._user("mensure.abdullayeva", "MENSURE", "ABDULLAYEVA", fin=None, role="student")
        cls.holder = cls._user("m.abdullayeva.old", "Mansura", "abdullayeva", fin=FIN, role=None)
        cls.other_name = cls._user("mensure.quliyeva", "Mənsurə", "Quliyeva", fin="5ABC12D", role="student")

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

    def _line_for(self, lines, user) -> str:
        found = [line for line in lines if line.startswith(f"fin_holder: user_id={user.pk} ")]
        self.assertEqual(len(found), 1, lines)
        return found[0]

    def test_tolerant_name_match(self):
        self.assertTrue(tolerant_same_person("Mənsurə", "Abdullayeva", "MENSURE", "abdullayeva"))
        self.assertTrue(tolerant_same_person("Mənsurə", "Abdullayeva", "Mansura", "Abdullayeva"))
        self.assertTrue(tolerant_same_person("Gülşən", "Çələbi", "Gulsen", "Celebi"))
        self.assertTrue(tolerant_same_person("Ağa", "Qılıncov", "AGA", "QILINCOV"))
        self.assertFalse(tolerant_same_person("Mənsurə", "Abdullayeva", "Mənsurə", "Quliyeva"))
        self.assertFalse(tolerant_same_person("", "Abdullayeva", "", "Abdullayeva"))

    def test_candidates_printed_with_ids_only(self):
        UserProfile.objects.filter(user=self.holder).update(access_state="archived", is_deleted=True)
        lines = self._call(f"--for-user={self.teacher.pk}")
        self.assertEqual(len(lines), 3, lines)
        holder = self._line_for(lines, self.holder)
        for part in (
            "has_fin=true",
            "fin_equal_to_target=na",
            "is_active=true",
            "is_deleted=true",
            "access_state=archived",
            "fin_shared_with=none",
            "families=none",
            "profile_org=none",
            "orgs=none",
            "last_login=never",
        ):
            self.assertIn(part, holder)
        self.assertRegex(holder, r"date_joined=\d{4}-\d{2}-\d{2}$")
        archived = self._line_for(lines, self.archived)
        self.assertIn("has_fin=false", archived)
        self.assertIn("families=student", archived)
        self.assertIn("orgs=fh-univ", archived)
        self.assertEqual(lines[-1], "fin_holder: target_has_fin=false candidates=2")
        blob = "\n".join(lines)
        for secret in (FIN, "5ABC12D", "Mənsurə", "Mansura", "Abdullayeva", "mensure", "abdullayeva", "@gmail.com"):
            self.assertNotIn(secret, blob)
        self.assertNotIn(f"user_id={self.other_name.pk} ", blob)
        self.assertNotIn(f"user_id={self.teacher.pk} ", blob)
        for item in lines:
            self.assertRegex(item, LINE)

    def test_fin_equal_to_target_when_target_has_fin(self):
        # «Mensure» ↔ «Mansura» uyğun DEYİL (e ≠ a); hər üç hesab bir-birinə uyğun olsun deyə latın «Mensure».
        User.objects.filter(pk=self.holder.pk).update(first_name="Mensure")
        UserProfile.objects.filter(user=self.archived).update(fin=FIN.lower())
        UserProfile.objects.filter(user=self.holder).update(fin_shared_with=self.archived)
        lines = self._call(f"--for-user={self.teacher.pk}")
        self.assertIn("fin_equal_to_target=na", self._line_for(lines, self.holder))
        lines = self._call(f"--for-user={self.archived.pk}")
        holder = self._line_for(lines, self.holder)
        self.assertIn("fin_equal_to_target=true", holder)
        self.assertIn(f"fin_shared_with={self.archived.pk}", holder)
        self.assertIn("fin_equal_to_target=false", self._line_for(lines, self.teacher))
        self.assertEqual(lines[-1], "fin_holder: target_has_fin=true candidates=2")

    def test_no_candidates(self):
        lines = self._call(f"--for-user={self.other_name.pk}")
        self.assertEqual(lines, ["fin_holder: target_has_fin=true candidates=0"])

    def test_invalid_inputs_refused(self):
        with self.assertRaisesMessage(CommandError, "fin_holder_for_user_invalid"):
            self._call("--for-user=11598,5045")
        with self.assertRaisesMessage(CommandError, "fin_holder_target_unknown"):
            self._call("--for-user=999999999")

    def test_read_only(self):
        before = list(UserProfile.objects.order_by("pk").values_list("pk", "fin", "updated_at"))
        self._call(f"--for-user={self.teacher.pk}")
        self.assertEqual(before, list(UserProfile.objects.order_by("pk").values_list("pk", "fin", "updated_at")))


class FinHolderWorkflowTest(SimpleTestCase):
    def test_workflow_wiring(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - fin_holder_lookup_20261201\n", text)
        branch = text.split("            fin_holder_lookup_20261201)\n", 1)[1].split("              ;;\n", 1)[0]
        self.assertIn('test "$APPLY" != "true"', branch)
        self.assertIn("match \"$TEACHER\" '^[0-9]{1,9}$'", branch)
        self.assertIn('args=("--for-user=$TEACHER")', branch)
        self.assertNotIn("BATCH", branch)
        self.assertNotIn("superadmin_actor", branch)
        self.assertNotIn("fin-sha256", text)
        self.assertIn('[ "$COMMAND" = "fin_holder_lookup_20261201" ]; then', text)
        self.assertIn('[ "$COMMAND" = "recover_mr230_lessons" ]; then', text)
        pattern = re.search(r"grep -E '(\^fin_holder: [^']+)'", text).group(1)
        self.assertRegex(
            "fin_holder: user_id=5045 has_fin=true fin_equal_to_target=na is_active=true is_deleted=false "
            "access_state=archived fin_shared_with=none families=staff|student profile_org=qku orgs=qku,x-y "
            "last_login=2026-11-30 date_joined=2026-09-01",
            pattern,
        )
        self.assertRegex("fin_holder: target_has_fin=false candidates=0", pattern)
        self.assertNotRegex("fin_holder: user_id=1 username=mensure.abdullayeva", pattern)
        self.assertNotRegex("fin_holder: fin=7MNS0A1", pattern)
