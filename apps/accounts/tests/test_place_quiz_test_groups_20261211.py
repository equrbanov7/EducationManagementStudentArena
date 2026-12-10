"""``place_quiz_test_groups_20261211`` — test qrupları fakültə + test ixtisasına bağlanır, undo geri qaytarır."""

from __future__ import annotations

import io

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase

from apps.accounts import quiz_test_accounts as spec_en
from apps.accounts import quiz_test_accounts_az as spec_az
from apps.organizations.models import Organization, OrgUnit
from apps.registrar.models import Program
from core.constants import OrganizationType, OrgUnitType
from core.rls import bypass_rls

CMD = "place_quiz_test_groups_20261211"


class PlaceQuizTestGroupsTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        admin = get_user_model().objects.create_superuser("qplace_admin", "qplace@example.test", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="QPlace", slug="qplace", org_type=OrganizationType.UNIVERSITY, owner=admin, status="active"
            )
            cls.philology = OrgUnit.objects.create(
                organization=cls.org, name="Filologiya fakültəsi", slug="fil", unit_type=OrgUnitType.FACULTY
            )
            cls.digital = OrgUnit.objects.create(
                organization=cls.org, name="Rəqəmsal texnologiyalar məktəbi", slug="rt", unit_type=OrgUnitType.FACULTY
            )
            cls.groups = {}
            for spec in (spec_az, spec_en):
                cls.groups[spec.GROUP_NAME] = OrgUnit.objects.create(
                    organization=cls.org,
                    name=spec.GROUP_NAME,
                    slug=f"g-{spec.GROUP_NAME.lower()}",
                    unit_type=OrgUnitType.GROUP,
                    settings={spec.GROUP_MARKER_KEY: "b"},
                )
                Program.objects.create(organization=cls.org, code=spec.PROGRAM_CODE, name=spec.PROGRAM_NAME)
            # Eyni adlı, işarəsiz real qrup toxunulmamalıdır.
            cls.real = OrgUnit.objects.create(
                organization=cls.org, name="Real", slug="real", unit_type=OrgUnitType.GROUP
            )

    def run_cmd(self, *args):
        out = io.StringIO()
        call_command(CMD, "--org", "qplace", *args, stdout=out)
        return out.getvalue()

    def test_dry_run_changes_nothing(self):
        out = self.run_cmd()
        self.assertIn("quiz_place: dry_run", out)
        self.assertIn("group_moved=2", out)
        with bypass_rls():
            self.assertIsNone(OrgUnit.objects.get(pk=self.groups[spec_az.GROUP_NAME].pk).parent_id)

    def test_apply_places_groups_under_faculties_and_undo_restores(self):
        out = self.run_cmd("--apply")
        self.assertIn("specialty_created=2", out)
        with bypass_rls():
            az = OrgUnit.objects.get(pk=self.groups[spec_az.GROUP_NAME].pk)
            en = OrgUnit.objects.get(pk=self.groups[spec_en.GROUP_NAME].pk)
            self.assertEqual(az.parent.parent_id, self.philology.pk)
            self.assertEqual(en.parent.parent_id, self.digital.pk)
            self.assertTrue(az.path.startswith(str(self.philology.pk)))
            program = Program.objects.get(organization=self.org, code=spec_az.PROGRAM_CODE)
            self.assertEqual(program.specialty_unit_id, az.parent_id)
            self.assertIn("Filologiya", program.name)
        again = self.run_cmd("--apply")
        self.assertNotIn("group_moved", again)
        undo = self.run_cmd("--apply", "--undo")
        self.assertIn("specialty_deleted=2", undo)
        with bypass_rls():
            self.assertIsNone(OrgUnit.objects.get(pk=self.groups[spec_az.GROUP_NAME].pk).parent_id)
            self.assertEqual(
                Program.objects.get(organization=self.org, code=spec_en.PROGRAM_CODE).name, spec_en.PROGRAM_NAME
            )
            self.assertIsNone(OrgUnit.objects.get(pk=self.real.pk).parent_id)
