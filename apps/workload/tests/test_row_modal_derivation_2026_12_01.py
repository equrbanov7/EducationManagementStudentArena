"""Sahib 2026-12-01: «Plan sətri əlavə et» — Fəsil semestrdən, İxtisas qruplardan törəyir.

Modalda «Fəsil» seçimi yoxdur (semestrin təkrarı idi), «İxtisas» isə istifadəçidən soruşulmur (patokda bir fənni
müxtəlif ixtisasların qrupları keçir). Model dəyişmir — ``season`` və tək ``specialty`` FK qalır, ``row_save``
endpoint-i onları ``row_derivation.prepare_row_payload`` ilə törədir:

* semestr seçilibsə fəsil dövrdən (gövdədəki köhnə/gizli ``season`` atılır); semestrsiz redaktə sətrin fəslini silmir;
* boş ``specialty_id`` + qruplar → qrupların ən çox təkrarlanan ixtisası (bərabərlikdə seçimdəki ilk qrupunku);
  açıq seçilmiş ixtisas toxunulmaz qalır;
* ``options`` cavabında dövrün fəsli və qrupun ixtisası var (modal qeydləri üçün).
"""

from __future__ import annotations

import json

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from apps.organizations.models import AcademicPeriod, OrgUnit
from apps.workload.constants import Season
from apps.workload.models import TeachingTaskRow
from apps.workload.services.row_derivation import prepare_row_payload, specialty_by_group, specialty_for_groups
from core.constants import AcademicPeriodType, OrgUnitType, RoleScopeType

from .factories import YEAR, activate_member, make_org, make_structure, make_task
from .test_row_edit_amend_2026_10_15 import CHAIR_PERMS

User = get_user_model()


class SpecialtyByGroupPureTest(SimpleTestCase):
    def test_nearest_specialty_ancestor_from_path(self):
        groups = [
            {"id": "g1", "path": "fac/chair/spA/g1"},
            {"id": "g2", "path": "fac/chair/spB/course/g2"},
            {"id": "g3", "path": "fac/chair/g3"},
        ]
        self.assertEqual(specialty_by_group(groups, ["spA", "spB"]), {"g1": "spA", "g2": "spB"})


class _Stack(TestCase):
    def setUp(self):
        self.org = make_org("wl-rmd")
        self.stack = make_structure(self.org, code="RMD")
        chair = self.stack["chair"]
        self.spec_a = self.stack["specialty"]
        self.spec_b = OrgUnit.objects.create(
            organization=self.org, name="Marketinq", slug="wl-rmd-spec-b", unit_type=OrgUnitType.SPECIALTY, parent=chair
        )
        self.group_a = self.stack["group"]
        self.group_b1 = OrgUnit.objects.create(
            organization=self.org, name="534 MRK", slug="wl-rmd-g-b1", unit_type=OrgUnitType.GROUP, parent=self.spec_b
        )
        self.group_b2 = OrgUnit.objects.create(
            organization=self.org, name="535 MRK", slug="wl-rmd-g-b2", unit_type=OrgUnitType.GROUP, parent=self.spec_b
        )
        self.fall = self.stack["period"]
        self.spring = AcademicPeriod.objects.create(
            organization=self.org,
            name="Yaz RMD",
            period_type=AcademicPeriodType.SEMESTER,
            academic_year=YEAR,
            start_date="2027-02-10",
            end_date="2027-06-10",
        )
        self.task = make_task(self.org, chair)
        self.head = User.objects.create_user("rmd_head", "rmd_head@x.test", "pw")
        activate_member(
            self.org,
            self.head,
            "chair_head",
            permissions=CHAIR_PERMS,
            scope_unit=chair,
            level=70,
            scope_type=RoleScopeType.UNIT,
        )
        self.client.force_login(self.head)

    def save(self, **data):
        body = {"task_id": str(self.task.pk), "subject_id": str(self.stack["subject"].pk), **data}
        response = self.client.post(
            reverse("workload:row_save"), data=json.dumps(body), content_type="application/json"
        )
        self.assertEqual(response.status_code, 200, response.content)
        return TeachingTaskRow.objects.get(pk=response.json()["row_id"])


class SpecialtyFromGroupsTest(_Stack):
    def test_most_common_specialty_wins(self):
        ids = [self.group_a.pk, self.group_b1.pk, self.group_b2.pk]
        self.assertEqual(specialty_for_groups(self.org, ids), str(self.spec_b.pk))

    def test_tie_goes_to_first_selected_group(self):
        self.assertEqual(specialty_for_groups(self.org, [self.group_a.pk, self.group_b1.pk]), str(self.spec_a.pk))
        self.assertEqual(specialty_for_groups(self.org, [self.group_b1.pk, self.group_a.pk]), str(self.spec_b.pk))

    def test_garbage_ids_are_ignored_not_500(self):
        self.assertEqual(specialty_for_groups(self.org, ["x", "", None]), "")
        self.assertEqual(specialty_for_groups(self.org, str(self.group_a.pk)), str(self.spec_a.pk))

    def test_payload_without_groups_keeps_specialty_untouched(self):
        self.assertNotIn("specialty_id", prepare_row_payload(self.org, {"group_ids": []}))
        self.assertEqual(prepare_row_payload(self.org, {"specialty_id": ""})["specialty_id"], "")

    def test_row_save_derives_specialty_and_faculty_from_groups(self):
        row = self.save(
            period_id=str(self.fall.pk),
            specialty_id="",
            group_ids=[str(self.group_a.pk), str(self.group_b1.pk), str(self.group_b2.pk)],
        )
        self.assertEqual(row.specialty_id, self.spec_b.pk)
        self.assertEqual(row.faculty_id, self.stack["faculty"].pk)
        self.assertEqual(row.groups.count(), 3)

    def test_explicit_override_is_kept(self):
        row = self.save(
            period_id=str(self.fall.pk),
            specialty_id=str(self.spec_a.pk),
            group_ids=[str(self.group_b1.pk), str(self.group_b2.pk)],
        )
        self.assertEqual(row.specialty_id, self.spec_a.pk)


class SeasonFromPeriodTest(_Stack):
    def test_period_wins_over_a_stale_hidden_season(self):
        row = self.save(period_id=str(self.spring.pk), season="fall", group_ids=[str(self.group_a.pk)])
        self.assertEqual(row.season, Season.SPRING)
        self.assertEqual(row.period_id, self.spring.pk)

    def test_new_row_without_season_field_gets_the_period_season(self):
        row = self.save(period_id=str(self.fall.pk), group_ids=[str(self.group_a.pk)])
        self.assertEqual(row.season, Season.FALL)

    def test_editing_a_periodless_row_keeps_its_season(self):
        row = self.save(period_id="", season="spring", group_ids=[str(self.group_a.pk)])
        self.assertEqual(row.season, Season.SPRING)
        edited = self.save(
            row_id=str(row.pk), period_id="", season="", lecture_total=30, group_ids=[str(self.group_a.pk)]
        )
        self.assertEqual(edited.pk, row.pk)
        self.assertEqual(edited.season, Season.SPRING)
        self.assertEqual(edited.lecture_total, 30)

    def test_changing_the_period_moves_the_season(self):
        row = self.save(period_id=str(self.fall.pk), group_ids=[str(self.group_a.pk)])
        moved = self.save(row_id=str(row.pk), period_id=str(self.spring.pk), season="fall")
        self.assertEqual(moved.season, Season.SPRING)


class OptionsPayloadTest(_Stack):
    def test_periods_carry_season_and_groups_carry_specialty(self):
        response = self.client.get(reverse("workload:options"), {"chair": str(self.stack["chair"].pk)})
        self.assertEqual(response.status_code, 200, response.content)
        body = response.json()
        periods = {item["id"]: item for item in body["periods"]}
        self.assertEqual(periods[str(self.fall.pk)]["season"], "fall")
        self.assertEqual(periods[str(self.spring.pk)]["season"], "spring")
        self.assertTrue(periods[str(self.spring.pk)]["season_label"])
        groups = {item["id"]: item["specialty_id"] for item in body["groups"]}
        self.assertEqual(groups[str(self.group_a.pk)], str(self.spec_a.pk))
        self.assertEqual(groups[str(self.group_b1.pk)], str(self.spec_b.pk))


class RowModalTemplateTest(SimpleTestCase):
    """Modalda «Fəsil» seçimi yoxdur (gizli sahə), ixtisas «Əlavə sahələr»dədir, saatlar cədvəldədir."""

    def test_sectioned_form_keeps_the_api_field_names(self):
        from django.template.loader import render_to_string

        html = render_to_string("accounts/profile/sections/workload/_distribution_row_modal.html", {})
        self.assertNotIn('data-wl-catalog="seasons"', html)
        self.assertIn('<input type="hidden" name="season" data-wl-row-season>', html)
        extra = html.split("data-wl-extra-fields", 1)[1]
        self.assertIn('name="specialty_id"', extra)
        self.assertIn('class="wl-hours"', html)
        for name in (
            "subject_id",
            "subject_text",
            "period_id",
            "row_kind",
            "group_ids",
            "education_form",
            "degree_level",
            "student_count",
            "credits",
            "credits_value",
            "union_count",
            "subgroup_count",
            "lab_group_count",
            "lecture_plan",
            "lecture_total",
            "seminar_plan",
            "seminar_total",
            "lab_plan",
            "lab_total",
            "consult_hours",
            "exam_hours",
            "thesis_hours",
            "postgrad_hours",
            "practice_research_hours",
            "practice_production_hours",
        ):
            self.assertIn(f'name="{name}"', html, name)
        self.assertIn("data-wl-other-loads", html)
        self.assertIn("data-wl-save-row", html)
